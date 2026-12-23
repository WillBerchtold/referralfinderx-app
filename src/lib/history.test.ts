import { describe, it, expect } from 'vitest'
import {
  changeSentence, changeTypeLabel, dayMonthYear, historyDate, historyTimestamp, isSystemEvent, logStamp, practiceName,
  shownSummary, SYSTEM_SUMMARY, verifierPhrase, whenText,
} from './history'

describe('isSystemEvent', () => {
  it('is any row the app is recorded as submitting, under every name an API has sent', () => {
    for (const by of ['ReferralFinderX (automatic)', 'ReferralFinderX data hygiene engine', 'Data hygiene engine', 'Harvest pipeline']) {
      expect(isSystemEvent({ change_type: 'update', submitted_by: by }), by).toBe(true)
    }
    expect(isSystemEvent({ change_type: 'harvest_apply', submitted_by: '' })).toBe(true)
    expect(isSystemEvent({ change_type: 'directory_seed', submitted_by: '' })).toBe(true)
  })
  it('is never a person\'s change, whoever it is', () => {
    expect(isSystemEvent({ change_type: 'update', submitted_by: 'Dana Whitmore' })).toBe(false)
    expect(isSystemEvent({ change_type: 'direct_edit', submitted_by: 'Corvale' })).toBe(false)
  })
  it('says so in one sentence', () => {
    expect(SYSTEM_SUMMARY).toBe('Applied by ReferralFinderX (automatic). Not a user-submitted request.')
  })
})

describe('an office the directory source added', () => {
  it('has a label and a sentence of its own', () => {
    expect(changeTypeLabel('directory_seed')).toBe('Office from your directory source')
    expect(changeSentence('directory_seed', 1)).toBe('A new office')
  })
})

describe('dayMonthYear', () => {
  it('prints day, short month, year', () => {
    expect(dayMonthYear('2026-09-16T13:07:53Z')).toBe('16 Sep 2026')
    expect(dayMonthYear('2025-01-10T12:00:00Z')).toBe('10 Jan 2025')
  })
  it('prints a dash for no date', () => {
    expect(dayMonthYear(null)).toBe('—')
  })
})

describe('historyDate, logStamp, historyTimestamp (day first everywhere)', () => {
  const at = new Date(2026, 8, 7, 9, 3, 41)
  it('prints the tabular day as "7 Sep 2026", never "Sep 7, 2026"', () => {
    expect(historyDate(at.toISOString())).toBe('7 Sep 2026')
    expect(historyDate(null)).toBe('—')
  })
  it('keeps the log column fixed-width: a padded day and a 24-hour clock', () => {
    expect(logStamp(at.toISOString())).toBe('07 Sep 2026, 09:03')
  })
  it('puts the day first in the exact moment for a title attribute, on the 24-hour clock with seconds', () => {
    expect(historyTimestamp(at.toISOString())).toBe('7 Sep 2026, 09:03:41')
    const afternoon = new Date(2026, 8, 16, 14, 5, 33)
    expect(historyTimestamp(afternoon.toISOString())).toBe('16 Sep 2026, 14:05:33')
    expect(historyTimestamp(null)).toBe('Not recorded')
  })
})

