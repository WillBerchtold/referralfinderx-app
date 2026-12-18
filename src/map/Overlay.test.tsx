import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { offices } from '../dev/fixtureData'
import Overlay, { type Scene } from './Overlay'
import { candidates } from './directory'
import { CROWD_SOURCE, OFFICE_SOURCE } from './markers'
import { minorResize } from './view'

/**
 * The overlay over a stand-in map (jsdom has no WebGL): a flat projection,
 * 100 000 pixels to the degree around (0, 0), on an 800 by 600 map. The
 * offices are layers of the map itself: the stand-in records what the
 * overlay gives its sources and feature state, and answers a click with the
 * features a test says lie under it.
 */
function fakeMap() {
  const handlers = new Map<string, ((e?: unknown) => void)[]>()
  const container = document.createElement('div')
  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} })
  const size = { width: 800, height: 600 }
  Object.defineProperties(container, { clientWidth: { get: () => size.width }, clientHeight: { get: () => size.height } })
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  container.append(canvas)
  const holder = document.createElement('div')
  holder.append(container)
  document.body.append(holder)
  const data = new Map<string, { features: { id: number; properties: Record<string, unknown> }[] }>()
  const states = new Map<string, Record<string, unknown>>()
  let under: unknown[] = []
  const map = {
    /** Tests: fire one of the map's events, as maplibre would. */
    fire: (type: string, e?: unknown) => { for (const fn of handlers.get(type) ?? []) fn(e) },
    /** Tests: the features the next query finds. */
    under: (features: unknown[]) => { under = features },
    data, states, size,
    isMoving: () => false,
    getContainer: () => container,
    getCanvas: () => canvas,
    getZoom: () => 14,
    getCenter: () => ({ lat: 0, lng: 0, toArray: () => [0, 0] }),
    project: ([lon, lat]: [number, number]) => ({ x: 400 + lon * 1e5, y: 300 - lat * 1e5 }),
    unproject: ([x, y]: [number, number]) => ({ lng: (x - 400) / 1e5, lat: (300 - y) / 1e5 }),
    on: (type: string, fn: () => void) => { handlers.set(type, [...handlers.get(type) ?? [], fn]) },
    off: (type: string, fn: () => void) => { handlers.set(type, (handlers.get(type) ?? []).filter(h => h !== fn)) },
    resize: vi.fn(),
    easeTo: vi.fn(),
    jumpTo: vi.fn(),
    panBy: vi.fn(),
    cameraForBounds: vi.fn(() => ({ center: { lng: 0, lat: 0 }, zoom: 14.37 })),
    getSource: (id: string) => ({ setData: (d: never) => { data.set(id, d) }, getClusterExpansionZoom: async () => 15 }),
    getLayer: () => ({}),
    setFilter: vi.fn(),
    setLayoutProperty: vi.fn(),
    setFeatureState: ({ source, id }: { source: string; id: number }, state: Record<string, unknown>) => {
      states.set(source + ':' + id, { ...states.get(source + ':' + id), ...state })
    },
    queryRenderedFeatures: () => under,
    hasImage: () => true,
    addImage: vi.fn(),
    isStyleLoaded: () => false,
    querySourceFeatures: () => [],
  }
  return map as typeof map & MapLibreMap
}

const list = offices.slice(0, 4).map((office, i) => ({ ...office, location: 'Town', provider_name: 'Office ' + i }))
// Three offices share one building; the fourth is down the street.
const points = list.map((office, i) => ({ id: office.id, lon: i === 3 ? .002 : 0, lat: .001, address: i === 3 ? '9 Elm Street' : '1 Main Street' }))
const origin = { lat: 0, lon: 0 }

function scene(extra: Partial<Scene> = {}): Scene {
  const { rows } = candidates(list, points, origin, new Map())
  return {
    town: 'Town', pending: false, rows, street: false, custom: false, origin, from: 'Town center', radius: null, hot: null,
    onArea: vi.fn(), onRadius: vi.fn(), onHover: vi.fn(), onOpen: vi.fn(), onMove: vi.fn(), ...extra,
  }
}

const feature = (key: number) => ({ id: key, properties: { key } })
const alone = () => list[3].id
const shared = () => scene().rows.find(r => r.office.id !== alone())!.office.id

const observers: (() => void)[] = []
vi.stubGlobal('ResizeObserver', class { constructor(fn: () => void) { observers.push(fn) } observe() {} disconnect() {} })
const resized = () => act(() => { for (const fn of observers) fn() })
afterEach(() => { cleanup(); document.body.innerHTML = '' })

