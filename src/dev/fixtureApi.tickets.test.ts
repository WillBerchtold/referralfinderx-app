import { describe, expect, it } from 'vitest'
import { fixtureApi, teamsFixtureApi, ticketsFixtureApi } from './fixtureApi'
import { fixtureProfile } from './fixtureData'
import type { TicketView } from '../lib/ticketsApi'

/**
 * The `/ui-shell` fixture behind `ticketsApi` and `teamsApi`: enough to
 * click the first-click test's surfaces with no
 * backend. It follows the server's rules where the screens read them: a
 * view's rows, `q` as a ticket number only, the summary's counts equal to
 * their lists (as the API's tests require), actions per ticket, and a filing
 * that is numbered and routed.
 */

describe('ticketsFixtureApi', () => {
  it('answers every view, and the summary counts equal the lists', async () => {
    const sum = await ticketsFixtureApi.summary()
    const forMe = await ticketsFixtureApi.list({ view: 'for_me' })
    expect(sum.for_me).toBe(forMe.total)
    for (const q of sum.queues) {
      const team = await ticketsFixtureApi.list({ view: 'team', teamId: q.team_id, status: 'open' })
      expect(q.new, q.name).toBe(team.total)
    }
    const triage = await ticketsFixtureApi.list({ view: 'triage', status: 'open' })
    expect(sum.triage_new).toBe(triage.total)
    const overdue = await ticketsFixtureApi.list({ view: 'overdue' })
    expect(sum.overdue).toBe(overdue.total)
    for (const view of ['raised', 'all'] as TicketView[]) {
      expect((await ticketsFixtureApi.list({ view })).rows.length).toBeGreaterThan(0)
    }
  })

  it('finds by number only', async () => {
    expect((await ticketsFixtureApi.list({ view: 'all', number: '#42' })).rows.map((r) => r.number)).toEqual([42])
    await expect(ticketsFixtureApi.list({ view: 'all', number: 'Smith' })).rejects.toThrow('Search takes a ticket number')
  })

  it('files a numbered, routed ticket and gives it back with its actions', async () => {
    const t = await ticketsFixtureApi.file({ category: 'bug', body: 'The page is blank.', contextPath: '/' })
    expect(t.number).toBeGreaterThan(47)
    expect(t.team_kind).toBe('master_triage')
    expect(t.user_id).toBe(fixtureProfile.id)
    const read = await ticketsFixtureApi.get(t.id)
    expect(read.actions.length).toBeGreaterThan(0)
  })

  it('moves a ticket and says it left', async () => {
    const out = await ticketsFixtureApi.move('fx-ticket-43', 'fx-scheduling', '')
    expect(out.team_name).toBe('Scheduling')
    expect(out.notice).toMatch(/Moved to Scheduling/)
  })

  it('pages the bell and lists the ticket notifications', async () => {
    const bell = await ticketsFixtureApi.bell()
    expect(bell.some((n) => n.type === 'ticket_reply')).toBe(true)
    const live = await fixtureApi.listNotifications!()
    expect(live.every((n) => n.dismissed_at === null)).toBe(true)
  })
})

describe('teamsFixtureApi', () => {
  it('lists the queues, members and routes the drawer and the ticket read', async () => {
    expect((await teamsFixtureApi.listTeams()).some((t) => t.kind === 'master_triage')).toBe(true)
    expect((await teamsFixtureApi.listRoutes()).find((r) => r.category === 'data_problem')?.team_name).toBe('Referrals')
    expect((await teamsFixtureApi.teamMembers('fx-referrals')).length).toBeGreaterThan(0)
  })
})
