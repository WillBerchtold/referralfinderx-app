/**
 * An OpenID Connect build's sign-in against a fake issuer (./fakeIssuer.ts): the authorization code flow with PKCE,
 * the stored state, the nonce, the ID token's issuer and client, where the tokens are kept, a setup link carried
 * through the sign-in and used once, and a return path that tries to leave the site.
 */
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const redeem = vi.fn()
vi.mock('../../lib/api', () => ({
  api: { redeemSignInLink: (code: string) => redeem(code), me: vi.fn(), signOutHere: vi.fn() },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
  SESSION_EXPIRED_EVENT: 'rfx:session-expired',
}))

import { ApiError } from '../../lib/api'
import { API_SCOPE, CLIENT_ID, FakeIssuer, ISSUER } from './fakeIssuer'
import { resetOidcForTests, userManager } from './config'
import { finishSignIn, resetSignInForTests, setAsideForSetupLink, SIGN_IN_FAILED, signinRefusalOf, startSignIn } from './signIn'
import { captureAuthFragment, resetAuthFragmentForTests } from '../authFragment'
import { accessToken } from './session'

let issuer: FakeIssuer

beforeEach(() => {
  issuer = new FakeIssuer()
  vi.stubGlobal('fetch', issuer.fetch)
  // A browser on https has crypto.subtle (PKCE's S256); this test page is plain http, so Node's own stands in.
  vi.stubGlobal('crypto', webcrypto)
  vi.stubEnv('VITE_OIDC_ISSUER', ISSUER)
  vi.stubEnv('VITE_OIDC_CLIENT_ID', CLIENT_ID)
  vi.stubEnv('VITE_OIDC_SCOPE', API_SCOPE)
  resetOidcForTests(issuer.navigator)
  resetSignInForTests()
  sessionStorage.clear()
  localStorage.clear()
  redeem.mockReset()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** Starts a sign-in, lets the issuer approve it, and lands on the callback address. */
async function signInAndReturn(link: string | null = null, back = '/', changes: { state?: string } = {}) {
  void startSignIn(link, back)
  await vi.waitFor(() => expect(issuer.lastRedirect).not.toBeNull())
  const callback = new URL(issuer.approve(changes))
  window.history.replaceState(null, '', callback.pathname + callback.search)
  return finishSignIn()
}

describe('the sign-in', () => {
  it('asks for a code with PKCE (S256), a state, a nonce and this API scope', async () => {
    void startSignIn(null, '/')
    await vi.waitFor(() => expect(issuer.lastRedirect).not.toBeNull())
    const p = issuer.lastRedirect!.searchParams
    expect(issuer.lastRedirect!.origin + issuer.lastRedirect!.pathname).toBe(`${ISSUER}/authorize`)
    expect(p.get('response_type')).toBe('code')
    expect(p.get('code_challenge_method')).toBe('S256')
    expect(p.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(p.get('state')).toBeTruthy()
    expect(p.get('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(p.get('scope')?.split(' ')).toContain(API_SCOPE)
    expect(p.get('client_id')).toBe(CLIENT_ID)
    expect(p.get('redirect_uri')).toBe(`${window.location.origin}/sign-in/callback`)
  })

  it('finishes with an access token for the API, kept in this tab only (never localStorage)', async () => {
    const { error } = await signInAndReturn()
    expect(error).toBeNull()
    expect(issuer.tokenCalls).toBe(1)
    const token = await accessToken()
    expect(token).toBeTruthy()
    expect(JSON.stringify({ ...localStorage })).not.toContain(token!)
    expect(Object.keys(localStorage)).toHaveLength(0)
    expect(JSON.stringify({ ...sessionStorage })).toContain(token!)
    expect(window.location.pathname).toBe('/')
  })

  it('refuses a callback whose state this tab never stored', async () => {
    const { error } = await signInAndReturn(null, '/', { state: 'someone-elses-state' })
    expect(error).toBe(SIGN_IN_FAILED)
    expect(issuer.tokenCalls).toBe(0)
    expect(await accessToken()).toBeNull()
  })

  it('refuses an ID token whose nonce is not the one this sign-in sent', async () => {
    issuer.idTokenChanges = { nonce: 'replayed-nonce' }
    const { error } = await signInAndReturn()
    expect(error).toBe(SIGN_IN_FAILED)
    expect(await accessToken()).toBeNull()
  })

  it('refuses an ID token from another issuer or for another client', async () => {
    issuer.idTokenChanges = { iss: 'https://login.example.test/tenant-b/v2.0' }
    expect((await signInAndReturn()).error).toBe(SIGN_IN_FAILED)
    expect(await accessToken()).toBeNull()

    issuer.lastRedirect = null
    issuer.idTokenChanges = { aud: 'another-app' }
    expect((await signInAndReturn()).error).toBe(SIGN_IN_FAILED)
    expect(await accessToken()).toBeNull()
  })

  it('refuses a callback used a second time (the state is spent)', async () => {
    void startSignIn(null, '/')
    await vi.waitFor(() => expect(issuer.lastRedirect).not.toBeNull())
    const callback = new URL(issuer.approve())
    window.history.replaceState(null, '', callback.pathname + callback.search)
    // Asked twice at once by the same page (React's double mount in development): one exchange, one answer ...
    const both = await Promise.all([finishSignIn(), finishSignIn()])
    expect(both.map((r) => r.error)).toEqual([null, null])
    expect(issuer.tokenCalls).toBe(1)
    // ... but the callback opened again later (a new page load) is refused: its state is spent.
    resetSignInForTests()
    window.history.replaceState(null, '', callback.pathname + callback.search)
    expect((await finishSignIn()).error).toBe(SIGN_IN_FAILED)
  })

  it('never sends the browser to another site after signing in', async () => {
    for (const back of ['https://elsewhere.example.test/x', '//elsewhere.example.test/x', '/\\elsewhere.example.test', 'javascript:alert(1)']) {
      issuer.lastRedirect = null
      expect((await signInAndReturn(null, back)).error).toBeNull()
      expect(window.location.origin + window.location.pathname).toBe(`${window.location.origin}/`)
      resetSignInForTests()
    }
    issuer.lastRedirect = null
    await signInAndReturn(null, '/settings?tab=account')
    expect(window.location.pathname + window.location.search).toBe('/settings?tab=account')
  })
})

describe('a setup link', () => {
  it('rides in the stored state, not to the issuer, and is used once after the sign-in', async () => {
    void startSignIn('link-code-1', '/')
    await vi.waitFor(() => expect(issuer.lastRedirect).not.toBeNull())
    expect(issuer.lastRedirect!.href).not.toContain('link-code-1')
    const callback = new URL(issuer.approve())
    window.history.replaceState(null, '', callback.pathname + callback.search)
    redeem.mockResolvedValue({ username: 'pat.master' })
    expect((await finishSignIn()).error).toBeNull()
    expect(redeem).toHaveBeenCalledTimes(1)
    expect(redeem).toHaveBeenCalledWith('link-code-1')
    expect(await accessToken()).toBeTruthy()
  })

  it("shows the API's reason and drops the sign-in when the link is refused", async () => {
    redeem.mockRejectedValue(new ApiError(403, 'You signed in with a different account than the one this link was made for.'))
    const { error } = await signInAndReturn('link-code-2')
    expect(error).toMatch(/different account/)
    expect(await accessToken()).toBeNull()
    expect(await userManager().getUser()).toBeNull()
  })
})

describe('a setup link opened in a tab that is already signed in', () => {
  it('sets that sign-in aside, so the person signs in again for the link', async () => {
    await signInAndReturn()
    expect(await accessToken()).toBeTruthy()
    resetAuthFragmentForTests()
    window.history.replaceState(null, '', '/sign-in/link#code=abc')
    captureAuthFragment()
    await setAsideForSetupLink()
    expect(await userManager().getUser()).toBeNull()
  })

  it('leaves the sign-in alone anywhere else', async () => {
    await signInAndReturn()
    resetAuthFragmentForTests()
    window.history.replaceState(null, '', '/search')
    await setAsideForSetupLink()
    expect(await userManager().getUser()).not.toBeNull()
  })
})

describe("the API's refusal of a sign-in", () => {
  it('shows the sentences for a missing second step and a guest account as sent, and nothing else', () => {
    const second = "Your organization's sign-in did not include its second step. Sign out, then sign in again and complete it."
    const guest = "Your organization's sign-in is a guest account, and guest accounts can't sign in here. Ask a Master."
    expect(signinRefusalOf(second)).toBe(second)
    expect(signinRefusalOf(guest)).toBe(guest)
    const noTime = "Your organization's sign-in did not say when you signed in, so it can't be used here. Ask the administrator."
    expect(signinRefusalOf(noTime)).toBe(noTime)
    expect(signinRefusalOf('Not allowed')).toBeNull()
  })
})
