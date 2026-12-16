import { describe, expect, it } from 'vitest'
import { backlog, pendingSummary, periodSentence, shortDate, ticketsByTeam } from './compute'
import type { ChangeRequest } from '../../../lib/types'
import type { TicketRow } from '../../../lib/ticketsApi'

const NOW = new Date(2026, 8, 27, 15, 0, 0)
const at = (daysAgo: number, hour = 10) => new Date(2026, 8, 27 - daysAgo, hour).toISOString()

describe('backlog', () => {
  it('counts waiting at the end of each day and reviewed on the day', () => {
    const rows = [
      { created_at: at(40), processed_at: null }, // waiting before the window and still
      { created_at: at(5), processed_at: at(2) },
      { created_at: at(1), processed_at: null },
      { created_at: at(3), processed_at: at(3, 14) }, // in and out the same day
    ]
    const b = backlog(rows, 7, NOW)
    expect(b.days).toHaveLength(7)
    expect(shortDate(b.days[0])).toBe('21 Sep')
    expect(shortDate(b.days[6])).toBe('27 Sep')
    // Days: 21..27 Sep. 5 days ago = 22 Sep, 2 days ago = 25 Sep.
    expect(b.waiting).toEqual([1, 2, 2, 2, 1, 2, 2])
    expect(b.reviewed).toEqual([0, 0, 0, 1, 1, 0, 0])
  })
})

describe('Needs you lines', () => {
  it('says how long the oldest waiting change has waited', () => {
    const rows = [{ status: 'Pending', created_at: at(4) }, { status: 'Pending', created_at: at(0) }] as ChangeRequest[]
    expect(pendingSummary(rows, NOW.getTime())).toEqual({ count: 2, line: 'The oldest has waited 4 days.' })
    expect(pendingSummary([], NOW.getTime()).count).toBe(0)
  })
})

describe('periodSentence', () => {
  it('names the period the header chose', () => {
    expect(periodSentence(30)).toBe('last 30 days')
    expect(periodSentence(365)).toBe('last 12 months')
  })
})

describe('tickets by team', () => {
  it('counts open tickets per team, Master triage in red', () => {
    const t = (team_id: string, team_name: string, kind: TicketRow['team_kind'], status: TicketRow['status'] = 'open') =>
      ({ team_id, team_name, team_kind: kind, status }) as TicketRow
    const bars = ticketsByTeam([
      t('r', 'Referrals', 'team'), t('r', 'Referrals', 'team'), t('m', 'Master triage', 'master_triage'),
      t('s', 'Scheduling', 'team'), t('s', 'Scheduling', 'team', 'resolved'),
    ])
    expect(bars.map((b) => [b.name, b.count, b.tone])).toEqual([
      ['Referrals', 2, 'accent'], ['Master triage', 1, 'no'], ['Scheduling', 1, 'ink'],
    ])
    expect(bars[0].share).toBeCloseTo(0.5)
  })
})
