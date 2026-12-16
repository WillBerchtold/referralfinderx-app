import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The teams routes, as the API serves them (its team routes and their
 * request and response models): exact paths, methods and bodies; the server's refusals come through as the
 * sentence it sent (the stale-preview 409, the ceiling 403); and a cleared
 * team name reads "Unnamed team (name removed)".
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }))

import { ApiError, SESSION_EXPIRED_EVENT } from './api'
import { TICKET_TEAM_NOTIFICATION_TYPES } from './types'
import {
  CEILING_LABEL, peopleOnTeams, teamLabel, teamsApi, teamsPageLink, type Team,
} from './teamsApi'
import { ALL_STAFF, REFERRALS, SITE_A, SITE_B, TEAMS, TRIAGE, USERS } from '../pages/master/teamsFixtures'

const fetchSpy = vi.fn()

function answer(status: number, body: unknown) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  }))
}

beforeEach(() => {
  fetchSpy.mockReset()
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => vi.unstubAllGlobals())

function lastCall(): { url: string; method: string; body: unknown; auth: string | undefined } {
  const [url, init] = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1] as [string, RequestInit]
  const headers = (init.headers ?? {}) as Record<string, string>
  return {
    url: url.replace(/^.*?(\/(?:teams|ticket-routes|tickets)\b)/, '$1'),
    method: init.method ?? 'GET',
    body: init.body ? JSON.parse(String(init.body)) : undefined,
    auth: headers.Authorization,
  }
}

describe('teamsApi: the committed routes, exactly', () => {
  it('reads teams, members, the preview (an enum query) and the routes', async () => {
    fetchSpy.mockImplementation(() => answer(200, []))
    await teamsApi.listTeams()
    expect(lastCall()).toMatchObject({ url: '/teams', method: 'GET', auth: 'Bearer tok' })
    await teamsApi.teamMembers('t-ref')
    expect(lastCall().url).toBe('/teams/t-ref/members')
    fetchSpy.mockImplementation(() => answer(200, { preview_token: 'p' }))
    await teamsApi.ceilingPreview('t-ref', 'staff')
    expect(lastCall().url).toBe('/teams/t-ref/ceiling-preview?ceiling=staff')
    fetchSpy.mockImplementation(() => answer(200, []))
    await teamsApi.listRoutes()
    expect(lastCall().url).toBe('/ticket-routes')
  })

  it('writes with the named fields only', async () => {
    fetchSpy.mockImplementation(() => answer(200, {}))
    await teamsApi.createTeam({ name: 'Referrals', ceiling: 'steward' })
    expect(lastCall()).toMatchObject({ url: '/teams', method: 'POST', body: { name: 'Referrals', ceiling: 'steward' } })
    await teamsApi.updateTeam('t-ref', { ceiling: 'lite', preview_token: 'abc', destination_team_id: 't-triage' })
    expect(lastCall()).toMatchObject({
      url: '/teams/t-ref', method: 'PATCH',
      body: { ceiling: 'lite', preview_token: 'abc', destination_team_id: 't-triage' },
    })
    await teamsApi.archiveTeam('t-ref', 't-triage')
    expect(lastCall()).toMatchObject({ url: '/teams/t-ref/archive', method: 'POST', body: { destination_team_id: 't-triage' } })
    await teamsApi.archiveTeam('t-sb')
    expect(lastCall()).toMatchObject({ url: '/teams/t-sb/archive', method: 'POST', body: {} })
    await teamsApi.putMember('t-ref', 'u-dev', true)
    expect(lastCall()).toMatchObject({ url: '/teams/t-ref/members/u-dev', method: 'PUT', body: { is_lead: true } })
    await teamsApi.putRoutes({ question: 't-ref' })
    expect(lastCall()).toMatchObject({ url: '/ticket-routes', method: 'PUT', body: { question: 't-ref' } })
    fetchSpy.mockImplementation(() => answer(204, null))
    await teamsApi.removeMember('t-ref', 'u-dev')
    expect(lastCall()).toMatchObject({ url: '/teams/t-ref/members/u-dev', method: 'DELETE' })
  })

  it('encodes path ids', async () => {
    fetchSpy.mockImplementation(() => answer(200, []))
    await teamsApi.teamMembers('a/b')
    expect(lastCall().url).toBe('/teams/a%2Fb/members')
  })
})

