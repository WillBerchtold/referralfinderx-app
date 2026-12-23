import { createElement, Fragment } from 'react'
import type { ReactNode } from 'react'
import type { HistoryChangeType, HistoryEvent, HistoryOutcome } from './types'
import type { PillIntent } from '../ui/statusIntent'
import PersonName from '../ui/PersonName'
import { ENGINE_NAME, isEngineName, isSystemName } from './systemActor'
import { serverDate } from './serverTime'
import { hiddenPattern, resolveHiddenWords } from './engineCreditRule'
import { clockText, easternTodayISO, formatDay, formatWeekday } from './dates'

/**
 * Shared vocabulary for the two history surfaces — the section on a provider
 * record and the org-wide changelog. Both name the same things, so the names
 * live in one place rather than being written twice and drifting.
 */

/** The change types the API accepts; it refuses anything else. */
export const CHANGE_TYPES: HistoryChangeType[] = [
  'update', 'bulk_update', 'add_office', 'add_offices', 'close_office', 'reopen_office', 'direct_edit',
  'harvest_apply', 'clinic_seed', 'clinic_list',
]

/**
 * The internal names are not shown. "bulk_update" is what the payload calls it;
 * "Bulk update" is what the person reviewing the trail calls it.
 */
export const CHANGE_TYPE_LABEL: Record<string, string> = {
  update: 'Field update',
  bulk_update: 'Bulk update',
  add_office: 'New office',
  add_offices: 'New practice',
  close_office: 'Closure',
  reopen_office: 'Reopening',
  // Never went through review -- a steward's own edit, written straight to the
  // record. The server's summary for one of these already reads "Edited
  // directly by …", so this label is only ever seen beside it, in a filter, or
  // in the changelog's Change type column.
  direct_edit: 'Direct edit',
  // A value the data hygiene engine wrote straight to the record; the
  // server's summary sentence names the engine and nothing else.
  harvest_apply: 'Automatic update',
  // The ages seed's own row: a
  // clinic's ages set from its own notes and Pedi marks. Never in the review
  // queue (UNREVIEWED_CHANGE_TYPES server-side).
  clinic_seed: "Set from the clinic's own records",
  // An office that Load a spreadsheet added to the clinic's own directory
  // from the list it sent. Written by the match, never
  // by a person and never by the engine; its row reads "Added from your list
  // on {day}" (`clinicListLine`). Lower-cased, this label also ends the Show
  // details button's name ("of the office from your list on 17 Oct 2026").
  clinic_list: 'Office from your list',
}

export const changeTypeLabel = (key: string) =>
  CHANGE_TYPE_LABEL[key] ?? key.replace(/_/g, ' ')

/**
 * What Directory history's Change type filter writes in the address bar: a
 * plain word, never the payload's own name (`?type=automatic`, not
 * `?type=harvest_apply`). `changeTypeFromParam` reads it
 * back, and still reads an old link's internal name.
 */
export const CHANGE_TYPE_SLUG: Record<HistoryChangeType, string> = {
  update: 'field-update',
  bulk_update: 'bulk-update',
  add_office: 'new-office',
  add_offices: 'new-practice',
  close_office: 'closure',
  reopen_office: 'reopening',
  direct_edit: 'direct-edit',
  harvest_apply: 'automatic',
  clinic_seed: 'clinic-records',
  clinic_list: 'your-list',
}

/** The change type a `?type=` value names (its slug, or an old link's
 *  internal name), or '' for anything else. */
export function changeTypeFromParam(value: string): HistoryChangeType | '' {
  const v = value.trim().toLowerCase()
  for (const t of CHANGE_TYPES) if (CHANGE_TYPE_SLUG[t] === v || t === v) return t
  return ''
}

export const OUTCOME_LABEL: Record<HistoryOutcome, string> = {
  approved: 'Approved',
  rejected: 'Rejected',
  // A direct edit was never reviewed, so "approved" would claim a step that
  // never happened -- this says only that the directory now reflects it.
  applied: 'Applied',
}

export const outcomeIntent = (outcome: HistoryOutcome): PillIntent =>
  outcome === 'rejected' ? 'declined' : 'accepted'

