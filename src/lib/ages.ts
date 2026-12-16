/**
 * Ages seen: the display formatter, the client-side validator, and the
 * editor's own from/through storage rule.
 *
 * The formatter is written twice: the API's own formatter builds every
 * string the API returns, and this module builds only the input preview.
 * `formatAgeRange`, `formatRanges` and `formatRangesAsSentence` below are
 * ported line for line from the API's display section, so the two can never
 * silently disagree on a stored range's words.
 *
 * `validateRanges` mirrors the API's `validate_ranges`. The server is
 * authoritative; this has the same shape and the same plain-words messages,
 * so `AgeRangeEditor` can show the refusal the server would give without a
 * round trip. `joinRanges` mirrors `join_ranges`: the editor joins touching
 * and overlapping ranges in one set before that strict check.
 *
 * `buildCustomRange`, `isSingleAge` and `describeCustomPreview` are the
 * editor's own "Custom" input rule: "From [number] [years or months].
 * Through [number] [years or months], or 'and up'." "Through N" is
 * inclusive: "From 5 through 17" is stored (60, 216). "Through 119" is
 * stored as no upper bound. These have no API twin -- the "typed" column of
 * the shared fixture's `input` list is a label for the test, never parsed by
 * either side (see `ages.test.ts`) -- so they are pinned only by this
 * module's own tests.
 *
 * No React import, no I/O: pure and deterministic, like the API's module.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** `(min_age_months, under_age_months)` -- a half-open interval in whole
 * months. `under_age_months` of `null` means "and up". */
export type Range = readonly [number, number | null]

export type AgeUnit = 'years' | 'months'

// ---------------------------------------------------------------------------
// 1. Display
// ---------------------------------------------------------------------------

function years(months: number): number {
  return Math.floor(months / 12)
}

/** L(m): "{m} month(s)" under 2 years, otherwise the whole-year count. */
function lowerWords(m: number): string {
  if (m < 24) {
    return `${m} ${m === 1 ? 'month' : 'months'}`
  }
  return String(years(m))
}

/** T(u): the inclusive top age a "through" phrase names. */
function throughWords(u: number): string {
  if (u >= 36) return String(years(u) - 1)
  const n = u - 1
  return `${n} ${n === 1 ? 'month' : 'months'}`
}

/** The display formatter for one range. The first rule that fits wins
 * (mirrors the API's `format_age_range`). */
export function formatAgeRange(minAgeMonths: number, underAgeMonths: number | null): string {
  const m = minAgeMonths
  const u = underAgeMonths

  if (m === 0 && u === null) return 'All ages'

  if (u === null) {
    if (m >= 216) return `Adults ${years(m)} and over`
    return `Ages ${lowerWords(m)} and up`
  }

  if (m === 0) {
    if (u <= 12) {
      return `Infants under ${u} ${u === 1 ? 'month' : 'months'}`
    }
    if (u % 12 === 0 && u >= 24 && u <= 216) {
      return `Children under ${years(u)}`
    }
    return `Birth through ${throughWords(u)}`
  }

  // One age only (rule 7 -- checked before the "Adults ... through" rule).
  if (m >= 24 && u === m + 12) return `Age ${years(m)} only`
  if (m > 0 && m < 24 && u === m + 1) {
    return `Age ${m} ${m === 1 ? 'month' : 'months'} only`
  }

  if (m >= 216) return `Adults ${years(m)} through ${throughWords(u)}`

  const lower = lowerWords(m)
  const upper = throughWords(u)
  if (m < 24) {
    if (u < 36) {
      // Both bounds land in months: the first "months" is dropped.
      const lowerNumber = lower.split(' ', 1)[0]
      return `Ages ${lowerNumber} through ${upper}`
    }
    // Only the lower bound is in months: the upper bound gets "years".
    return `Ages ${lower} through ${upper} years`
  }
  return `Ages ${lower} through ${upper}`
}

/** Several ranges, sorted by `m` and joined.
 * `sep` defaults to the grid/chip/CSV joiner " · "; the sentence joiner is
 * `formatRangesAsSentence` below, since English "and"-joining needs the
 * last separator to differ from the others. */
export function formatRanges(ranges: readonly Range[], sep = ' · '): string {
  const ordered = [...ranges].sort((a, b) => a[0] - b[0])
  return ordered.map(([m, u]) => formatAgeRange(m, u)).join(sep)
}

/** The sentence joiner: ", " between all but the last pair, " and " before
 * the last. */
