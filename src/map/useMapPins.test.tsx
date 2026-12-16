import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { OfficeFilters } from '../lib/types'

/**
 * The pins come from the list's own filter state. A filter change sends
 * the pins request with the list's query (its paging aside: the map takes the whole filtered set, the
 * route's own ceiling, not the page), and the older request is aborted. Moving to another page of the list
 * sends nothing.
 */

const { api } = vi.hoisted(() => ({ api: { listOfficePoints: vi.fn() } }))
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api')
  return { ...actual, api }
})

import { useMapPins, pinsFilters } from './useMapPins'
import { NO_MAP } from '../lib/api'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

const LIST: OfficeFilters = {
  specialty: 'Cardiology', insurances: ['Medicare'], show_unknown: true, new_patients: true,
  sort: 'provider_name', direction: 'asc', limit: 100, offset: 200,
}

describe('pinsFilters', () => {
  it('is the list’s filters less the page (limit, offset) and the order (sort, direction), nothing else changed', () => {
    const { limit: _l, offset: _o, sort: _s, direction: _d, ...rest } = LIST
    void _l; void _o; void _s; void _d
    expect(pinsFilters(LIST)).toEqual(rest)
  })
})

describe('useMapPins', () => {
  it('sends nothing while the map is off (no filters given)', () => {
    const { result } = renderHook(() => useMapPins(null))
    expect(api.listOfficePoints).not.toHaveBeenCalled()
    expect(result.current.status).toBe('idle')
    expect(result.current.points).toEqual([])
  })

  it('asks for the pins with the list’s filters less the page, and hands back pins and both counts', async () => {
    api.listOfficePoints.mockResolvedValue({ points: [{ id: 1, lat: 43.0, lon: -87.9 }], total: 3, unplaced: 2 })
    const { result } = renderHook(() => useMapPins(LIST))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(api.listOfficePoints).toHaveBeenCalledTimes(1)
    const [sent, opts] = api.listOfficePoints.mock.calls[0] as [OfficeFilters, { signal: AbortSignal }]
    expect(sent).toEqual(pinsFilters(LIST))
    expect(opts.signal).toBeInstanceOf(AbortSignal)
    expect(result.current).toMatchObject({ points: [{ id: 1, lat: 43.0, lon: -87.9 }], total: 3, unplaced: 2 })
  })

  it('aborts the older request when the filters change, and never shows its late answer', async () => {
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    api.listOfficePoints.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { result, rerender } = renderHook(({ f }) => useMapPins(f), { initialProps: { f: LIST } })
    const firstSignal = (api.listOfficePoints.mock.calls[0] as [OfficeFilters, { signal: AbortSignal }])[1].signal
    rerender({ f: { ...LIST, specialty: 'Neurology' } })
    expect(firstSignal.aborted).toBe(true)
    expect(api.listOfficePoints).toHaveBeenCalledTimes(2)
    await act(async () => { second.resolve({ points: [{ id: 9, lat: 43.1, lon: -88.0 }], total: 1, unplaced: 0 }) })
    await act(async () => { first.resolve({ points: [{ id: 1, lat: 43.0, lon: -87.9 }], total: 1, unplaced: 0 }) })
    expect(result.current.points).toEqual([{ id: 9, lat: 43.1, lon: -88.0 }])
  })

  it('sends nothing more when only the list’s page or order changes', async () => {
    api.listOfficePoints.mockResolvedValue({ points: [], total: 0, unplaced: 0 })
    const { result, rerender } = renderHook(({ f }) => useMapPins(f), { initialProps: { f: LIST } })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const key = result.current.key
    rerender({ f: { ...LIST, offset: 300 } })
    rerender({ f: { ...LIST, limit: 25, offset: 0 } })
    // The order: the points route ignores it, so a new sort or direction is the same set of pins.
    rerender({ f: { ...LIST, sort: 'location', direction: 'desc' } })
    rerender({ f: { ...LIST, sort: 'specialty', direction: 'asc', offset: 0 } })
    expect(api.listOfficePoints).toHaveBeenCalledTimes(1)
    expect(result.current.key).toBe(key)
    expect(result.current.status).toBe('ready')
  })

  it('keeps the key of the pins on screen while a new search is out, and takes the new key with its pins', async () => {
    const second = deferred<unknown>()
    api.listOfficePoints
      .mockResolvedValueOnce({ points: [{ id: 1, lat: 43.0, lon: -87.9 }], total: 1, unplaced: 0 })
      .mockReturnValueOnce(second.promise)
    const { result, rerender } = renderHook(({ f }) => useMapPins(f), { initialProps: { f: LIST } })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const firstKey = result.current.key
    rerender({ f: { ...LIST, specialty: 'Neurology' } })
    await waitFor(() => expect(result.current.status).toBe('loading'))
    // The old pins are still the ones drawn, so the key must still be theirs: a new key with old pins would
    // let the map fit the old pins and count the new search as fitted.
    expect(result.current.key).toBe(firstKey)
    expect(result.current.points).toEqual([{ id: 1, lat: 43.0, lon: -87.9 }])
    await act(async () => { second.resolve({ points: [{ id: 9, lat: 40.0, lon: -83.0 }], total: 1, unplaced: 0 }) })
    expect(result.current.status).toBe('ready')
    expect(result.current.key).not.toBe(firstKey)
    expect(result.current.points).toEqual([{ id: 9, lat: 40.0, lon: -83.0 }])
  })

  it('after the route says the organization has no map (404), asks no more for later searches', async () => {
    api.listOfficePoints.mockResolvedValue(NO_MAP)
    const { result, rerender } = renderHook(({ f }) => useMapPins(f), { initialProps: { f: LIST } })
    await waitFor(() => expect(result.current.status).toBe('nomap'))
    rerender({ f: { ...LIST, specialty: 'Neurology' } })
    rerender({ f: { ...LIST, spanish: true } })
    await new Promise((r) => setTimeout(r, 30))
    expect(api.listOfficePoints).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('nomap')
  })

  it('reads the no-map answer as its own state, not an error', async () => {
    api.listOfficePoints.mockResolvedValue(NO_MAP)
    const { result } = renderHook(() => useMapPins(LIST))
    await waitFor(() => expect(result.current.status).toBe('nomap'))
    expect(result.current.points).toEqual([])
  })

  it('keeps a failed read quiet: no pins, status error, and no second try on its own', async () => {
    api.listOfficePoints.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useMapPins(LIST))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.points).toEqual([])
    await new Promise((r) => setTimeout(r, 30))
    expect(api.listOfficePoints).toHaveBeenCalledTimes(1)
  })
})
