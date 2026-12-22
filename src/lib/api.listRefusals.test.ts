import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

// A save naming a subspecialty that is not on the list, or an insurer hidden for the
// clinic, answers 400 with { code, field }. The app turns each into one plain sentence.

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

const refuse = (code: string) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false, status: 400, statusText: '', headers: new Headers(),
    json: async () => ({ detail: { code, field: 'x' } }),
  }))

describe('list refusals read as plain sentences', () => {
  it('unknown_subspecialty', async () => {
    refuse('unknown_subspecialty')
    const err = await api.updateOffice(5, { specialty: 'Sample' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('unknown_subspecialty')
    expect((err as ApiError).message).toBe('That subspecialty is not on the list. Pick one from the list, or ask for it to be added.')
  })
  it('hidden_plan', async () => {
    refuse('hidden_plan')
    const err = await api.updateOffice(5, { specialty: 'Sample' }).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('hidden_plan')
    expect((err as ApiError).message).toBe('That insurer is hidden for your clinic. Show it again in Advanced settings to answer it.')
  })
})
