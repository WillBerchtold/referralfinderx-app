import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

// ZAP rule 10104 (User Agent Fuzzer). The API answers a duplicate add
// exactly as it answered the first add -- 201 and the stored row -- because
// the scanner compares each replay's status with the first answer's. "New"
// versus "already in your list" travels in the
// `X-Add-Result` response header: `created` or `existing`. The app still
// reads a 200 as "already there", so it works against the older API too.
// Every value here is synthetic.

const clinicGetSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => clinicGetSession(...a) } },
}))

import { api } from './api'

function mockFetchOnce(body: unknown, status: number, headers: Record<string, string> = {}) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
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

describe('the adds read X-Add-Result', () => {
  const adds: Array<[string, () => Promise<{ item: unknown; created: boolean }>]> = [
    ['addCustomColumn', () => api.addCustomColumn('Field A')],
  ]

  for (const [name, call] of adds) {
    it(`${name}: 201 + existing is the stored row, not created`, async () => {
      const row = { id: 7, name: 'x' }
      mockFetchOnce(row, 201, { 'X-Add-Result': 'existing' })
      await expect(call()).resolves.toEqual({ item: row, created: false })
    })

    it(`${name}: 201 + created is created`, async () => {
      const row = { id: 8, name: 'y' }
      mockFetchOnce(row, 201, { 'X-Add-Result': 'created' })
      await expect(call()).resolves.toEqual({ item: row, created: true })
    })

    it(`${name}: the older API's 200 is still the stored row`, async () => {
      const row = { id: 9, name: 'z' }
      mockFetchOnce(row, 200)
      await expect(call()).resolves.toEqual({ item: row, created: false })
    })
  }
})
