/**
 * The submit-time refusal for patient-shaped text.
 *
 * `sensitiveData.ts` (`detectSensitive`) is the detector -- five patterns, one
 * per kind, unchanged by this module -- and it is deliberately advisory: it
 * warns while someone types, but it never stops a save. That is right for a
 * field where a false positive is a real cost (a booking-delay note that
 * legitimately contains a date), but patient information needs a second,
 * harder line: refuse the save outright, with an error that names the
 * kind of match and does not need to be dismissed, before anything is sent.
 *
 * This module is that line. It is built only on `detectSensitive` -- the
 * detector itself is not touched -- and it never repeats the matched text:
 * `Refusal.message` is built from the finding's *label*, never its `sample`.
 *
 * `refuse()` is the browser check, run in every submit handler before the
 * `api.*` call. `refusalFromError()` covers the case the browser check cannot:
 * a request that reaches the server another way (a direct API call, a second
 * tab running old code) and is refused there instead. Both produce the same
 * `Refusal` shape, so a server refusal renders inline in the same place a
 * browser refusal would have.
 */

import { detectSensitive, type SensitiveFinding } from './sensitiveData'
import { ApiError } from './api'

/** Shown under every guarded free-text field, whether or not anything
 *  is typed yet. Word-for-word the same everywhere it appears. */
export const STANDING_LINE = 'Leave out patient names, birth dates and record numbers.'

export interface Refusal {
  /** Which field refused -- the key the caller passed to `refuse()`, or the
   *  last segment of the server's `loc` for a server refusal. Lets a caller
   *  checking several fields at once show the error under the right one. */
  field: string
  /** Rule names matched (phi.RULES order on the server; detector order here),
   *  e.g. `['ssn']`. Never the matched text. */
  kinds: string[]
  /** The sentence to show. Built from the label(s), joined with "and", never
   *  from the sample -- see `messageFromLabels` below. A server refusal uses
   *  the server's own sentence verbatim instead of rebuilding one, so the two
   *  can never drift apart in wording. */
  message: string
}

/** "Looks like a Social Security number" -> "a Social Security number". The
 *  server's `refusal_message` does the same strip, from the same label text
 *  (`phi.RULES[*].label` there, `SensitiveFinding.label` here) -- so a
 *  browser refusal and a server refusal read the same way. */
function stripLooksLike(label: string): string {
  return label.replace(/^Looks like /, '')
}

function joinWithAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** The length limit has its own message. Match labels share a sentence. */
function messageFromFindings(findings: SensitiveFinding[]): string {
  if (findings.length === 1 && findings[0].kind === 'too_long') {
    return `Not saved. ${findings[0].label}`
  }
  const joined = joinWithAnd(findings.map((f) => stripLooksLike(f.label)))
  return `Not saved. This looks like ${joined}. Take it out and try again.`
}

/**
 * Checks one or more fields and refuses on the first that matches, in the
 * order the caller listed them -- the same "first refused field wins" shape
 * as the server's `check_fields`. A form with a single field just passes one
 * entry.
 *
 * Returns `null` when nothing matches, including for empty, missing or
 * non-string values (mirroring `detectSensitive`'s own short-circuit).
 */
export function refuse(fields: Record<string, string | null | undefined>): Refusal | null {
  for (const [field, value] of Object.entries(fields)) {
    if (!value) continue
    const findings = detectSensitive(value)
    if (findings.length === 0) continue
    return {
      field,
      kinds: findings.map((f) => f.kind),
      message: messageFromFindings(findings),
    }
  }
  return null
}

/**
 * Maps a server refusal onto the same `Refusal` shape a browser check would
 * have produced, so a request the browser check missed -- a stale tab, a
 * field the browser check does not guard, a match the server's rules catch and the
 * browser's don't -- still renders inline rather than as a generic error.
 *
 * Returns `null` for anything else, including a plain `ApiError` with no
 * `refusal` (api.ts sets it only for a `phi_refused` detail entry).
 */
export function refusalFromError(e: unknown): Refusal | null {
  if (!(e instanceof ApiError) || !e.refusal) return null
  return {
    field: e.refusal.field,
    kinds: e.refusal.rules,
    // The server already built the full sentence (the API's `phi_guard`
    // `refusal_message`) from the same labels this module strips "Looks
    // like " from -- so this uses it verbatim instead of reconstructing one
    // from rule names, which this module has no label text for.
    message: e.message,
  }
}
