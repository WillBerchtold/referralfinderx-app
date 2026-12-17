/**
 * Starting and finishing a sign-in at the clinic's own identity system (OpenID Connect builds). Kept apart from the
 * page and the provider that use them, so each of those files holds components only.
 */
import type { User } from 'oidc-client-ts'
import { api, ApiError } from '../../lib/api'
import { checkIdToken, freshNonce, oidcSettings, userManager } from './config'
import { safeReturnPath } from './returnPath'
import { hasLinkCode, LINK_PATH } from '../authFragment'

/** What a sign-in carries in its own stored state: where to go after, and a setup link's code. */
export interface SignInState {
  back?: string
  link?: string
}

/** A sign-in that came back wrong (state, nonce, PKCE, an error from the identity system), in one plain line. */
export const SIGN_IN_FAILED = "Signing in didn't finish. Try again."
const LINK_FAILED = "Your account couldn't be linked. Try the link again, or ask a Master for a new one."

/** Sends the browser to the identity system. A setup link's code goes along in the stored state only. */
export async function startSignIn(link: string | null, back: string): Promise<void> {
  const state: SignInState = { back: safeReturnPath(back) }
  if (link) state.link = link
  // A fresh nonce for each sign-in: oidc-client-ts refuses an ID token that does not carry it back.
  await userManager().signinRedirect({ state, nonce: freshNonce() })
}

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
  window.history.replaceState(null, '', safeReturnPath(state.back))
  if (!state.link) return { error: null }
  try {
    await api.redeemSignInLink(state.link)
    return { error: null }
  } catch (err) {
    // Not linked: this sign-in opens nothing here, so it is dropped in this tab.
    await mgr.removeUser().catch(() => {})
    return { error: err instanceof ApiError && err.message ? err.message : LINK_FAILED }
  }
}

/** Tests only: forget the callback already finished, as a new page load would. */
// The API's own sentences for a held or closed organization, and (this build only) for a token whose sign-in
// skipped the second step or is a guest's: shown as sent. Any other 403 keeps "no account has been set up".
const SIGNIN_REFUSAL = /^(?:ReferralFinderX is (?:closed|not open yet) for your organisation\.|Your organization's sign-in (?:did not include its second step|is a guest account)[.,])/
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

export function resetSignInForTests(): void {
  finishing = null
}