export function formatRangesAsSentence(ranges: readonly Range[]): string {
  const ordered = [...ranges].sort((a, b) => a[0] - b[0])
  const words = ordered.map(([m, u]) => formatAgeRange(m, u))
  if (words.length === 0) return ''
  if (words.length === 1) return words[0]
  if (words.length === 2) return `${words[0]} and ${words[1]}`
  // No comma before the final "and": '", " and " and "', not the Oxford
  // comma.
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

// ---------------------------------------------------------------------------
// 2. Validation (mirrors the API's validate_ranges)
// ---------------------------------------------------------------------------

export const MAX_RANGES_PER_SUBJECT = 4

/** Raised with a plain-words message -- never rendered as a stack trace,
 * never a raw pydantic-style 422. The API answers a malformed item with a
 * 400 in plain words, never a 500 or a 422. */
export class AgeRangeValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AgeRangeValidationError'
  }
}

/** One item of the `age_ranges` payload shape, read
 * loosely so a malformed value is refused here rather than thrown as a type
 * error. `tagId` is not resolved against the organization here -- only
 * shape and interval rules are checked, exactly as the API's docstring
 * says of `validate_ranges`. */
export interface AgeRangeItem {
  minAgeMonths: unknown
  underAgeMonths?: unknown
  tagId?: unknown
}

export type CheckedRange = readonly [number, number | null, string | number | null]

function isWholeNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v)
}

/** `ck_age_ranges_whole_years`, restated: a bound under 24 months is always
 * fine; at or above 24 it must be a whole number of years. */
function isValidBound(months: number | null): boolean {
  if (months === null) return true
  return months < 24 || months % 12 === 0
}

/** The per-item checks `validateRanges` and `joinRanges` share: shape,
 * whole numbers, the 0-1440 window, the whole-year rule from age 2, and the
 * program id's type. Throws the same plain-words messages. */
function checkItems(items: unknown): CheckedRange[] {
  if (!Array.isArray(items)) {
    throw new AgeRangeValidationError('Ages must be a list.')
  }

  const checked: CheckedRange[] = []
  for (const raw of items) {
    if (raw === null || typeof raw !== 'object') {
      throw new AgeRangeValidationError('Each age range must be an object.')
    }
    const item = raw as AgeRangeItem
    if (!('minAgeMonths' in item)) {
      throw new AgeRangeValidationError('Each age range needs a starting age.')
    }
    const mn = item.minAgeMonths
    const un = item.underAgeMonths ?? null
    const tagId = (item.tagId ?? null) as string | number | null
    if (!isWholeNumber(mn)) {
      throw new AgeRangeValidationError('The starting age must be a whole number.')
    }
    if (un !== null && !isWholeNumber(un)) {
      throw new AgeRangeValidationError('The ending age must be a whole number.')
    }
    if (mn < 0 || mn >= 1440) {
      throw new AgeRangeValidationError('The starting age is out of range.')
    }
    if (un !== null && (un <= mn || un >= 1440)) {
      throw new AgeRangeValidationError('The ending age must be after the starting age.')
    }
    if (!isValidBound(mn) || !isValidBound(un)) {
      throw new AgeRangeValidationError('Use years from age 2 up.')
    }
    if (tagId !== null && typeof tagId !== 'string' && typeof tagId !== 'number') {
      throw new AgeRangeValidationError('The program is not recognized.')
    }
    checked.push([mn, un, tagId])
  }
  return checked
}

/**
 * `ages.validateRanges`: each item is
 * `{minAgeMonths, underAgeMonths, tagId?}`. Throws `AgeRangeValidationError`
 * with a plain-words message for anything malformed; otherwise returns the
 * checked, canonical list of `(min, under, tagId)` triples -- the same
 * shape and the same message text as the API's `validate_ranges`.
 */
export function validateRanges(items: unknown): CheckedRange[] {
  const checked = checkItems(items)

  if (checked.length > MAX_RANGES_PER_SUBJECT) {
    throw new AgeRangeValidationError('At most 4 ranges are allowed.')
  }

  const bySet = new Map<string | number | null, Array<[number, number | null]>>()
  for (const [mn, un, tagId] of checked) {
    const list = bySet.get(tagId)
    if (list) list.push([mn, un])
    else bySet.set(tagId, [[mn, un]])
  }

  for (const [tagId, rows] of bySet) {
    const ordered = [...rows].sort((a, b) => a[0] - b[0])
    for (let i = 0; i < ordered.length - 1; i++) {
      const hi = ordered[i][1]
      const nextLo = ordered[i + 1][0]
      if (hi === null || hi > nextLo) {
        throw new AgeRangeValidationError(
          `This overlaps ${formatAgeRange(ordered[i + 1][0], ordered[i + 1][1])}. Change one of them.`,
        )
      }
    }
    if (tagId === null && ordered.length > 1) {
      for (const [mn, un] of ordered) {
        if (mn === 0 && un === null) {
          throw new AgeRangeValidationError('All ages stands alone; remove the other ranges.')
        }
      }
    }
  }

  return checked
}

