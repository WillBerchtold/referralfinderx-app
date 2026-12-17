/**
 * Starting and finishing a sign-in at the clinic's own identity system (OpenID Connect builds). Kept apart from the
 * page and the provider that use them, so each of those files holds components only.
 */
import type { User } from 'oidc-client-ts'
import { api, ApiError } from '../../lib/api'
import { checkIdToken, freshNonce, oidcSettings, userManager } from './config'
import { safeReturnPath } from './returnPath'
import { hasLinkCode, LINK_PATH } from '../authFragment'
import { noteFreshSignInWanted, noteSignInStarted, wantsFreshSignIn } from '../freshSignIn'

/** What a sign-in carries in its own stored state: where to go after, and a setup link's code. */
export interface SignInState {
  back?: string
  link?: string
  /** This sign-in asked the identity system to check the person again (`prompt=login`). */
  fresh?: boolean
}

/** A sign-in that came back wrong (state, nonce, PKCE, an error from the identity system), in one plain line. */
export const SIGN_IN_FAILED = "Signing in didn't finish. Try again."
/** Signed in, but the account here was never connected: most often the setup link was not the way in. */
export const NOT_CONNECTED =
  "You're signed in, but this sign-in isn't connected to a ReferralFinderX account yet. If you have a setup link, sign out and open it again. If you don't, ask a Master for one."
const OPEN_LINK_AGAIN = 'After that, open your setup link again.'
const LINK_FAILED = "Your account couldn't be linked. Try the link again, or ask a Master for a new one."

/**
 * Sends the browser to the identity system. A setup link's code goes along in the stored state only.
 *
 * `prompt=login` (the identity system checks the person again, and the token gets a new `auth_time`) when a setup
 * link is being used, and once after the API said the session ended or asked for a recent sign-in
 * (src/auth/freshSignIn.ts): single sign-on would otherwise hand back a token for the same ended session. Never
 * otherwise, so an ordinary sign-in stays one click under single sign-on.
 */
export async function startSignIn(link: string | null, back: string): Promise<void> {
  const fresh = Boolean(link) || wantsFreshSignIn()
  noteSignInStarted()
  const state: SignInState = { back: safeReturnPath(back) }
  if (link) state.link = link
  if (fresh) state.fresh = true
  // A fresh nonce for each sign-in: oidc-client-ts refuses an ID token that does not carry it back.
  await userManager().signinRedirect({ state, nonce: freshNonce(), ...(fresh ? { prompt: 'login' } : {}) })
}

/** "Sign in again" (Settings, Account): a fresh sign-in now, coming back to the same page. */
export async function signInAgain(back: string): Promise<void> {
  noteFreshSignInWanted()
  await userManager().removeUser().catch(() => {})
  await startSignIn(null, back)
}

let lastWasFresh = false

/** Whether the sign-in this page finished asked for a fresh check (`prompt=login`). */
export function lastSignInWasFresh(): boolean {
  return lastWasFresh
}

/** Shown when the API still refuses right after a fresh sign-in: no loop, and the button stays. */
export const STILL_ENDED =
  "You signed in again, but ReferralFinderX still couldn't start a session. Wait a minute and try once more; if it keeps happening, ask a Master."


let finishing: { url: string; done: Promise<{ error: string | null }> } | null = null

/**
 * Finishes a sign-in the identity system has just sent back. Never throws: a failure is a sentence. A second call for
 * the same callback address (React mounts the provider twice in development) waits for the first instead of using
 * the spent state again.
 */
export function finishSignIn(): Promise<{ error: string | null }> {
  const url = window.location.href
  if (finishing?.url !== url) finishing = { url, done: finishOnce() }
  return finishing.done
}

async function finishOnce(): Promise<{ error: string | null }> {
  const mgr = userManager()
  let user: User
  try {
    user = await mgr.signinRedirectCallback()
    checkIdToken(user.profile, oidcSettings())
  } catch {
    window.history.replaceState(null, '', '/')
    await mgr.removeUser().catch(() => {})
    return { error: SIGN_IN_FAILED }
  }
  const state = (user.state ?? {}) as SignInState
  lastWasFresh = state.fresh === true
  window.history.replaceState(null, '', safeReturnPath(state.back))
  if (!state.link) return { error: null }
  try {
    await api.redeemSignInLink(state.link)
    return { error: null }
  } catch (err) {
    // Not linked: this sign-in opens nothing here, so it is dropped in this tab.
    await mgr.removeUser().catch(() => {})
    const said = err instanceof ApiError && err.message ? err.message : LINK_FAILED
    // The sign-in was refused, not the link: the link still works, and only opening it again uses it.
    return { error: signinRefusalOf(said) ? `${said} ${OPEN_LINK_AGAIN}` : said }
  }
}

// The API's own sentences for a held or closed organization, and (this build only) for a token whose sign-in
// skipped the second step or is a guest's: shown as sent. Any other 403 keeps "no account has been set up".
const SIGNIN_REFUSAL = /^(?:ReferralFinderX is (?:closed|not open yet) for your organisation\.|Your organization's sign-in (?:did not include its second step|is a guest account|did not say when you signed in)[.,])/
export function signinRefusalOf(detail: string): string | null {
  const d = (detail ?? '').trim()
  return SIGNIN_REFUSAL.test(d) ? d : null
}

/**
 * A setup link opened in a tab that already holds a sign-in: that sign-in is set aside, so the link's page shows
 * and the person signs in again for the link (the identity it links is the one they sign in with then).
 */
export async function setAsideForSetupLink(): Promise<void> {
  if (window.location.pathname === LINK_PATH && hasLinkCode()) await userManager().removeUser().catch(() => {})
}

/** Tests only: forget the callback already finished, as a new page load would. */
export function resetSignInForTests(): void {
  finishing = null
  lastWasFresh = false
}
