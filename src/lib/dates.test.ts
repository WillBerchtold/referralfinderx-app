import { describe, expect, it } from 'vitest'
import { MONTHS_LONG, MONTHS_SHORT, clockText, formatDay, formatMonthYear, formatWeekday } from './dates'

// Day first everywhere: "16 Sep 2026", "16 Sep" where the
// year is dropped, "16 Sep 2026, 14:05" with a clock -- whatever the browser's
// locale would have said.
describe('formatDay', () => {
  const at = new Date(2026, 8, 16, 14, 5, 33) // 16 Sep 2026, 14:05:33 local

  it('prints day, short month, year', () => {
    expect(formatDay(at)).toBe('16 Sep 2026')
    expect(formatDay(new Date(2025, 0, 1, 9))).toBe('1 Jan 2025')
  })

  it('reads a server value: a date alone is the viewer\'s own calendar day', () => {
    expect(formatDay('2026-09-16')).toBe('16 Sep 2026')
    expect(formatDay('2026-12-31')).toBe('31 Dec 2026')
  })

  it('drops the year only when asked, or when it is this year under "auto"', () => {
    const now = new Date(2026, 9, 11, 12)
    expect(formatDay(at, { year: 'never' })).toBe('16 Sep')
    expect(formatDay(at, { year: 'auto', now })).toBe('16 Sep')
    expect(formatDay(new Date(2025, 8, 16, 12), { year: 'auto', now })).toBe('16 Sep 2025')
  })

  it('adds the clock after a comma, in the voice the screen asked for', () => {
    expect(formatDay(at, { clock: '24h' })).toBe(`16 Sep 2026, ${clockText(at, '24h')}`)
    expect(formatDay(at, { clock: '24h' })).toMatch(/^16 Sep 2026, 14:05$/)
    expect(formatDay(at, { clock: '12h' })).toBe(`16 Sep 2026, ${clockText(at, '12h')}`)
    expect(formatDay(at, { clock: '12h', year: 'never' })).toMatch(/^16 Sep, 2:05\s?PM$/i)
    expect(formatDay(at, { clock: 'seconds' })).toBe(`16 Sep 2026, ${at.toLocaleTimeString()}`)
  })

  it('pads the day only for a fixed-width column', () => {
    const seventh = new Date(2026, 8, 7, 9, 3)
    expect(formatDay(seventh)).toBe('7 Sep 2026')
    expect(formatDay(seventh, { padDay: true, clock: '24h' })).toBe('07 Sep 2026, 09:03')
  })

  it('reads the day in a named zone', () => {
    // 02:30 UTC on 17 Sep is still 16 Sep in New York.
    const late = new Date(Date.UTC(2026, 8, 17, 2, 30))
    expect(formatDay(late, { timeZone: 'America/New_York' })).toBe('16 Sep 2026')
    expect(formatDay(late, { timeZone: 'UTC', year: 'never' })).toBe('17 Sep')
  })

  it('prints the fallback for a missing or unreadable value', () => {
    expect(formatDay(null)).toBe('—')
    expect(formatDay(undefined, { empty: 'Never' })).toBe('Never')
    expect(formatDay('not a date', { empty: 'not recorded' })).toBe('not recorded')
    expect(formatDay(new Date(Number.NaN))).toBe('—')
  })

  it('never prints month first, whatever the locale would', () => {
    for (let m = 0; m < 12; m++) {
      expect(formatDay(new Date(2026, m, 3, 12))).toMatch(/^3 [A-Z][a-z]{2} 2026$/)
    }
  })
})

describe('formatMonthYear', () => {
  it('prints a month with no day', () => {
    expect(formatMonthYear('2024-10-01')).toBe('Oct 2024')
    expect(formatMonthYear(null)).toBe('—')
  })
})


describe('formatWeekday', () => {
  it('names the day of the week in English', () => {
    expect(formatWeekday(new Date(2026, 8, 16, 12))).toBe('Wednesday')
    expect(formatWeekday(new Date(2026, 8, 20, 12))).toBe('Sunday')
  })
})

describe('MONTHS_LONG', () => {
  it('spells the twelve months out, in the order of the short ones (the date lists use it)', () => {
    expect(MONTHS_LONG).toHaveLength(12)
    expect(MONTHS_LONG[9]).toBe('October')
    MONTHS_LONG.forEach((name, i) => expect(name.startsWith(MONTHS_SHORT[i])).toBe(true))
  })
})

// "Today" is the calendar day in Eastern time.
describe('easternToday', () => {
  it('is the calendar day in America/New_York, not UTC', async () => {
    const { easternToday } = await import('./dates')
    expect(easternToday(new Date('2026-10-24T02:00:00Z'))).toEqual({ year: 2026, month: 9, day: 23 })
    expect(easternToday(new Date('2026-10-24T05:00:00Z'))).toEqual({ year: 2026, month: 9, day: 24 })
  })
})
