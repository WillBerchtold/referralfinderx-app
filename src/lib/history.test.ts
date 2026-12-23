import { describe, it, expect, vi } from 'vitest'
import {
  changeSentence, dayMonthYear, engineSummary, historyDate, historyTimestamp, isEngineEvent, logStamp, practiceName,
  shownSummary, verifierPhrase, whenText,
  ENGINE_NOT_A_REQUEST, ENGINE_SUMMARY, ENGINE_VERIFIER,
} from './history'
import { hiddenPattern, resolveHiddenWords } from './engineCreditRule'

// An engine fill tells a clinic reader the engine and the day, nothing else:
// an older "collected by, checked by, applied by" sentence is rewritten. The
// verified line names the
// engine as a phrase rather than as a proper noun nobody is called.
// Corvale, Ostwick and Pemberline are invented tool names.
const SEALED = /Corvale|Ostwick|Pemberline|page-check|trial|https?:|example\.com|Collected by/
// A deployment that names its own tools in VITE_ENGINE_HIDDEN_WORDS.
const NAMED = hiddenPattern(ENGINE_VERIFIER, ['Corvale', 'Ostwick', 'Pemberline'])

describe('isEngineEvent', () => {
  it('is a fill, or any row the engine is recorded as submitting', () => {
    expect(isEngineEvent({ change_type: 'harvest_apply', submitted_by: 'ReferralFinderX data hygiene engine' })).toBe(true)
    expect(isEngineEvent({ change_type: 'harvest_apply', submitted_by: '' })).toBe(true)
    expect(isEngineEvent({ change_type: 'update', submitted_by: 'ReferralFinderX data hygiene engine' })).toBe(true)
    expect(isEngineEvent({ change_type: 'update', submitted_by: 'Harvest pipeline' })).toBe(true)
  })
  it('is never a person\'s change, whoever it is', () => {
    expect(isEngineEvent({ change_type: 'update', submitted_by: 'Dana Whitmore' })).toBe(false)
    expect(isEngineEvent({ change_type: 'direct_edit', submitted_by: 'Corvale' })).toBe(false)
  })
})

describe('engineSummary', () => {
  it('prints the server\'s sentence, which names the engine once', () => {
    expect(engineSummary(ENGINE_SUMMARY)).toBe(ENGINE_SUMMARY)
  })
  it('falls back to the engine sentence when the server sent none', () => {
    expect(engineSummary('')).toBe(ENGINE_SUMMARY)
  })
  it('drops an older summary\'s tool names, trial and pages', () => {
    const shown = engineSummary('Applied by Pemberline (collected by Corvale, trial-100) from https://figmoor.example/contact.')
    expect(shown).toBe(ENGINE_SUMMARY)
    expect(shown).not.toMatch(SEALED)
  })
  it('says only "Not a user-submitted request." under a line that has named the engine', () => {
    expect(engineSummary(ENGINE_SUMMARY, true)).toBe(ENGINE_NOT_A_REQUEST)
    expect(engineSummary('Applied by Pemberline from https://figmoor.example/contact.', true)).toBe('Not a user-submitted request.')
  })
})

