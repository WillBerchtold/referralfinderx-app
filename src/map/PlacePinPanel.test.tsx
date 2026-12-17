import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { StyleSpecification } from 'maplibre-gl'
import { STEP_PX, nudged } from './nudge'

/**
 * The map a person places one office on, against a stand-in engine (jsdom has no WebGL):
 *  - plain ground (one paper layer, no tile source) when no street map is set up, the street map when one is;
 *  - opens close in at a street, wider at a town, on the country with no start;
 *  - the map's own keyboard is off: the arrow keys move the pin (Shift five times as far), a first press puts it
 *    down in the middle;
 *  - a click puts the pin there; a drag reports where it was dropped.
 */

type Handler = (e?: unknown) => void
const fake = vi.hoisted(() => {
  const state = { maps: [] as FakeMap[], markers: [] as FakeMarker[] }
  // A flat projection: 100 pixels a degree, north up.
  class FakeMap {
    options: Record<string, unknown>
    handlers = new Map<string, Handler[]>()
    center = { lng: 0, lat: 0 }
    removed = false
    constructor(options: Record<string, unknown>) {
      this.options = options
      const c = options.center as [number, number] | undefined
      if (c) this.center = { lng: c[0], lat: c[1] }
      state.maps.push(this)
    }
    on(type: string, fn: Handler) { this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]); return this }
    fire(type: string, e?: unknown) { for (const fn of this.handlers.get(type) ?? []) fn(e) }
    project([lon, lat]: [number, number]) { return { x: 200 + (lon - this.center.lng) * 100, y: 200 - (lat - this.center.lat) * 100 } }
    unproject([x, y]: [number, number]) { return { lng: this.center.lng + (x - 200) / 100, lat: this.center.lat - (y - 200) / 100 } }
    getCenter() { return this.center }
    getContainer() { return { getBoundingClientRect: () => ({ width: 400, height: 400 }) } }
    panTo = vi.fn()
    remove() { this.removed = true }
  }
  class FakeMarker {
    options: Record<string, unknown>
    at: { lng: number; lat: number } | null = null
    handlers = new Map<string, Handler>()
    el = { isConnected: false }
    constructor(options: Record<string, unknown>) { this.options = options; state.markers.push(this) }
    setLngLat([lng, lat]: [number, number]) { this.at = { lng, lat }; return this }
    getLngLat() { return this.at! }
    addTo() { this.el.isConnected = true; return this }
    getElement() { return this.el }
    on(type: string, fn: Handler) { this.handlers.set(type, fn); return this }
    remove() { this.el.isConnected = false }
  }
  return { state, FakeMap, FakeMarker }
})

vi.mock('./engine', () => ({
  loadMapEngine: () => Promise.resolve({ maplibregl: { Map: fake.FakeMap, Marker: fake.FakeMarker } }),
}))

const { default: PlacePinPanel } = await import('./PlacePinPanel')

afterEach(() => {
  cleanup()
  fake.state.maps.length = 0
  fake.state.markers.length = 0
})

function draw(props: Partial<Parameters<typeof PlacePinPanel>[0]> = {}) {
  const onPin = vi.fn()
  const view = render(
    <PlacePinPanel theme="light" tilesUrl="" start={null} pin={null} onPin={onPin} onFail={vi.fn()} label="Map to place it" {...props} />,
  )
  return { onPin, view, canvas: view.getByRole('application', { name: 'Map to place it' }) }
}

const map = () => fake.state.maps[0]

describe('the place-it-myself map', () => {
  it('draws plain ground when no street map is set up, and the street map when one is', async () => {
    draw()
    await waitFor(() => expect(map()).toBeTruthy())
    const plain = map().options.style as StyleSpecification
    expect(plain.layers.map((l) => l.type)).toEqual(['background'])
    expect(plain.sources).toEqual({})
    cleanup()
    fake.state.maps.length = 0
    draw({ tilesUrl: '/map/sample.pmtiles' })
    await waitFor(() => expect(map()).toBeTruthy())
    expect(Object.keys((map().options.style as StyleSpecification).sources)).toContain('basemap')
  })

  it('opens close in at a street, wider at a town, on the country with no start', async () => {
    draw({ start: { lat: 34.05, lon: -118.25, near: 'street' } })
    await waitFor(() => expect(map()).toBeTruthy())
    expect(map().options).toMatchObject({ center: [-118.25, 34.05], zoom: 16, keyboard: false })
    cleanup(); fake.state.maps.length = 0
    draw({ start: { lat: 43.07, lon: -89.4, near: 'town' } })
    await waitFor(() => expect(map()).toBeTruthy())
    expect(map().options).toMatchObject({ zoom: 12 })
    cleanup(); fake.state.maps.length = 0
    draw()
    await waitFor(() => expect(map()).toBeTruthy())
    expect(map().options.bounds).toBeTruthy()
    expect(map().options.center).toBeUndefined()
  })

  it('moves the pin with the arrow keys, further with Shift; a first press puts it in the middle', async () => {
    const { onPin, canvas, view } = draw({ start: { lat: 43, lon: -89, near: 'town' } })
    await waitFor(() => expect(map()).toBeTruthy())
    fireEvent.keyDown(canvas, { key: 'ArrowUp' })
    expect(onPin).toHaveBeenLastCalledWith({ lat: 43, lon: -89 })
    view.rerender(<PlacePinPanel theme="light" tilesUrl="" start={{ lat: 43, lon: -89, near: 'town' }}
      pin={{ lat: 43, lon: -89 }} onPin={onPin} onFail={vi.fn()} label="Map to place it" />)
    fireEvent.keyDown(canvas, { key: 'ArrowRight' })
    expect(onPin.mock.lastCall![0].lon).toBeCloseTo(-89 + STEP_PX / 100)
    fireEvent.keyDown(canvas, { key: 'ArrowDown', shiftKey: true })
    expect(onPin.mock.lastCall![0].lat).toBeCloseTo(43 - (5 * STEP_PX) / 100)
    // The marker follows the pin the drawer holds.
    expect(fake.state.markers[0].at).toEqual({ lng: -89, lat: 43 })
  })

  it('puts the pin where the map is clicked, and reports where it is dropped', async () => {
    const { onPin } = draw()
    await waitFor(() => expect(map()).toBeTruthy())
    map().fire('click', { lngLat: { lat: 40.1, lng: -75.2 } })
    expect(onPin).toHaveBeenLastCalledWith({ lat: 40.1, lon: -75.2 })
    const marker = fake.state.markers[0]
    expect(marker.options.draggable).toBe(true)
    marker.setLngLat([-75.3, 40.2])
    marker.handlers.get('dragend')!()
    expect(onPin).toHaveBeenLastCalledWith({ lat: 40.2, lon: -75.3 })
  })

  it('a failed tile costs a square; a broken style fails the map', async () => {
    const onFail = vi.fn()
    render(<PlacePinPanel theme="dark" tilesUrl="" start={null} pin={null} onPin={vi.fn()} onFail={onFail} label="m" />)
    await waitFor(() => expect(map()).toBeTruthy())
    map().fire('error', { tile: {} })
    expect(onFail).not.toHaveBeenCalled()
    map().fire('error', { error: new Error('style') })
    expect(onFail).toHaveBeenCalledOnce()
  })
})

describe('nudged', () => {
  it('wraps round the world and stays off the poles', () => {
    const m = new fake.FakeMap({ center: [179.99, 84.99] })
    const east = nudged(m, { lat: 84.99, lon: 179.99 }, 10, -10)
    expect(east.lon).toBeCloseTo(-179.91)
    expect(east.lat).toBe(85)
  })
})
