import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))

import { api, directoryApiLoaders } from './api'

/**
 * The six `directory*` methods on `api`, against the API's six directory
 * GETs, and the catalog response types. Named the way `dev/directoryFixture.ts`
 * names its stand-ins, so `/ui-shell`'s `Object.assign(api, fixtureApi,
 * directoryFixtureApi)` swaps each one onto the same key.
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

const urlOf = (fetchMock: ReturnType<typeof vi.fn>) => (fetchMock.mock.calls[0] as [string])[0]

afterEach(() => {
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
})

describe('api.directorySearch', () => {
  it('GETs /directory/search with the office query, and reads both totals from the headers', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '7', 'X-Total-Site-Count': '19' })
    const page = await api.directorySearch({ specialty: 'Allergy', locations: ['Harbor Town'], limit: 100, offset: 0 })
    expect(urlOf(fetchMock)).toBe(`${API_URL}/directory/search?specialty=Allergy&locations=Harbor+Town&limit=100&offset=0`)
    expect(page).toEqual({ rows: [], total: 7, siteTotal: 19 })
  })

  it('drops the sort and direction keys the route does not take', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '0', 'X-Total-Site-Count': '0' })
    await api.directorySearch({ specialty: 'Allergy', sort: 'provider_name', direction: 'asc' })
    expect(urlOf(fetchMock)).toBe(`${API_URL}/directory/search?specialty=Allergy`)
  })

  it('falls back to the page itself when the headers are missing', async () => {
    const entry = { kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], office: null }
    mockFetch([entry])
    const page = await api.directorySearch({ specialty: 'Allergy' })
    expect(page.total).toBe(1)
    expect(page.siteTotal).toBe(1)
  })
})

describe('api.directoryLayerMatches', () => {
  it('GETs /directory/layer-matches at the route ceiling of 50, and reads X-Total-Count', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '4' })
    const page = await api.directoryLayerMatches({ specialty: 'Allergy', offset: 200, limit: 100 })
    // Offset and limit belong to the office page, never to the layer block:
    // the block always reads page 1 of its own list.
    expect(urlOf(fetchMock)).toBe(`${API_URL}/directory/layer-matches?specialty=Allergy&limit=50`)
    expect(page).toEqual({ rows: [], total: 4 })
  })
})

describe('the four record reads', () => {
  it.each([
    ['getDirectoryGroup', '/directory/groups/12'],
    ['getDirectoryPlace', '/directory/places/12'],
    ['getDirectoryPerson', '/directory/people/12'],
    ['getDirectoryOffice', '/directory/offices/12'],
  ] as const)('%s(12) GETs %s', async (method, path) => {
    const fetchMock = mockFetch({ id: 12 })
    await api[method](12)
    expect(urlOf(fetchMock)).toBe(`${API_URL}${path}`)
  })

  it.each([0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses id %s without a request (ids that are not whole numbers)',
    async (bad) => {
      const fetchMock = mockFetch({})
      await expect(api.getDirectoryPerson(bad)).rejects.toThrow()
      await expect(api.getDirectoryGroup(bad)).rejects.toThrow()
      await expect(api.getDirectoryPlace(bad)).rejects.toThrow()
      await expect(api.getDirectoryOffice(bad)).rejects.toThrow()
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it('directoryApiLoaders calls through to whatever api holds at call time (the fixture swaps it)', async () => {
    const original = api.getDirectoryGroup
    const stand = vi.fn(() => Promise.resolve({ id: 5 } as never))
    api.getDirectoryGroup = stand
    try {
      await directoryApiLoaders.loadGroup(5)
      expect(stand).toHaveBeenCalledWith(5)
    } finally {
      api.getDirectoryGroup = original
    }
  })
})

describe('the specialty catalog response types', () => {
  it('specialtyAffected hands back same_named as the server sent it', async () => {
    const body = {
      count: 2,
      offices: [],
      same_named: { tags: [], subspecialty: null, listed_names: ['PT'], scoped: [] },
    }
    mockFetch(body)
    const result = await api.specialtyAffected('Physical Therapy')
    expect(result.same_named?.listed_names).toEqual(['PT'])
  })
})
