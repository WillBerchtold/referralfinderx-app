import type { AgeBand, AgeMatch } from '../../lib/types'

// ─── The patient's age ──────────────────────────────────────────────────────
//
// Kept apart from Search.tsx so the search page's age picker and
// the Every office list read one copy of the rules and of the divider words.

/** The box's unit switch: months only under 3 ("Exact age"). */
export type AgeUnit = 'years' | 'months'

/** "90 or older": the one value sent for any age from 90 up, so
 *  no identifying age (Safe Harbor: over 89) reaches the URL, the logs or
 *  the analytics event. */
export const NINETY_OR_OLDER_MONTHS = 1080

/** The query range for each quick choice, exactly as the server reads them. */
export const BAND_RANGE: Record<AgeBand, { from: number; under?: number }> = {
  child: { from: 0, under: 216 },
  adult: { from: 216 },
}

export const DECIMAL_REFUSAL = 'Enter whole years (for example 17), or months for a child under 3 (for example 20).'
export const NOT_WHOLE_REFUSAL = 'Enter the age as a whole number.'
export const MONTHS_UNDER_THREE = 'For a child under 3, enter the age in months (for example 20).'
export const YEARS_FROM_THREE = 'From age 3 up, enter the age in years.'

export interface AgeQuery { from: number; under?: number; label: string }

/**
 * What the Patient's age box asks for, or its plain-words refusal, or null
 * for an empty box. Whole numbers of completed years or months only: the box
 * floors and never rounds (a patient of 17 years 11 months is typed as 17),
 * and a decimal is refused. Under 3, months only -- office bounds under 2
 * years are month-precise, so "1 year" for a 20-month-old would falsely
 * match "Birth through 17 months". Months send [a, a+1); years send
 * [12Y, 12Y+12); any age from 90 years sends 1080 with no upper bound.
 */
export function parsePatientAge(raw: string, unit: AgeUnit): AgeQuery | { refusal: string } | null {
  const text = raw.trim()
  if (text === '') return null
  if (/^\d*[.,]\d+$/.test(text) || /^\d+[.,]$/.test(text)) return { refusal: DECIMAL_REFUSAL }
  if (!/^\d+$/.test(text)) return { refusal: NOT_WHOLE_REFUSAL }
  const n = Number(text)
  if (unit === 'months') {
    if (n >= 36) return { refusal: YEARS_FROM_THREE }
    return { from: n, under: n + 1, label: `Age ${n} ${n === 1 ? 'month' : 'months'}` }
  }
  if (n < 3) return { refusal: MONTHS_UNDER_THREE }
  if (n >= 90) return { from: NINETY_OR_OLDER_MONTHS, label: 'Age 90 or older' }
  return { from: n * 12, under: n * 12 + 12, label: `Age ${n}` }
}

/**
 * The tier dividers, drawn by the client from
 * `age_match` in sort order, with no count. The first tier, the matches,
 * has none. `likely` names the office's own mark: "Sees children" on a child
 * query, "Does not see children" on an adult one -- read off the row's own
 * label. Age 18 is an adult age (the API's `PEDI_YES_TOP`, 216 months): an
 * exact age of 18 is `likely` only under a "does not see children" mark; a
 * "sees children" mark is not `likely` there.
 * The clinician and not-pediatric lines are in plain words.
 */
export const TIER_DIVIDER: Record<AgeMatch, string> = {
  match: '',
  likely: '',
  partial: 'Sees part of this age group',
  via_clinician: 'A clinician here sees this age. Confirm with the office.',
  clinician_conflict: 'A clinician here sees this age; the office lists different ages',
  not_recorded: 'Ages not recorded, call to check',
  marked_not_pediatric: "Doesn't see children (ages not confirmed)",
}

export function tierDivider(tier: AgeMatch | null | undefined, rowLabel: string | null | undefined, adultQuery: boolean): string {
  if (!tier || tier === 'match') return ''
  if (tier === 'likely') {
    const label = rowLabel ?? ''
    if (label.startsWith('Does not see children')) return 'Does not see children, ages not confirmed'
    if (label.startsWith('Sees children')) return 'Sees children, ages not confirmed'
    return adultQuery ? 'Does not see children, ages not confirmed' : 'Sees children, ages not confirmed'
  }
  return TIER_DIVIDER[tier]
}
