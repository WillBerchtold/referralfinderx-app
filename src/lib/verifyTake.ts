import { answerWord } from './columns'
import { MONTHS_SHORT, formatDay } from './dates'
import type { ChangeRequestVerification, TakeChoice, VerificationField } from './types'

/**
 * The reviewer's check, as logic -- what each checked field offers, and the
 * approve body's `take` (shared with the API:
 * `{ take: { <field>: "verified" | "typed" } }`, never a value). Drawn by
 * components/VerifiedPanel.tsx; sent by pages/ReviewQueue.tsx.
 */

const EASTERN = 'America/New_York'
const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_ONLY = /^(\d{4})-(\d{2})$/

/**
 * A check time as `7 Oct 2026`, read in America/New_York -- the same shape as
 * the office insurance line. A bare `YYYY-MM-DD` (the API's `credit_date`,
 * already an Eastern day) prints as that day. A string that is not a date
 * prints as it arrived, so a bad timestamp reads wrong rather than crashing.
 */
export const formatCheckedDate = (checkedAt: string): string => {
  const day = DAY_ONLY.exec(checkedAt)
  // Noon UTC is the same calendar day in New York.
  const at = day
    ? new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12))
    : new Date(checkedAt)
  if (Number.isNaN(at.getTime())) return checkedAt
  return formatDay(at, { timeZone: EASTERN })
}

/** `2026-09` as `Sep 2026`; anything else as it arrived. */
export const formatReportedMonth = (month: string): string => {
  const m = MONTH_ONLY.exec(month.trim())
  if (!m) return month
  const index = Number(m[2]) - 1
  return index >= 0 && index < 12 ? `${MONTHS_SHORT[index]} ${m[1]}` : month
}

/** Job states in which the check has not come back yet. */
export const CHECKING_STATES = new Set(['queued', 'checking'])

/** Still being checked inside its window: Approve waits (never a dead button). */
export const isBeingChecked = (v: ChangeRequestVerification | undefined | null): boolean =>
  !!v && v.fields.length === 0 && CHECKING_STATES.has(v.state) && !v.late

/** Fields compared on their digits alone: `(262) 555-0171` and
 *  `262.555.0171` are the same number. */
export const DIGIT_FIELDS = new Set(['phone', 'fax'])

/** Values another clinic can report (two touches); the rest the check reads. */
export const isClinicReportable = (field: string) =>
  field === 'new_patients' || field === 'spanish' || field === 'booking_delay'
  || field === 'age_ranges' || field.startsWith('insurance')

/** Shown for information on a new office, never taken. */
export const NEVER_TAKEN = new Set(['clinicians'])

export const SPECIALTY_ITEM = /^specialty\.(\d+)$/

/** The three-answer fields: stored as `accepted` / `declined` / `unknown`. */
const isAnswerField = (field: string) => field === 'new_patients' || field === 'spanish' || field.startsWith('insurance.')

/** The words a stored answer prints as, the same words the API's report
 *  value uses (`clinic_reports.value_words`): "Not taking new patients",
 *  "Speaks Spanish", "Doesn't accept". */
const ANSWER_PHRASES: Record<'new_patients' | 'spanish', Record<'accepted' | 'declined', string>> = {
  new_patients: { accepted: 'Taking new patients', declined: 'Not taking new patients' },
  spanish: { accepted: 'Speaks Spanish', declined: 'Does not speak Spanish' },
}

/**
 * A typed value as the reviewer reads it: a three-answer field's stored code
 * (`accepted`) in words, never the raw token; anything else as typed.
 */
export function typedWords(field: string, raw: string): string {
  if (!isAnswerField(field)) return raw
  const v = raw.trim().toLowerCase()
  if (v !== 'accepted' && v !== 'declined' && v !== 'unknown') return raw
  if (field.startsWith('insurance.')) return answerWord('insurance', v)
  const key = field as 'new_patients' | 'spanish'
  return v === 'unknown' ? answerWord(key, v) : ANSWER_PHRASES[key][v]
}

/** A three-answer value, token or words, as its token; null when it reads as neither. */
function answerToken(field: string, value: string): string | null {
  const v = value.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ')
  if (v === 'accepted' || v === 'declined' || v === 'unknown') return v
  if (v === 'not sure') return 'unknown'
  if (field.startsWith('insurance.')) {
    if (v.startsWith("doesn't accept") || v.startsWith('does not accept')) return 'declined'
    if (v.startsWith('accepts')) return 'accepted'
    return null
  }
  const key = field as 'new_patients' | 'spanish'
  for (const code of ['accepted', 'declined'] as const) {
    if (v === ANSWER_PHRASES[key][code].toLowerCase() || v === answerWord(key, code).toLowerCase()) return code
  }
  return null
}

