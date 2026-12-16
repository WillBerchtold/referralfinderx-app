import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A 401 {code: signed_in_elsewhere} from any clinic call keeps the reason for
// the sign-in screen, still raises the session-expired event, and carries a plain sentence on the error.

const clinicGetSession = vi.fn()
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => clinicGetSession(...a) } },
}))

import { api, ApiError, SESSION_EXPIRED_EVENT } from './api'
import { SIGNED_OUT_SENTENCES, peekSignedOutReason } from '../auth/signedOutReason'

beforeEach(() => {
  clinicGetSession.mockResolvedValue({ data: { session: { access_token: 'clinic-token' } } })
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  window.sessionStorage.clear()
})

function answer(status: number, detail: unknown) {
  ;(fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    new Response(JSON.stringify({ detail }), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

describe('a session signed out elsewhere', () => {
  it('keeps the reason and raises the session-expired event', async () => {
    answer(401, { code: 'signed_in_elsewhere', device: 'computer' })
    const expired = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, expired)
    let err: unknown
    try {
      await api.me()
    } catch (e) {
      err = e
    }
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
    expect((err as ApiError).message).toBe(SIGNED_OUT_SENTENCES.computer)
    expect(expired).toHaveBeenCalledTimes(1)
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES.computer)
  })

  it('an ordinary 401 keeps no reason', async () => {
    answer(401, 'Invalid or expired token')
    await expect(api.me()).rejects.toBeInstanceOf(ApiError)
    expect(peekSignedOutReason()).toBeNull()
  })
})
