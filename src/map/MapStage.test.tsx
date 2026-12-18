import { Component, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { MapPins } from './useMapPins'

/**
 * The map stage beside the results.
 *  - The results (the rail) come first in the page's order, so the keyboard meets the list before the map;
 *    the map region is labelled with the count it shows.
 *  - The map's code (`MapPanel`, and maplibre behind it) loads only when it can be drawn: never with an empty
 *    tile address, never without WebGL.
 *  - Any failure leaves one plain line where the map was, the list untouched; nothing reaches the error
 *    boundary and nothing tries again by itself.
 *  - Offices in the list with no point get one plain line on the map.
 *  - Whenever a basemap is shown, the OpenStreetMap credit is a visible link on the map, never behind a button,
 *    and no stylesheet rule hides it.
 */

const { panel, webgl, engine } = vi.hoisted(() => ({
  panel: { imported: 0, renders: 0, fail: null as null | ((cause: string) => void), props: null as Record<string, unknown> | null, importError: null as Error | null },
  webgl: { ok: true },
  engine: { loads: 0, fail: false },
}))

vi.mock('./webgl', () => ({ webglSupported: () => webgl.ok }))
vi.mock('./engine', () => ({
  loadMapEngine: () => {
    engine.loads++
    return engine.fail ? Promise.reject(new Error('maplibre chunk failed')) : Promise.resolve({ maplibregl: {} })
  },
}))

/** The stand-in panel, registered per test (`vi.doMock`, undone after each): the stage reaches it only
 *  through its own `import()`, so each test's import runs this factory afresh. */
function mockPanel() {
  vi.doMock('./MapPanel', () => {
    panel.imported++
    if (panel.importError) throw panel.importError
    return {
      default: (props: Record<string, unknown> & { onFail: (cause: string) => void }) => {
        panel.renders++
        panel.props = props
        panel.fail = props.onFail
        return <div data-testid="maplibre-canvas" />
      },
    }
  })
}

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import MapStage from './MapStage'
import { RETRY_MS } from './recovery'
import { api } from '../lib/api'
import { MAP_UNAVAILABLE, MAP_NO_WEBGL, OSM_COPYRIGHT_URL, OSM_CREDIT_TEXT } from './words'

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <p>ERROR BOUNDARY</p> : this.props.children }
}

const pins = (over: Partial<MapPins> = {}): MapPins => ({
  status: 'ready', key: 'k1', total: 3, unplaced: 0,
  points: [{ id: 1, lat: 43.04, lon: -87.91 }, { id: 2, lat: 43.05, lon: -87.92 }, { id: 3, lat: 43.01, lon: -87.95 }],
  ...over,
})

function renderStage(p: MapPins = pins()) {
  return render(
    <Boundary>
      <MapStage pins={p} theme="light">
        <div data-testid="rail"><button type="button">First result</button></div>
      </MapStage>
    </Boundary>,
  )
}

beforeEach(() => {
  // Each test imports the panel afresh, so the mock's factory (and its import count, and its failure) runs per test.
  vi.resetModules()
  vi.stubEnv('VITE_MAP_TILES_URL', 'https://tiles.example/sample.pmtiles')
  webgl.ok = true
  Object.assign(panel, { imported: 0, renders: 0, fail: null, props: null, importError: null })
  Object.assign(engine, { loads: 0, fail: false })
  mockPanel()
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  // The failing-import test's own mock must not outlive it.
  vi.doUnmock('./MapPanel')
})

// Read from disk: a `?raw` import of a stylesheet is empty under the test runner.
const mapCss = readFileSync(join(process.cwd(), 'src/styles/map.css'), 'utf8')

