/**
 * After the API ends a session, the next sign-in asks the identity system to check the person again
 * (`prompt=login`), because single sign-on would hand back a token for the same ended session (the same `sid` and
 * `auth_time`). Against the fake issuer (./fakeIssuer.ts), which keeps one browser session the way Entra does.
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

import { API_SCOPE, CLIENT_ID, FakeIssuer, ISSUER } from './fakeIssuer'
import { resetOidcForTests, userManager } from './config'
import { finishSignIn, lastSignInWasFresh, resetSignInForTests, signInAgain, startSignIn } from './signIn'
import { asksForFreshSignIn, forgetFreshSignIn, noteFreshSignInWanted, noteRefusal, sessionHasEnded, wantsFreshSignIn } from '../freshSignIn'

let issuer: FakeIssuer

beforeEach(() => {
  issuer = new FakeIssuer()
  vi.stubGlobal('fetch', issuer.fetch)
  vi.stubGlobal('crypto', webcrypto)
  vi.stubEnv('VITE_OIDC_ISSUER', ISSUER)
  vi.stubEnv('VITE_OIDC_CLIENT_ID', CLIENT_ID)
  vi.stubEnv('VITE_OIDC_SCOPE', API_SCOPE)
  resetOidcForTests(issuer.navigator)
  resetSignInForTests()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const claimsOf = (token: string) => JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))

/** Starts a sign-in the way the page does and comes back; the access token's claims and the prompt sent. */
async function signIn(start: () => Promise<void> = () => startSignIn(null, '/')) {
  issuer.lastRedirect = null
  void start()
  await vi.waitFor(() => expect(issuer.lastRedirect).not.toBeNull())
  const prompt = issuer.lastRedirect!.searchParams.get('prompt')
  const callback = new URL(issuer.approve())
  window.history.replaceState(null, '', callback.pathname + callback.search)
  resetSignInForTests()
  expect((await finishSignIn()).error).toBeNull()
  const user = await userManager().getUser()
  return { prompt, claims: claimsOf(user!.access_token) }
}

describe('the refusals that ask for a fresh sign-in', () => {
  it('are every ended session, signing out everywhere, and a change that needs a recent sign-in', () => {
    for (const code of ['signed_out', 'idle', 'time_limit']) expect(asksForFreshSignIn(401, { code, message: 'x' })).toBe(true)
    expect(asksForFreshSignIn(401, { code: 'signed_in_elsewhere', device: 'computer' })).toBe(true)
    expect(asksForFreshSignIn(401, 'This session was signed out. Please sign in again.')).toBe(true)
    expect(asksForFreshSignIn(403, { code: 'recent_sign_in_required', message: 'x' })).toBe(true)
    // An expired token is renewed as usual; a refusal of the person is not a session ending.
    expect(asksForFreshSignIn(401, 'Invalid or expired token')).toBe(false)
    expect(asksForFreshSignIn(403, 'No account provisioned for this login')).toBe(false)
  })
})

describe('signing in again after a session ended', () => {
  it('an ordinary sign-in is single sign-on: no prompt, the same sid and auth_time', async () => {
    const first = await signIn()
    issuer.now += 3600
    const second = await signIn()
    expect(first.prompt).toBeNull()
    expect(second.prompt).toBeNull()
    expect([second.claims.sid, second.claims.auth_time]).toEqual([first.claims.sid, first.claims.auth_time])
  })

  it.each(['signed_out', 'idle', 'time_limit'])(
    'after %s, the next sign-in sends prompt=login once and gets a new auth_time, the same sid',
    async (code) => {
      const first = await signIn()
      noteRefusal(401, { code, message: 'ended' })
      expect(wantsFreshSignIn()).toBe(true)
      issuer.now += 7200
      const again = await signIn()
      expect(again.prompt).toBe('login')
      expect(lastSignInWasFresh()).toBe(true)
      expect(again.claims.sid).toBe(first.claims.sid)
      expect(again.claims.auth_time).toBeGreaterThan(first.claims.auth_time)
      // The API accepted it (AuthProvider forgets the mark on a good /me): the next one is ordinary again.
      forgetFreshSignIn()
      expect((await signIn()).prompt).toBeNull()
    },
  )

  it('after another tab took the place, the next sign-in joins that tab; only a second refusal asks afresh', async () => {
    const tabA = await signIn()
    issuer.now += 60
    // Another tab of this browser signs in afresh, then this one is refused, by several requests at once.
    noteFreshSignInWanted()
    const tabB = await signIn()
    forgetFreshSignIn()
    for (let i = 0; i < 3; i++) noteRefusal(401, { code: 'signed_in_elsewhere', device: 'computer' })
    expect(sessionHasEnded()).toBe(true)
    const joined = await signIn()
    expect(joined.prompt).toBeNull()
    expect(joined.claims.auth_time).toBe(tabB.claims.auth_time)
    expect(joined.claims.auth_time).toBeGreaterThan(tabA.claims.auth_time)
    // On another computer the ordinary sign-in is refused as well: then the check, once.
    noteRefusal(401, { code: 'signed_in_elsewhere', device: 'computer' })
    expect((await signIn()).prompt).toBe('login')
  })

  it('a renewal keeps the auth_time, so it can never revive an ended session', async () => {
    const first = await signIn()
    issuer.now += 600
    const renewed = await userManager().signinSilent()
    const claims = claimsOf(renewed!.access_token)
    expect(claims.iat).toBeGreaterThan(first.claims.iat)
    expect([claims.sid, claims.auth_time]).toEqual([first.claims.sid, first.claims.auth_time])
  })

  it('the next morning, single sign-on onto an ended session: the mark makes the sign-in a fresh one', async () => {
    const yesterday = await signIn()
    noteRefusal(401, { code: 'idle', message: 'ended' })
    issuer.now += 16 * 3600
    const morning = await signIn()
    expect(morning.prompt).toBe('login')
    expect(morning.claims.auth_time).toBe(issuer.now)
    expect(morning.claims.auth_time).toBeGreaterThan(yesterday.claims.auth_time)
  })

  it('a setup link always asks for a fresh sign-in', async () => {
    await signIn()
    redeem.mockResolvedValue({ username: 'pat.master' })
    issuer.now += 60
    const linked = await signIn(() => startSignIn('link-code-9', '/'))
    expect(linked.prompt).toBe('login')
    expect(redeem).toHaveBeenCalledWith('link-code-9')
  })

  it('"Sign in again" (before an email change) asks for a fresh sign-in and comes back to the same page', async () => {
    await signIn()
    noteRefusal(403, { code: 'recent_sign_in_required', message: 'x' })
    issuer.now += 1200
    const again = await signIn(() => signInAgain('/settings?tab=account'))
    expect(again.prompt).toBe('login')
    expect(window.location.pathname + window.location.search).toBe('/settings?tab=account')
  })

  it("after the issuer's sign-out page, the next sign-in is a new browser session with a new sid", async () => {
    const first = await signIn()
    issuer.signOutHere()
    const next = await signIn()
    expect(next.claims.sid).not.toBe(first.claims.sid)
  })
})
