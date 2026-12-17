/**
 * "Sign in afresh next time": the API answered that this session has ended (signed out, idle, the daily limit, a
 * sign-in on another device, every session signed out), or that a change needs a recent sign-in. With the clinic's
 * own identity system the same browser session there would hand back a token for the same ended session (single
 * sign-on keeps its `sid` and `auth_time`), so the next sign-in asks it to check the person again (`prompt=login`,
 * src/auth/oidc/signIn.ts) and get a new `auth_time`. The Supabase build never reads it.
 *
 * Kept in this tab's sessionStorage only, and only a mark: no token, no reason text. Forgotten once the API accepts a
 * sign-in.
 */
export const FRESH_SIGN_IN_KEY = 'rfx-fresh-sign-in'

/** The API's codes for a session that has ended (401 `{code, message}` or `{code, device}`). */
const ENDED_CODES = new Set(['signed_out', 'idle', 'time_limit', 'signed_in_elsewhere'])
/** The API's sentence when every session of the account was signed out (a cut-off; a plain string detail). */
const ALL_SIGNED_OUT = 'This session was signed out. Please sign in again.'
/** The API's code when a change needs a recent sign-in (403, an OpenID Connect installation). */
export const RECENT_SIGN_IN_REQUIRED = 'recent_sign_in_required'

function codeOf(detail: unknown): unknown {
  return detail && typeof detail === 'object' && !Array.isArray(detail) ? (detail as { code?: unknown }).code : undefined
}

/** Whether a refusal says the session ended, or asks for a recent sign-in. */
export function asksForFreshSignIn(status: number, detail: unknown): boolean {
  if (status === 401) return detail === ALL_SIGNED_OUT || ENDED_CODES.has(codeOf(detail) as string)
  return status === 403 && codeOf(detail) === RECENT_SIGN_IN_REQUIRED
}

export function noteFreshSignInWanted(): void {
  try {
    window.sessionStorage.setItem(FRESH_SIGN_IN_KEY, '1')
  } catch {
    /* storage blocked: the next sign-in is an ordinary one, and a refusal says so */
  }
}

/** Keep the mark when a refusal asks for it (lib/api.ts, every error answer). */
export function noteRefusal(status: number, detail: unknown): void {
  if (asksForFreshSignIn(status, detail)) noteFreshSignInWanted()
}

export function wantsFreshSignIn(): boolean {
  try {
    return window.sessionStorage.getItem(FRESH_SIGN_IN_KEY) === '1'
  } catch {
    return false
  }
}

export function forgetFreshSignIn(): void {
  try {
    window.sessionStorage.removeItem(FRESH_SIGN_IN_KEY)
  } catch {
    /* nothing kept */
  }
}
