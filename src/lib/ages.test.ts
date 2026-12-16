import { describe, it, expect } from 'vitest'
import {
  formatAgeRange,
  formatRanges,
  formatRangesAsSentence,
  validateRanges,
  joinRanges,
  AgeRangeValidationError,
  buildCustomRange,
  describeCustomPreview,
  isSingleAge,
  type Range,
} from './ages'
// The display and input cases are one fixture shared with the API, which
// keeps a matching copy. This copy lives in the repo at
// `src/test/age_ranges_cases.json` so the tests run in an isolated checkout.
// Edit both copies together. The same holds for the PHI parity corpus
// (`src/test/phiParityCorpus.json`, see `lib/sensitiveData.test.ts`).
import fixture from '../test/age_ranges_cases.json'
import joinCases from '../test/age_join_cases.json'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

type DisplayCase = { stored: [number, number | null]; shown: string }
type DisplayListCase = { stored: Array<[number, number | null]>; shown: string }
type InputCase = { typed: string; stored: [number, number | null]; preview: string }

const display = fixture.display as DisplayCase[]
const displayLists = fixture.display_lists as DisplayListCase[]
const displaySentences = fixture.display_sentences as DisplayListCase[]
const input = fixture.input as InputCase[]

const toRanges = (rows: Array<[number, number | null]>): Range[] => rows.map(([m, u]) => [m, u] as Range)

// ---------------------------------------------------------------------------
// Fixture parity: `display` (mirrors the API's format_age_range).
// ---------------------------------------------------------------------------

describe('formatAgeRange (fixture: display)', () => {
  for (const c of display) {
    it(`${c.stored[0]},${String(c.stored[1])} -> "${c.shown}"`, () => {
      const [m, u] = c.stored
      expect(formatAgeRange(m, u)).toBe(c.shown)
    })
  }
})

describe('formatRanges (fixture: display_lists)', () => {
  for (const c of displayLists) {
    it(`"${c.shown}"`, () => {
      expect(formatRanges(toRanges(c.stored))).toBe(c.shown)
    })
  }

  it('sorts by min before joining, independent of input order', () => {
    expect(formatRanges([[216, null], [0, 36]])).toBe('Children under 3 · Adults 18 and over')
  })
})

describe('formatRangesAsSentence (fixture: display_sentences)', () => {
  for (const c of displaySentences) {
    it(`"${c.shown}"`, () => {
      expect(formatRangesAsSentence(toRanges(c.stored))).toBe(c.shown)
    })
  }
})

describe('formatAgeRange edge cases pinned alongside the fixture', () => {
  it('singular month wording ("Age 1 month only", not "1 months")', () => {
    expect(formatAgeRange(1, 2)).toBe('Age 1 month only')
  })

  it('one range alone needs no joiner', () => {
    expect(formatRangesAsSentence([[0, 216]])).toBe('Children under 18')
  })

  it('no Oxford comma before the final "and" with three or more ranges', () => {
    expect(
      formatRangesAsSentence([
        [0, 36],
        [36, 72],
        [216, null],
      ]),
    ).toBe('Children under 3, Ages 3 through 5 and Adults 18 and over')
  })
})

// ---------------------------------------------------------------------------
// Fixture parity: `input` (the editor's preview line).
//
// The shared "input" rows. The API's own test of these rows checks
// only `case.preview.startsWith(format_age_range(m, u))` -- the `typed`
// column is a label for the parametrised test id, never parsed by either
// side. This mirrors that exact check.
// ---------------------------------------------------------------------------

describe('input cases (fixture: input) -- preview starts with the plain formatted text', () => {
  for (const c of input) {
    it(c.typed, () => {
      const [m, u] = c.stored
      expect(c.preview.startsWith(formatAgeRange(m, u))).toBe(true)
    })
  }
})

// ---------------------------------------------------------------------------
// buildCustomRange / describeCustomPreview: the editor's own from/through
// rule. No API twin exists for the "typed" mini-language, so
// these are pinned directly against the fixture's five `input` rows, read as
// structured (from, fromUnit, through, throughUnit) rather than as English.
// ---------------------------------------------------------------------------

