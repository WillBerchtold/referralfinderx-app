import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { offices } from '../dev/fixtureData'
import Overlay, { type Scene } from './Overlay'
import { candidates } from './directory'

/**
 * The overlay over a stand-in map (jsdom has no WebGL): a flat projection,
 * 100 000 pixels to the degree around (0, 0), on an 800 by 600 map.
 */
function fakeMap() {
  const handlers = new Map<string, ((e?: unknown) => void)[]>()
  const container = document.createElement('div')
  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} })
  Object.defineProperties(container, { clientWidth: { value: 800 }, clientHeight: { value: 600 } })
  const holder = document.createElement('div')
  holder.append(container)
  document.body.append(holder)
  let moving = false
  const map = {
    /** Tests: fire one of the map's events, as maplibre would. */
    fire: (type: string) => { moving = type === 'movestart' ? true : type === 'moveend' ? false : moving; for (const fn of handlers.get(type) ?? []) fn() },
    isMoving: () => moving,
    getContainer: () => container,
    getZoom: () => 14,
    getCenter: () => ({ lat: 0, lng: 0 }),
    project: ([lon, lat]: [number, number]) => ({ x: 400 + lon * 1e5, y: 300 - lat * 1e5 }),
    unproject: ([x, y]: [number, number]) => ({ lng: (x - 400) / 1e5, lat: (300 - y) / 1e5 }),
    on: (type: string, fn: () => void) => { handlers.set(type, [...handlers.get(type) ?? [], fn]) },
    off: vi.fn(),
    resize: vi.fn(),
    easeTo: vi.fn(),
    jumpTo: vi.fn(),
    cameraForBounds: vi.fn(() => ({ center: { lng: 0, lat: 0 }, zoom: 14 })),
    getSource: () => ({ setData: vi.fn() }),
    getLayer: () => undefined,
    setFilter: vi.fn(),
    hasImage: () => false,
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

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
afterEach(() => { cleanup(); document.body.innerHTML = '' })

describe('Overlay', () => {
  it('keeps every marker where it is while one is pointed at, and shows that office\'s card', () => {
    vi.useFakeTimers()
    try {
      const map = fakeMap()
      const onHover = vi.fn()
      const { rerender } = render(<Overlay map={map} scene={scene({ onHover })} fitKey="one" />)
      const drawn = () => [...document.querySelectorAll<HTMLElement>('.pin')].map(p => [p.dataset.pin, p.className.replace(' hot', ''), p.style.left, p.style.top])
      const before = drawn()
      const pin = document.querySelector<HTMLElement>('.pin:not([aria-expanded])')!
      fireEvent.mouseEnter(pin)
      rerender(<Overlay map={map} scene={scene({ onHover, hot: Number(pin.dataset.pin) })} fitKey="one" />)
      expect(drawn()).toEqual(before)
      act(() => { vi.advanceTimersByTime(200) })
      expect(document.querySelector('.mx-peek')).toHaveTextContent('Office 3')
      fireEvent.mouseLeave(pin)
      expect(document.querySelector('.mx-peek')).toBeNull()
      expect(onHover).toHaveBeenLastCalledWith(null)
    } finally { vi.useRealTimers() }
  })

  it('ignores a pin sliding under a still mouse while the map moves; a real point still counts', () => {
    const map = fakeMap()
    const onHover = vi.fn()
    render(<Overlay map={map} scene={scene({ onHover })} fitKey="one" />)
    const pin = document.querySelector<HTMLElement>('.pin:not([aria-expanded])')!
    act(() => { map.fire('movestart') })
    fireEvent.mouseEnter(pin)
    fireEvent.mouseMove(pin, { movementX: 0, movementY: 0 })
    expect(onHover).not.toHaveBeenCalledWith(expect.any(Number))
    // The mouse moves while the map is still moving: still ignored.
    fireEvent.mouseMove(pin, { movementX: 3, movementY: 1 })
    expect(onHover).not.toHaveBeenCalledWith(expect.any(Number))
    // The map stops; the mouse itself moves onto the pin.
    act(() => { map.fire('moveend') })
    fireEvent.mouseMove(pin, { movementX: 2, movementY: 0 })
    expect(onHover).toHaveBeenLastCalledWith(Number(pin.dataset.pin))
  })

  it('returns focus to a shared building\'s marker when Escape closes its list', () => {
    const map = fakeMap()
    render(<Overlay map={map} scene={scene()} fitKey="one" />)
    const marker = document.querySelector<HTMLElement>('.pin[aria-expanded]')!
    fireEvent.click(marker)
    const pop = document.querySelector<HTMLElement>('.mx-pop')!
    expect(pop.querySelectorAll('button')).toHaveLength(3)
    fireEvent.keyDown(pop, { key: 'Escape' })
    expect(document.querySelector('.mx-pop')).toBeNull()
    expect(document.activeElement).toBe(document.querySelector('.pin[aria-expanded]'))
  })

  it('moves the view once to the new ring when the starting point is dropped with a radius on', () => {
    const map = fakeMap()
    const onMove = vi.fn()
    const { rerender } = render(<Overlay map={map} scene={scene({ radius: 1, onMove })} fitKey="one" />)
    const before = map.jumpTo.mock.calls.length + map.easeTo.mock.calls.length
    const home = document.querySelector<HTMLElement>('.home')!
    act(() => { fireEvent.keyDown(home, { key: 'ArrowRight' }) })
    expect(onMove).toHaveBeenLastCalledWith(expect.anything(), false)
    rerender(<Overlay map={map} scene={scene({ radius: 1, onMove, origin: onMove.mock.lastCall![0] })} fitKey="one" />)
    expect(map.jumpTo.mock.calls.length + map.easeTo.mock.calls.length).toBe(before + 1)
  })

  it('draws no starting dot when the offices are spread so wide that distances mean little', () => {
    const map = fakeMap()
    const { rerender } = render(<Overlay map={map} scene={scene()} fitKey="one" />)
    expect(document.querySelector('.home')).not.toBeNull()
    rerender(<Overlay map={map} scene={scene({ wide: true })} fitKey="one" />)
    expect(document.querySelector('.home')).toBeNull()
  })
})