describe('teamsApi: refusals come through as the server sent them', () => {
  it("the stale preview's 409 is an ApiError with the server's sentence", async () => {
    fetchSpy.mockImplementation(() => answer(409, { detail: 'The effect changed. Review it again.' }))
    const err = await teamsApi.updateTeam('t-ref', { ceiling: 'staff', preview_token: 'old' }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    expect(err.message).toBe('The effect changed. Review it again.')
  })

  it("a ceiling 403 carries the \"act as\" message", async () => {
    fetchSpy.mockImplementation(() => answer(403, { detail: 'Needs Advanced. You act as Basic because your teams go up to Basic. Ask a Master.' }))
    const err = await teamsApi.listTeams().catch((e) => e)
    expect(err.status).toBe(403)
    expect(err.message).toBe('Needs Advanced. You act as Basic because your teams go up to Basic. Ask a Master.')
  })

  it('a patient-information refusal keeps its rules for the inline message', async () => {
    fetchSpy.mockImplementation(() => answer(422, {
      detail: [{ type: 'phi_refused', loc: ['body', 'name'], msg: 'Not saved. This looks like a date of birth.', rules: ['dob'] }],
    }))
    const err = await teamsApi.createTeam({ name: 'x', ceiling: 'staff' }).catch((e) => e)
    expect(err.refusal).toEqual({ field: 'name', rules: ['dob'] })
    expect(err.message).toBe('Not saved. This looks like a date of birth.')
  })

  it('a 401 announces the expired session', async () => {
    const heard = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, heard)
    fetchSpy.mockImplementation(() => answer(401, { detail: 'Not signed in' }))
    await teamsApi.listTeams().catch(() => {})
    window.removeEventListener(SESSION_EXPIRED_EVENT, heard)
    expect(heard).toHaveBeenCalledTimes(1)
  })

})

describe('labels and the people view', () => {
  it('prints a cleared name as "Unnamed team (name removed)"', () => {
    expect(teamLabel('')).toBe('Unnamed team (name removed)')
    expect(teamLabel(null)).toBe('Unnamed team (name removed)')
    expect(teamLabel('Referrals')).toBe('Referrals')
  })

  it('names ceilings as "Up to Basic"', () => {
    expect(CEILING_LABEL.staff).toBe('Up to Basic')
    expect(CEILING_LABEL.steward).toBe('Up to Advanced')
    expect(CEILING_LABEL.lite).toBe('Up to Lite')
  })

  it('links into the Teams page by section', () => {
    expect(teamsPageLink()).toBe('/master?tab=teams')
    expect(teamsPageLink('team', 't-ref')).toBe('/master?tab=teams#team-t-ref')
    expect(teamsPageLink('people')).toBe('/master?tab=teams#teams-people')
  })

  it('works out what each person acts as, and why, from the Master view of /teams', () => {
    const people = peopleOnTeams(USERS, TEAMS)
    expect(people.get('u-ana')).toMatchObject({ acting: 'steward', noTeam: false })
    expect(people.get('u-ana')!.teams.map((t) => t.id)).toEqual(['t-ref', 't-sa'])
    expect(people.get('u-ben')).toMatchObject({ acting: 'steward', onlyViaAllStaff: true })
    expect(people.get('u-luis')).toMatchObject({ acting: 'staff', reason: null })
    expect(people.get('u-rosa')).toMatchObject({ acting: 'lite' })
    expect(people.get('u-dev')).toMatchObject({ acting: 'staff', reason: null })
    expect(people.get('u-nia')).toMatchObject({ acting: 'lite', noTeam: true, reason: 'on no team' })
    expect(people.get('u-maureen')).toMatchObject({ acting: 'owner', noTeam: false })
  })

  it('gives the reason when someone acts below the granted level', () => {
    const lowered: Team = { ...REFERRALS, ceiling: 'staff' }
    const people = peopleOnTeams(USERS, [TRIAGE, ALL_STAFF, lowered, SITE_A, SITE_B])
    expect(people.get('u-ana')).toMatchObject({ acting: 'staff', reason: 'their teams go up to Basic' })
    const onlySiteA = peopleOnTeams(USERS, [TRIAGE, { ...SITE_A }])
    expect(onlySiteA.get('u-ana')).toMatchObject({ acting: 'staff', reason: 'Site A front desk goes up to Basic' })
  })

  it('keeps granted roles for a clinic not yet on teams, and ignores archived teams', () => {
    const notOnTeams = peopleOnTeams(USERS, [TRIAGE])
    expect(notOnTeams.get('u-ana')).toMatchObject({ acting: 'steward', noTeam: false })
    const archived = peopleOnTeams(USERS, [TRIAGE, { ...REFERRALS, archived: true }, SITE_A])
    expect(archived.get('u-dev')).toMatchObject({ acting: 'lite', noTeam: true })
  })
})

describe('types.ts carries the five ticket and team notification types', () => {
  it('names them exactly', () => {
    expect([...TICKET_TEAM_NOTIFICATION_TYPES].sort()).toEqual(
      ['team_access_changed', 'ticket_assigned', 'ticket_escalated', 'ticket_moved_in', 'ticket_new'],
    )
  })
})