describe('buildCustomRange (custom ranges and input cases)', () => {
  it('From 0 through 17 -> (0, 216)', () => {
    expect(buildCustomRange(0, 'years', 17, 'years')).toEqual([0, 216])
  })

  it('From 0 through 18 -> (0, 228)', () => {
    expect(buildCustomRange(0, 'years', 18, 'years')).toEqual([0, 228])
  })

  it('From 5 through 5 -> (60, 72), one age only', () => {
    expect(buildCustomRange(5, 'years', 5, 'years')).toEqual([60, 72])
  })

  it('From 0 through 119 -> (0, null): no top at 120', () => {
    expect(buildCustomRange(0, 'years', 119, 'years')).toEqual([0, null])
  })

  it('From 18 through 119 -> (216, null)', () => {
    expect(buildCustomRange(18, 'years', 119, 'years')).toEqual([216, null])
  })

  it('"and up" (through = null) leaves no upper bound', () => {
    expect(buildCustomRange(18, 'years', null, 'years')).toEqual([216, null])
  })

  it('each field carries its own unit: 18 months through 3 years is inclusive of the 3rd year', () => {
    expect(buildCustomRange(18, 'months', 3, 'years')).toEqual([18, 48])
  })

  it('a months-only band stays in months, one step past the typed number', () => {
    expect(buildCustomRange(0, 'months', 5, 'months')).toEqual([0, 6])
  })
})

describe('describeCustomPreview (the live "Reads as" line)', () => {
  it('Children under 18 gets its "includes" clarifier', () => {
    expect(describeCustomPreview(0, 216)).toBe('Children under 18 (includes 17-year-olds)')
  })

  it('Birth through 18 gets its "includes" clarifier too', () => {
    expect(describeCustomPreview(0, 228)).toBe('Birth through 18 (includes 18-year-olds)')
  })

  it('a single age gets no clarifier -- it already says exactly who', () => {
    expect(describeCustomPreview(60, 72)).toBe('Age 5 only')
    expect(isSingleAge(60, 72)).toBe(true)
  })

  it('an open-ended range gets no clarifier', () => {
    expect(describeCustomPreview(0, null)).toBe('All ages')
    expect(describeCustomPreview(216, null)).toBe('Adults 18 and over')
  })

  it('a sub-2-year top already names its own month count, so no clarifier', () => {
    expect(describeCustomPreview(0, 19)).toBe('Birth through 18 months')
  })
})

// ---------------------------------------------------------------------------
// validateRanges (mirrors the API's validate_ranges message for message).
// ---------------------------------------------------------------------------

describe('validateRanges', () => {
  it('accepts a well-formed list and returns canonical triples', () => {
    expect(
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: 216 },
        { minAgeMonths: 216, underAgeMonths: null, tagId: 'tag-1' },
      ]),
    ).toEqual([
      [0, 216, null],
      [216, null, 'tag-1'],
    ])
  })

  it('treats a missing underAgeMonths as "and up"', () => {
    expect(validateRanges([{ minAgeMonths: 216 }])).toEqual([[216, null, null]])
  })

  it('refuses a non-array payload', () => {
    expect(() => validateRanges({})).toThrow(AgeRangeValidationError)
    expect(() => validateRanges({})).toThrow('Ages must be a list.')
  })

  it('refuses a non-whole starting age', () => {
    expect(() => validateRanges([{ minAgeMonths: 1.5 }])).toThrow(
      'The starting age must be a whole number.',
    )
  })

  it('refuses a starting age out of range', () => {
    expect(() => validateRanges([{ minAgeMonths: 1440 }])).toThrow('The starting age is out of range.')
  })

  it('refuses an ending age that is not after the starting age', () => {
    expect(() => validateRanges([{ minAgeMonths: 60, underAgeMonths: 60 }])).toThrow(
      'The ending age must be after the starting age.',
    )
  })

  it('refuses a bound of 24 months or more that is not a whole number of years', () => {
    expect(() => validateRanges([{ minAgeMonths: 0, underAgeMonths: 25 }])).toThrow(
      'Use years from age 2 up.',
    )
  })

  it('allows a bound under 24 months to be any whole number', () => {
    expect(validateRanges([{ minAgeMonths: 0, underAgeMonths: 23 }])).toEqual([[0, 23, null]])
  })

  it('refuses more than 4 ranges across every set together', () => {
    expect(() =>
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: 12 },
        { minAgeMonths: 12, underAgeMonths: 24 },
        { minAgeMonths: 24, underAgeMonths: 36 },
        { minAgeMonths: 36, underAgeMonths: 48 },
        { minAgeMonths: 48, underAgeMonths: 60 },
      ]),
    ).toThrow('At most 4 ranges are allowed.')
  })

  it('refuses an overlap within one set, naming the other range', () => {
    expect(() =>
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: 72 },
        { minAgeMonths: 60, underAgeMonths: 216 },
      ]),
    ).toThrow('This overlaps Ages 5 through 17. Change one of them.')
  })

  it('allows two different programs to overlap', () => {
    expect(
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: 72, tagId: 'a' },
        { minAgeMonths: 60, underAgeMonths: 216, tagId: 'b' },
      ]),
    ).toEqual([
      [0, 72, 'a'],
      [60, 216, 'b'],
    ])
  })

  it('refuses touching ranges the same as overlapping when open-ended', () => {
    expect(() =>
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: null },
        { minAgeMonths: 60, underAgeMonths: 216 },
      ]),
    ).toThrow(/This overlaps/)
  })

  it('allows adjacent (touching) ranges in the same set', () => {
    expect(
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: 60 },
        { minAgeMonths: 60, underAgeMonths: 216 },
      ]),
    ).toEqual([
      [0, 60, null],
      [60, 216, null],
    ])
  })

  it('refuses All ages beside another whole-office range', () => {
    expect(() =>
      validateRanges([
        { minAgeMonths: 0, underAgeMonths: null },
        { minAgeMonths: 216, underAgeMonths: null, tagId: null },
      ]),
    ).toThrow(/overlaps|All ages stands alone/)
  })

  it('lets All ages stand alone among whole-office ranges without another to disagree with', () => {
    expect(validateRanges([{ minAgeMonths: 0, underAgeMonths: null }])).toEqual([[0, null, null]])
  })

  it('refuses an unrecognized tag id shape', () => {
    expect(() => validateRanges([{ minAgeMonths: 0, tagId: {} }])).toThrow(
      'The program is not recognized.',
    )
  })
})