/**
 * Human names for office fields, shared by OfficeDetailPanel and the history
 * timeline, which name the same fields: two copies of this map would be two
 * chances for a change request to describe a field one way while the record
 * of it describes the field another.
 */
export const FIELD_LABELS: Record<string, string> = {
  provider_name: 'Office name',
  /** A person's change to the office's place on the map (the server's fixed words, never the numbers). */
  place: 'Place on the map',
  specialty: 'Specialty',
  /** Several specialties, the main one first. */
  specialties: 'Specialties',
  subspecialty: 'Subspecialty',
  location: 'Town',
  region: 'Region',
  address: 'Address',
  address_line: 'Address',
  phone: 'Phone',
  fax: 'Fax',
  booking_delay: 'Wait time',
  website: 'Website',
  new_patients: 'New patients',
  // Kept for requests and history filed before the Pedi mark left the forms:
  // the key still names the old mark.
  pedi: 'Pediatric',
  // Ages seen: the review queue's and history's
  // one name for the `age_ranges` payload key. The clear flag is not a row of
  // its own; it is named here only so a fallback never prints its key.
  age_ranges: 'Ages seen',
  age_ranges_cleared: 'Clear all ages',
  spanish: 'Spanish spoken',
  notes: 'Notes',
  referral_notes: 'Referral notes',
  closure_reason: 'Reason for closing',
}

/** What the wait is, under the box that asks for it: the words alone could mean minutes in the waiting room. */
export const WAIT_TIME_HINT = 'How long a new patient waits for a visit, such as 2 to 3 weeks.'

/** First letter up, the rest as written -- for a key we have no name for. */
const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * A named field, or the key made presentable. The fallback capitalizes: every
 * name in the map above does, and an unnamed key reading "referral notes"
 * beside "Location" looks like a bug rather than like a field nobody has named
 * yet.
 */
export const fieldLabel = (key: string) =>
  FIELD_LABELS[key] ?? sentenceCase(key.replace(/_/g, ' '))

/* --- Plain phrasing --------------------------------------------------------
 *
 * The queue and the trail describe the same events -- one before the decision,
 * one after -- and both are read rather than parsed. Everything below is the
 * reading form, and it lives here rather than on either surface so the two
 * cannot drift into describing one event two ways.
 */

/**
 * Small numbers as words. Prose spells its counts: "three offices", not
 * "3 offices". Past twelve the word is longer than the figure it replaces and
 * stops earning its place, so the figure comes back. Zero is "no", which is how
 * the sentence that needs it reads.
 *
 * For counts inside a sentence only. A count standing on its own -- the Nº in a
 * gutter, the total on a section rule -- is the mono voice's job and stays a
 * figure.
 */
const NUMBER_WORDS = [
  'no', 'one', 'two', 'three', 'four', 'five', 'six',
  'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
]

export function spellCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n)
  const whole = Math.floor(n)
  return whole < NUMBER_WORDS.length ? NUMBER_WORDS[whole] : whole.toLocaleString()
}

const SMALL_ORDINALS = [
  '', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth',
]

/** "Third", for a place in a queue somebody is reading their way down. Past
 *  ninth the word stops helping and the figure is clearer. */
