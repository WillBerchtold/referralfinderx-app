import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Outlet } from 'react-router-dom'

/**
 * The app lives under `/<code>/…` after sign-in.
 *
 * Same harness as App.route.test.tsx: every provider and page is a
 * stand-in except the pieces the redirect itself depends on (react-router's
 * real matching, RequireRole's real hasRole check, the real NotFound and
 * BootScreen). `Navigate` is captured instead of followed, so each test
 * asserts the redirect target, the interstitial, and what never renders --
 * the companion live file follows the redirects for real.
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
    // A demo organization's name: the redirect and the unknown-code
    // screen render the code only, so it must never reach the document.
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

function signOut() {
  mockAuth.current = {
    session: null,
    profile: null,
    loading: false,
    unprovisioned: false,
    passwordRecovery: false,
    aal: null,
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
vi.mock('./components/TutorialHost', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
vi.mock('./pages/Search', () => ({ default: () => <div>SEARCH_PAGE</div> }))
vi.mock('./pages/ReviewQueue', () => ({ default: () => <div>REQUESTS_PAGE</div> }))
vi.mock('./pages/OfficeDetail', () => ({ default: () => <div>OFFICE_PAGE</div> }))

// Signed-out renders Login, which imports the
// Supabase client -- stubbed so the import never throws (Login.test.tsx
// does the same; nothing here submits the form).
vi.mock('./lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn() } },
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    Navigate: ({ to }: { to: unknown }) => <div data-testid="navigate" data-to={String(to)} />,
  }
})

// Same warm-import as App.route.test.tsx: the first dynamic import of App
// pays the whole page graph's transform cost.
beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetModules()
  signOut()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

async function renderAppAt(path: string) {
  window.history.pushState({}, '', path)
  const { default: App } = await import('./App')
  return render(<App />)
}

function navigatedTo() {
  return screen.getByTestId('navigate').getAttribute('data-to')
}

describe('signed-out root', () => {
  it('is the Sign in page', async () => {
    signOut()
    await renderAppAt('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByTestId('navigate')).toBeNull()
  })

  it('a signed-out deep link meets the Sign in page too', async () => {
    signOut()
    await renderAppAt('/requests')
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('old links move onto the account’s code', () => {
  it('/requests keeps its path under /ABC', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/requests')
    expect(navigatedTo()).toBe('/ABC/requests')
    // The interstitial renders the code only, never org.name.
    expect(screen.getByText('ABC')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('Example Demo Org 2')
  })

  it('/ keeps its root under /ABC', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/')
    expect(navigatedTo()).toBe('/ABC/')
  })

  it('/offices/12 keeps its path under /ABC', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/offices/12')
    expect(navigatedTo()).toBe('/ABC/offices/12')
  })

  it('makes no request on the way', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }))
    vi.stubGlobal('fetch', fetch)
    signIn(profileWithOrg())
    await renderAppAt('/requests')
    expect(navigatedTo()).toBe('/ABC/requests')
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('wrong codes redirect to the account’s code', () => {
  it('/WRONG/requests drops the wrong code and keeps the rest', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/WRONG/requests')
    expect(navigatedTo()).toBe('/ABC/requests')
    expect(screen.getByText('ABC')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('Example Demo Org 2')
  })

  it('/ABC and /abc are different', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/abc/requests')
    // Lowercase is not the code: redirected, exactly like a wrong one.
    expect(navigatedTo()).toBe('/ABC/requests')
    cleanup()
    window.history.pushState({}, '', '/ABC/requests')
    const { default: App } = await import('./App')
    render(<App />)
    // Exact case renders the page itself, with no redirect.
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(screen.queryByTestId('navigate')).toBeNull()
  })

  it('a fixture named "Example Demo Org 2" renders no part of that name', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/WRONG')
    expect(navigatedTo()).toBe('/ABC/')
    expect(document.body.textContent).not.toContain('Example Demo Org')
  })
})

describe('reserved words are not codes', () => {
  it('a reserved first segment keeps its path like any old link', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/requests/xyz')
    expect(navigatedTo()).toBe('/ABC/requests/xyz')
  })

  it('bare ui is an old path, never a code: kept, not dropped', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/ui')
    // A wrong code would be dropped (`/ABC/`); a route name is kept.
    expect(navigatedTo()).toBe('/ABC/ui')
  })

  it('under the own code, a reserved word with path behind it is a 404', async () => {
    signIn(profileWithOrg())
    await renderAppAt('/ABC/requests/xyz')
    expect(await screen.findByText("We can't find that page.")).toBeInTheDocument()
    expect(screen.queryByTestId('navigate')).toBeNull()
  })

  it('without an org, reserved words 404 as they did before the branch existed', async () => {
    signIn({ ...profileWithOrg(), org: null })
    await renderAppAt('/ui/extra')
    expect(await screen.findByText("We can't find that page.")).toBeInTheDocument()
    cleanup()
    signIn({ ...profileWithOrg(), org: null })
    window.history.pushState({}, '', '/requests/xyz')
    const { default: App } = await import('./App')
    render(<App />)
    expect(await screen.findByText("We can't find that page.")).toBeInTheDocument()
  })

  it('isReservedCode: the contract list, case-insensitively, plus the dev ui paths', async () => {
    const { isReservedCode } = await import('./auth/OrgCode')
    for (const word of [
      'assets', 'login', 'setup', 'help', 'docs',
      'offices', 'directory', 'requests', 'settings', 'tickets', 'catalog',
      'history', 'master', 'master-dashboard', 'ui',
    ]) {
      expect(isReservedCode(word)).toBe(true)
      expect(isReservedCode(word.toUpperCase())).toBe(true)
    }
    for (const path of ['ui-check', 'ui-shell', 'ui-signin', 'ui-boot']) {
      expect(isReservedCode(path)).toBe(true)
    }
    for (const code of ['ABC', 'abc', 'ABC9', 'WRONG', '', 'ui-unknown', 'owner', 'analytics']) {
      expect(isReservedCode(code)).toBe(false)
    }
  })

  it('every top-level production route is a reserved word', async () => {
    const { isReservedCode } = await import('./auth/OrgCode')
    const source = readFileSync(resolve(__dirname, 'App.tsx'), 'utf8')
    const paths = [...source.matchAll(/path="([^"]+)"/g)].map((m) => m[1])
    expect(paths.length).toBeGreaterThan(10)
    for (const path of paths) {
      const first = path.split('/')[1] ?? ''
      // The root, the catch-all, and the code branch itself are not names.
      if (first === '' || first === '*' || first === ':orgCode') continue
      expect(`${path} (${first})`).toSatisfy(() => isReservedCode(first))
    }
  })
})

describe('/me without an org still renders', () => {
  it('/requests resolves in place', async () => {
    const profile = profileWithOrg()
    delete (profile as { org?: unknown }).org
    signIn(profile)
    await renderAppAt('/requests')
    expect(await screen.findByText('REQUESTS_PAGE')).toBeInTheDocument()
    expect(screen.queryByTestId('navigate')).toBeNull()
  })

  it('/ resolves in place', async () => {
    const profile = profileWithOrg()
    delete (profile as { org?: unknown }).org
    signIn(profile)
    await renderAppAt('/')
    expect(await screen.findByText('SEARCH_PAGE')).toBeInTheDocument()
    expect(screen.queryByTestId('navigate')).toBeNull()
  })
})
