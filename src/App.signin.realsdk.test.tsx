import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Outlet } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'

// A guard beside App.signin.firstSignIn.test.tsx: the Master's first sign-in from the setup link
// (`/#setup_token=…&type=recovery`, as the API makes it for a new account) with the REAL
// supabase-js client and the REAL api.ts. Only `fetch` is stood in: the Supabase side answers as Supabase Auth does
// (the link exchange, /user, TOTP enroll, challenge, verify -> an aal2 session on the same session, refresh), and the
// API side the way the API does with MFA enforced (an aal1 token reaches /me only; every other route
// is 403 mfa_required, never 401). This path lands on the directory with the tour open, directly and after a reload,
// and no request after the code carries the token from before it. Fictional names only.

const log = vi.hoisted(() => ({ lines: [] as string[] }))
/** The directory's stand-in raises this many refused-request events the moment it draws (0 = none). */
const refused = vi.hoisted(() => ({ n: 0 }))
const world = vi.hoisted(() => {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  let n = 0
  const st = {
    aal: 'aal1', amr: [{ method: 'otp', timestamp: 1 }] as { method: string; timestamp: number }[],
    factors: [] as { id: string; status: string; factor_type: string; friendly_name: string; created_at: string; updated_at: string }[],
    refresh: new Set<string>(), meta: { must_change_password: false } as Record<string, unknown>,
    tokens: new Map<string, string>(),
  }
  const user = () => ({
    id: 'u-master', aud: 'authenticated', role: 'authenticated', email: 'dana.reyes@example.org',
    app_metadata: { provider: 'email' }, user_metadata: st.meta, created_at: '2026-10-17T12:00:00Z',
    factors: st.factors,
  })
  const session = () => {
    n += 1
    const now = Math.floor(Date.now() / 1000)
    const access = `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64({ sub: 'u-master', aal: st.aal, amr: st.amr, exp: now + 10800, iat: now, session_id: 's1', role: 'authenticated', aud: 'authenticated' })}.sig${n}`
    st.tokens.set(access, st.aal)
    const r = `r${n}`
    st.refresh.add(r)
    return { access_token: access, token_type: 'bearer', expires_in: 10800, expires_at: now + 10800, refresh_token: r, user: user() }
  }
  return { st, session, user }
})

const MASTER = {
  id: 'u-master', username: 'dana.reyes', email: 'dana.reyes@example.org', display_name: 'Dana Reyes', role: 'owner',
  tutorial_dismissed_at: null, disabled_at: null, mfa_required: true, ui_prefs: null,
  created_at: '2026-10-17T13:00:00Z', org: { id: 'org-b', name: 'Brindlecove Clinic', code: 'brindlecove' },
}

