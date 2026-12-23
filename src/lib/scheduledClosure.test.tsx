import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HistoryEventDetail from '../components/HistoryEventDetail'
import { addDaysISO, easternTodayISO, readDay } from './dates'
import { closedDayRow, requestClosedDay } from './history'
import type { HistoryEvent } from './types'

// The Eastern day the closing form counts from, the year ahead it allows,
// and the closed-day line of a close event: "Closes 15 Nov 2026" until it
// takes effect, then "Closed 15 Nov 2026 by ReferralFinderX (automatic)".

afterEach(cleanup)

describe('easternTodayISO and addDaysISO', () => {
  it('reads today in New York, never the UTC day', () => {
    // 11 PM on the 28th in New York is already the 29th in UTC.
    expect(easternTodayISO(new Date('2026-10-29T03:00:00Z'))).toBe('2026-10-28')
    // Just after midnight in New York.
    expect(easternTodayISO(new Date('2026-10-29T04:00:00Z'))).toBe('2026-10-29')
  })

  it('adds calendar days across a month, a year and a leap day', () => {
    expect(addDaysISO('2026-10-28', 365)).toBe('2027-10-28')
    expect(addDaysISO('2027-10-28', 365)).toBe('2028-10-27')
    expect(addDaysISO('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDaysISO('2026-11-01', 0)).toBe('2026-11-01')
  })
})

describe('readDay with a max ahead of today', () => {
  it('says the caller\'s words for a day past max, and keeps the old words otherwise', () => {
    const words = 'Pick a closing day within a year from today.'
    expect(readDay('29', '10', '2027', '2027-10-28', words)).toEqual({ value: '', problem: words })
    expect(readDay('28', '10', '2027', '2027-10-28', words)).toEqual({ value: '2027-10-28', problem: null })
    expect(readDay('15', '10', '2026', '2026-10-14').problem).toBe('That day has not come yet. Choose today or earlier.')
  })
})

const closeEvent: HistoryEvent = {
  id: 'evt-close',
  change_type: 'close_office',
  outcome: 'approved',
  submitted_at: '2026-10-27T14:00:00Z',
  decided_at: '2026-10-28T13:40:00Z',
  submitted_by: 'Dana Whitmore',
  decided_by: 'Morgan Ellery',
  summary: 'Close office: moving',
  offices: [],
  office_count: 1,
  changes: [],
  sites: [],
  closure: { closed_on: '2026-11-15', reason: 'Moving', notes: '', successor_office_id: null },
  rejection_reason: '',
}

describe('closedDayRow', () => {
  it('reads a plain closure as "Closed on"', () => {
    expect(closedDayRow(closeEvent)).toEqual({ term: 'Closed on', value: '15 Nov 2026' })
  })

  it('reads a closing approved ahead as "Closes" until it is applied', () => {
    const ahead = { ...closeEvent, closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15' } }
    expect(closedDayRow(ahead)).toEqual({ term: 'Closes', value: '15 Nov 2026' })
  })

  it('reads an applied one as "Closed ... by ReferralFinderX (automatic)"', () => {
    const applied = {
      ...closeEvent,
      closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15', applied_by: 'ReferralFinderX (automatic)' },
    }
    expect(closedDayRow(applied)).toEqual({ term: 'Closed', value: '15 Nov 2026 by ReferralFinderX (automatic)' })
    // An API of an earlier version names it another way; it reads the same.
    for (const by of ['Data hygiene engine', 'ReferralFinderX data hygiene engine']) {
      expect(closedDayRow({ ...applied, closure: { ...applied.closure, applied_by: by } }), by).toEqual(closedDayRow(applied))
    }
  })

  it('has no row without a day', () => {
    expect(closedDayRow({ ...closeEvent, closure: { ...closeEvent.closure!, closed_on: null } })).toBeNull()
    expect(closedDayRow({ ...closeEvent, closure: null })).toBeNull()
  })
})

describe('requestClosedDay (the review queue)', () => {
  const pending = { status: 'Pending', processed_at: null }
  it('pending: "Closes" for a day after today (Eastern), "Closed on" for today or before', () => {
    expect(requestClosedDay('2026-11-15', pending, '2026-10-28')).toEqual({ term: 'Closes', value: '15 Nov 2026' })
    expect(requestClosedDay('2026-10-28', pending, '2026-10-28')).toEqual({ term: 'Closed on', value: '28 Oct 2026' })
    expect(requestClosedDay('2026-09-16', pending, '2026-10-28')).toEqual({ term: 'Closed on', value: '16 Sep 2026' })
  })

  it('decided: a day that was ahead of the decision never claims "Closes" or "Closed"', () => {
    // Approved 28 Oct (Eastern, 11 PM there; already the 29th in UTC) for 15 Nov: it may since have been
    // canceled or dropped, which only the history knows.
    const approved = { status: 'Approved', processed_at: '2026-10-29T03:00:00Z' }
    expect(requestClosedDay('2026-11-15', approved, '2026-10-30')).toEqual({ term: 'Closing day', value: '15 Nov 2026' })
    expect(requestClosedDay('2026-11-15', approved, '2026-12-01')).toEqual({ term: 'Closing day', value: '15 Nov 2026' })
    expect(requestClosedDay('2026-10-29', approved, '2026-10-30')).toEqual({ term: 'Closing day', value: '29 Oct 2026' })
    // A day on or before the decision day closed the office on approval.
    expect(requestClosedDay('2026-10-28', approved, '2026-10-30')).toEqual({ term: 'Closed on', value: '28 Oct 2026' })
    const rejected = { status: 'Rejected', processed_at: '2026-10-28T15:00:00Z' }
    expect(requestClosedDay('2026-09-16', rejected, '2026-10-30')).toEqual({ term: 'Closed on', value: '16 Sep 2026' })
  })
})

describe('closedDayRow: a closing day that ended without closing the office', () => {
  const ended = (how: 'cancelled' | 'dropped', applied: string | null = null): HistoryEvent => ({
    ...closeEvent,
    closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15', applied_by: applied, schedule_ended: how },
  })
  it('"cancelled" reads "Closing day canceled", never "Closes"', () => {
    expect(closedDayRow(ended('cancelled'))).toEqual({ term: 'Closing day canceled', value: '15 Nov 2026' })
  })
  it('"dropped" reads "Closing day no longer needed", never "Closed ... by ReferralFinderX (automatic)"', () => {
    expect(closedDayRow(ended('dropped'))).toEqual({ term: 'Closing day no longer needed', value: '15 Nov 2026' })
    expect(closedDayRow(ended('dropped', 'ReferralFinderX (automatic)'))).toEqual({ term: 'Closing day no longer needed', value: '15 Nov 2026' })
  })
})

describe('HistoryEventDetail: the closed-day row', () => {
  const show = (event: HistoryEvent) =>
    render(<MemoryRouter><HistoryEventDetail event={event} /></MemoryRouter>)
  const row = () => document.querySelector('[data-closed-day]')

  it('reads "Closes 15 Nov 2026" for a closing still ahead', () => {
    show({ ...closeEvent, closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15' } })
    expect(row()?.textContent).toBe('Closes15 Nov 2026')
  })

  it('reads "Closed 15 Nov 2026 by ReferralFinderX (automatic)" once applied', () => {
    show({ ...closeEvent, closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15', applied_by: 'ReferralFinderX (automatic)' } })
    expect(row()?.textContent).toBe('Closed15 Nov 2026 by ReferralFinderX (automatic)')
  })

  it('reads "Closing day canceled" for a cancelled one, with no "Closes" anywhere', () => {
    show({ ...closeEvent, closure: { ...closeEvent.closure!, takes_effect_on: '2026-11-15', schedule_ended: 'cancelled' } })
    expect(row()?.textContent).toBe('Closing day canceled15 Nov 2026')
    expect(document.body.textContent).not.toMatch(/Closes|by ReferralFinderX (automatic)/)
  })

  it('reads "Closed on" for a plain closure, as before', () => {
    show(closeEvent)
    expect(row()?.textContent).toBe('Closed on15 Nov 2026')
  })
})

describe('the fixture clinic', () => {
  it('carries a pending closure about three weeks ahead on its longest-named office, read "Closes"', async () => {
    const { changeRequests, worstCaseLongOffice } = await import('../dev/fixtureData')
    const r = changeRequests.find((c) => c.id === 'cr-9')!
    expect(r.status).toBe('Pending')
    expect(r.change_type).toBe('close_office')
    expect(r.office_id).toBe(worstCaseLongOffice.id)
    expect(worstCaseLongOffice.provider_name.length).toBeGreaterThanOrEqual(60)
    expect(r.payload.closed_on).toBe(addDaysISO(easternTodayISO(), 21))
    expect(requestClosedDay(r.payload.closed_on as string).term).toBe('Closes')
    // cr-5 is unchanged: no day, so no closed-day row.
    expect(changeRequests.find((c) => c.id === 'cr-5')!.payload.closed_on).toBeUndefined()
  })
})

describe('the fixture trail: a cancelled closing day', () => {
  it('carries a cancelled closing day that reads "Closing day canceled"', async () => {
    const { historyEvents } = await import('../dev/fixtureData')
    const ev = historyEvents.find((e) => e.id === 'hist-scheduled-close-cancelled')!
    expect(ev.closure?.schedule_ended).toBe('cancelled')
    expect(closedDayRow(ev)).toEqual({ term: 'Closing day canceled', value: '31 Oct 2026' })
  })
})

describe('the fixture trail: an applied closing day', () => {
  it('Wardlow Neurology & Sleep reads "Closed 1 Jul 2026 by ReferralFinderX (automatic)"', async () => {
    const { historyEvents, wardlowNeurologySleep } = await import('../dev/fixtureData')
    const ev = historyEvents.find((e) => e.id === 'hist-scheduled-close-applied')!
    expect(ev.offices[0].id).toBe(wardlowNeurologySleep.id)
    expect(wardlowNeurologySleep.is_closed).toBe(true)
    expect(wardlowNeurologySleep.closure?.closed_on).toBe(ev.closure?.takes_effect_on)
    expect(ev.closure?.schedule_ended).toBeNull()
    expect(closedDayRow(ev)).toEqual({ term: 'Closed', value: '1 Jul 2026 by ReferralFinderX (automatic)' })
  })
})