// ---------------------------------------------------------------------------
// joinRanges (mirrors the API's join_ranges).
// The editor's save path joins touching and overlapping ranges inside one
// set before the strict check above; validateRanges itself stays strict.
// ---------------------------------------------------------------------------

describe('joinRanges', () => {
  it('Children under 18 and Adults 18 and over become one range, All ages', () => {
    const joined = joinRanges([
      { minAgeMonths: 0, underAgeMonths: 216 },
      { minAgeMonths: 216, underAgeMonths: null },
    ])
    expect(joined).toEqual([[0, null, null]])
    expect(formatAgeRange(joined[0][0], joined[0][1])).toBe('All ages')
  })

  it('a stored Birth through 18 (0, 228) and Adults 18 and over also become All ages', () => {
    expect(joinRanges([
      { minAgeMonths: 0, underAgeMonths: 228 },
      { minAgeMonths: 216, underAgeMonths: null },
    ])).toEqual([[0, null, null]])
  })

  it('Birth through 21 and Adults 18 and over become All ages', () => {
    expect(joinRanges([
      { minAgeMonths: 216, underAgeMonths: null },
      { minAgeMonths: 0, underAgeMonths: 264 },
    ])).toEqual([[0, null, null]])
  })

  it('an overlap keeps the later end', () => {
    expect(joinRanges([
      { minAgeMonths: 0, underAgeMonths: 72 },
      { minAgeMonths: 60, underAgeMonths: 216 },
    ])).toEqual([[0, 216, null]])
  })

  it('a gap stays two ranges: Children under 18 and a range from 19 up (age 18 is in neither)', () => {
    expect(joinRanges([
      { minAgeMonths: 0, underAgeMonths: 216 },
      { minAgeMonths: 228, underAgeMonths: null },
    ])).toEqual([[0, 216, null], [228, null, null]])
  })

  it('All ages absorbs the rest of its set', () => {
    expect(joinRanges([
      { minAgeMonths: 216, underAgeMonths: 780 },
      { minAgeMonths: 0, underAgeMonths: null },
      { minAgeMonths: 780, underAgeMonths: null },
    ])).toEqual([[0, null, null]])
  })

  it('a program never joins the whole-office set, and two programs never join each other', () => {
    expect(joinRanges([
      { minAgeMonths: 0, underAgeMonths: 216, tagId: null },
      { minAgeMonths: 216, underAgeMonths: null, tagId: 'p1' },
      { minAgeMonths: 0, underAgeMonths: 216, tagId: 'p2' },
    ])).toEqual([[0, 216, null], [216, null, 'p1'], [0, 216, 'p2']])
  })

  it('joins inside a program set too', () => {
    expect(joinRanges([
      { minAgeMonths: 0, underAgeMonths: 216, tagId: 'p1' },
      { minAgeMonths: 216, underAgeMonths: null, tagId: 'p1' },
    ])).toEqual([[0, null, 'p1']])
  })

  it('five ranges that join to four pass the strict check; five that stay five still refuse', () => {
    const fiveToFour = joinRanges([
      { minAgeMonths: 0, underAgeMonths: 12 },
      { minAgeMonths: 12, underAgeMonths: 24 },
      { minAgeMonths: 36, underAgeMonths: 48 },
      { minAgeMonths: 60, underAgeMonths: 72 },
      { minAgeMonths: 84, underAgeMonths: 96 },
    ])
    expect(fiveToFour).toHaveLength(4)
    const asItems = fiveToFour.map(([m, u, t]) => ({ minAgeMonths: m, underAgeMonths: u, tagId: t }))
    expect(validateRanges(asItems)).toHaveLength(4)
    const stillFive = joinRanges([
      { minAgeMonths: 0, underAgeMonths: 12 },
      { minAgeMonths: 24, underAgeMonths: 36 },
      { minAgeMonths: 48, underAgeMonths: 60 },
      { minAgeMonths: 72, underAgeMonths: 84 },
      { minAgeMonths: 96, underAgeMonths: 108 },
    ])
    expect(stillFive).toHaveLength(5)
    expect(() => validateRanges(stillFive.map(([m, u, t]) => ({ minAgeMonths: m, underAgeMonths: u, tagId: t }))))
      .toThrow('At most 4 ranges are allowed.')
  })

  it('keeps the per-item checks: a bad bound is refused in the same words', () => {
    expect(() => joinRanges([{ minAgeMonths: 0, underAgeMonths: 25 }])).toThrow('Use years from age 2 up.')
    expect(() => joinRanges({})).toThrow('Ages must be a list.')
  })

  it('an empty list stays empty', () => {
    expect(joinRanges([])).toEqual([])
  })

  it('validateRanges is still strict on the same pairs the editor now joins', () => {
    expect(() => validateRanges([
      { minAgeMonths: 0, underAgeMonths: 228 },
      { minAgeMonths: 216, underAgeMonths: null },
    ])).toThrow('This overlaps Adults 18 and over. Change one of them.')
    expect(() => validateRanges([
      { minAgeMonths: 0, underAgeMonths: null },
      { minAgeMonths: 216, underAgeMonths: null },
    ])).toThrow(/overlaps|All ages stands alone/)
  })
})