export const spellOrdinal = (n: number) => {
  if (n > 0 && n < SMALL_ORDINALS.length) return SMALL_ORDINALS[n]
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix}`
}

/**
 * The name every one of these offices shares, or null when they do not all
 * share one. A bulk edit is one practice's sites, so the practice is its name.
 */
export function practiceName(offices: { provider_name: string }[]): string | null {
  if (offices.length === 0) return null
  const [first, ...rest] = offices
  return rest.every((o) => o.provider_name === first.provider_name) ? first.provider_name : null
}

/**
 * What a request asked for, as prose rather than as a tracked mono label.
 *
 * `changeTypeLabel` names the type for a filter menu or for a column headed
 * "Change type", where the header supplies the grammar. A row that narrates has
 * no header to lean on, so it gets a phrase that opens a sentence: "A bulk
 * update across twelve locations, submitted by ...".
 *
 * Deliberately outcome-neutral, and deliberately not past tense. In the trail
 * the badge beside it says whether the request was approved, and a rejected one
 * changed nothing; in the queue most rows are still pending, so nothing has
 * happened yet at all. This names what was asked for, never what happened.
 *
 * `offices` is how many records the request reaches -- sites, for a new
 * practice. `details` is how many fields it carries, and is the queue's
 * question: a reviewer deciding on a field update wants to know how much of the
 * record it moves. The trail omits it, because by then the changes themselves
 * are listed underneath.
 */
export function changeSentence(changeType: string, offices: number, details?: number): string {
  const across = `${spellCount(offices)} ${offices === 1 ? 'office' : 'offices'}`
  const carried =
    details === undefined || details <= 0
      ? ''
      : `, ${spellCount(details)} ${details === 1 ? 'detail' : 'details'}`

  switch (changeType) {
    case 'update':
      return (offices > 1 ? `A field update across ${across}` : 'A field update') + carried
    case 'bulk_update':
      // "Locations", not "offices", here -- a bulk edit is one practice's
      // sites, and "sites" is what a reader hears as "locations", not the
      // generic "offices" the shared `across` phrase otherwise says.
      return (offices > 1 ? `A bulk update across ${spellCount(offices)} locations` : 'A bulk update') + carried
    case 'add_office':
      return 'A new office'
    case 'add_offices':
      return offices > 1 ? `A new practice of ${spellCount(offices)} locations` : 'A new practice'
    // A closure and a reopening are changes of state, not edits: the payload
    // they carry is the reason, and counting it as a "detail" would be noise.
    case 'close_office':
      return offices > 1 ? `A closure across ${across}` : 'A closure'
    case 'reopen_office':
      return offices > 1 ? `A reopening across ${across}` : 'A reopening'
    // Never a request to begin with -- a steward wrote straight to the record.
    // The event's own summary ("Edited directly") and the byline
    // HistoryEventDetail adds to it ("by <PersonName>") carry the rest.
    case 'direct_edit':
      return 'A direct edit'
    // No account proposed or decided it -- the data hygiene engine filled
    // it. The server's summary sentence names the engine and nothing else.
    case 'harvest_apply':
      return 'An automatic update'
    // An office the clinic's own list added. The line
    // under it says where it came from and when (`clinicListLine`).
    case 'clinic_list':
      return 'A new office'
    default:
      return sentenceCase(changeType.replace(/_/g, ' ')) + carried
  }
}

/**
 * The name the server records as a fill's verifier and submitter: the
 * ReferralFinderX data hygiene engine (an older API answer may still say
 * "Harvest pipeline" -- `isEngineName` reads both). Matched here so the surfaces that print it can
 * say "the ReferralFinderX data hygiene engine" in a sentence.
 */
export const ENGINE_VERIFIER = ENGINE_NAME

/** The verified line's phrase for the engine, under either of its names. */
const ENGINE_PHRASE = `by the ${ENGINE_NAME}`

/** "by Dana Whitmore", or "by the ReferralFinderX data hygiene engine" -- for
 *  the verified line. The string form stays for tooltips and screen-reader
 *  text; a visible line renders `VerifierPhrase` below. */
export function verifierPhrase(name: string | null | undefined): string {
  if (!name) return ''
  // The engine under either name. The API names the engine wherever an
  // older row named a collector; any other name is a person's.
  return isSystemName(name) ? ENGINE_PHRASE : `by ${name}`
}

/**
 * `verifierPhrase`'s JSX sibling: "by <PersonName>", from the same parts, so
 * the visible verified line names the person the way every other line does.
 * The engine reads as the plain phrase; an empty name renders nothing.
 */
export function VerifierPhrase({ name }: { name: string | null | undefined }): ReactNode {
  if (!name) return null
  if (isSystemName(name)) return verifierPhrase(name)
  return createElement(Fragment, null, 'by ', createElement(PersonName, { name }))
}

/** The fill summary the API writes. */
export const ENGINE_SUMMARY = `Applied by the ${ENGINE_NAME}. Not a user-submitted request.`

/** The part of `ENGINE_SUMMARY` left to say once a line above it has already
 *  named the engine (Directory history's card). */
export const ENGINE_NOT_A_REQUEST = 'Not a user-submitted request.'

/**
 * The change types only the system writes -- no signed-in route makes one
 * (the API keeps the same list). One of these with
 * no submitter is the engine's own work, never a deleted account's: without
 * this, the ages seed rows would read "Submitted by someone no longer
 * listed".
 */
export const SYSTEM_CHANGE_TYPES: readonly string[] = ['harvest_apply', 'clinic_seed', 'clinic_list']

/**
 * The system-only change types that are NOT the engine's work (the API's
 * `NOT_ENGINE_SYSTEM_TYPES`). A `clinic_list`
 * row is an office the clinic's own list added: it never
 * reads as the data hygiene engine and never as a deleted account's
 * ("someone no longer listed"); it reads "Added from your list on {day}".
 */
export const NOT_ENGINE_SYSTEM_TYPES: readonly string[] = ['clinic_list']

/** Whether a history event is an office added from the clinic's own list. */
export const isClinicListEvent = (event: Pick<HistoryEvent, 'change_type'>): boolean =>
  event.change_type === 'clinic_list'

/** What the server writes as a `clinic_list` row's summary, word for word. */
export const CLINIC_LIST_SUMMARY = 'Added from your list'

/** A `clinic_list` row's one line: "Added from your list on 17 Oct 2026"
 *  in the app's office history. The day is the day it was applied. */
export const clinicListLine = (event: { decided_at: string | null; submitted_at: string }): string =>
  `${CLINIC_LIST_SUMMARY} on ${formatDay(decidedOn(event))}`

/**
 * A `clinic_list` row's status marks in the office card's plain words: the
 * payload carries the stored codes (`pedi` and `spanish` as accepted /
 * declined / unknown), which would otherwise read "Pediatric unknown" and
 * "Spanish spoken accepted". Each reads under its plain name as
 * Yes, No or Not recorded (their list said nothing about it).
 */
const CLINIC_LIST_MARK_LABELS: Record<string, string> = {
  pedi: 'Sees children',
  spanish: 'Spanish spoken',
  new_patients: 'New patients',
}

/** The plain name of a `clinic_list` row's field, or null for a field that is not a status mark. */
export const clinicListMarkLabel = (field: string): string | null => CLINIC_LIST_MARK_LABELS[field] ?? null

/** A `clinic_list` status mark's stored code in words: Yes, No or Not recorded. */
export function clinicListMarkWord(value: string | null | undefined): string {
  const v = (value ?? '').trim().toLowerCase()
  return v === 'accepted' ? 'Yes' : v === 'declined' ? 'No' : 'Not recorded'
}

/**
 * Whether a history event is the data hygiene engine's own: a fill
 * (`harvest_apply`), a system-only kind with no submitter (`clinic_seed`), or
 * any row the engine is recorded as submitting. Such an entry names the
 * engine once: no person's byline beside it and no "Where this came from"
 * box under it -- the clinic reader is told the value, the engine and the
 * day, and nothing else.
 */
export const isEngineEvent = (event: Pick<HistoryEvent, 'change_type' | 'submitted_by'>): boolean =>
  event.change_type === 'harvest_apply'
  || (!NOT_ENGINE_SYSTEM_TYPES.includes(event.change_type) && (
    isEngineName(event.submitted_by)
    || (SYSTEM_CHANGE_TYPES.includes(event.change_type) && !event.submitted_by)
  ))

/**
 * Whether an engine event keeps its own summary rather than the engine's
 * sentence: a clinic seed's summary is a fixed, reviewed line ("Ages
 * corrected from ..."), shown under its label "Set from the clinic's own
 * records". It names no collector or tool; a
 * row the server sealed already arrives as the engine sentence.
 */
export const keepsOwnSummary = (event: Pick<HistoryEvent, 'change_type' | 'summary'>): boolean =>
  event.change_type === 'clinic_seed' && Boolean(event.summary) && event.summary !== ENGINE_SUMMARY

/**
 * An engine event's summary as the reader sees it: the server's sentence
 * through `shownSummary`, or the engine sentence when the server sent none,
 * so the entry still names the engine once. With `engineNamedAbove` (the host
 * line already said "Applied by the ReferralFinderX data hygiene engine"),
 * only "Not a user-submitted request." is left to say.
 */
export function engineSummary(summary: string, engineNamedAbove = false): string {
  if (engineNamedAbove) return ENGINE_NOT_A_REQUEST
  return shownSummary('harvest_apply', summary) || ENGINE_SUMMARY
}

/**
 * What a clinic reader never sees on an engine fill (the reader gets the
 * value and one note naming the data hygiene engine and a date): a credit to
 * anyone but the engine, the batch or trial it ran in, the pages it read, and
 * any extra word the deployment names in `VITE_ENGINE_HIDDEN_WORDS`
 * (src/lib/engineCreditRule.ts). A value that is not a list of plain words
 * stops the build and the dev server (vite.plugins.ts).
 */
export const ENGINE_HIDDEN: RegExp = hiddenPattern(ENGINE_NAME, resolveHiddenWords(import.meta.env.VITE_ENGINE_HIDDEN_WORDS))

/** One name in a list of changed fields: "Phone, Booking" or "Booking delay across 3 offices". */
const OLD_WAIT_NAMES = /(?<=^|, )Booking(?: delay)?(?=$|, | across \d+ offices?$)/g

/**
 * A fill's summary as the reader sees it. The server now writes "Applied by
 * the ReferralFinderX data hygiene engine. Not a user-submitted request."
 * An older answer, or a row stored before the rename, may still
 * say "from the harvest pipeline" -- read as the new words -- and may carry a
 * bracket naming who collected, checked and applied it, which is dropped. A
 * summary that still credits anyone else or names a page after that is
 * replaced by the engine sentence. A suggested change's summary lists the
 * fields by the names they had that day, so a wait stored under an old name
 * reads as "Wait time", as its row does. Every other change type's summary
 * prints as sent. `hidden` is the rule (`ENGINE_HIDDEN` unless a test passes its own).
 */
export function shownSummary(changeType: string, summary: string, hidden: RegExp = ENGINE_HIDDEN): string {
  if (changeType === 'update' || changeType === 'bulk_update') return summary.replace(OLD_WAIT_NAMES, fieldLabel('booking_delay'))
  if (changeType !== 'harvest_apply') return summary
  const shown = summary
    .replace(/\bfrom the harvest pipeline\b/gi, ENGINE_PHRASE)
    .replace(/\bthe harvest pipeline\b/gi, `the ${ENGINE_NAME}`)
    .replace(/\bharvest pipeline\b/gi, ENGINE_NAME)
    .replace(/\s*\([^)]*\)/g, (bracket) => (hidden.test(bracket) ? '' : bracket))
  return hidden.test(shown) ? ENGINE_SUMMARY : shown
}

/**
 * `16 Sep 2026`: day, short month, year -- the shape the office insurance
 * line prints ("Insurance verified 16 Sep 2026 by the ReferralFinderX data
 * hygiene engine"), and every date in the app (`formatDay`).
 */
export function dayMonthYear(iso: string | null): string {
  return formatDay(iso)
}

/**
 * The closed-day row of a close event, as its term and
 * value. An approved closing whose day was ahead reads "Closes 15 Nov 2026"
 * until it takes effect, then "Closed 15 Nov 2026 by Data hygiene engine"
 * (the approver's line is unchanged). A closing day that ended without
 * closing the office never says either: "Closing day canceled" (a steward
 * canceled it) or "Closing day no longer needed" (the office was closed
 * another way first), with its day. Any other closed day reads "Closed on
 * 15 Nov 2026".
 */
export function closedDayRow(event: Pick<HistoryEvent, 'closure'>): { term: string; value: string } | null {
  const closure = event.closure
  const ahead = closure?.takes_effect_on ?? null
  if (ahead) {
    if (closure?.schedule_ended) {
      return { term: SCHEDULE_ENDED[closure.schedule_ended] ?? SCHEDULE_ENDED.dropped, value: formatDay(ahead) }
    }
    const by = closure?.applied_by ?? null
    return by ? { term: 'Closed', value: `${formatDay(ahead)} by ${by}` } : { term: 'Closes', value: formatDay(ahead) }
  }
  return closure?.closed_on ? { term: 'Closed on', value: formatDay(closure.closed_on) } : null
}

/** How a closing day that ended without closing the office reads. */
const SCHEDULE_ENDED: Record<string, string> = {
  cancelled: 'Closing day canceled',
  dropped: 'Closing day no longer needed',
}

/**
 * A close request's day in the review queue, which knows the request but not
 * what became of a closing day after approval (the history does). Pending: a
 * day still ahead (Eastern) "Closes 15 Nov 2026", any other "Closed on". Once
 * decided, a day that was ahead of the decision may since have been applied,
 * canceled or dropped, so it reads neutrally, "Closing day 15 Nov 2026";
 * any other "Closed on".
 */
export function requestClosedDay(
  day: string,
  decision: { status: string; processed_at: string | null } = { status: 'Pending', processed_at: null },
  today: string = easternTodayISO(),
): { term: string; value: string } {
  const value = formatDay(day)
  if (decision.status === 'Pending') return { term: day > today ? 'Closes' : 'Closed on', value }
  const decided = serverDate(decision.processed_at)
  const decidedDay = decided ? easternTodayISO(decided) : today
  return { term: day > decidedDay ? 'Closing day' : 'Closed on', value }
}

/**
 * When something happened, in the words someone would say out loud: "today at
 * 14:14", "yesterday at 09:03", "on Tuesday", "on 12 Mar". The clock is the
 * 24-hour one the top bar and Logs print (one clock everywhere).
 * Written to sit after a verb -- "decided by Sam Lee on Tuesday", "proposed by
 * Dana Whitmore today at 14:14" -- so the near forms carry no preposition and the far ones
 * do, and it stays lower case for mid-sentence use.
 *
 * No seconds, and no clock at all past yesterday: a decision read months later
 * happened on a day, not at an instant. `historyTimestamp` still holds the
 * exact moment for the title attribute, where the reader has asked for it.
 *
 * `year: 'always'` prints the year on a far date even in this year ("on 27 Sep
 * 2026"), for a line read beside a `historyDate` that carries it, so the two
 * dates match (Updates and data's review head).
 *
 * `historyDate` stays the tabular form. A Date column and a timeline's leading
 * date want the same shape on every row, which is the one thing a relative
 * phrase cannot promise.
 */
export function whenText(iso: string | null, { year = 'auto' }: { year?: 'auto' | 'always' } = {}): string {
  const at = serverDate(iso)
  if (!at) return 'at an unrecorded time'

  const now = new Date()
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000)

  if (days === 0 || days === 1) return `${days === 0 ? 'today' : 'yesterday'} at ${clockText(at, '24h')}`
  // A weekday name is only unambiguous until it comes round again. Past that --
  // and for anything dated forward by a skewed clock -- the date itself, day
  // first ("on 1 Sep", "on 1 Sep 2025"), as every date in the app reads.
  if (days > 1 && days < 7) return `on ${formatWeekday(at)}`
  return `on ${formatDay(at, { year, now })}`
}

/** A day, for a trail read months later: "16 Sep 2026". The clock time is
 *  noise at that range. */
export function historyDate(iso: string | null): string {
  return formatDay(iso)
}

/**
 * A fixed-width instrument reading: "27 Aug 2026, 14:12".
 *
 * For the audit log and the PHI review queue, and nowhere else. Those two are
 * the one place where an exact moment is the point rather than noise, so they
 * keep the mono voice -- but a raw `toLocaleString()` changes width row to row
 * and carries seconds nobody reads, which makes a column of them look like
 * console output. A zero-padded day and a 24-hour clock so the rows
 * align, and `whenText` for every other surface.
 */
export function logStamp(iso: string | null): string {
  return formatDay(iso, { clock: '24h', padDay: true })
}

/** The full stamp, for the title attribute where the exact moment matters, on
 *  the app's one 24-hour clock: "16 Sep 2026, 14:05:33". */
export function historyTimestamp(iso: string | null): string {
  const at = serverDate(iso)
  if (!at) return 'Not recorded'
  const two = (n: number) => String(n).padStart(2, '0')
  return `${formatDay(at)}, ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`
}

/**
 * When the decision landed, falling back to submission. A decided request always
 * carries `decided_at`; the fallback keeps a row from reading "—" if one ever
 * does not, rather than dropping it out of the order it was sorted into.
 */
export const decidedOn = (event: { decided_at: string | null; submitted_at: string }) =>
  event.decided_at ?? event.submitted_at
