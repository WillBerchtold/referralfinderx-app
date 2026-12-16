import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))

import { api } from './api'

/**
 * The API calls for similar offices with an optional street, the search-tags
 * list and vocabulary suggestions, and `tags` traveling on the
 * office/directory queries as repeated `type:name` values.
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

describe('api.similarOffices', () => {
  it('sends only the name when no street is given', async () => {
    const fetchMock = mockFetch([])
    await api.similarOffices('Brindlecove Urology')
    expect(urlOf(fetchMock)).toBe(`${API_URL}/offices/similar?name=Brindlecove+Urology`)
  })

  it('sends address_line alongside the name when the street is non-blank', async () => {
    const fetchMock = mockFetch([])
    await api.similarOffices('Brindlecove Urology', '15 Wyndmere Drive, Suite 3')
    expect(urlOf(fetchMock)).toBe(
      `${API_URL}/offices/similar?name=Brindlecove+Urology&address_line=15+Wyndmere+Drive%2C+Suite+3`,
    )
  })

  it('leaves address_line out for a blank street', async () => {
    const fetchMock = mockFetch([])
    await api.similarOffices('Brindlecove Urology', '   ')
    expect(urlOf(fetchMock)).toBe(`${API_URL}/offices/similar?name=Brindlecove+Urology`)
  })
})

describe('api.listSearchTags', () => {
  it('GETs /subspecialties?scope=search', async () => {
    const fetchMock = mockFetch([])
    await api.listSearchTags()
    expect(urlOf(fetchMock)).toBe(`${API_URL}/subspecialties?scope=search`)
  })
})

describe('api.suggestVocabulary', () => {
  it('GETs /vocabulary/suggest with kind, q and a limit of 8 by default', async () => {
    const fetchMock = mockFetch([])
    await api.suggestVocabulary('specialty', 'obg')
    expect(urlOf(fetchMock)).toBe(`${API_URL}/vocabulary/suggest?kind=specialty&q=obg&limit=8`)
  })

  it('passes an explicit limit through', async () => {
    const fetchMock = mockFetch([])
    await api.suggestVocabulary('tag', 'aller', 5)
    expect(urlOf(fetchMock)).toBe(`${API_URL}/vocabulary/suggest?kind=tag&q=aller&limit=5`)
  })

  it('unwraps the live {kind, q, matches} envelope into the match array', async () => {
    const liveMatch = {
      key: 'specialty:gastroenterology',
      canonical: 'Gastroenterology',
      kind: 'specialty',
      rule: 'canonical',
      matched: 'GI',
      stands_for: [],
      note: '',
      look_alikes: [],
      exact: true,
    }
    mockFetch({ kind: 'specialty', q: 'gi', matches: [liveMatch] })
    await expect(api.suggestVocabulary('specialty', 'gi')).resolves.toEqual([liveMatch])
  })
})

describe('tags on the office queries', () => {
  it('sends tags as repeated type:name values on /offices', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '0' })
    await api.listOffices({ tags: ['any:Allergy', 'procedure:Allergy Immunotherapy'] })
    expect(urlOf(fetchMock)).toBe(
      `${API_URL}/offices?tags=any%3AAllergy&tags=procedure%3AAllergy+Immunotherapy`,
    )
  })

  it('sends tags as repeated type:name values on /directory/search', async () => {
    const fetchMock = mockFetch([], { 'X-Total-Count': '0', 'X-Total-Site-Count': '0' })
    await api.directorySearch({ tags: ['test:Echocardiography'] })
    expect(urlOf(fetchMock)).toBe(`${API_URL}/directory/search?tags=test%3AEchocardiography`)
  })
})
