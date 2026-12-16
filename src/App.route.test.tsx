import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Outlet } from 'react-router-dom'
import type { CurrentUser } from './lib/types'

/**
 * Proves App.tsx's own role gate on a route. A full, unmocked <App/> needs a
 * real Supabase session, a live backend for every page it can route to, and
 * the AppShell chrome -- none of it relevant to whether one <Route> lets a
 * level in. So every provider and page component this render tree would
 * otherwise touch is replaced with a minimal stand-in, and only
 * react-router's matching and RequireRole's real hasRole check are left real.
 */
const profile: CurrentUser = {
  id: 'u1',
  username: 'sam',
  email: null,
  display_name: 'Sam Steward',
  role: 'steward',
  tutorial_dismissed_at: '2026-01-01T00:00:00Z',
  disabled_at: null,
  mfa_required: false,
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    // hasRole and ROLE_RANK stay real -- RequireRole's own logic is part of
    // what this test proves. Only the session/profile source is stubbed.
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({
      session: { user: { id: 'u1' } },
      loading: false,
      unprovisioned: false,
      profile,
      signOut: () => Promise.resolve(),
      passwordRecovery: false,
      aal: { current: 'aal1' },
    }),
  }
})

// Each needs its own api/auth wiring to render at all; none of it bears on
// which route matches, so each becomes a passthrough.
vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/TutorialHost', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))

// AppShell is the chrome (nav, top rail, phone bar) around every routed
// page; the route content itself renders through its <Outlet/>.
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))

// A marker for the page whose role gate the describe
// at the bottom proves (the Master dashboard).
vi.mock('./pages/master/MasterDashboard', () => ({ default: () => <div>MASTER_DASHBOARD_PAGE</div> }))

// The first dynamic `import('./App')` transforms the whole page graph, which
// can outlast vitest's default 5,000 ms timeout. It is paid once here, with
// its own longer timeout, so each test's own import is fast.
beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  window.history.pushState({}, '', '/')
})

async function renderAppAt(path: string) {
  window.history.pushState({}, '', path)
  const { default: App } = await import('./App')
  return render(<App />)
}

/**
 * App.tsx's own gate on the Master dashboard (its Tour panel), which is Master only.
 * `/ui-shell` mirrors it (ShellFixture.roleGates.test.tsx); this proves the
 * real route.
 */
describe('App, role gate on /master-dashboard', () => {
  const signedInAs = profile.role
  afterEach(() => {
    profile.role = signedInAs
  })

  const cases: Array<[string, string, CurrentUser['role'][], CurrentUser['role'][], string]> = [
    ['/master-dashboard', 'MASTER_DASHBOARD_PAGE', ['owner'], ['lite', 'staff', 'steward'], 'Master'],
  ]

  for (const [path, marker, open, refused, needs] of cases) {
    for (const role of open) {
      it(`${path} opens for ${role}`, async () => {
        profile.role = role
        await renderAppAt(path)
        expect(await screen.findByText(marker)).toBeInTheDocument()
      })
    }
    for (const role of refused) {
      it(`${path} refuses ${role}`, async () => {
        profile.role = role
        await renderAppAt(path)
        expect(await screen.findByText(`This page needs ${needs} access`)).toBeInTheDocument()
        expect(screen.queryByText(marker)).not.toBeInTheDocument()
      })
    }
  }
})
