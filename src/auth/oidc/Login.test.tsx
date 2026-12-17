/** The OpenID Connect sign-in page: one button, named for the identity system; a setup link's own heading. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AuthContext, type AuthState } from '../authContext'
import { captureAuthFragment, hasLinkCode, resetAuthFragmentForTests, watchForPastedLink } from '../authFragment'
import { resetOidcForTests } from './config'
import Login from './Login'

const state = (over: Partial<AuthState> = {}): AuthState => ({
  session: null, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: null, refreshAal: async () => {},
  signOut: async () => {}, refreshProfile: async () => {}, ...over,
})

const page = (over: Partial<AuthState> = {}) =>
  render(
    <AuthContext.Provider value={state(over)}>
      <Login />
    </AuthContext.Provider>,
  )

beforeEach(() => {
  vi.stubEnv('VITE_OIDC_ISSUER', 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000001/v2.0')
  vi.stubEnv('VITE_OIDC_CLIENT_ID', 'rfx-web')
  vi.stubEnv('VITE_OIDC_SCOPE', 'api://rfx-api/access_as_user')
  resetOidcForTests()
  resetAuthFragmentForTests()
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  window.history.replaceState(null, '', '/')
})

describe('the OpenID Connect sign-in page', () => {
  it('offers one button, "Sign in with Microsoft" for Entra, and no password box', () => {
    page()
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in with Microsoft' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/password/i)).toBeNull()
    expect(screen.queryByText(/forgot password/i)).toBeNull()
  })

  it("takes a setup link's code off the address bar and says what the sign-in will do", () => {
    window.history.replaceState(null, '', '/sign-in/link#code=abc123')
    captureAuthFragment()
    expect(window.location.hash).toBe('')
    expect(hasLinkCode()).toBe(true)
    page()
    expect(screen.getByRole('heading', { name: 'Set up your account' })).toBeInTheDocument()
  })

  it("says to open the setup link again when the link's page is reloaded and the code is gone", () => {
    window.history.replaceState(null, '', '/sign-in/link')
    page()
    expect(screen.getByText(/open your setup link again/)).toBeInTheDocument()
  })

  it('loads the page again when a link is pasted into a tab already on that page', () => {
    const reload = vi.fn()
    const stop = watchForPastedLink(reload)
    window.history.replaceState(null, '', '/search#code=abc123')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(reload).not.toHaveBeenCalled()
    window.history.replaceState(null, '', '/sign-in/link#code=abc123')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(reload).toHaveBeenCalledTimes(1)
    stop()
  })

  it("shows why a setup link was refused", () => {
    page({ setupLinkError: 'This setup link has been used, has expired or was replaced by a newer one.' })
    expect(screen.getByRole('alert')).toHaveTextContent(/has been used/)
  })
})