describe('Overlay', () => {
  it('gives the map one marker per building, the lettered ones in their own source, and no office as a page element', () => {
    const map = fakeMap()
    render(<Overlay map={map} scene={scene()} fitKey="one" />)
    const drawn = map.data.get(OFFICE_SOURCE)!.features
    expect(drawn.map(f => f.properties.count).sort()).toEqual([1, 3])
    expect(drawn.find(f => f.properties.count === 3)!.properties.sub).toBe('3 offices here')
    expect(map.data.get(CROWD_SOURCE)!.features).toEqual([])
    expect(document.querySelector('[data-pin], .pin')).toBeNull()
  })

  it('opens an office tapped on the map, and lists a shared building\'s offices, Escape giving focus back to the map', () => {
    const map = fakeMap()
    const onOpen = vi.fn()
    render(<Overlay map={map} scene={scene({ onOpen })} fitKey="one" />)
    map.under([feature(alone())])
    act(() => map.fire('click', { point: { x: 600, y: 200 } }))
    expect(onOpen).toHaveBeenCalledWith([expect.objectContaining({ office: expect.objectContaining({ id: alone() }) })], map.getCanvas())
    map.under([feature(shared())])
    act(() => map.fire('click', { point: { x: 400, y: 200 } }))
    const pop = document.querySelector<HTMLElement>('.mx-pop')!
    expect(pop.querySelectorAll('button')).toHaveLength(3)
    expect(pop).toHaveAttribute('aria-label', '3 offices at 1 Main Street')
    fireEvent.keyDown(pop, { key: 'Escape' })
    expect(document.querySelector('.mx-pop')).toBeNull()
    expect(document.activeElement).toBe(map.getCanvas())
  })

  it('lights the marker of the office pointed at in the list through feature state, and puts it out after', () => {
    const map = fakeMap()
    const { rerender } = render(<Overlay map={map} scene={scene({ hot: alone() })} fitKey="one" />)
    expect(map.states.get(OFFICE_SOURCE + ':' + alone())).toEqual({ hot: true })
    rerender(<Overlay map={map} scene={scene({ hot: null })} fitKey="one" />)
    expect(map.states.get(OFFICE_SOURCE + ':' + alone())).toEqual({ hot: false })
  })

  it('shows a marker\'s card while the mouse rests on it, and drops it as the map moves', () => {
    vi.useFakeTimers()
    try {
      const map = fakeMap()
      const onHover = vi.fn()
      render(<Overlay map={map} scene={scene({ onHover })} fitKey="one" />)
      map.under([feature(alone())])
      act(() => map.fire('mousemove', { point: { x: 600, y: 200 } }))
      expect(onHover).toHaveBeenLastCalledWith(alone())
      expect(map.states.get(OFFICE_SOURCE + ':' + alone())).toMatchObject({ hover: true })
      act(() => { vi.advanceTimersByTime(200) })
      expect(document.querySelector('.mx-peek')).toHaveTextContent('Office 3')
      act(() => map.fire('movestart', {}))
      expect(document.querySelector('.mx-peek')).toBeNull()
      expect(onHover).toHaveBeenLastCalledWith(null)
    } finally { vi.useRealTimers() }
  })

  it('hides a name that meets the map\'s controls or edge, and shows it again once clear', () => {
    const map = fakeMap()
    render(<Overlay map={map} scene={scene()} fitKey="one" />)
    map.under([feature(alone())])
    act(() => map.fire('idle'))
    expect(map.states.get(OFFICE_SOURCE + ':' + alone())).toMatchObject({ masked: true })
    map.under([])
    act(() => map.fire('idle'))
    expect(map.states.get(OFFICE_SOURCE + ':' + alone())).toMatchObject({ masked: false })
  })

  it('moves the map so the open office\'s name shows whole', () => {
    const map = fakeMap()
    const { rows } = candidates(list, points, origin, new Map())
    const open = rows.find(r => r.office.id === alone())!
    render(<Overlay map={map} scene={scene({ selected: open })} fitKey="one" />)
    map.under([{ id: alone(), properties: { key: alone(), open: true } }])
    // The office sits right of the middle: its name first turns to read leftward.
    act(() => map.fire('idle'))
    expect(map.setLayoutProperty).toHaveBeenCalledWith('office-selected-name', 'text-variable-anchor-offset', expect.anything())
    act(() => map.fire('idle'))
    expect(map.panBy).toHaveBeenCalled()
  })

  it('moves the view once to the new ring when the starting point is dropped with a radius on', () => {
    const map = fakeMap()
    const onMove = vi.fn()
    const { rerender } = render(<Overlay map={map} scene={scene({ radius: 1, onMove })} fitKey="one" />)
    const before = map.jumpTo.mock.calls.length + map.easeTo.mock.calls.length
    const home = document.querySelector<HTMLElement>('.mx-origin')!
    act(() => { fireEvent.keyDown(home, { key: 'ArrowRight' }) })
    expect(onMove).toHaveBeenLastCalledWith(expect.anything(), false)
    rerender(<Overlay map={map} scene={scene({ radius: 1, onMove, origin: onMove.mock.lastCall![0] })} fitKey="one" />)
    expect(map.jumpTo.mock.calls.length + map.easeTo.mock.calls.length).toBe(before + 1)
  })

  it('places the starting point with a transform, and draws none when the offices are spread so wide that distances mean little', () => {
    const map = fakeMap()
    const { rerender } = render(<Overlay map={map} scene={scene()} fitKey="one" />)
    expect(document.querySelector<HTMLElement>('.mx-origin')!.style.transform).toBe('translate(400px, 300px)')
    rerender(<Overlay map={map} scene={scene({ wide: true })} fitKey="one" />)
    expect(document.querySelector('.mx-origin')).toBeNull()
  })

  it('fits at the true zoom, not rounded to a step', () => {
    const map = fakeMap()
    render(<Overlay map={map} scene={scene()} fitKey="one" />)
    expect(map.jumpTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 14.37 }))
  })
})

describe('a resize', () => {
  it('refits the offices after a real change of size, but never undoes a view the person moved to', () => {
    const map = fakeMap()
    render(<Overlay map={map} scene={scene()} fitKey="one" />)
    const fits = () => map.jumpTo.mock.calls.length
    const before = fits()
    map.size.width = 400
    resized()
    expect(fits()).toBe(before + 1)
    act(() => map.fire('movestart', { originalEvent: new Event('pointerdown') }))
    map.size.width = 800
    resized()
    expect(fits()).toBe(before + 1)
  })

  it('leaves the view alone when only the height changes a little, as a phone\'s address bar does', () => {
    expect(minorResize({ width: 375, height: 500 }, { width: 375, height: 560 })).toBe(true)
    expect(minorResize({ width: 375, height: 500 }, { width: 375, height: 300 })).toBe(false)
    expect(minorResize({ width: 375, height: 500 }, { width: 812, height: 500 })).toBe(false)
  })
})