// The join's case list is shared with the API, which keeps a matching copy.
// This copy's sha256 is pinned, so an edit here fails until the pin moves.
// Edit both copies together, and move the pin with them.
describe('joinRanges: the shared join cases (age_join_cases.json)', () => {
  const JOIN_CASES_SHA256 = 'e98b061262a3bfb829c2658a0baaea0463ff777e0c4df7f2bb19eca65eda1384'
  type JoinCase = {
    name: string
    in: Array<[number, number | null, number | null]>
    out?: Array<[number, number | null, number | null]>
    strict_after_join?: string
    refuses?: string
  }
  const cases = (joinCases as unknown as { cases: JoinCase[] }).cases
  const toItems = (rows: ReadonlyArray<readonly [number, number | null, string | number | null]>) =>
    rows.map(([m, u, t]) => ({ minAgeMonths: m, underAgeMonths: u, tagId: t }))

  it('is the pinned file (sha256)', () => {
    const bytes = readFileSync(resolve(__dirname, '../test/age_join_cases.json'))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(JOIN_CASES_SHA256)
    expect(cases.length).toBeGreaterThanOrEqual(20)
  })

  for (const c of cases) {
    it(c.name, () => {
      if (c.refuses !== undefined) {
        expect(() => joinRanges(toItems(c.in))).toThrow(AgeRangeValidationError)
        expect(() => joinRanges(toItems(c.in))).toThrow(c.refuses)
        return
      }
      const out = joinRanges(toItems(c.in))
      expect(out).toEqual(c.out)
      const strict = () => validateRanges(toItems(out))
      if (c.strict_after_join === 'ok') expect(strict).not.toThrow()
      else expect(strict).toThrow(c.strict_after_join)
    })
  }
})
