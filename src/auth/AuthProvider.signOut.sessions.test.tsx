import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, act, fireEvent } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'
import { SESSION_EXPIRED_EVENT } from '../lib/api'
import { SIGNED_OUT_SENTENCES, noteSignedOutReason, peekSignedOutReason } from './signedOutReason'

// Sign out ends the sign-in on the server. The app tells the API first
// (POST /me/sign-out), then signs out of Supabase with scope 'local': this device's session only (concurrent sessions:
// the computer and the phone are separate sign-ins, and the phone stays signed in). A failed or hung call to the API never
// stops the sign-out here. The idle sign-out uses this same signOut. A 401 with a session-limit reason signs
// out at once, with no renewal, and keeps the reason for Login.

const order: string[] = []
const supa = vi.hoisted(() => ({
  refreshSession: vi.fn(async () => ({ data: { session: null }, error: null })),
  signOut: vi.fn(async (_o?: unknown) => ({ error: null })),
}))
const SESSION = { access_token: 'tok', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 3600 }
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      refreshSession: (...a: unknown[]) => supa.refreshSession(...(a as [])),
      signOut: (o?: unknown) => {
        order.push('supabase')
        return supa.signOut(o)
      },
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

const ME = {
  id: 'u1', username: 'a', email: null, display_name: 'A', role: 'steward',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: false, ui_prefs: null, created_at: '2026-01-01T00:00:00Z',
}
const ok = (body: unknown) => ({ ok: true, status: 200, headers: new Headers(), json: async () => body })

/** fetch: /me answers the profile; /me/sign-out answers `signOutAnswer` (or throws it). */
let signOutAnswer: () => Promise<unknown>
beforeEach(() => {
  order.length = 0
  window.sessionStorage.clear()
  signOutAnswer = async () => ({ ok: true, status: 204, headers: new Headers(), json: async () => null })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/me/sign-out')) {
      order.push('api')
      return signOutAnswer()
    }
    return ok(ME)
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
})

function Probe() {
  const { loading, signOut } = useAuth()
  return (
    <>
      <p>{loading ? 'loading' : 'ready'}</p>
      <button onClick={() => void signOut().then(() => order.push('done'))}>Sign out</button>
    </>
  )
}

const signOutCalls = () =>
  (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([u]) => String(u).endsWith('/me/sign-out'))

async function clickSignOut() {
  render(<AuthProvider><Probe /></AuthProvider>)
  await screen.findByText('ready')
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
}

describe('Sign out', () => {
  // Local, not global: global revokes every session of the person, so an idle
  // sign-out on the computer would also end the phone. The server ends only the caller's session_id, and so does this.
  it('tells the API first, then signs out of Supabase for this session only (local scope)', async () => {
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'))
    expect(signOutCalls()).toHaveLength(1)
    const [, init] = signOutCalls()[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(order.filter((s) => s !== 'done')).toEqual(['api', 'supabase'])
  })

  it('still signs out here when the API cannot be reached', async () => {
    signOutAnswer = async () => { throw new TypeError('Failed to fetch') }
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'))
    expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('still signs out here when the API answers an error', async () => {
    signOutAnswer = async () => ({ ok: false, status: 500, statusText: '', headers: new Headers(), json: async () => ({ detail: 'boom' }) })
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'))
    expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('never signs the person out of their other device (no global or others scope)', async () => {
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'))
    for (const call of supa.signOut.mock.calls) {
      const scope = (call[0] as { scope?: string } | undefined)?.scope
      expect(scope).toBe('local')
    }
    expect(supa.signOut).toHaveBeenCalled()
  })

  it('still finishes when Supabase itself throws', async () => {
    supa.signOut.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'))
  })

  it('does not wait for ever on an API that never answers', async () => {
    signOutAnswer = () => new Promise(() => {})
    await clickSignOut()
    await waitFor(() => expect(order).toContain('done'), { timeout: 8000 })
    expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' })
  }, 10_000)
})

describe('a 401 with a session-limit reason', () => {
  it.each(['session_idle', 'session_max_age'] as const)('%s signs out here at once, with no renewal', async (code) => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('ready')
    noteSignedOutReason(401, { code })
    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    })
    await waitFor(() => expect(supa.signOut).toHaveBeenCalled())
    expect(supa.refreshSession).not.toHaveBeenCalled()
    expect(peekSignedOutReason()).toBe(SIGNED_OUT_SENTENCES[code]) // kept for Login
  })
})
