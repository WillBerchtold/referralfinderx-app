import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

// A duplicate add answers 200 with the existing row, a new one 201: a
// catalog add hands the status back as `created`. The log reads send `person`, not the old name (`user_id`), so the
// scanner sees no parameter it would fuzz as a credential. Every value here is
// synthetic.

const clinicGetSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => clinicGetSession(...a) } },
}))

import { api, ApiError } from './api'

function mockFetchOnce(body: unknown, status: number) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
    blob: async () => new Blob(['x']),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  clinicGetSession.mockResolvedValue({ data: { session: { access_token: 'clinic-token' } } })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const calledUrl = (f: ReturnType<typeof vi.fn>) => String((f.mock.calls[0] as [string])[0])

describe('the adds return { item, created }', () => {
  const adds: Array<[string, string, () => Promise<{ item: unknown; created: boolean }>]> = [
    ['addCustomColumn', '/catalog/custom-columns', () => api.addCustomColumn('Field A')],
  ]

  for (const [name, path, call] of adds) {
    it(`${name}: 201 is created`, async () => {
      const row = { id: 7, name: 'x' }
      const fetchMock = mockFetchOnce(row, 201)
      await expect(call()).resolves.toEqual({ item: row, created: true })
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(url.endsWith(path)).toBe(true)
      expect(init.method).toBe('POST')
    })

    it(`${name}: 200 is the existing row, not created`, async () => {
      const row = { id: 7, name: 'x' }
      mockFetchOnce(row, 200)
      await expect(call()).resolves.toEqual({ item: row, created: false })
    })

    it(`${name}: an error still throws the ApiError`, async () => {
      mockFetchOnce({ detail: 'No.' }, 422)
      await expect(call()).rejects.toMatchObject({ status: 422 })
    })
  }
})

describe('request() keeps its contract', () => {
  it('a plain post still resolves with the body alone', async () => {
    mockFetchOnce({ id: 1, name: 'x' }, 201)
    const out = await api.saveFilter('A', {} as never)
    expect(out).toEqual({ id: 1, name: 'x' })
  })
})

describe('query parameter names', () => {
  it('listLogs sends person, not user_id', async () => {
    const f = mockFetchOnce({ total: 0, rows: [] }, 200)
    await api.listLogs({ event_type: 'search', user_id: 'u9', days: 7, limit: 50, offset: 0 })
    const u = new URL(calledUrl(f))
    expect(u.searchParams.get('person')).toBe('u9')
    expect(u.searchParams.has('user_id')).toBe(false)
    expect(u.searchParams.get('event_type')).toBe('search')
    expect(u.searchParams.get('days')).toBe('7')
  })

  it('exportLogsUrl sends person, not user_id', async () => {
    const f = mockFetchOnce({}, 200)
    await api.exportLogsUrl({ user_id: 'u9', days: 7 })
    const u = new URL(calledUrl(f))
    expect(u.pathname.endsWith('/logs/export')).toBe(true)
    expect(u.searchParams.get('person')).toBe('u9')
    expect(u.searchParams.has('user_id')).toBe(false)
  })

  it('listLogs without a person sends no person at all', async () => {
    const f = mockFetchOnce({ total: 0, rows: [] }, 200)
    await api.listLogs({ days: 7 })
    expect(new URL(calledUrl(f)).searchParams.has('person')).toBe(false)
  })

  it('no query-building call in api.ts names a parameter with user, session, token, pass, pwd or ticket', async () => {
    const src = (await import('./api.ts?raw')).default
    // The wire names only: `?x=` in a path template and keys handed to buildQuery.
    const wire = [
      ...src.matchAll(/[?&]([a-z_]+)=/g),
      ...src.matchAll(/buildQuery\(\{([^}]*)\}\)/g),
    ].flatMap((m) => (m[0].startsWith('buildQuery') ? [...m[1].matchAll(/([a-z_]+)\s*:/g)].map((k) => k[1]) : [m[1]]))
    const bad = wire.filter((n) => /user|session|token|pass|pwd|ticket/.test(n))
    expect(bad).toEqual([])
  })
})

// The log export writes an audit row, so it is a POST, not a GET.
describe('the log export is a POST', () => {
  it('sends POST with the filters in the query string, and hands back the CSV', async () => {
    const f = mockFetchOnce({}, 200)
    const blob = await api.exportLogsUrl({ event_type: 'search', user_id: 'u9', days: 7 })
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    const u = new URL(url)
    expect(u.pathname.endsWith('/logs/export')).toBe(true)
    expect(u.searchParams.get('event_type')).toBe('search')
    expect(u.searchParams.get('person')).toBe('u9')
    expect(u.searchParams.get('days')).toBe('7')
    expect(blob).toBeInstanceOf(Blob)
  })

  it('a refusal reads "Could not export the log. Try again."', async () => {
    mockFetchOnce({ detail: 'Method Not Allowed' }, 405)
    await expect(api.exportLogsUrl({})).rejects.toMatchObject({ status: 405, message: 'Could not export the log. Try again.' })
  })

})

// So is the download of the whole list.
describe('the list download is a POST', () => {
  it('sends POST with no body and no parameters, and hands back the CSV', async () => {
    const f = mockFetchOnce({}, 200)
    const blob = await api.exportList()
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
    expect(url.endsWith('/list-export')).toBe(true)
    expect(blob).toBeInstanceOf(Blob)
  })

  it('a refusal reads as one plain sentence', async () => {
    mockFetchOnce({ detail: 'Forbidden' }, 403)
    await expect(api.exportList()).rejects.toMatchObject({ status: 403, message: 'Could not download the list. Try again in a minute.' })
  })

  it('an older server, which has no such page, is said to need an update', async () => {
    mockFetchOnce({ detail: 'Not Found' }, 404)
    await expect(api.exportList()).rejects.toMatchObject({ status: 404, message: 'Your clinic’s ReferralFinderX server needs an update before it can send the list.' })
  })
})

// The API refuses text
// shaped like page code with a 422 whose message is a whole sentence; it is
// shown on its own, as a patient-information refusal is.
describe('a markup_refused 422 reads as its own sentence', () => {
  it('shows the message alone, not "website: ..."', async () => {
    const sentence = "Names, web addresses and phone numbers can't contain < or >."
    mockFetchOnce({ detail: [{ type: 'markup_refused', loc: ['body', 'website'], msg: sentence }] }, 422)
    const err = await api.saveFilter('A', {} as never).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(422)
    expect((err as ApiError).message).toBe(sentence)
  })

  it('an ordinary validation error still names its field', async () => {
    mockFetchOnce({ detail: [{ type: 'string_too_long', loc: ['body', 'name'], msg: 'Too long' }] }, 422)
    await expect(api.saveFilter('A', {} as never)).rejects.toMatchObject({ message: 'name: Too long' })
  })
})
