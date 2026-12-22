import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { OfficeFilters, OfficePointsPage } from '../lib/types'
import { resetPlacesForTests, setZipsForTests } from './placeIndex'
import { centerOf, usePlaceCenter } from './usePlaceCenter'

/** Where a picked place's distance starts: asked of the points route the map already reads, or of the place index. */

const { listOfficePoints } = vi.hoisted(() => ({ listOfficePoints: vi.fn<(f: OfficeFilters) => Promise<OfficePointsPage>>() }))
vi.mock('../lib/api', () => ({ api: { listOfficePoints }, isNoMap: (a: object) => 'noMap' in a }))

const points = [
  { id: 1, lat: 43, lon: -88, townCenter: { lat: 43.04, lon: -87.92 } },
  { id: 2, lat: 43.2, lon: -87.8, townCenter: { lat: 43.04, lon: -87.92 } },
]

beforeEach(() => { listOfficePoints.mockResolvedValue({ points, total: 2, unplaced: 0 }) })
afterEach(() => { cleanup(); vi.clearAllMocks(); resetPlacesForTests() })

it('takes a town\'s recorded center, and the middle of the offices for a place that has none', () => {
  expect(centerOf('town:5507953000', points)).toEqual({ point: { lat: 43.04, lon: -87.92 }, middle: false })
  // A county's offices carry the center of their own towns, which is not the county's.
  const county = centerOf('county:55079', points)!
  expect(county.middle).toBe(true)
  expect(county.point.lat).toBeCloseTo(43.1)
  expect(county.point.lon).toBeCloseTo(-87.9)
  expect(centerOf('town:5507953000', [])).toBeNull()
})

it('asks for that place\'s offices alone, once, and says so while it waits', async () => {
  const { result, rerender } = renderHook(({ id }) => usePlaceCenter(id), { initialProps: { id: 'town:5507953000' } })
  expect(result.current).toBeUndefined()
  await waitFor(() => expect(result.current).toMatchObject({ point: { lat: 43.04 } }))
  rerender({ id: '' })
  expect(result.current).toBeNull()
  rerender({ id: 'town:5507953000' })
  expect(result.current).toMatchObject({ point: { lat: 43.04 } })
  expect(listOfficePoints.mock.calls.map(c => c[0])).toEqual([{ locations: ['town:5507953000'], include_closed: true }])
})

it('reads a ZIP area from the place index, never from the server', () => {
  setZipsForTests('5', { '53202': [-87.9, 43.05] })
  const { result } = renderHook(() => usePlaceCenter('zip:53202'))
  expect(result.current).toEqual({ point: { lat: 43.05, lon: -87.9 }, middle: false })
  expect(listOfficePoints).not.toHaveBeenCalled()
})

it('says nothing is known when the read fails', async () => {
  listOfficePoints.mockRejectedValue(new Error('down'))
  const { result } = renderHook(() => usePlaceCenter('town:5507953000'))
  await waitFor(() => expect(result.current).toBeNull())
})
