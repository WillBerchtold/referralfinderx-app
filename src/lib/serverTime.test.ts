process.env.TZ = 'America/New_York'

import { describe, expect, it } from 'vitest'
import { serverDate, serverMs } from './serverTime'
import { historyDate, historyTimestamp, logStamp, whenText } from './history'

/** 28 Sep 2026 in New York is EDT, UTC-4: 15:27 UTC is 11:27 AM there. */
describe('serverTime (TZ America/New_York)', () => {
  it('reads a date and time without an offset as UTC, the same moment as with Z', () => {
    expect(serverMs('2026-09-28T15:27:00')).toBe(Date.parse('2026-09-28T15:27:00Z'))
    expect(serverMs('2026-09-28 15:27:00.123456')).toBe(Date.parse('2026-09-28T15:27:00.123Z'))
    expect(serverMs('2026-09-28T15:27:00+00:00')).toBe(Date.parse('2026-09-28T15:27:00Z'))
    expect(serverDate('2026-09-28T15:27:00')!.getHours()).toBe(11)
  })

  it('reads a date alone as that calendar day, not UTC midnight (the evening before here)', () => {
    const d = serverDate('2026-09-28')!
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 8, 28, 0])
  })

  it('answers null / NaN for nothing or nonsense', () => {
    expect(serverDate(null)).toBeNull()
    expect(serverDate('')).toBeNull()
    expect(serverDate('not a date')).toBeNull()
    expect(serverMs(undefined)).toBeNaN()
  })

  it('every shared formatter shows the same local time for both forms', () => {
    for (const f of [whenText, historyDate, logStamp, historyTimestamp]) {
      expect(f('2026-09-28T15:27:00')).toBe(f('2026-09-28T15:27:00Z'))
    }
    expect(logStamp('2026-09-28T15:27:00')).toMatch(/11:27/)
    expect(historyDate('2026-09-28')).toMatch(/28/)
  })
})