describe('whenText (day first everywhere)', () => {
  it('puts the day first past the last week', () => {
    const year = new Date().getFullYear()
    expect(whenText(`${year - 1}-09-01T12:00:00Z`)).toBe(`on 1 Sep ${year - 1}`)
  })
  it('drops the year for a day this year, still day first', () => {
    const now = new Date()
    const back = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 20, 12)
    if (back.getFullYear() !== now.getFullYear()) return // early January: covered by the case above
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    expect(whenText(back.toISOString())).toBe(`on ${back.getDate()} ${months[back.getMonth()]}`)
  })
  it("keeps the year on a day this year when asked (year: 'always'), so it matches a dated row beside it", () => {
    const now = new Date()
    const back = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 20, 12)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    expect(whenText(back.toISOString(), { year: 'always' }))
      .toBe(`on ${back.getDate()} ${months[back.getMonth()]} ${back.getFullYear()}`)
  })
  it('names the weekday for the near past, in English whatever the locale', () => {
    const now = new Date()
    const back = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12)
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    expect(whenText(back.toISOString())).toBe(`on ${names[back.getDay()]}`)
  })
  it('keeps the relative phrases', () => {
    const now = new Date()
    expect(whenText(now.toISOString())).toMatch(/^today at /)
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12)
    expect(whenText(yesterday.toISOString())).toMatch(/^yesterday at /)
  })
  it('prints the 24-hour clock, never AM or PM (one clock everywhere)', () => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 7)
    expect(whenText(today.toISOString())).toBe('today at 00:07')
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 14, 14)
    expect(whenText(yesterday.toISOString())).toBe('yesterday at 14:14')
    const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 9, 3)
    expect(whenText(morning.toISOString())).toBe('yesterday at 09:03')
    expect(whenText(morning.toISOString())).not.toMatch(/[AP]M/i)
  })
})

describe('verifierPhrase', () => {
  it('names a person', () => {
    expect(verifierPhrase('Dana Whitmore')).toBe('by Dana Whitmore')
  })
  it('names the app, under every name an API has sent', () => {
    for (const name of ['ReferralFinderX (automatic)', 'ReferralFinderX data hygiene engine', 'Harvest pipeline']) {
      expect(verifierPhrase(name), name).toBe('by ReferralFinderX (automatic)')
    }
  })
  it('is empty when nobody is recorded', () => {
    expect(verifierPhrase(null)).toBe('')
  })
})

describe('shownSummary', () => {
  it('leaves every other change type\'s summary alone', () => {
    expect(shownSummary('update', 'Field update, approved by Dana Whitmore.')).toBe('Field update, approved by Dana Whitmore.')
  })
  it('names the wait as its row does in a request stored under an older name', () => {
    expect(shownSummary('update', 'Booking')).toBe('Wait time')
    expect(shownSummary('update', 'Phone, Booking, Notes')).toBe('Phone, Wait time, Notes')
    expect(shownSummary('bulk_update', 'Fax, Booking delay across 3 offices')).toBe('Fax, Wait time across 3 offices')
    expect(shownSummary('bulk_update', 'Booking delay across 1 office')).toBe('Wait time across 1 office')
    // A person's own words stay as typed.
    expect(shownSummary('update', 'Booking line changed')).toBe('Booking line changed')
    expect(shownSummary('close_office', 'Close office: Moved, Booking')).toBe('Close office: Moved, Booking')
  })
})

describe('changeSentence', () => {
  it('says "locations" for a bulk update across several offices', () => {
    expect(changeSentence('bulk_update', 7)).toBe('A bulk update across seven locations')
  })

  it('drops the "across" clause for a bulk update touching one office', () => {
    expect(changeSentence('bulk_update', 1)).toBe('A bulk update')
  })

  it('keeps the details suffix alongside the locations wording', () => {
    expect(changeSentence('bulk_update', 3, 2)).toBe('A bulk update across three locations, two details')
  })

  it('names an automatic update regardless of office count', () => {
    expect(changeSentence('harvest_apply', 1)).toBe('An automatic update')
  })
})

describe('practiceName', () => {
  it('returns the name every office shares', () => {
    const offices = [
      { provider_name: 'Dunholt Cardiology' },
      { provider_name: 'Dunholt Cardiology' },
      { provider_name: 'Dunholt Cardiology' },
    ]
    expect(practiceName(offices)).toBe('Dunholt Cardiology')
  })

  it('returns null when the offices do not share one name', () => {
    const offices = [
      { provider_name: 'Dunholt Cardiology' },
      { provider_name: 'Rivenmoor Cardio' },
    ]
    expect(practiceName(offices)).toBeNull()
  })

  it('returns null for an empty list', () => {
    expect(practiceName([])).toBeNull()
  })
})
