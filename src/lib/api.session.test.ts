import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))

import { api, ApiError, MFA_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from './api'

function mockFetchOnce(body: unknown, status: number) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Listen for `event` for the duration of one call, then stop. */
function heardDuring(event: string, run: () => Promise<unknown>) {
  const heard = vi.fn()
  window.addEventListener(event, heard)
  return run()
    .catch(() => undefined)
    .then(() => {
      window.removeEventListener(event, heard)
      return heard
    })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

/*
 * The defect this covers: a 401 was thrown and nothing else, so a tab whose
 * session had expired kept polling -- /notifications once a minute, every one
 * refused -- and the person was never returned to the sign-in screen. Two
 * sessions were looping in production when it was found, generating enough
 * refusals to trip the server's probe alarm and report themselves as an attack.
 */
describe('a refused session announces itself', () => {
  it('dispatches the session-expired event on a 401', async () => {
    mockFetchOnce({ detail: 'Not authenticated' }, 401)

    const heard = await heardDuring(SESSION_EXPIRED_EVENT, () => api.me())

    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('still throws, so the caller is not left believing the call worked', async () => {
    mockFetchOnce({ detail: 'Not authenticated' }, 401)

    await expect(api.me()).rejects.toBeInstanceOf(ApiError)
  })

  it('carries the status on the error it throws', async () => {
    mockFetchOnce({ detail: 'Not authenticated' }, 401)

    await expect(api.me()).rejects.toMatchObject({ status: 401 })
  })

  it('says nothing on a successful call', async () => {
    mockFetchOnce({ id: 'u1' }, 200)

    const heard = await heardDuring(SESSION_EXPIRED_EVENT, () => api.me())

    expect(heard).not.toHaveBeenCalled()
  })

  it('says nothing on a 403, which is a permission answer rather than a dead session', async () => {
    mockFetchOnce({ detail: 'Forbidden' }, 403)

    const heard = await heardDuring(SESSION_EXPIRED_EVENT, () => api.me())

    expect(heard).not.toHaveBeenCalled()
  })

  it('says nothing on a 500, so a bad hour on the server does not sign everyone out', async () => {
    mockFetchOnce({ detail: 'Internal Server Error' }, 500)

    const heard = await heardDuring(SESSION_EXPIRED_EVENT, () => api.me())

    expect(heard).not.toHaveBeenCalled()
  })

  it('leaves the MFA path alone: mfa_required is still its own event', async () => {
    mockFetchOnce({ detail: 'mfa_required' }, 403)

    const mfa = vi.fn()
    const expired = vi.fn()
    window.addEventListener(MFA_REQUIRED_EVENT, mfa)
    window.addEventListener(SESSION_EXPIRED_EVENT, expired)
    await api.me().catch(() => undefined)
    window.removeEventListener(MFA_REQUIRED_EVENT, mfa)
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired)

    expect(mfa).toHaveBeenCalledTimes(1)
    expect(expired).not.toHaveBeenCalled()
  })
})
