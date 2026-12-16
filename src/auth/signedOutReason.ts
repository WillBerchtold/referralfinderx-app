/**
 * Each person can be signed in on one computer and one phone at a time. A newer sign-in
 * of the same kind ends the older session, and the API refuses that session's next call 401
 * `{ code: 'signed_in_elsewhere', device: 'computer' | 'phone' }` (the API's session limits).
 *
 * A clinic sign-in also ends after 60 minutes untouched or 12 hours however busy, and
 * the API refuses the next call 401. The API's codes are `{ code: 'idle' }` and `{ code: 'time_limit' }` (the
 * API's session limits); they are read here as the reasons `session_idle` and `session_max_age` (API_LIMIT_CODES).
 *
 * The reason waits here for the sign-in screen, which shows it once and forgets it. It is kept in this tab's
 * sessionStorage only: never a cookie, never localStorage, and gone when the tab closes. Storage that is
 * blocked costs only the sentence; the sign-out itself still happens.
 */

export const SIGNED_OUT_REASON_KEY = 'rfx-signed-out-reason'
export const SIGNED_IN_ELSEWHERE = 'signed_in_elsewhere'
export const SESSION_IDLE = 'session_idle'
export const SESSION_MAX_AGE = 'session_max_age'
/**
 * The API's own codes for its two limits (the API's session limits: 401 `{"code": "idle" | "time_limit",
 * "message": …}`), read as this module's two reasons. The older names are still read the same.
 */
const API_LIMIT_CODES: Readonly<Record<string, typeof SESSION_IDLE | typeof SESSION_MAX_AGE>> = {
  idle: SESSION_IDLE,
  time_limit: SESSION_MAX_AGE,
  [SESSION_IDLE]: SESSION_IDLE,
  [SESSION_MAX_AGE]: SESSION_MAX_AGE,
}

export const SIGNED_OUT_SENTENCES = {
  computer: 'You were signed out because this account signed in on another computer or browser.',
  phone: 'You were signed out because this account signed in on another phone.',
  [SESSION_IDLE]: 'You were signed out after 60 minutes without activity.',
  [SESSION_MAX_AGE]: 'You were signed out after 12 hours. Please sign in again.',
} as const

/** What is kept: the device for a sign-in elsewhere, or the limit's own code. */
type Reason = keyof typeof SIGNED_OUT_SENTENCES

/** A kept value read back; anything unknown is the older default, a computer. */
function reasonOf(value: unknown): Reason {
  return typeof value === 'string' && Object.hasOwn(SIGNED_OUT_SENTENCES, value) ? (value as Reason) : 'computer'
}

/** The reason a refusal body's `detail` carries, or undefined when it is none of these refusals. */
function reasonFor(status: number, detail: unknown): Reason | undefined {
  if (status !== 401 || !detail || typeof detail !== 'object' || Array.isArray(detail)) return undefined
  const d = detail as { code?: unknown; device?: unknown }
  if (d.code === SIGNED_IN_ELSEWHERE) return d.device === 'phone' ? 'phone' : 'computer'
  if (typeof d.code === 'string' && Object.hasOwn(API_LIMIT_CODES, d.code)) return API_LIMIT_CODES[d.code]
  return undefined
}

/* ---------------------------------------------------------------- the idle limit, in its own words */

/** The idle minutes kept with an idle reason (tab-only, like the reason; a number and nothing else). */
export const SIGNED_OUT_IDLE_MINUTES_KEY = 'rfx-signed-out-idle-minutes'
/** The daily limit: no idle limit can sensibly be longer. */
const MAX_IDLE_MINUTES = 12 * 60

/** This session's idle limit at the API, from `/me` (`session_idle_minutes`), held in memory only. */
let sessionIdleMinutes: number | null = null

function validMinutes(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_IDLE_MINUTES ? value : null
}

/** AuthProvider: the session's idle limit at the API, as `/me` gave it. */
export function noteSessionIdleMinutes(value: unknown): void {
  sessionIdleMinutes = validMinutes(value)
}

/**
 * "60 minutes" stays in minutes; a longer whole number of hours reads as hours ("4 hours"), as the API words it.
 */
function inWords(minutes: number): string {
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return minutes > 60 && minutes % 60 === 0 ? count(minutes / 60, 'hour') : count(minutes, 'minute')
}

/** The idle line for a limit of `minutes` (the fixed sentence when it is unknown). */
function idleSentence(minutes: number | null): string {
  return minutes === null ? SIGNED_OUT_SENTENCES[SESSION_IDLE] : `You were signed out after ${inWords(minutes)} without activity.`
}

/** The sentence for a refusal body's `detail`, or undefined when it is none of these refusals. */
export function signedOutSentence(status: number, detail: unknown): string | undefined {
  const reason = reasonFor(status, detail)
  if (reason === SESSION_IDLE) return idleSentence(sessionIdleMinutes)
  return reason === undefined ? undefined : SIGNED_OUT_SENTENCES[reason]
}

function keepIdleMinutes(minutes: number | null): void {
  try {
    if (minutes === null) window.sessionStorage.removeItem(SIGNED_OUT_IDLE_MINUTES_KEY)
    else window.sessionStorage.setItem(SIGNED_OUT_IDLE_MINUTES_KEY, String(minutes))
  } catch {
    /* storage blocked: the line then reads as the fixed sentence */
  }
}

/** Keep the reason when a response is one of these refusals. True when it was (kept or not). */
export function noteSignedOutReason(status: number, detail: unknown): boolean {
  const reason = reasonFor(status, detail)
  if (reason === undefined) return false
  try {
    window.sessionStorage.setItem(SIGNED_OUT_REASON_KEY, reason)
  } catch {
    /* storage blocked: the sign-out still happens, without the sentence */
  }
  // The API's idle limit for this session is the one `/me` gave.
  keepIdleMinutes(reason === SESSION_IDLE ? sessionIdleMinutes : null)
  return true
}

/** The kept sentence, or null. Reads only. */
export function peekSignedOutReason(): string | null {
  try {
    const kept = window.sessionStorage.getItem(SIGNED_OUT_REASON_KEY)
    if (kept === null) return null
    const reason = reasonOf(kept)
    if (reason === SESSION_IDLE) {
      const minutes = window.sessionStorage.getItem(SIGNED_OUT_IDLE_MINUTES_KEY)
      return idleSentence(minutes === null ? null : validMinutes(Number(minutes)))
    }
    return SIGNED_OUT_SENTENCES[reason]
  } catch {
    return null
  }
}

export function forgetSignedOutReason(): void {
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_REASON_KEY)
    window.sessionStorage.removeItem(SIGNED_OUT_IDLE_MINUTES_KEY)
  } catch {
    /* nothing kept */
  }
}
