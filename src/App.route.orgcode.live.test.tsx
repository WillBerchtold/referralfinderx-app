import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Outlet, useParams } from 'react-router-dom'

/**
 * Live companion to App.route.orgcode.test.tsx: the same
 * harness, but `Navigate` is real, so each test proves the redirect lands
 * -- the address bar and the rendered page, not the captured target.
 */

const mockAuth = vi.hoisted(() => ({
  current: {
    session: null as unknown,
    profile: null as unknown,
    loading: false,
    unprovisioned: false,
    passwordRecovery: false,
    aal: null as unknown,
  },
}))

function profileWithOrg() {
  return {
    id: 'u1',
    username: 'sam',
    email: null,
    display_name: 'Sam Steward',
    role: 'steward',
    tutorial_dismissed_at: '2026-01-01T00:00:00Z',
    disabled_at: null,
    mfa_required: false,
    created_at: '2026-01-01T00:00:00Z',
    org: { code: 'ABC', name: 'Example Demo Org 2', purpose: 'demo' },
  }
}

function signIn(profile: unknown) {
  mockAuth.current = {
    session: { user: { id: 'u1' } },
    profile,
    loading: false,
    unprovisioned: false,
    passwordRecovery: false,
    aal: { current: 'aal1', next: 'aal1' },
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

// Login imports the Supabase client -- stubbed so
// the import never throws (Login.test.tsx does the same).
vi.mock('./lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn() } },
}))

vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/TutorialHost', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
vi.mock('./pages/Search', () => ({ default: () => <div>SEARCH_PAGE</div> }))
vi.mock('./pages/ReviewQueue', () => ({ default: () => <div>REQUESTS_PAGE</div> }))
// Reads its own param, so this proves the branch's explicit match hands
// down params exactly as a plain route would. Named so the hook rule
// sees a component, not an anonymous function.
vi.mock('./pages/OfficeDetail', () => {
  function OfficeDetailProbe() {
    const { id } = useParams()
    return <div>OFFICE_PAGE:{id}</div>
  }
  return { default: OfficeDetailProbe }
})

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  vi.resetModules()
  mockAuth.current = { ...mockAuth.current, session: null, profile: null }
  window.history.pushState({}, '', '/')
})

async function renderAppAt(path: string) {
  window.history.pushState({}, '', path)
  const { default: App } = await import('./App')
  return render(<App />)
}

describe('prefix redirects land', () => {
  it('/requests lands on /ABC/requests', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/requests')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/requests')
  })

  it('/WRONG/requests lands on /ABC/requests', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/WRONG/requests')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/requests')
  })

  it('/abc/requests lands on /ABC/requests', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/abc/requests')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/requests')
  })

  it('/ lands on /ABC/', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/')
    expect(await screen.findByText('SEARCH_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/')
  })

  it('the query and the fragment travel with the redirect', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/requests?ask=1#frag')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/requests')
    expect(window.location.search).toBe('?ask=1')
    expect(window.location.hash).toBe('#frag')
  })

  it('/ABC/offices/12 renders with its param', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/ABC/offices/12')
    expect(await screen.findByText('OFFICE_PAGE:12')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/offices/12')
  })

  it('an unknown rest under the own code is the 404', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/ABC/nope-nothing')
    expect(await screen.findByText("We can't find that page.")).toBeInTheDocument()
    expect(window.location.pathname).toBe('/ABC/nope-nothing')
  })

  it('without an org, /requests resolves in place', async () => {
    const profile = profileWithOrg()
    delete (profile as { org?: unknown }).org
    signIn(profile)
    await renderAppAt('/requests')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/requests')
  })
})
