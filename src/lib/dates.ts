import { serverDate } from './serverTime'

/**
 * The one way the app prints a day for a person: day first, short month,
 * then the year -- "16 Sep 2026". Every screen reads its days through here,
 * so no two panels ever say one day two ways, and the browser's locale never
 * flips it to "Sep 16, 2026".
 *
 * - `year: 'auto'` drops the year when it is this year ("16 Sep"), the short
 *   form a few screens used for recent rows.
 * - `clock` adds the time after a comma, in the voice each screen already
 *   used: '12h' "16 Sep 2026, 2:05 PM", '24h' "16 Sep 2026, 14:05",
 *   'seconds' the browser's own full clock (a title attribute's exact moment).
 * - `timeZone` reads the day in that zone ('UTC' for a UTC day bucket,
 *   'America/New_York' for a check time); the viewer's own zone otherwise.
 *
 * Relative phrases ("today at 2:14 PM", "on Tuesday", "3 days ago") are not
 * dates and stay with their callers. Machine values (ISO in attributes, API
 * calls, spreadsheet exports) never pass through here.
 */

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** The month spelled out, for the day-first date lists ("October"). */
export const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

export type YearRule = 'always' | 'auto' | 'never'
export type ClockRule = false | '12h' | '24h' | 'seconds'

export interface DayOptions {
  /** 'always' (default), 'auto' (only when not this year) or 'never'. */
  year?: YearRule
  /** No clock (default), or the clock after a comma. */
  clock?: ClockRule
  /** Read the day in this IANA zone instead of the viewer's own. */
  timeZone?: string
  /** "07 Sep 2026": a zero-padded day, for a fixed-width mono column. */
  padDay?: boolean
  /** What "this year" means for `year: 'auto'` (tests pass a fixed one). */
  now?: Date
  /** Printed when the value is missing or unreadable (default "—"). */
  empty?: string
}

export interface DayParts { year: number; month: number; day: number }

/** The calendar day of `at`, in `timeZone` or the viewer's own zone. */
function dayParts(at: Date, timeZone?: string): DayParts {
  if (!timeZone) return { year: at.getFullYear(), month: at.getMonth(), day: at.getDate() }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(at)
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { year: num('year'), month: num('month') - 1, day: num('day') }
}

/** Today's calendar day in Eastern time (month 0-based): the app's "today", e.g. for report days. */
export function easternToday(now: Date = new Date()): DayParts {
  return dayParts(now, 'America/New_York')
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Today's Eastern day as the machine form, "2026-10-28": the day a closing
 *  form counts from (the API's `today_eastern`), whatever the viewer's zone. */
export function easternTodayISO(now: Date = new Date()): string {
  const p = easternToday(now)
  return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}`
}

/** The day `n` days after a machine day, as a machine day ("2026-10-28" + 365
 *  is "2027-10-28"). Calendar arithmetic only: no zone can shift it. */
export function addDaysISO(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** The clock in each screen's existing voice (times are unchanged by the
 *  day-first rule). */
export function clockText(at: Date, clock: Exclude<ClockRule, false>, timeZone?: string): string {
  if (clock === 'seconds') return at.toLocaleTimeString(undefined, timeZone ? { timeZone } : undefined)
  const opts: Intl.DateTimeFormatOptions = clock === '24h'
    ? { hour: '2-digit', minute: '2-digit', hour12: false }
    : { hour: 'numeric', minute: '2-digit' }
  if (timeZone) opts.timeZone = timeZone
  return at.toLocaleTimeString(undefined, opts)
}

/**
 * "16 Sep 2026", "16 Sep" or "16 Sep 2026, 14:05". Takes a Date or a server
 * value (read by `serverDate`, so a date alone is the viewer's calendar day
 * and a naive date-time is UTC).
 */
export function formatDay(value: Date | string | null | undefined, opts: DayOptions = {}): string {
  const { year = 'always', clock = false, timeZone, padDay = false, now = new Date(), empty = '—' } = opts
  const at = value instanceof Date ? (Number.isNaN(value.getTime()) ? null : value) : serverDate(value)
  if (!at) return empty
  const p = dayParts(at, timeZone)
  const showYear = year === 'always' || (year === 'auto' && p.year !== dayParts(now, timeZone).year)
  const day = padDay ? String(p.day).padStart(2, '0') : String(p.day)
  const text = `${day} ${MONTHS_SHORT[p.month]}${showYear ? ` ${p.year}` : ''}`
  return clock ? `${text}, ${clockText(at, clock, timeZone)}` : text
}

/**
 * "Tuesday": the weekday name of a day, for the near past ("decided on
 * Tuesday"). English whatever the browser's locale, like every other word the
 * app prints; a weekday carries no month, so no order can flip.
 */
export function formatWeekday(at: Date): string {
  return at.toLocaleDateString('en-US', { weekday: 'long' })
}

/** "Oct 2024": a month with no day ("Formerly Example Health (until Oct 2024)"). */
export function formatMonthYear(value: Date | string | null | undefined, { empty = '—' }: { empty?: string } = {}): string {
  const at = value instanceof Date ? (Number.isNaN(value.getTime()) ? null : value) : serverDate(value)
  if (!at) return empty
  return `${MONTHS_SHORT[at.getMonth()]} ${at.getFullYear()}`
}

/**
 * Three day-first lists (Day / Month / Year, as the strings of their chosen
 * rows) read as one machine day, `YYYY-MM-DD`, for a form (`DayFields`):
 * nothing chosen is ('', no problem); a half-chosen day, one not on the
 * calendar or one after `max` is ('', the words that say why). `afterMax` is
 * the words for a day after `max` when `max` is not today (a closing day
 * picked ahead).
 */
export function readDay(
  d: string, m: string, y: string, max: string,
  afterMax = 'That day has not come yet. Choose today or earlier.',
): { value: string; problem: string | null } {
  if (!d && !m && !y) return { value: '', problem: null }
  if (!d || !m || !y) return { value: '', problem: 'Choose the day, the month and the year, or clear them.' }
  const day = Number(d), month = Number(m), year = Number(y)
  const real = new Date(year, month - 1, day)
  if (real.getFullYear() !== year || real.getMonth() !== month - 1 || real.getDate() !== day) {
    return { value: '', problem: `There is no ${day} ${MONTHS_SHORT[month - 1]} ${year}. Choose another day.` }
  }
  const value = `${year}-${pad2(month)}-${pad2(day)}`
  if (value > max) return { value: '', problem: afterMax }
  return { value, problem: null }
}
