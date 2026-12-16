import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A 401 with a session-limit code from any clinic call keeps the reason for the
// sign-in screen, raises the session-expired event, and carries the plain sentence on the error. And
// api.signOutHere() tells the API this sign-in is over (POST /me/sign-out).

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

function answer(status: number, detail?: unknown) {
  ;(fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify({ detail }), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

describe('a session past its limit', () => {
  it.each(['session_idle', 'session_max_age'] as const)('401 %s keeps the reason and raises the event', async (code) => {
    answer(401, { code })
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
    expect((err as ApiError).message).toBe(SIGNED_OUT_SENTENCES[code])
    expect(expired).toHaveBeenCalledTimes(1)
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES[code])
  })
})

describe('api.signOutHere', () => {
  it('posts /me/sign-out with this sign-in’s token', async () => {
    answer(204)
    await api.signOutHere()
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://api.test/me/sign-out')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer clinic-token')
  })
})

describe('api.signOutEverywhere', () => {
  it('posts /me/sign-out-everywhere with this sign-in’s token', async () => {
    answer(204)
    await api.signOutEverywhere()
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://api.test/me/sign-out-everywhere')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer clinic-token')
  })

  it('a refusal is an error, so the app never reports a sign-out that did not happen', async () => {
    answer(503, 'We could not sign you out everywhere.')
    await expect(api.signOutEverywhere()).rejects.toBeInstanceOf(ApiError)
  })
})
