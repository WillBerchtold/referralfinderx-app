import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))

import { api, NO_MAP, isNoMap } from './api'
import type { OfficeFilters } from './types'

/**
 * `api.listOfficePoints(filters, {signal, bbox})` reads `GET /offices/points`
 * with the list's own query, so the pins can never come from a different
 * search than the list. The body is `[{id, lat, lon}]`; `X-Total-Count` is
 * the list's own total for the same filters (offices without a point
 * included) and `X-Unplaced-Count` how many of those have no point. A 404 is
 * the route's answer while the organization's map switch is off: a typed
 * value, never an error.
 */

const API_URL = import.meta.env.VITE_API_URL as string

function mockFetch(body: unknown, headers: Record<string, string> = {}, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: new Headers(headers),
    json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const urlOf = (fetchMock: ReturnType<typeof vi.fn>, call = 0) => (fetchMock.mock.calls[call] as [string])[0]
const queryOf = (url: string) => url.slice(url.indexOf('?'))

afterEach(() => {
  vi.unstubAllGlobals()
})

const FILTERS: OfficeFilters = {
  name: 'heart',
  search_field: 'provider_name',
  specialty: 'Cardiology',
  insurances: ['Northfield Health Plan', 'Medicare'],
  locations: ['town:5507953000'],
  age_from_months: 0,
  age_under_months: 216,
  spanish: true,
  new_patients: true,
  show_unknown: true,
}

describe('api.listOfficePoints', () => {
  it('GETs /offices/points with the same query string listOffices sends for the same filters', async () => {
    const listFetch = mockFetch([], { 'X-Total-Count': '0' })
    await api.listOffices(FILTERS)
    const pointsFetch = mockFetch([], { 'X-Total-Count': '0', 'X-Unplaced-Count': '0' })
    await api.listOfficePoints(FILTERS)
    const listUrl = urlOf(listFetch)
    const pointsUrl = urlOf(pointsFetch)
    expect(listUrl.startsWith(`${API_URL}/offices?`)).toBe(true)
    expect(pointsUrl.startsWith(`${API_URL}/offices/points?`)).toBe(true)
    expect(queryOf(pointsUrl)).toBe(queryOf(listUrl))
  })

  it('adds a box as bbox=west,south,east,north after the filters, or alone', async () => {
    const withFilters = mockFetch([], { 'X-Total-Count': '0', 'X-Unplaced-Count': '0' })
    await api.listOfficePoints({ specialty: 'Cardiology' }, { bbox: [-88.1, 42.9, -87.8, 43.2] })
    expect(urlOf(withFilters)).toBe(`${API_URL}/offices/points?specialty=Cardiology&bbox=-88.1,42.9,-87.8,43.2`)
    const alone = mockFetch([], { 'X-Total-Count': '0', 'X-Unplaced-Count': '0' })
    await api.listOfficePoints({}, { bbox: [-88.1, 42.9, -87.8, 43.2] })
    expect(urlOf(alone)).toBe(`${API_URL}/offices/points?bbox=-88.1,42.9,-87.8,43.2`)
  })

  it('reads the pins from the body and both counts from the headers', async () => {
    const pins = [{ id: 37, lat: 43.04, lon: -87.91 }, { id: 38, lat: 43.05, lon: -87.92 }]
    mockFetch(pins, { 'X-Total-Count': '31', 'X-Unplaced-Count': '4' })
    const answer = await api.listOfficePoints({ specialty: 'Cardiology' })
    expect(answer).toEqual({ points: pins, total: 31, unplaced: 4 })
    expect(isNoMap(answer)).toBe(false)
  })

  it('falls back to the body when the headers are missing (an older API, or a header not exposed)', async () => {
    mockFetch([{ id: 1, lat: 43.04, lon: -87.91 }])
    const answer = await api.listOfficePoints({ specialty: 'Cardiology' })
    expect(answer).toEqual({ points: [{ id: 1, lat: 43.04, lon: -87.91 }], total: 1, unplaced: 0 })
  })

  it('answers a 404 (the map switch is off for the organization) with the typed no-map value, not an error', async () => {
    mockFetch({ detail: 'Not Found' }, {}, 404)
    const answer = await api.listOfficePoints({ specialty: 'Cardiology' })
    expect(answer).toBe(NO_MAP)
    expect(isNoMap(answer)).toBe(true)
  })

  it('still raises on any other failure', async () => {
    mockFetch({ detail: 'boom' }, {}, 500)
    await expect(api.listOfficePoints({ specialty: 'Cardiology' })).rejects.toMatchObject({ status: 500 })
  })

  it('passes the caller’s signal, so a search moved on from is canceled', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '0', 'X-Unplaced-Count': '0' })
    const controller = new AbortController()
    await api.listOfficePoints({ specialty: 'Cardiology' }, { signal: controller.signal })
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBe(controller.signal)
  })
})
