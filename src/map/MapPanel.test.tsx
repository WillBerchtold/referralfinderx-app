import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import type { StyleSpecification } from 'maplibre-gl'

/**
 * The map panel, against a stand-in maplibre (jsdom has no WebGL):
 *  - the style for the app's theme, following the theme switch;
 *  - tiles from the one configured PMTiles address, glyphs from our own origin;
 *  - the first view fitted to the pins;
 *  - maplibre's worker served from our own origin (no blob:), the PMTiles protocol registered once;
 *  - no maplibre credit control: the stage shows the credit itself, always visible (MapStage.test.tsx);
 *  - a failure of the engine, the style or the tile file reported once, the map removed, no retry;
 *  - the drawing context taken away is never a failure: the map waits for it, or is built anew on the same view;
 *  - one failed tile kept to its square and asked for again once; only tiles that keep failing fall back.
 */

type Handler = (e?: unknown) => void
const ml = vi.hoisted(() => {
  const state = {
    throwOnConstruct: false,
    maps: [] as FakeMap[],
    workerUrl: '' as string,
    protocols: [] as string[],
    attributions: [] as Record<string, unknown>[],
  }
  class FakeMap {
    options: Record<string, unknown>
    handlers = new Map<string, Handler[]>()
    sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>()
    style: StyleSpecification
    removed = false
    setStyle = vi.fn((s: StyleSpecification) => { this.style = s })
    fitBounds = vi.fn()
    refreshTiles = vi.fn()
    addControl = vi.fn()
    remove = vi.fn(() => { this.removed = true })
    resize = vi.fn()
    triggerRepaint = vi.fn()
    getCenter() { return { lng: -87.9, lat: 43.04 } }
    getZoom() { return 11.5 }
    constructor(options: Record<string, unknown>) {
      if (state.throwOnConstruct) throw new Error('WebGL context lost')
      this.options = options
      this.style = options.style as StyleSpecification
      state.maps.push(this)
    }
    on(type: string, fn: Handler) { this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]); return this }
    once(type: string, fn: Handler) { return this.on(type, fn) }
    off() { return this }
    fire(type: string, e?: unknown) { for (const fn of this.handlers.get(type) ?? []) fn(e) }
    getSource(id: string) {
      if (!this.sources.has(id)) this.sources.set(id, { setData: vi.fn() })
      return this.sources.get(id)
    }
    bounds = { getWest: () => -90, getSouth: () => 42, getEast: () => -89, getNorth: () => 43 }
    getBounds() { return this.bounds }
    isStyleLoaded() { return true }
    loaded() { return true }
  }
  class AttributionControl { constructor(o: Record<string, unknown>) { state.attributions.push(o) } }
  class NavigationControl { constructor() {} }
  class LngLatBounds {
    sw: [number, number]; ne: [number, number]
    constructor(sw?: [number, number], ne?: [number, number]) { this.sw = sw ?? [Infinity, Infinity]; this.ne = ne ?? [-Infinity, -Infinity] }
    extend(p: [number, number]) {
      this.sw = [Math.min(this.sw[0], p[0]), Math.min(this.sw[1], p[1])]
      this.ne = [Math.max(this.ne[0], p[0]), Math.max(this.ne[1], p[1])]
      return this
    }
    toArray() { return [this.sw, this.ne] }
  }
  return { state, FakeMap, AttributionControl, NavigationControl, LngLatBounds }
})

vi.mock('maplibre-gl', () => ({
  Map: ml.FakeMap,
  AttributionControl: ml.AttributionControl,
  NavigationControl: ml.NavigationControl,
  LngLatBounds: ml.LngLatBounds,
  setWorkerUrl: (u: string) => { ml.state.workerUrl = u },
  addProtocol: (name: string) => { ml.state.protocols.push(name) },
}))
vi.mock('pmtiles', () => ({ Protocol: class { tile = vi.fn() } }))

import MapPanel from './MapPanel'
import { RESTORE_WAIT_MS } from './recovery'
import { OVERVIEW, rememberView, rememberedView } from './view'
import { FAIL_AFTER, FAIL_SPAN_MS, RETRY_AFTER_MS } from './tileHealth'
import { resetMapEngineForTests } from './engine'

