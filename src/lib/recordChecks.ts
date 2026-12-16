import type { Office } from './types'

/**
 * Mark verified, said everywhere the record's head is drawn. The record presses the team tick into its head line
 * the moment a check lands, but in Search the head is drawn by the drawer
 * from Search's own copy of the office, which is not read again. The record
 * notes the new check here; every head (RecordPills) reads it, so the
 * drawer's head line turns to "Checked 14 Oct 2026 by your team: ..." at
 * once, with the seal pressed once.
 *
 * Memory only, never storage: a fresh load reads the office from the API,
 * which already carries the check.
 */
export interface RecordCheck {
  /** The check the office carried before this one: a head drawn from a copy
   *  that still says it is out of date; any other copy is the API's own. */
  from: string | null
  verified_at: string | null
  verified_by: string | null
  /** Grows with each check, so a head presses the seal once per check. */
  press: number
  /** When the check landed: the seal is pressed only in that moment, never
   *  again on a head drawn later. */
  at: number
}

const checks = new Map<number, RecordCheck>()
const listeners = new Set<() => void>()
let presses = 0

/** The record says a check landed: the office as the API returned it, and
 *  the check it carried before (`from`). */
export function noteRecordChecked(office: Office, from: string | null): void {
  presses += 1
  checks.set(office.id, {
    from,
    verified_at: office.verified_at,
    verified_by: office.verified_by,
    press: presses,
    at: Date.now(),
  })
  for (const l of listeners) l()
}

export function subscribeRecordChecks(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The check noted for an office since this load, if any. */
export function recordCheckOf(officeId: number): RecordCheck | undefined {
  return checks.get(officeId)
}

/** Whether a copy of the office is the one a noted check replaced (it then
 *  takes the check's values). */
export function checkReplaces(check: RecordCheck | undefined, verifiedAt: string | null): check is RecordCheck {
  return check !== undefined && check.from === verifiedAt && check.verified_at !== verifiedAt
}

/** The stamp moment's window: a head drawn this long after the check shows
 *  the seal at rest. */
const PRESS_MS = 2000

/** The press to play on a head for this copy of the office (0 for none):
 *  the copy the check replaced, or the one it made, while the check is
 *  just in. */
export function pressFor(check: RecordCheck | undefined, verifiedAt: string | null, now = Date.now()): number {
  if (!check || now - check.at > PRESS_MS) return 0
  return check.from === verifiedAt || check.verified_at === verifiedAt ? check.press : 0
}

/** Tests only: a fresh app load. */
export function resetRecordChecksForTests(): void {
  checks.clear()
  presses = 0
}
