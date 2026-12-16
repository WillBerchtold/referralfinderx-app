import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

// The training reads as the client sends them -- the paths the API
// serves.

const clinicGetSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => clinicGetSession(...a) } },
}))

import { api } from './api'

function mockFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300, status, headers: new Headers(), json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const call = (fetchMock: ReturnType<typeof vi.fn>, i = 0) => {
  const [url, init] = fetchMock.mock.calls[i] as [string, RequestInit]
  return { url, init, headers: (init?.headers ?? {}) as Record<string, string> }
}

beforeEach(() => {
  clinicGetSession.mockResolvedValue({ data: { session: { access_token: 'clinic-token' } } })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('training reads', () => {
  it('reads the tours', async () => {
    const f = mockFetch({ self_reported: true, people: [] })
    await api.trainingTours()
    expect(call(f).url).toMatch(/\/training\/tours$/)
  })
})