function json(status: number, body: unknown) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const method = (init.method ?? 'GET').toUpperCase()
  const auth = new Headers(init.headers).get('Authorization') ?? ''
  const token = auth.replace(/^Bearer /, '')
  const body = init.body ? JSON.parse(String(init.body)) : {}
  log.lines.push(`${method} ${url.host}${url.pathname}${url.search} aal=${world.st.tokens.get(token) ?? (token ? '?' : '-')}`)
  const { st } = world
  if (url.host === 'supabase.test') {
    const p = url.pathname
    if (p === '/auth/v1/verify' && method === 'POST') return json(200, world.session())
    if (p === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      if (!st.refresh.delete(body.refresh_token)) return json(400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      return json(200, world.session())
    }
    if (p === '/auth/v1/logout') return json(204, null)
    if (p === '/auth/v1/user' && method === 'GET') return json(200, world.user())
    if (p === '/auth/v1/user' && method === 'PUT') { st.meta = { ...st.meta, ...(body.data ?? {}) }; return json(200, world.user()) }
    if (p === '/auth/v1/factors' && method === 'POST') {
      st.factors.push({ id: 'f1', status: 'unverified', factor_type: 'totp', friendly_name: body.friendly_name, created_at: '', updated_at: '' })
      return json(200, { id: 'f1', type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://x' } })
    }
    if (p === '/auth/v1/factors/f1/challenge') return json(200, { id: 'c1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 })
    if (p === '/auth/v1/factors/f1/verify') {
      st.factors[0].status = 'verified'
      st.aal = 'aal2'
      st.amr = [...st.amr, { method: 'totp', timestamp: 2 }]
      return json(200, world.session())
    }
    return json(404, { msg: `stand-in has no ${method} ${p}` })
  }
  if (url.host === 'api.test') {
    const level = st.tokens.get(token)
    if (!level) return json(401, { detail: 'Invalid or expired token' })
    if (url.pathname === '/me') return json(200, { ...MASTER })
    if (level !== 'aal2') return json(403, { detail: 'mfa_required' })
    return json(200, [])
  }
  return json(404, {})
}

vi.mock('./lib/NotificationsProvider', () => ({ NotificationsProvider: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/ReleaseNotice', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
// the tour opens for an account that has not dismissed it (TutorialHost gates on the profile the same way)
vi.mock('./components/TutorialHost', () => {
  function TutorialHostStandIn({ children }: { children: React.ReactNode }) {
    const { profile } = useAuth()
    return <>{profile && profile.tutorial_dismissed_at === null ? <div data-testid="tour-open">TOUR_OPEN</div> : null}{children}</>
  }
  return { default: TutorialHostStandIn }
})
// The directory's first requests, through the real api.ts, the moment it draws.
vi.mock('./pages/Search', async () => {
  const { useEffect } = await import('react')
  const { api, SESSION_EXPIRED_EVENT } = await import('./lib/api')
  function SearchStandIn() {
    useEffect(() => {
      for (let i = 0; i < refused.n; i += 1) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
      void api.listSpecialties().catch(() => {})
      void api.listLocations().catch(() => {})
      void api.directoryFilterCounts({}).catch(() => {})
    }, [])
    return <div>DIRECTORY_PAGE</div>
  }
  return { default: SearchStandIn }
})

beforeEach(() => {
  Object.assign(world.st, { aal: 'aal1', amr: [{ method: 'otp', timestamp: 1 }], factors: [], refresh: new Set(), meta: { must_change_password: false }, tokens: new Map() })
  log.lines.length = 0
  refused.n = 0
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  window.history.pushState({}, '', '/#setup_token=abc123&type=recovery')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const settle = async (ms = 60) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)) }) }

/** The setup link, the password, the enrollment screen, the code. Returns the log index at the code. */
async function signInFirstTime() {
  await screen.findByRole('heading', { name: 'Set your password' }, { timeout: 3000 })
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-long-enough-password-1' } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'a-long-enough-password-1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
  await screen.findByRole('heading', { level: 1, name: 'Set up two-step sign-in' }, { timeout: 3000 })
  await screen.findByAltText('Setup code for your authenticator app')
  const atCode = log.lines.length
  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } })
  return atCode
}

function expectDirectoryWithTour() {
  expect(screen.getByText('DIRECTORY_PAGE')).toBeInTheDocument()
  expect(screen.getByTestId('tour-open')).toBeInTheDocument()
  expect(screen.queryByLabelText('Clinic code')).toBeNull()
  expect(screen.queryByRole('heading', { name: /Sign in to ReferralFinderX/ })).toBeNull()
}

describe('the Master\'s first sign-in with the real SDK: the setup link, then the code', () => {
  it('lands on the directory with the tour open; no request after the code carries the token from before it', async () => {
    const { default: App } = await import('./App')
    render(<App />)
    const atCode = await signInFirstTime()
    await settle(800)
    expectDirectoryWithTour()
    const after = log.lines.slice(atCode)
    // the code itself goes with the aal1 token (challenge and verify); every API request after it is aal2
    const apiAfter = after.filter((l) => l.includes(' api.test/'))
    expect(apiAfter.length).toBeGreaterThan(0)
    expect(apiAfter.filter((l) => !l.endsWith('aal=aal2')), apiAfter.join('\n')).toEqual([])
    expect(after.filter((l) => l.includes('/auth/v1/logout'))).toEqual([])
  })

  it('a reload after the code lands on the directory again', async () => {
    const { default: App } = await import('./App')
    const first = render(<App />)
    await signInFirstTime()
    await screen.findByText('DIRECTORY_PAGE', undefined, { timeout: 3000 })
    first.unmount()
    window.history.pushState({}, '', '/')
    render(<App />)
    await settle(800)
    expectDirectoryWithTour()
  })

  it('refusals of the token from before the code, raised together, do not sign the Master out', async () => {
    refused.n = 2
    const { default: App } = await import('./App')
    render(<App />)
    const atCode = await signInFirstTime()
    await settle(800)
    expectDirectoryWithTour()
    const after = log.lines.slice(atCode)
    expect(after.filter((l) => l.includes('/auth/v1/logout'))).toEqual([])
    // the renewal of the token is still tried, once, and the session survives it
    expect(after.filter((l) => l.includes('grant_type=refresh_token')).length).toBeGreaterThanOrEqual(1)
  })
})