describe('dayMonthYear', () => {
  it('prints day, short month, year -- the insurance line\'s shape', () => {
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
  it('names the data hygiene engine as a phrase', () => {
    expect(ENGINE_VERIFIER).toBe('ReferralFinderX data hygiene engine')
    expect(verifierPhrase(ENGINE_VERIFIER)).toBe('by the ReferralFinderX data hygiene engine')
  })
  it('reads an older API\'s "Harvest pipeline" as the engine', () => {
    expect(verifierPhrase('Harvest pipeline')).toBe('by the ReferralFinderX data hygiene engine')
  })
  it('names a person who shares a tool\'s name as themselves: the API names the engine itself', () => {
    expect(verifierPhrase('Corvale')).toBe('by Corvale')
  })
  it('is empty when nobody is recorded', () => {
    expect(verifierPhrase(null)).toBe('')
  })
})

describe('shownSummary', () => {
  it('prints the server\'s new fill summary as sent', () => {
    const now = 'Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.'
    expect(shownSummary('harvest_apply', now)).toBe(now)
  })
  it('reads an older fill summary\'s "harvest pipeline" as the engine', () => {
    expect(shownSummary('harvest_apply', 'Applied from the harvest pipeline. Not a user-submitted request.'))
      .toBe('Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.')
    expect(shownSummary('harvest_apply', 'Applied 16 Sep 2026 from the harvest pipeline (collected by Corvale). Not a user-submitted request.'))
      .toBe('Applied 16 Sep 2026 by the ReferralFinderX data hygiene engine. Not a user-submitted request.')
    expect(shownSummary('harvest_apply', 'Filled by Harvest pipeline.')).toBe('Filled by ReferralFinderX data hygiene engine.')
  })
  it('drops the bracket an older fill summary used to name the tools in', () => {
    // An older fill sentence, kept here as the legacy case.
    const old = 'Applied 16 Sep 2026 by the ReferralFinderX data hygiene engine (collected by Corvale, page-checked by Ostwick; applied by Pemberline). Not a user-submitted request.'
    expect(shownSummary('harvest_apply', old)).toBe('Applied 16 Sep 2026 by the ReferralFinderX data hygiene engine. Not a user-submitted request.')
    expect(shownSummary('harvest_apply', old)).not.toMatch(SEALED)
  })
  it('falls back to the engine sentence when a tool or a page is named outside a bracket', () => {
    expect(ENGINE_SUMMARY).toBe('Applied by the ReferralFinderX data hygiene engine. Not a user-submitted request.')
    expect(shownSummary('harvest_apply', 'Applied by Pemberline from https://figmoor.example/contact.')).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Applied in trial-100.')).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Applied in batch 7.')).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Phone read at www.figmoor.example.')).toBe(ENGINE_SUMMARY)
  })
  it('falls back to the engine sentence on a credit to anyone but the engine, with no word list', () => {
    expect(shownSummary('harvest_apply', 'Phone checked by Ostwick.')).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Collected by a reviewer on 3 Oct.')).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Filled by the ReferralFinderX data hygiene engine.')).toBe('Filled by the ReferralFinderX data hygiene engine.')
    expect(shownSummary('harvest_apply', 'Fax moved by 2 digits.')).toBe('Fax moved by 2 digits.')
  })
  it('hides the words a deployment names, as whole words in any case, and only those', () => {
    // No list (the default): a bare name with no credit, bracket or page prints as sent.
    expect(shownSummary('harvest_apply', 'Corvale found a new phone.')).toBe('Corvale found a new phone.')
    // With the list: the same note becomes the engine sentence, a bracket naming one is dropped.
    expect(shownSummary('harvest_apply', 'Corvale found a new phone.', NAMED)).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'a phone from corvale.', NAMED)).toBe(ENGINE_SUMMARY)
    expect(shownSummary('harvest_apply', 'Applied by the ReferralFinderX data hygiene engine (Ostwick).', NAMED))
      .toBe('Applied by the ReferralFinderX data hygiene engine.')
    // Whole words only: a longer word that starts with one is not a match.
    expect(shownSummary('harvest_apply', 'Applied to Corvaleton Street.', NAMED)).toBe('Applied to Corvaleton Street.')
    // A person's event is never touched, list or no list.
    expect(shownSummary('update', 'Phone confirmed by Corvale on a call.', NAMED)).toBe('Phone confirmed by Corvale on a call.')
  })
  it('never counts the engine under a deployment\'s own product name as a credit', () => {
    const own = hiddenPattern('Example Referrals data hygiene engine')
    expect(own.test('Applied by the Example Referrals data hygiene engine.')).toBe(false)
    expect(own.test('Applied by Example Referrals data hygiene engine.')).toBe(false)
    expect(own.test('Applied by the ReferralFinderX data hygiene engine.')).toBe(true)
    expect(hiddenPattern('St. Mary’s (East) data hygiene engine').test('Applied by the St. Mary’s (East) data hygiene engine.')).toBe(false)
  })
  it('keeps a bracket that names no tool', () => {
    expect(shownSummary('harvest_apply', 'Applied by the ReferralFinderX data hygiene engine (4 fields).'))
      .toBe('Applied by the ReferralFinderX data hygiene engine (4 fields).')
  })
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

  it('names a harvest fill regardless of office count', () => {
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

describe('VITE_ENGINE_HIDDEN_WORDS', () => {
  it('is a comma-separated list of plain words; unset or blank is none', () => {
    expect(resolveHiddenWords(undefined)).toEqual([])
    expect(resolveHiddenWords('')).toEqual([])
    expect(resolveHiddenWords(' , ')).toEqual([])
    expect(resolveHiddenWords(' Corvale, Ostwick ,page-check, tool_2 ')).toEqual(['Corvale', 'Ostwick', 'page-check', 'tool_2'])
  })
  it('refuses markup, patterns and long words, naming the setting', () => {
    for (const bad of ['<b>', 'Corvale|.*', 'a(b)', '-dash', 'x'.repeat(41), 'Corv"ale']) {
      expect(() => resolveHiddenWords(bad), bad).toThrow(/VITE_ENGINE_HIDDEN_WORDS/)
    }
  })
  it('is read at build time: set, its words are hidden; unset, only the built-in rule applies', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_ENGINE_HIDDEN_WORDS', 'Corvale, Ostwick')
    const named = await import('./history')
    expect(named.shownSummary('harvest_apply', 'Corvale found a new phone.')).toBe(ENGINE_SUMMARY)
    vi.resetModules()
    vi.stubEnv('VITE_ENGINE_HIDDEN_WORDS', '')
    const plain = await import('./history')
    expect(plain.shownSummary('harvest_apply', 'Corvale found a new phone.')).toBe('Corvale found a new phone.')
    expect(plain.shownSummary('harvest_apply', 'Applied by Corvale.')).toBe(ENGINE_SUMMARY)
    vi.unstubAllEnvs()
    vi.resetModules()
  })
})
