import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Outlet } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'

// The Master's first in-app sign-in. An invited Master once set a password, met "Set up two-step sign-in", typed
// the authenticator code, and landed back on the clinic sign-in page, "Sign in to ReferralFinderX / Clinic code",
// instead of on their directory with the tour open. Expected: after the code, the Master lands on their directory
// and the tour opens.
//
// The real App, Gate, AuthProvider, MfaGate and MfaEnrollForm run; only the Supabase client, GET /me, the pages and
// the tour are stood in (App.firstBoot.test.tsx and MfaGate.test.tsx are the patterns). The fake client behaves as
// the SDK does at the code: verifying the code makes the session aal2, saves a new token and tells every
// onAuthStateChange subscriber (`MFA_CHALLENGE_VERIFIED`).
//
// WHAT THIS MODELS, AND WHAT IT DOES NOT: the plain sequence, as a guard that must keep passing. The cause of the
// wrong landing was not reproduced here. Stale-token refusals after the code are covered by
// src/App.signin.realsdk.test.tsx, which runs the real supabase-js client and the real api.ts through the same
// sequence, also after a reload, and keeps the refusal-hardening check. Fictional names only.

const fake = vi.hoisted(() => {
  type Listener = (event: string, session: unknown) => unknown
  const s = {
    session: null as unknown,
    aal: { current: 'aal1', next: 'aal1' },
    listeners: new Set<Listener>(),
    signedOut: 0,
    refreshes: 0,
  }
  const make = (token: string) => ({
    access_token: token, refresh_token: 'refresh-1', expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u-master', user_metadata: {} },
  })
  const emit = async (event: string, session: unknown) => {
    await Promise.all([...s.listeners].map((cb) => cb(event, session)))
  }
  return { s, make, emit }
})
const me = vi.hoisted(() => vi.fn())

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: fake.s.session }, error: null }),
      refreshSession: async () => {
        fake.s.refreshes += 1
        fake.s.session = fake.make(`token-renewed-${fake.s.refreshes}`)
        return { data: { session: fake.s.session }, error: null }
      },
      onAuthStateChange: (cb: (event: string, session: unknown) => unknown) => {
        fake.s.listeners.add(cb)
        return { data: { subscription: { unsubscribe: () => { fake.s.listeners.delete(cb) } } } }
      },
      signOut: vi.fn(async () => {
        fake.s.signedOut += 1
        fake.s.session = null
        await fake.emit('SIGNED_OUT', null)
        return { error: null }
      }),
      updateUser: vi.fn(async () => ({ error: null })),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: fake.s.aal.current, nextLevel: fake.s.aal.next }, error: null }),
        listFactors: async () => ({ data: { all: [], totp: [] }, error: null }),
        enroll: async () => ({
          data: { id: 'factor-1', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } },
          error: null,
        }),
        unenroll: async () => ({ error: null }),
        challengeAndVerify: async () => {
          fake.s.aal = { current: 'aal2', next: 'aal2' }
          fake.s.session = fake.make('token-after-code')
          await fake.emit('MFA_CHALLENGE_VERIFIED', fake.s.session)
          return { data: {}, error: null }
        },
      },
    },
  },
}))
vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>()
  return { ...actual, api: { ...actual.api, me: (...a: unknown[]) => me(...a) } }
})
vi.mock('./lib/NotificationsProvider', () => ({ NotificationsProvider: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/ReleaseNotice', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
// the tour opens for an account that has not dismissed it (TutorialHost gates on the profile the same way)
vi.mock('./components/TutorialHost', () => {
  function TutorialHostStandIn({ children }: { children: React.ReactNode }) {
    const { profile } = useAuth()
    return (
      <>
        {profile && profile.tutorial_dismissed_at === null ? <div data-testid="tour-open">TOUR_OPEN</div> : null}
        {children}
      </>
    )
  }
  return { default: TutorialHostStandIn }
})
vi.mock('./pages/Search', () => {
  function SearchStandIn() {
    return <div>DIRECTORY_PAGE</div>
  }
  return { default: SearchStandIn }
})

const MASTER = {
  id: 'u-master', username: 'dana.reyes', email: 'dana.reyes@example.org', display_name: 'Dana Reyes', role: 'owner',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: true, ui_prefs: null,
  created_at: '2026-10-17T13:00:00Z', org: null,
}

beforeEach(() => {
  fake.s.session = fake.make('token-before-code')
  fake.s.aal = { current: 'aal1', next: 'aal1' }
  fake.s.listeners.clear()
  fake.s.signedOut = 0
  fake.s.refreshes = 0
  me.mockReset()
  me.mockResolvedValue({ ...MASTER })
  window.history.pushState({}, '', '/')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function renderApp() {
  const { default: App } = await import('./App')
  return render(<App />)
}

/** The invited Master, password set, meets the enrollment screen and types the code from their phone. */
async function typeTheCode() {
  await screen.findByRole('heading', { level: 1, name: 'Set up two-step sign-in' })
  await screen.findByAltText('Setup code for your authenticator app')
  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } })
}

describe('the Master\'s first sign-in lands on their directory after the code', () => {
  it('after the authenticator code the Master sees their directory and the tour opens, not the sign-in page', async () => {
    await renderApp()
    await typeTheCode()
    expect(await screen.findByText('DIRECTORY_PAGE')).toBeInTheDocument()
    expect(await screen.findByTestId('tour-open')).toBeInTheDocument()
    expect(screen.queryByLabelText('Clinic code')).toBeNull()
    expect(screen.queryByRole('heading', { name: /Sign in to ReferralFinderX/ })).toBeNull()
    expect(fake.s.signedOut).toBe(0)
  })
})
