/**
 * Reading a moment the server sent. One helper for every screen that shows or
 * compares a server time, so a ticket's list, detail and timeline agree.
 *
 * Why it exists: some Postgres columns are
 * `timestamp` without a zone (`ticket_events`,
 * `support_tickets.resolved_at`, the team tables) and hold UTC. The API sends
 * those as "2026-09-28T15:27:00" -- no `Z`, no offset -- and `new Date()`
 * reads such a string as the viewer's LOCAL time, so a 11:27 AM event in New
 * York would show as 3:27 PM. The rule here:
 *
 * - a date and time with no offset is UTC (the server's clock);
 * - a date and time with `Z` or `+hh:mm` is read as written;
 * - a date alone ("2026-09-28") is a calendar day, the viewer's own, never
 *   UTC midnight (which is the evening before, west of Greenwich).
 *
 * Everything is then shown in the viewer's local time by the formatters.
 */

const NAIVE_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/** The moment as a Date, or `null` when missing or unreadable. */
export function serverDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const s = value.trim()
  const day = DATE_ONLY.exec(s)
  if (day) {
    const d = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    return Number.isNaN(d.getTime()) ? null : d
  }
  const naive = NAIVE_DATE_TIME.exec(s)
  const d = new Date(naive ? `${naive[1]}T${naive[2]}Z` : s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** The moment in epoch milliseconds, or `NaN` when missing or unreadable
 *  (the same contract as `Date.parse`, for sorting and arithmetic). */
export function serverMs(value: string | null | undefined): number {
  const d = serverDate(value)
  return d ? d.getTime() : Number.NaN
}
