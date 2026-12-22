import { beforeAll, describe, expect, it } from 'vitest'
import { fixtureApi, ticketsFixtureApi } from './fixtureApi'
import {
  FIXTURE_TEAMS, FIXTURE_TEAM_MEMBERS, changeRequests, enableMoreSample, fixtureLogs, fixtureTicketNotifications,
  fixtureTickets, fixtureUsers, historyEvents, loadMoreSample, offices, savedFilters, setFixtureTeamRole,
} from './fixtureData'
import { movedTime, settleDemoClinic, settleOffices } from './demoClinic'
import { ticketNotificationText } from '../lib/tickets'

// The public demo's clinic (demoClinic.ts), as a visitor meets it on the day they visit.

const DAY = 86_400_000
const NOW = Date.now()
const daysAgo = (iso: string) => (NOW - Date.parse(iso)) / DAY

/** Every date in `node` with the path to it. */
function dates(node: unknown, path = '', seen = new Set<object>()): [string, string][] {
  if (typeof node === 'string') return /^\d{4}-\d\d-\d\d(T|$)/.test(node) ? [[path, node]] : []
  if (typeof node !== 'object' || node === null || seen.has(node)) return []
  seen.add(node)
  return Object.entries(node).flatMap(([k, v]) => dates(v, `${path}/${k}`, seen))
}

beforeAll(async () => {
  enableMoreSample(settleOffices)
  settleDemoClinic(NOW)
  await loadMoreSample()
})

describe('the demo clinic', () => {
  it('moves days in order', () => {
    const at = ['2026-06-01', '2026-09-27T12:00:00Z', '2026-10-06', '2026-10-28T14:00:00Z', '2026-11-15'].map((d) => movedTime(Date.parse(d), NOW))
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(at[3]).toBeLessThan(NOW)
    expect(at[4]).toBeGreaterThan(NOW)
  })

  it('has no day after today except a closing still ahead', () => {
    const all = dates({ offices, changeRequests, historyEvents, savedFilters, fixtureTickets, fixtureTicketNotifications, fixtureUsers, fixtureLogs })
    const ahead = all.filter(([, d]) => Date.parse(d) > NOW).map(([path]) => path.slice(path.lastIndexOf('/') + 1))
    expect(new Set(ahead)).toEqual(new Set(['closing_on', 'closed_on', 'takes_effect_on']))
  })

  it('was busy this week', () => {
    for (const rows of [changeRequests, fixtureLogs, fixtureTickets]) {
      expect(Math.min(...rows.map((r) => daysAgo(r.created_at ?? '')))).toBeLessThan(1)
    }
    expect(Math.min(...historyEvents.map((e) => daysAgo(e.decided_at ?? '')))).toBeLessThan(3)
  })

  it('keeps up: a few requests and tickets wait, none for long', async () => {
    const pending = changeRequests.filter((r) => r.status === 'Pending')
    expect(pending).toHaveLength(6)
    for (const r of pending) expect(daysAgo(r.created_at), r.id).toBeLessThan(4)
    const open = fixtureTickets.filter((t) => t.status !== 'resolved')
    expect(open).toHaveLength(5)
    expect(fixtureTickets.some((t) => t.overdue_reason)).toBe(false)
    const worklists = await fixtureApi.qualityWorklists!()
    expect(worklists.ages_to_confirm.total).toBeLessThan(40)
  })

  it('has most offices checked, no one approving their own request, and little for the patient info check to remove', () => {
    const open = offices.filter((o) => !o.is_closed)
    expect(open.filter((o) => o.verified_at).length / open.length).toBeGreaterThan(0.75)
    expect(open.every((o) => Boolean(o.verified_at) === Boolean(o.verified_by))).toBe(true)
    expect(changeRequests.filter((r) => r.processed_by && r.processed_by === r.submitted_by)).toEqual([])
    expect(historyEvents.filter((e) => e.outcome === 'approved' && e.decided_by === e.submitted_by)).toEqual([])
    expect(fixtureLogs.filter((l) => l.event_type === 'phi.swept' && daysAgo(l.created_at) < 30).length).toBeLessThan(6)
  })

  it('credits people, never a data source the clinic does not have', async () => {
    const shown = JSON.stringify([
      offices, historyEvents, changeRequests, fixtureTickets, await fixtureApi.listChangeRequests!('all'), await fixtureApi.myChangeRequests!(),
    ])
    expect(shown).not.toMatch(/hygiene engine|state_line|"verification":/i)
    expect(offices.every((o) => o.insurance_verified === null)).toBe(true)
  })

  it('has tickets that differ, numbered in the order they came', async () => {
    expect(new Set(fixtureTickets.map((t) => t.subject)).size).toBe(fixtureTickets.length)
    expect(new Set(fixtureTickets.map((t) => t.id)).size).toBe(fixtureTickets.length)
    const byDay = [...fixtureTickets].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
    expect(byDay.map((t) => t.number)).toEqual([...byDay.map((t) => t.number ?? 0)].sort((a, b) => a - b))
    for (const n of fixtureTicketNotifications) {
      if (typeof n.payload.ticket_id === 'string') await expect(ticketsFixtureApi.get(n.payload.ticket_id)).resolves.toBeTruthy()
    }
  })

  it('lists the bell newest first, with an access row that fits a Master', async () => {
    setFixtureTeamRole('owner')
    const bell = await ticketsFixtureApi.bell()
    const days = bell.map((n) => n.created_at)
    expect(days).toEqual([...days].sort().reverse())
    const access = bell.find((n) => n.type === 'team_access_changed')!
    expect(ticketNotificationText(access)?.sentence).toMatch(/^You were taken off .+\. You work as Master\.$/)
  })

  it('has a lead on every team, everyone on a team, and one person to a name', () => {
    for (const team of FIXTURE_TEAMS) {
      const members = FIXTURE_TEAM_MEMBERS[team.id]
      if (members) expect(members.some((m) => m.is_lead), team.name).toBe(true)
      expect(team.takes_tickets || team.ceiling === 'lite', team.name).toBe(true)
    }
    const seated = new Set(Object.values(FIXTURE_TEAM_MEMBERS).flat().map((m) => m.user_id))
    expect(fixtureUsers.filter((u) => u.role !== 'owner' && !u.disabled_at && !seated.has(u.id))).toEqual([])
    const usernames = fixtureUsers.map((u) => u.username)
    expect(new Set(usernames).size).toBe(usernames.length)
  })
})
