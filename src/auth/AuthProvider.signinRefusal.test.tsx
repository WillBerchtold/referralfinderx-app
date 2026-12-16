import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'

/**
 * After an organization is closed (or while its sign-in is held), `/me` answers 403 with the
 * server's own sentence. The provider keeps that sentence for Gate, so the
 * person reads it instead of "no account has been set up for you yet". Any
 * other 403 (no `users` row) keeps the usual words. Fictional names only.
 */

const SESSION = {
  access_token: 'tok', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 3600,
}

const signOut = vi.fn(async (_opts?: unknown) => ({ error: null }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: (opts?: unknown) => signOut(opts),
      refreshSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

let meAnswer: { status: number; body: unknown } = { status: 200, body: {} }

beforeEach(() => {
  meAnswer = { status: 200, body: {} }
  signOut.mockClear()
  window.sessionStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).endsWith('/me')) {
        return {
          ok: meAnswer.status < 400,
          status: meAnswer.status,
          statusText: '',
          headers: new Headers(),
          json: async () => meAnswer.body,
        }
      }
      return { ok: true, status: 200, statusText: '', headers: new Headers(), json: async () => ({}) }
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const CLOSED = 'ReferralFinderX is closed for your organisation. Ask the person who invited you if you think this is wrong.'
const NOT_OPEN = 'ReferralFinderX is not open yet for your organisation.'

function Probe() {
  const { loading, unprovisioned, signinRefusal } = useAuth()
  if (loading) return <p>loading</p>
  return (
    <div>
      <p>unprovisioned:{String(unprovisioned)}</p>
      <p>refusal:{signinRefusal ?? 'none'}</p>
    </div>
  )
}

describe('the sign-in refusal sentence', () => {
  it.each([CLOSED, NOT_OPEN])('a 403 with the server\'s sentence keeps it: %s', async (sentence) => {
    meAnswer = { status: 403, body: { detail: sentence } }
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('unprovisioned:true')).toBeInTheDocument()
    expect(screen.getByText(`refusal:${sentence}`)).toBeInTheDocument()
  })

  it('any other 403 is no account here, with no sentence kept', async () => {
    meAnswer = { status: 403, body: { detail: 'Not provisioned' } }
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('unprovisioned:true')).toBeInTheDocument()
    expect(screen.getByText('refusal:none')).toBeInTheDocument()
  })

  it('a profile clears it', async () => {
    meAnswer = { status: 200, body: { id: 'u1', email: 'dana.reyes@example.org', role: 'master', org_id: 'org-1' } }
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('unprovisioned:false')).toBeInTheDocument()
    expect(screen.getByText('refusal:none')).toBeInTheDocument()
  })
})
