import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser } from '../lib/types'

/**
 * Cloudflare's Turnstile script is third-party code
 * in the origin that holds the session tokens.
 *
 * - It loads only on the signed-out pages that need it (sign-in and forgot
 *   password), never on the signed-in Account tab.
 * - A sign-in made on a page where it ran starts the signed-in app from a
 *   fresh load, so the tokens never share a document with it.
 * - Our script element is removed when the last widget goes.
 * - `script-src` allows Turnstile's path, not the whole host.
 */

const sb = vi.hoisted(() => ({
  signInWithPassword: vi.fn(async (_a: unknown) => ({ data: {}, error: null as unknown })),
  updateUser: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({ supabase: { auth: { signInWithPassword: sb.signInWithPassword, updateUser: sb.updateUser } } }))
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  api: { signInAddress: vi.fn().mockRejectedValue(new Error('offline')), forgotPassword: vi.fn(), updateMe: vi.fn() },
}))
vi.mock('../lib/SettingsProvider', () => ({ useSettings: () => ({ idleTimeoutMinutes: 15, update: () => {} }) }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
vi.mock('../auth/MfaEnrollForm', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  document.getElementById('cf-turnstile-script')?.remove()
  delete window.turnstile
  vi.resetModules()
  vi.doUnmock('./Turnstile')
  vi.doUnmock('./turnstileConfig')
  vi.doUnmock('./turnstileScript')
  vi.unstubAllGlobals()
})

const AUTH: AuthState = {
  session: { user: { email: 'ben@example.com' } } as Session, profile: null, loading: false, unprovisioned: false,
  passwordRecovery: false, clearPasswordRecovery: () => {}, setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' }, refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}
const PROFILE: CurrentUser = {
  id: 'u-ben', username: 'ben', email: null, display_name: 'Ben', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
}

describe('where the widget loads', () => {
  it('the signed-in Account tab carries no captcha widget; the sign-in page does', async () => {
    vi.doMock('./Turnstile', () => ({ default: () => <p>TURNSTILE_WIDGET</p> }))
    const { default: AccountTab } = await import('../pages/settings/AccountTab')
    render(
      <AuthContext.Provider value={{ ...AUTH, profile: PROFILE }}>
        <MemoryRouter><AccountTab /></MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByLabelText('Current password')).toBeInTheDocument()
    expect(screen.queryByText('TURNSTILE_WIDGET')).toBeNull()
    cleanup()

    const { default: Login } = await import('../auth/Login')
    render(<Login />)
    expect(screen.getByText('TURNSTILE_WIDGET')).toBeInTheDocument()
  })
})

describe('the script leaves with the last widget', () => {
  it('removes its script element on unmount once it has loaded', async () => {
    vi.doMock('./turnstileConfig', () => ({ default: 'site-key-test', CAPTCHA_ENABLED: true }))
    const { default: Turnstile } = await import('./Turnstile')
    const { unmount } = render(<Turnstile onToken={() => {}} resetSignal={0} stillCan="You can still sign in." />)
    const script = document.getElementById('cf-turnstile-script') as HTMLScriptElement
    expect(script).not.toBeNull()
    window.turnstile = { render: vi.fn(() => 'w1'), reset: vi.fn(), remove: vi.fn() }
    await act(async () => {
      script.onload?.(new Event('load'))
    })
    unmount()
    expect(document.getElementById('cf-turnstile-script')).toBeNull()
  })
})

describe('a sign-in made beside the script starts from a fresh load', () => {
  const reload = vi.fn()
  const realLocation = window.location

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
    reload.mockClear()
  })

  async function signIn() {
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } })
    const { default: Login } = await import('../auth/Login')
    render(<Login />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'a.reviewer' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse battery' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(sb.signInWithPassword).toHaveBeenCalled())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }

  it('reloads after a successful sign-in when the script ran on this page', async () => {
    vi.doMock('./turnstileScript', () => ({ turnstileScriptRan: () => true, markTurnstileScriptRan: () => {} }))
    await signIn()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload when the script never ran', async () => {
    vi.doMock('./turnstileScript', () => ({ turnstileScriptRan: () => false, markTurnstileScriptRan: () => {} }))
    await signIn()
    expect(reload).not.toHaveBeenCalled()
  })
})