describe('MapStage', () => {
  it('draws the list as the rail, first in the page order, and the map after it', async () => {
    renderStage()
    const rail = screen.getByTestId('rail')
    const region = screen.getByRole('region', { name: /^Map showing/ })
    expect(rail.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(region.closest('[data-map-stage]')).not.toBeNull()
    await screen.findByTestId('maplibre-canvas')
  })

  it('labels the map region with the count it shows', async () => {
    renderStage(pins())
    expect(await screen.findByRole('region', { name: 'Map showing 3 offices' })).toBeInTheDocument()
    cleanup()
    renderStage(pins({ points: [{ id: 1, lat: 43.04, lon: -87.91 }], total: 1 }))
    expect(screen.getByRole('region', { name: 'Map showing 1 office' })).toBeInTheDocument()
  })

  it('puts no element of the map in the tab order ahead of the list (no positive tabindex)', async () => {
    renderStage()
    await screen.findByTestId('maplibre-canvas')
    const region = screen.getByRole('region', { name: /^Map showing/ })
    for (const el of region.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThanOrEqual(0)
    expect(region).not.toHaveAttribute('tabindex')
  })

  it('hands the panel the pins, the theme, the search key and the tile address', async () => {
    renderStage()
    await screen.findByTestId('maplibre-canvas')
    expect(panel.props).toMatchObject({ points: pins().points, theme: 'light', fitKey: 'k1', tilesUrl: 'https://tiles.example/sample.pmtiles' })
  })

  it('shows the OpenStreetMap credit as a visible link on the map while it loads and once drawn', async () => {
    const credit = () => screen.getByRole('link', { name: OSM_CREDIT_TEXT })
    renderStage()
    expect(credit()).toHaveAttribute('href', OSM_COPYRIGHT_URL)
    await screen.findByTestId('maplibre-canvas')
    const region = screen.getByRole('region', { name: /^Map showing/ })
    expect(region.contains(credit())).toBe(true)
    expect(credit().closest('[hidden], [aria-hidden="true"], details, button')).toBeNull()
  })

  it('shows no credit where no basemap is drawn (no tiles, no WebGL)', () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    renderStage()
    expect(screen.queryByText(OSM_CREDIT_TEXT)).toBeNull()
  })

  it('sizes the map’s canvas box over maplibre’s own position rule, which loads later', () => {
    // maplibre's stylesheet sets `.maplibregl-map { position: relative }` on the same element; one class
    // would lose to it and leave the canvas box with no height.
    expect(mapCss).toMatch(/\.mapx-map \.mapx-canvas \{[^}]*position: absolute;[^}]*inset: 0;/)
  })

  it('hides the credit in no stylesheet rule', () => {
    expect(mapCss).toContain('.mapx-credit')
    const css = mapCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const rule of css.split('}')) {
      const [selector, body = ''] = rule.split('{')
      if (!/mapx-credit/.test(selector)) continue
      expect(body).not.toMatch(/display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d])|(?:^|[\s;])(?:width|height|font-size)\s*:\s*0(?![.\d])/)
    }
  })

  it('with an empty tile address, draws no map and fetches no map code: one plain line', async () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    renderStage()
    expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 20))
    expect(panel.imported).toBe(0)
    expect(engine.loads).toBe(0)
    expect(screen.getByTestId('rail')).toBeInTheDocument()
  })

  it('without WebGL, draws no map and fetches no map code: one plain line', async () => {
    webgl.ok = false
    renderStage()
    expect(screen.getByText(MAP_NO_WEBGL)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 20))
    expect(panel.imported).toBe(0)
    expect(engine.loads).toBe(0)
  })

  it('when the map fails (a style or tile error, or maplibre throwing), shows one line, then tries again after a wait', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderStage()
      await screen.findByTestId('maplibre-canvas')
      act(() => panel.fail!('error'))
      expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument()
      expect(screen.queryByTestId('maplibre-canvas')).toBeNull()
      expect(screen.queryByText('ERROR BOUNDARY')).toBeNull()
      expect(screen.getByRole('button', { name: 'First result' })).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS[0]))
      expect(await screen.findByTestId('maplibre-canvas')).toBeInTheDocument()
      expect(screen.queryByText(MAP_UNAVAILABLE)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('never keeps a failure for the visit: the page shown again, or a new mount after Back, draws the map', async () => {
    const first = renderStage()
    await screen.findByTestId('maplibre-canvas')
    act(() => panel.fail!('engine'))
    expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument()
    // The browser brings the page back from its history (Back), or a phone shows it again.
    act(() => { window.dispatchEvent(new Event('pageshow')) })
    expect(await screen.findByTestId('maplibre-canvas')).toBeInTheDocument()
    // Away to another page and Back: a new mount, whatever the last one met.
    act(() => panel.fail!('error'))
    first.unmount()
    renderStage()
    expect(await screen.findByTestId('maplibre-canvas')).toBeInTheDocument()
    expect(screen.queryByText(MAP_UNAVAILABLE)).toBeNull()
  })

  it('when the map’s code cannot load, shows the line and nothing reaches the error boundary', async () => {
    panel.importError = new Error('chunk failed')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderStage()
    await waitFor(() => expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument())
    expect(screen.queryByText('ERROR BOUNDARY')).toBeNull()
    expect(screen.getByTestId('rail')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('lays no line about unplaced offices over the map: the list says it beside its count', async () => {
    renderStage(pins({ unplaced: 24, total: 40 }))
    expect(screen.queryByText(/not on the map|on the map yet/)).toBeNull()
  })

  it('while the route says the map is off for the organization (404), shows the line and no unplaced count', () => {
    renderStage(pins({ status: 'nomap', points: [], total: 0, unplaced: 0 }))
    expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument()
    expect(screen.queryByText(/on the map yet/)).toBeNull()
  })

  it('asks for the panel and the engine together, once', async () => {
    renderStage()
    await screen.findByTestId('maplibre-canvas')
    expect(panel.imported).toBe(1)
    expect(engine.loads).toBe(1)
  })

  it('when the engine cannot load, shows the line, draws no panel and asks no more until its wait is over', async () => {
    engine.fail = true
    renderStage()
    await waitFor(() => expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument())
    expect(screen.queryByTestId('maplibre-canvas')).toBeNull()
    expect(screen.queryByText('ERROR BOUNDARY')).toBeNull()
    await new Promise((r) => setTimeout(r, 30))
    expect(engine.loads).toBe(1)
  })

  it('reads the clinic’s own area once and hands it to the map, for opening with no search', async () => {
    mockPanel()
    const home: [[number, number], [number, number]] = [[-88.13, 42.87], [-87.78, 43.22]]
    const read = vi.spyOn(api, 'officeHome').mockResolvedValue(home)
    renderStage(pins({ points: [], key: '', total: 0 }))
    await waitFor(() => expect(panel.props?.home).toEqual(home))
    expect(read).toHaveBeenCalledTimes(1)
    read.mockRestore()
  })

  it('asks for no area where no map can be drawn', async () => {
    vi.stubEnv('VITE_MAP_TILES_URL', '')
    const read = vi.spyOn(api, 'officeHome').mockResolvedValue(null)
    renderStage()
    expect(screen.getByText(MAP_UNAVAILABLE)).toBeInTheDocument()
    expect(read).not.toHaveBeenCalled()
    read.mockRestore()
  })
})
