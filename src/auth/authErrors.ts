import { MIN_PASSWORD_LENGTH } from '../lib/password'

/**
 * What a sign-in error says, chosen by supabase-js's `error.code` -- never by
 * `error.message`. Supabase's messages are written for developers, change
 * between versions, and sometimes say more than a sign-in screen should (which
 * half of a login was wrong, what a rate limit is set to). The code is the
 * stable contract, so the copy is keyed on it, and anything without a known
 * code gets the plain fallback rather than the raw text.
 *
 * Shared by every sign-in screen: Login, SetPassword, and the two-step screens
 * (MfaGate, MfaEnrollForm).
 */
export const AUTH_ERROR_COPY = {
  invalid_credentials: "That email or username and password don't match. Check both and try again.",
  mfa_verification_failed: "That code didn't match. Codes change every 30 seconds, so enter the one showing now.",
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
  captcha_failed: "The security check didn't finish. Try again.",
} as const

export type AuthErrorCode = keyof typeof AUTH_ERROR_COPY

/** The fallback for any sign-in step: no code, an unknown code, or no response. */
export const SIGN_IN_FALLBACK = 'Something went wrong signing in. Try again.'

/** The fallback when choosing a password fails for a reason with no copy of its own. */
export const PASSWORD_FALLBACK = "Something went wrong saving your password. Try again."

/** Choosing a password: the two refusals a person causes and can fix. */
export const PASSWORD_ERROR_COPY = {
  same_password: 'That is already your password. Choose a different one.',
  weak_password: `Too short — use at least ${MIN_PASSWORD_LENGTH} characters.`,
  weak_password_breached: 'That password has turned up in a data breach. Choose a different one.',
} as const

/** `error.code` when the value carries a string one, else undefined. Never reads `message`. */
export function authErrorCode(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined
  const code = (err as { code?: unknown }).code
  return typeof code === 'string' && code !== '' ? code : undefined
}

function known(code: string | undefined): code is AuthErrorCode {
  return code !== undefined && Object.prototype.hasOwnProperty.call(AUTH_ERROR_COPY, code)
}

/**
 * The words for an auth error. A known code gets its line; everything else
 * gets `fallback` (the sign-in one unless the caller names another).
 */
export function authErrorText(err: unknown, fallback: string = SIGN_IN_FALLBACK): string {
  const code = authErrorCode(err)
  return known(code) ? AUTH_ERROR_COPY[code] : fallback
}

/**
 * The words for a failed password change (SetPassword, and the Account tab's
 * change form). `weak_password` carries Supabase's `reasons`: a breached
 * password is told so; any other weakness is the length rule, the only one
 * this project sets.
 */
export function passwordErrorText(err: unknown): string {
  const code = authErrorCode(err)
  if (code === 'same_password') return PASSWORD_ERROR_COPY.same_password
  if (code === 'weak_password') {
    const reasons = (err as { reasons?: unknown }).reasons
    if (Array.isArray(reasons) && reasons.includes('pwned') && !reasons.includes('length')) {
      return PASSWORD_ERROR_COPY.weak_password_breached
    }
    return PASSWORD_ERROR_COPY.weak_password
  }
  return authErrorText(err, PASSWORD_FALLBACK)
}
