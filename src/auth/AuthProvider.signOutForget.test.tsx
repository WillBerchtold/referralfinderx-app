import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent, act } from '@testing-library/react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authAccess'
import { SettingsProvider } from '../lib/SettingsProvider'
import IdleTimeout from '../components/IdleTimeout'

// On a shared front-desk computer the next person to sign in must not see the
// last person's recent searches (typed names / NPIs). Every way of signing out -- the button, the idle timeout, and a
// sign-out in another tab -- now forgets them. Display preferences stay.

const supa = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => Promise<void>),
}))
const SESSION = {
  access_token: 'tok', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 3600,
}
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: SESSION }, error: null })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => Promise<void>) => {
        supa.listener = cb
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
      signOut: vi.fn(async () => {
        await supa.listener?.('SIGNED_OUT', null)
        return { error: null }
      }),
      refreshSession: vi.fn(async () => ({ data: { session: null }, error: { message: 'gone' } })),
      mfa: { getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } })) },
    },
  },
}))

const ME = {
  id: 'u1', username: 'a', email: null, display_name: 'A', role: 'steward',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: false, ui_prefs: null, created_at: '2026-01-01T00:00:00Z',
}

const KEY = 'referralfinderx.settings'
const COMBO = {
  name: 'Dr Jane Smith', searchField: 'name', specialty: ['Cardiology'], subspecialties: [], insurances: ['Ashcombe Health'],
  locations: ['Springfield'], ageBand: null, spanish: false, newPatients: false, showUnknown: false, includeClosed: false,
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.localStorage.setItem(KEY, JSON.stringify({ appearance: 'light', idleTimeoutMinutes: 15, recentFilterCombos: [COMBO] }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ME })))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  supa.listener = null
})

function Probe() {
  const { loading, session, signOut } = useAuth()
  if (loading) return <p>loading</p>
  return session ? <button onClick={() => void signOut()}>Sign out</button> : <p>signed out</p>
}

const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? '{}')

function expectForgotten() {
  const s = stored()
  expect(s.recentFilterCombos).toEqual([])
  expect(JSON.stringify(s)).not.toContain('Jane Smith')
  // Display preferences are this computer's, not the person's: kept.
  expect(s.appearance).toBe('light')
}

function renderApp(withIdle = false) {
  render(
    <SettingsProvider>
      <AuthProvider>
        <Probe />
        {withIdle && <IdleTimeout />}
      </AuthProvider>
    </SettingsProvider>,
  )
}

describe('signing out forgets recent searches', () => {
  it('the Sign out button', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    await screen.findByText('signed out')
    await waitFor(expectForgotten, { timeout: 1500 })
  })

  it('a sign-out in another tab (the SDK reports SIGNED_OUT)', async () => {
    renderApp()
    await screen.findByRole('button', { name: 'Sign out' })
    expect(stored().recentFilterCombos).toHaveLength(1)
    await act(async () => {
      await supa.listener?.('SIGNED_OUT', null)
    })
    await waitFor(expectForgotten, { timeout: 1500 })
  })

  it('the idle timeout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderApp(true)
    await screen.findByRole('button', { name: 'Sign out' })
    // The async form lets the sign-out's promises settle between timers, so the result does not race the machine's load.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60_000 + 2_000)
    })
    await screen.findByText('signed out', {}, { timeout: 5000 })
    await waitFor(expectForgotten, { timeout: 5000 })
  })
})
