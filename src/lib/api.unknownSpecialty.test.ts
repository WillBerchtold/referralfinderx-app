import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

// A save naming a specialty that is not on the
// standard list answers 400 with { code: 'unknown_specialty', field } and
// never echoes the typed name. The app turns it into one plain sentence.

const clinicGetSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => clinicGetSession(...a) } },
}))

import { api, ApiError } from './api'

beforeEach(() => {
  clinicGetSession.mockResolvedValue({ data: { session: { access_token: 'clinic-token' } } })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('an unknown specialty refused on save', () => {
  it.each(['specialty', 'specialties'])('reads as a plain sentence (field %s), with the code kept', async (field) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: '',
      headers: new Headers(),
      json: async () => ({ detail: { code: 'unknown_specialty', field } }),
    }))
    const err = await api.updateOffice(5, { specialty: 'Sample' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(400)
    expect((err as ApiError).code).toBe('unknown_specialty')
    expect((err as ApiError).message).toBe('That specialty is not on the list. Pick one from the list, or ask for it to be added.')
  })
})
