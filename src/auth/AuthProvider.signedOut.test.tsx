import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, act } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'
import { SESSION_EXPIRED_EVENT } from '../lib/api'
import { noteSignedOutReason, peekSignedOutReason } from './signedOutReason'

// An ended session signs this browser out at once, with
// no renewal (a renewal keeps the same, ended session); a new sign-in in the tab forgets any reason Login never showed.

const supa = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => Promise<void>),
  refreshSession: vi.fn(async () => ({ data: { session: null }, error: null })),
  signOut: vi.fn(async () => ({ error: null })),
}))
const SESSION = { access_token: 'tok', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 3600 }
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => Promise<void>) => {
        supa.listener = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
      refreshSession: (...a: unknown[]) => supa.refreshSession(...(a as [])),
      signOut: (...a: unknown[]) => supa.signOut(...(a as [])),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

const ME = {
  id: 'u1', username: 'a', email: null, display_name: 'A', role: 'steward',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: false, ui_prefs: null, created_at: '2026-01-01T00:00:00Z',
}

beforeEach(() => {
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ME })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  supa.listener = null
})

function Probe() {
  const { loading } = useAuth()
  return <p>{loading ? 'loading' : 'ready'}</p>
}

describe('a session signed out elsewhere', () => {
  it('is signed out locally at once, with no renewal', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('ready')
    noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: 'computer' })
    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    })
    await waitFor(() => expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' }))
    expect(supa.refreshSession).not.toHaveBeenCalled()
    expect(peekSignedOutReason()).not.toBeNull() // kept for Login
  })

  it('a new sign-in forgets a reason Login never showed', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('ready')
    noteSignedOutReason(401, { code: 'signed_in_elsewhere', device: 'phone' })
    await act(async () => {
      await supa.listener?.('SIGNED_IN', SESSION)
    })
    expect(peekSignedOutReason()).toBeNull()
  })
})