const POINTS = [
  { id: 1, lat: 43.04, lon: -87.91 },
  { id: 2, lat: 43.08, lon: -87.88 },
  { id: 3, lat: 42.96, lon: -88.02 },
]
const TILES = 'https://tiles.example/sample.pmtiles'

function renderPanel(over: Record<string, unknown> = {}) {
  const onFail = vi.fn()
  const props = { points: POINTS, fitKey: 'q1', theme: 'light' as const, tilesUrl: TILES, onFail, ...over }
  const view = render(<div style={{ width: 1000, height: 600 }}><MapPanel {...props} /></div>)
  return { ...view, onFail, props }
}

const lastMap = () => ml.state.maps[ml.state.maps.length - 1]
const allFonts = (style: StyleSpecification) =>
  // Every face a layer names, plain or chosen by an expression (larger places in the medium weight).
  style.layers.flatMap((l) => ('layout' in l && l.layout && 'text-font' in l.layout
    ? JSON.stringify(l.layout['text-font']).match(/Familjen[^"]*/g) ?? [] : []))

beforeEach(() => {
  resetMapEngineForTests()
  Object.assign(ml.state, { throwOnConstruct: false, maps: [], workerUrl: '', protocols: [], attributions: [] })
})

afterEach(() => cleanup())

describe('MapPanel', () => {
  it('builds the map on the light style, tiles from the one PMTiles address, glyphs from our own origin', async () => {
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    const style = lastMap().style
    expect(style.name).toMatch(/\(light\)/)
    expect(style.glyphs).toBe(`${window.location.origin}/map/glyphs/{fontstack}/{range}.pbf`)
    expect((style.sources.basemap as { url: string }).url).toBe(`pmtiles://${TILES}`)
  })

  it('reads a tile file on this site through a full address', async () => {
    renderPanel({ tilesUrl: '/map/sample.pmtiles' })
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    expect((lastMap().style.sources.basemap as { url: string }).url).toBe(`pmtiles://${window.location.origin}/map/sample.pmtiles`)
  })

  it('sets every label in the app’s own font, never a face we do not serve', async () => {
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    const fonts = new Set(allFonts(lastMap().style))
    expect(fonts.size).toBeGreaterThan(0)
    for (const f of fonts) expect(f).toMatch(/^Familjen Grotesk (Regular|Medium)$/)
  })

  it('fits the first view to the pins, with padding', async () => {
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    const opts = lastMap().options as { bounds: [[number, number], [number, number]]; fitBoundsOptions: { padding: number } }
    expect(opts.bounds).toEqual([[-88.02, 42.96], [-87.88, 43.08]])
    expect(opts.fitBoundsOptions.padding).toBeGreaterThan(0)
  })

  it('shows the lower 48 states while the search has no pins', async () => {
    renderPanel({ points: [] })
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    expect(lastMap().options.bounds).toEqual(OVERVIEW)
  })

  describe('with no search, it opens on the clinic’s own area', () => {
    const HOME: [[number, number], [number, number]] = [[-88.13, 42.87], [-87.78, 43.22]]
    afterEach(() => rememberView(null))

    it('opens on the area when it is known before the map is built', async () => {
      renderPanel({ points: [], fitKey: '', home: HOME })
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      expect((lastMap().options as { bounds: unknown }).bounds).toEqual(HOME)
    })

    it('moves there once when the area arrives after the map opened on the country', async () => {
      const { rerender, props } = renderPanel({ points: [], fitKey: '', home: undefined })
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      expect((lastMap().options as { bounds: unknown }).bounds).toEqual(OVERVIEW)
      rerender(<div style={{ width: 1000, height: 600 }}><MapPanel {...props} home={HOME} /></div>)
      await waitFor(() => expect(lastMap().fitBounds).toHaveBeenCalledWith(HOME, expect.objectContaining({ duration: 0 })))
      rerender(<div style={{ width: 1000, height: 600 }}><MapPanel {...props} home={[[-1, -1], [1, 1]]} /></div>)
      expect(lastMap().fitBounds).toHaveBeenCalledTimes(1)
    })

    it('never moves a map the person already moved, and opens next time where they left it', async () => {
      const { rerender, props } = renderPanel({ points: [], fitKey: '', home: undefined })
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      lastMap().fire('moveend', { originalEvent: new MouseEvent('mouseup') })
      rerender(<div style={{ width: 1000, height: 600 }}><MapPanel {...props} home={HOME} /></div>)
      expect(lastMap().fitBounds).not.toHaveBeenCalled()
      expect(rememberedView()).toEqual([[-90, 42], [-89, 43]])
      cleanup()
      renderPanel({ points: [], fitKey: '', home: HOME })
      await waitFor(() => expect(ml.state.maps).toHaveLength(2))
      expect((lastMap().options as { bounds: unknown }).bounds).toEqual([[-90, 42], [-89, 43]])
    })

    it('a move the app makes itself is not the person’s view', async () => {
      renderPanel({ points: [], fitKey: '', home: HOME })
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      lastMap().fire('moveend', {})
      expect(rememberedView()).toBeNull()
    })

    it('a search’s pins still decide the first view', async () => {
      renderPanel({ home: HOME })
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      expect((lastMap().options as { bounds: unknown }).bounds).toEqual([[-88.02, 42.96], [-87.88, 43.08]])
    })
  })

  it('follows the app’s theme switch onto the dark style', async () => {
    const { rerender, props } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    rerender(<div><MapPanel {...props} theme="dark" /></div>)
    await waitFor(() => expect(lastMap().setStyle).toHaveBeenCalled())
    const next = lastMap().setStyle.mock.calls.at(-1)![0] as StyleSpecification
    expect(next.name).toMatch(/\(dark\)/)
    expect(ml.state.maps).toHaveLength(1)
  })

  it('serves maplibre’s worker from our own origin (never a blob:) and registers PMTiles once', async () => {
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    expect(ml.state.workerUrl).not.toBe('')
    expect(new URL(ml.state.workerUrl, window.location.href).origin).toBe(window.location.origin)
    expect(ml.state.workerUrl).not.toMatch(/^(blob|data):/)
    cleanup()
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(2))
    expect(ml.state.protocols).toEqual(['pmtiles'])
  })

  it('adds no maplibre credit control, which folds into a button: the stage shows the credit itself', async () => {
    renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    expect(lastMap().options.attributionControl).toBe(false)
    expect(ml.state.attributions).toHaveLength(0)
  })

  it('is no focus trap: the map keeps maplibre’s own single tab stop and no positive tabindex', async () => {
    const { container } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    for (const el of container.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThanOrEqual(0)
  })

  it('keeps the map when the browser takes its drawing context away and gives it back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { onFail } = renderPanel()
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      const map = lastMap()
      map.fire('webglcontextlost')
      map.fire('webglcontextrestored')
      await vi.advanceTimersByTimeAsync(RESTORE_WAIT_MS * 2)
      expect(onFail).not.toHaveBeenCalled()
      expect(map.remove).not.toHaveBeenCalled()
      expect(ml.state.maps).toHaveLength(1)
      expect(map.triggerRepaint).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('builds the map anew, on the same view, when the context is not given back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { onFail } = renderPanel()
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      const first = lastMap()
      first.fire('webglcontextlost')
      await vi.advanceTimersByTimeAsync(RESTORE_WAIT_MS + 10)
      await waitFor(() => expect(ml.state.maps).toHaveLength(2))
      expect(first.remove).toHaveBeenCalled()
      expect(lastMap().options).toMatchObject({ center: [-87.9, 43.04], zoom: 11.5 })
      expect(onFail).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('builds it anew at once when a page left with a lost context is shown again', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('webglcontextlost')
    window.dispatchEvent(new Event('pageshow'))
    await waitFor(() => expect(ml.state.maps).toHaveLength(2))
    expect(onFail).not.toHaveBeenCalled()
  })

  it('a map that was removed reports nothing later; a new mount builds its own map', async () => {
    const first = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    const old = lastMap()
    first.unmount()
    old.fire('webglcontextlost')
    old.fire('error', { error: new Error('late') })
    expect(first.onFail).not.toHaveBeenCalled()
    const second = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(2))
    expect(lastMap().removed).toBe(false)
    expect(second.onFail).not.toHaveBeenCalled()
  })

  it('reports maplibre throwing as a failure, once, and throws nothing', async () => {
    ml.state.throwOnConstruct = true
    const { onFail } = renderPanel()
    await waitFor(() => expect(onFail).toHaveBeenCalledTimes(1))
    expect(ml.state.maps).toHaveLength(0)
  })

  it('reports an error before the first load once, removes the map and builds no second one', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('error', { error: new Error('tile 404') })
    lastMap().fire('error', { error: new Error('tile 404 again') })
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(lastMap().remove).toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, 30))
    expect(ml.state.maps).toHaveLength(1)
  })

  it('keeps the map when one tile fails, before or after the first load, and asks for that tile again once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { onFail } = renderPanel()
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      const tile = { state: 'errored', tileID: { canonical: { x: 8410, y: 12100, z: 15 } } }
      lastMap().fire('error', { error: new Error('Failed to fetch'), sourceId: 'basemap', tile })
      lastMap().fire('load')
      lastMap().fire('error', { error: new Error('tile 500'), sourceId: 'basemap', tile })
      expect(onFail).not.toHaveBeenCalled()
      expect(lastMap().remove).not.toHaveBeenCalled()
      vi.advanceTimersByTime(RETRY_AFTER_MS)
      expect(lastMap().refreshTiles).toHaveBeenCalledTimes(1)
      expect(lastMap().refreshTiles).toHaveBeenCalledWith('basemap', [{ x: 8410, y: 12100, z: 15 }])
    } finally { vi.useRealTimers() }
  })

  it('falls back when tiles keep failing, with no tile loading in between, for a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { onFail } = renderPanel()
      await waitFor(() => expect(ml.state.maps).toHaveLength(1))
      lastMap().fire('load')
      const fire = (i: number) => lastMap().fire('error', { error: new Error('Failed to fetch'), sourceId: 'basemap',
        tile: { tileID: { canonical: { x: i, y: 1, z: 15 } } } })
      // A burst in one moment: every tile in view failing at once is not enough.
      for (let i = 0; i < FAIL_AFTER + 4; i++) fire(i)
      expect(onFail).not.toHaveBeenCalled()
      // A tile that loads ends the run.
      lastMap().fire('data', { dataType: 'source', sourceId: 'basemap', tile: { tileID: { canonical: { x: 0, y: 0, z: 15 } } } })
      vi.advanceTimersByTime(FAIL_SPAN_MS)
      fire(100)
      expect(onFail).not.toHaveBeenCalled()
      // Failures that go on, with nothing loading, take the map away once.
      for (let i = 0; i < FAIL_AFTER; i++) { vi.advanceTimersByTime(FAIL_SPAN_MS / FAIL_AFTER + 1); fire(200 + i) }
      expect(onFail).toHaveBeenCalledTimes(1)
      expect(lastMap().remove).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })

  it('keeps the map when a glyph range is missing after the style loads', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('load')
    lastMap().fire('error', { error: Object.assign(new Error('Not Found'), { url: 'https://app.example/map/glyphs/Familjen%20Grotesk%20Medium/19968-20223.pbf' }), sourceId: 'basemap' })
    expect(onFail).not.toHaveBeenCalled()
    expect(lastMap().remove).not.toHaveBeenCalled()
  })

  it('keeps the map when a range the app does not ship is missing before the first load', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('error', { error: Object.assign(new Error('Not Found'), { url: 'https://app.example/map/glyphs/Familjen%20Grotesk%20Regular/19968-20223.pbf' }) })
    expect(onFail).not.toHaveBeenCalled()
    expect(lastMap().remove).not.toHaveBeenCalled()
  })

  it('still fails when a shipped glyph range is missing before the first load', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('error', { error: new Error('Not Found: /map/glyphs/Familjen Grotesk Medium/0-255.pbf') })
    expect(onFail).toHaveBeenCalledTimes(1)
  })

  it('still turns a failure of the style itself into the line, after the first load as before it', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('load')
    lastMap().fire('error', { error: new Error('style: layers[3]: missing required property "source"') })
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(lastMap().remove).toHaveBeenCalled()
  })

  it('turns a tile failure before the first load into the line (the tile file is not there)', async () => {
    const { onFail } = renderPanel()
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    lastMap().fire('error', { error: new Error('pmtiles header 404'), sourceId: 'basemap' })
    expect(onFail).toHaveBeenCalledTimes(1)
  })
})