/** A value as it reads, with any HTML entity the API delivered (`&amp;`)
 *  decoded, so a row and its tick box's name say "Quenby & Pellacourt". */
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: '\u00a0' }
export function plain(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
}

const comparable = (field: string, raw: string): string => {
  const value = plain(raw)
  if (isAnswerField(field)) {
    const token = answerToken(field, value)
    if (token) return token
  }
  if (DIGIT_FIELDS.has(field)) {
    const digits = value.replace(/\D/g, '')
    return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
  }
  let v = value.trim().replace(/\s+/g, ' ').toLowerCase()
  if (field === 'website') v = v.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
  return v
}

/** Whether the checked value and the typed value say the same thing. */
export const sameValue = (field: string, checked: string, typed: string): boolean =>
  comparable(field, checked) === comparable(field, typed)

/** What the request typed for this field: the API's `typed`, else the payload's. */
export const typedOf = (f: VerificationField, payload: Record<string, unknown>): string | null => {
  if (typeof f.typed === 'string' && f.typed.trim() !== '') return f.typed
  // `specialty.<i>` (the check's name) is the payload's `specialties[i]`, or
  // its single `specialty` for the main one.
  const item = SPECIALTY_ITEM.exec(f.field)
  if (item) {
    const i = Number(item[1])
    const list = payload.specialties
    if (Array.isArray(list) && typeof list[i] === 'string') return list[i] as string
    return i === 0 && typeof payload.specialty === 'string' ? payload.specialty : null
  }
  const raw = payload[f.field]
  return typeof raw === 'string' ? raw : null
}

/** A verified field whose checked value differs from what was typed. */
export const differsFromTyped = (f: VerificationField, payload: Record<string, unknown>): boolean => {
  const typed = typedOf(f, payload)
  return f.value !== '' && typed !== null && typed.trim() !== '' && !sameValue(f.field, f.value, typed)
}

/** A field the reviewer may choose for: verified, differing, takeable. */
export const offersChoice = (f: VerificationField, payload: Record<string, unknown>): boolean =>
  f.status === 'verified' && !NEVER_TAKEN.has(f.field) && !SPECIALTY_ITEM.test(f.field)
  && differsFromTyped(f, payload)

/** A new office's found values: every verified value but the clinicians. */
export const foundOf = (v: ChangeRequestVerification): VerificationField[] =>
  v.fields.filter((f) => f.status === 'verified' && f.value.trim() !== '' && !NEVER_TAKEN.has(f.field))

export const isNewOffice = (changeType: string | undefined, v: ChangeRequestVerification) =>
  changeType === 'add_office' && foundOf(v).length > 0

/**
 * The approve body's `take`, from the reviewer's choices. A new office sends
 * one entry per found value (ticked unless unticked); any other request sends
 * only the fields a choice was made on, and only where a choice was offered.
 */
export function takeFor(
  changeType: string | undefined,
  v: ChangeRequestVerification | undefined | null,
  choices: Record<string, TakeChoice>,
  payload: Record<string, unknown> = {},
): Record<string, TakeChoice> {
  if (!v) return {}
  const take: Record<string, TakeChoice> = {}
  if (isNewOffice(changeType, v)) {
    for (const f of foundOf(v)) take[f.field] = choices[f.field] ?? 'verified'
    return take
  }
  for (const f of v.fields) {
    const choice = choices[f.field]
    if (choice && offersChoice(f, payload)) take[f.field] = choice
  }
  return take
}

/**
 * The checked value each taken field will write, where it differs from what
 * was typed: the request's own list reads the typed value struck beside it,
 * as a taken correction always has.
 */
export function takenValues(
  changeType: string | undefined,
  v: ChangeRequestVerification | undefined | null,
  choices: Record<string, TakeChoice>,
  payload: Record<string, unknown>,
): Record<string, string> {
  const take = takeFor(changeType, v, choices, payload)
  const out: Record<string, string> = {}
  for (const f of v?.fields ?? []) {
    if (take[f.field] !== 'verified' || !differsFromTyped(f, payload)) continue
    out[ledgerKey(f.field, payload) ?? f.field] = f.value
  }
  return out
}

/**
 * Where a checked field reads in the request's own list: `specialty.<i>` is
 * the payload's `specialty` (the main one) or the `specialties.<i>` item of
 * its list; every other field is its own row. Null for a specialty item the
 * payload has no row for.
 */
export function ledgerKey(field: string, payload: Record<string, unknown>): string | null {
  const item = SPECIALTY_ITEM.exec(field)
  if (!item) return field
  const i = Number(item[1])
  if (Array.isArray(payload.specialties)) return `specialties.${i}`
  return i === 0 ? 'specialty' : null
}