/**
 * `ages.joinRanges` (mirrors the API's `join_ranges`): ranges in one set
 * that overlap or touch
 * become one range, so "Children under 18" (0, 216) and "Adults 18 and over"
 * (216, null) become "All ages" (0, null). Only the editor's save path calls
 * it, before the strict `validateRanges`; `validateRanges` itself still
 * refuses an overlap.
 *
 * The same per-item checks as `validateRanges`. Grouped by `tagId`: a
 * program's rows never join the whole-office rows. Inside one group, sorted
 * by start: a range that starts at or before the previous one's end (or the
 * previous one has no end) extends it -- no end wins, otherwise the later
 * end. All ages absorbs the rest of its group. A gap stays two ranges. The
 * count is not checked here: `validateRanges` checks it on the joined list,
 * and joining can only shrink the list. Groups keep the order of their first
 * row; each group comes back sorted by start.
 */
export function joinRanges(items: unknown): CheckedRange[] {
  const checked = checkItems(items)
  const groups = new Map<string | number | null, Array<[number, number | null]>>()
  for (const [mn, un, tagId] of checked) {
    const list = groups.get(tagId)
    if (list) list.push([mn, un])
    else groups.set(tagId, [[mn, un]])
  }

  const joined: CheckedRange[] = []
  for (const [tagId, rows] of groups) {
    const ordered = [...rows].sort((a, b) => a[0] - b[0] || (a[1] ?? Infinity) - (b[1] ?? Infinity))
    let [lo, hi] = ordered[0]
    for (const [mn, un] of ordered.slice(1)) {
      if (hi === null || mn <= hi) {
        hi = hi === null || un === null ? null : Math.max(hi, un)
      } else {
        joined.push([lo, hi, tagId])
        lo = mn
        hi = un
      }
    }
    joined.push([lo, hi, tagId])
  }
  return joined
}

// ---------------------------------------------------------------------------
// 3. The editor's "Custom" input rule (no API twin)
// ---------------------------------------------------------------------------

export function monthsFromValue(value: number, unit: AgeUnit): number {
  return unit === 'months' ? value : value * 12
}

/**
 * "From [number] [years or months]. Through [number] [years or months], or
 * 'and up'." `through === null` is the "and up" choice. "Through N" is
 * inclusive -- the stored top is one step past the typed number, in the
 * *through* unit. There is no top at 120: the highest age a person can type
 * is "through 119", which is stored as NULL -- so a computed top
 * of 1440 or more (the database check's own ceiling) collapses to no upper
 * bound rather than being refused, exactly as "From 0 through 119" and
 * "From 18 through 119" do in the pinned input cases.
 */
export function buildCustomRange(
  from: number,
  fromUnit: AgeUnit,
  through: number | null,
  throughUnit: AgeUnit,
): Range {
  const min = monthsFromValue(from, fromUnit)
  if (through === null) return [min, null]
  const step = throughUnit === 'months' ? 1 : 12
  const under = monthsFromValue(through, throughUnit) + step
  return [min, under >= 1440 ? null : under]
}

/** The same "one age only" test `format_age_range` uses (its rule 7),
 * exposed so the live preview knows when *not* to add an "includes"
 * clarifier (a single age already says exactly who is meant). */
export function isSingleAge(minAgeMonths: number, underAgeMonths: number | null): boolean {
  if (underAgeMonths === null) return false
  if (minAgeMonths >= 24 && underAgeMonths === minAgeMonths + 12) return true
  if (minAgeMonths > 0 && minAgeMonths < 24 && underAgeMonths === minAgeMonths + 1) return true
  return false
}

/**
 * The editor's live "Reads as: ..." line, for example "Reads as: Ages 5
 * through 17". When the stored range has a top and spans more than one age,
 * it adds who is included: (0, 216) -> "Children under 18 (includes
 * 17-year-olds)"; (0, 228) -> "Birth through 18 (includes 18-year-olds)".
 * The clarifier is added whenever the
 * top is a whole number of years or more (24+ months) and the range is not
 * a single age -- the two pinned examples are both in that range, and a
 * sub-2-year top already names its own month count unambiguously (display
 * rules 4 and 6), so no clarifier is added there.
 */
export function describeCustomPreview(minAgeMonths: number, underAgeMonths: number | null): string {
  const base = formatAgeRange(minAgeMonths, underAgeMonths)
  if (underAgeMonths === null || isSingleAge(minAgeMonths, underAgeMonths)) return base
  const topMonths = underAgeMonths - 1
  if (topMonths < 24) return base
  return `${base} (includes ${years(topMonths)}-year-olds)`
}
