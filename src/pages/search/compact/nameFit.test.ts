import { describe, expect, it } from 'vitest'
import { chooseFit } from './nameFit'

// The town is never cut. The specialty takes its short form before the town is
// asked to give anything up, and a town that still does not fit goes to the
// second line whole.
const parts = { gap: 6, name: 200, full: 160, short: 90, town: 120, extra: 0 }
// name + leader (18, the standard's `.spt .lead` minimum) + two gaps = 230
// fixed; the whole town costs 120 + its 8 spare + its gap = 134.

describe('chooseFit', () => {
  it('everything whole when it fits, the town included', () => {
    expect(chooseFit({ ...parts, box: 600 })).toBe('full')
  })
  it('the town is counted whole: 230 + 160 + 134 = 524 is the edge of the full form', () => {
    expect(chooseFit({ ...parts, box: 524 })).toBe('full')
    expect(chooseFit({ ...parts, box: 523 })).toBe('short')
  })
  it('then the short form ("Cardiology +1"), still with the whole town', () => {
    // 230 + 90 + 134 = 454
    expect(chooseFit({ ...parts, box: 454 })).toBe('short')
    expect(chooseFit({ ...parts, box: 453 })).toBe('wrap')
  })
  it('the town is never cut to a few letters: short of room it takes the second line', () => {
    // The old rule kept 36 px of it (box 362 or more); now that is the second line.
    expect(chooseFit({ ...parts, box: 362 })).toBe('wrap')
    // A name wider than the cell on its own.
    expect(chooseFit({ ...parts, name: 700, box: 600 })).toBe('wrap')
  })
  it('an office with no town needs no room for one', () => {
    expect(chooseFit({ ...parts, town: 0, box: 400 })).toBe('full')
  })
  it('the tag shapes count against the line with their gap', () => {
    // 200 + 30 + 18 + three gaps = 266 fixed: full at 560, short at 490, then the second line.
    expect(chooseFit({ ...parts, box: 524, extra: 30 })).toBe('short')
    expect(chooseFit({ ...parts, box: 560, extra: 30 })).toBe('full')
    expect(chooseFit({ ...parts, box: 489, extra: 30 })).toBe('wrap')
  })
})
