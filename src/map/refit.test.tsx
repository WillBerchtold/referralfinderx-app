import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import type { OfficeFilters, OfficePoint } from '../lib/types'

/**
 * The view follows each search. The pins hook, the stage and the real panel,
 * together, over a stand-in maplibre (jsdom has no WebGL):
 *  - a second search re-fits the view to its own pins, not to the pins of the search before it;
 *  - a new order of the list (sort, direction) is the same set of pins: no new request and no re-fit.
 */

type Handler = (e?: unknown) => void
const ml = vi.hoisted(() => {
  const state = { maps: [] as FakeMap[] }
  class FakeMap {
    options: Record<string, unknown>
    handlers = new Map<string, Handler[]>()
    sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>()
    fitBounds = vi.fn()
    addControl = vi.fn()
    setStyle = vi.fn()
    remove = vi.fn()
    constructor(options: Record<string, unknown>) {
      this.options = options
      state.maps.push(this)
    }
    on(type: string, fn: Handler) { this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]); return this }
    fire(type: string, e?: unknown) { for (const fn of this.handlers.get(type) ?? []) fn(e) }
    getSource(id: string) {
      if (!this.sources.has(id)) this.sources.set(id, { setData: vi.fn() })
      return this.sources.get(id)
    }
  }
  class AttributionControl { constructor() {} }
  return { state, FakeMap, AttributionControl }
})

vi.mock('maplibre-gl', () => ({
  Map: ml.FakeMap,
  AttributionControl: ml.AttributionControl,
  setWorkerUrl: () => {},
  addProtocol: () => {},
}))
vi.mock('pmtiles', () => ({ Protocol: class { tile = vi.fn() } }))
vi.mock('./webgl', () => ({ webglSupported: () => true }))

const { api } = vi.hoisted(() => ({ api: { listOfficePoints: vi.fn(), officeHome: vi.fn(async () => null) } }))
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api')
  return { ...actual, api }
})

import MapStage from './MapStage'
import { useMapPins } from './useMapPins'
import { resetMapEngineForTests } from './engine'

function Page({ filters }: { filters: OfficeFilters }) {
  const pins = useMapPins(filters)
  return <MapStage pins={pins} theme="light"><div /></MapStage>
}

const FIRST_PINS: OfficePoint[] = [{ id: 1, lat: 43.04, lon: -87.91 }, { id: 2, lat: 43.08, lon: -87.88 }]
const SECOND_PINS: OfficePoint[] = [{ id: 7, lat: 39.96, lon: -83.00 }, { id: 8, lat: 39.99, lon: -82.97 }]
const FIRST: OfficeFilters = { specialty: 'Cardiology', sort: 'provider_name', direction: 'asc', limit: 100, offset: 0 }
const SECOND: OfficeFilters = { ...FIRST, locations: ['town:3904918000'] }

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

const lastMap = () => ml.state.maps[ml.state.maps.length - 1]
const fits = () => lastMap().fitBounds.mock.calls.map((c) => c[0] as [[number, number], [number, number]])

beforeEach(() => {
  resetMapEngineForTests()
  ml.state.maps = []
  vi.stubEnv('VITE_MAP_TILES_URL', 'https://tiles.example/sample.pmtiles')
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe('the view follows each search', () => {
  it('a second search fits the view to its own pins, not to the pins of the search before', async () => {
    const second = deferred<unknown>()
    api.listOfficePoints
      .mockResolvedValueOnce({ points: FIRST_PINS, total: 2, unplaced: 0 })
      .mockReturnValueOnce(second.promise)
    const { rerender } = render(<Page filters={FIRST} />)
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    act(() => lastMap().fire('load'))

    rerender(<Page filters={SECOND} />)
    await waitFor(() => expect(api.listOfficePoints).toHaveBeenCalledTimes(2))
    await act(async () => { second.resolve({ points: SECOND_PINS, total: 2, unplaced: 0 }) })

    await waitFor(() => expect(fits().length).toBeGreaterThan(0))
    expect(fits().at(-1)).toEqual([[-83.00, 39.96], [-82.97, 39.99]])
    // Never fitted to the old pins on the way.
    expect(fits().some((b) => b[0][0] === -87.91)).toBe(false)
  })

  it('a new order of the list sends no pins request and leaves the view where the person put it', async () => {
    api.listOfficePoints.mockResolvedValue({ points: FIRST_PINS, total: 2, unplaced: 0 })
    const { rerender } = render(<Page filters={FIRST} />)
    await waitFor(() => expect(ml.state.maps).toHaveLength(1))
    act(() => lastMap().fire('load'))
    await new Promise((r) => setTimeout(r, 20))
    const before = fits().length
    rerender(<Page filters={{ ...FIRST, sort: 'location', direction: 'desc' }} />)
    await new Promise((r) => setTimeout(r, 30))
    expect(api.listOfficePoints).toHaveBeenCalledTimes(1)
    expect(fits().length).toBe(before)
  })
})
