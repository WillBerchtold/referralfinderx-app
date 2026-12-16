import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Outlet } from 'react-router-dom'

/**
 * A clinic user whose organization was closed (or whose sign-in is still
 * held) reads the
 * server's own sentence, not "no account has been set up for you yet", with
 * the same way to sign out. Every provider and page is a stand-in; Gate is
 * real.
 */

const mockAuth = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}))

function state(overrides: Record<string, unknown>) {
  mockAuth.current = {
    session: null,
    profile: null,
    loading: false,
    unprovisioned: false,
    passwordRecovery: false,
    aal: null,
    ...overrides,
  }
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({ ...mockAuth.current, signOut: () => Promise.resolve() }),
  }
})
vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/TutorialHost', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
vi.mock('./pages/Search', () => ({ default: () => <div>SEARCH_PAGE</div> }))
vi.mock('./lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn() } },
}))

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  vi.resetModules()
  window.history.pushState({}, '', '/')
})

const CLOSED = 'ReferralFinderX is closed for your organisation. Ask the person who invited you if you think this is wrong.'
const NO_ACCOUNT = /no account has been set up for you yet/

async function renderApp() {
  const { default: App } = await import('./App')
  return render(<App />)
}

describe('Gate: a signed-in person with no way in', () => {
  it('a closed organisation reads the server\'s sentence, with Sign out', async () => {
    state({ session: { user: { id: 'u1' } }, unprovisioned: true, signinRefusal: CLOSED })
    await renderApp()
    expect(screen.getByRole('alert')).toHaveTextContent(CLOSED)
    expect(document.body.textContent).not.toMatch(NO_ACCOUNT)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('no account at all keeps today\'s words', async () => {
    state({ session: { user: { id: 'u1' } }, unprovisioned: true, signinRefusal: null })
    await renderApp()
    expect(screen.getByRole('alert').textContent).toMatch(NO_ACCOUNT)
  })
})
