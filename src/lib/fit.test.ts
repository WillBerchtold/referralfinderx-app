import { describe, it, expect } from 'vitest'
import { columnFits, tableFits } from './fit'

// The rule: a page shows the list pattern whenever the
// table would not fit, and docks a side column only when both fit -- measured
// on the content width in rem, not the viewport. 0 is "unmeasured" (the first
// frame, and jsdom forever), which reads as the roomy answer for each.
describe('tableFits', () => {
  it('reads unmeasured (0) as fitting', () => {
    expect(tableFits(0)).toBe(true)
  })

  it('is false just under the floor plus panel padding (46rem)', () => {
    expect(tableFits(45)).toBe(false)
  })

  it('is true at the floor plus panel padding', () => {
    expect(tableFits(46)).toBe(true)
  })
})

describe('columnFits', () => {
  it('reads unmeasured (0) as no room', () => {
    expect(columnFits(0, 22)).toBe(false)
  })

  it('is false just under table + panel + gap + column', () => {
    expect(columnFits(68, 22)).toBe(false)
  })

  it('is true once both fit side by side', () => {
    expect(columnFits(68.75, 22)).toBe(true)
  })
})

// A supplied tableRem raises the floor both predicates measure
// against, for a page whose table needs more than the Table primitive's own
// 44rem (the name floor plus its visible columns).
describe('a supplied tableRem', () => {
  it('tableFits measures against tableRem, not TABLE_FLOOR_REM', () => {
    expect(tableFits(53, 51.75)).toBe(false)
    expect(tableFits(53.75, 51.75)).toBe(true)
  })

  it('0 (unmeasured) still reads as fitting whatever tableRem is', () => {
    expect(tableFits(0, 51.75)).toBe(true)
  })

  it('columnFits measures against tableRem, not TABLE_FLOOR_REM', () => {
    expect(columnFits(80.25, 26, 51.75)).toBe(false)
    expect(columnFits(80.5, 26, 51.75)).toBe(true)
  })
})
