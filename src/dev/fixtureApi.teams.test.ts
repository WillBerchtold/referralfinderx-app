import { describe, expect, it } from 'vitest'
import { teamsFixtureApi } from './fixtureApi'
import { fixtureUsers } from './fixtureData'

/**
 * The team-setup writes `teamsFixtureApi` was missing (TeamSetup.save() and
 * the Teams tab's create/put member/put routes/archive/ceiling preview):
 * before these, every one of them fell through to the real `teamsApi`'s
 * `fetch` and failed with "Failed to fetch" on `/ui-shell` (no
 * VITE_API_URL backend there). These check the writes mirror
 * the API's team-route refusals (same status and message) and
 * that a fresh read (`listTeams`/`listRoutes`/`teamMembers`) shows the
 * effect -- there is no browser storage key for any of this, so it is an
 * in-page refetch that shows it, not a hard reload (see fixtureApi.ts's
 * "Team setup and management" section comment).
 */

describe('teamsFixtureApi (writes)', () => {
  it('creates a team, places a subset of people, routes a ticket kind to it, and a fresh read shows all three', async () => {
    const before = await teamsFixtureApi.listTeams()

    const created = await teamsFixtureApi.createTeam({ name: 'Test team', description: 'A scratch team', ceiling: 'staff' })
    expect(created.kind).toBe('team')
    expect(created.members).toEqual([])

    // Two people who can actually work a ticket queue once placed (Basic or
    // above), so `putRoutes` below has somewhere real to route to; a third
    // stays off the team on purpose (the "subset" part).
    const eligible = fixtureUsers.filter((u) => (u.role === 'staff' || u.role === 'steward') && !u.disabled_at)
    expect(eligible.length).toBeGreaterThanOrEqual(2)
    const [a, b] = eligible
    const leftoff = fixtureUsers.find((u) => u.id !== a.id && u.id !== b.id && u.role !== 'owner' && !u.disabled_at)!

    await teamsFixtureApi.putMember(created.id, a.id, false)
    await teamsFixtureApi.putMember(created.id, b.id, true)

    const members = await teamsFixtureApi.teamMembers(created.id)
    expect(members.map((m) => m.user_id).sort()).toEqual([a.id, b.id].sort())
    expect(members.some((m) => m.user_id === leftoff.id)).toBe(false)
    expect(members.find((m) => m.user_id === b.id)?.is_lead).toBe(true)

    const routed = await teamsFixtureApi.putRoutes({ question: created.id })
    expect(routed.find((r) => r.category === 'question')).toMatchObject({ team_id: created.id, team_name: 'Test team' })

    // The effect is there on a fresh read, not just the write's own return.
    const after = await teamsFixtureApi.listTeams()
    expect(after.length).toBe(before.length + 1)
    const fresh = after.find((t) => t.id === created.id)
    expect(fresh?.members?.map((m) => m.user_id).sort()).toEqual([a.id, b.id].sort())
    expect(fresh?.receives).toContain('question')
    expect((await teamsFixtureApi.listRoutes()).find((r) => r.category === 'question')?.team_name).toBe('Test team')
  })

  it('refuses to archive a team while it is still someone’s only team', async () => {
    // fx-site-a's people (fixtureData.ts FX_SITE_A_MEMBERS) are each on one
    // team at most, so it is their only team.
    const first = (await teamsFixtureApi.teamMembers('fx-site-a'))[0]
    await expect(teamsFixtureApi.archiveTeam('fx-site-a')).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(first.name),
    })
  })

  it('refuses to make a Lite-granted person a lead', async () => {
    const lite = fixtureUsers.find((u) => u.role === 'lite' && !u.disabled_at)
    if (!lite) throw new Error('The fixture seed has no enabled Lite user to test with.')
    await expect(teamsFixtureApi.putMember('fx-referrals', lite.id, true)).rejects.toMatchObject({
      status: 409,
      message: 'A lead needs Basic or above on this team.',
    })
    // The refusal stopped the placement too, not just the lead flag.
    expect((await teamsFixtureApi.teamMembers('fx-referrals')).some((m) => m.user_id === lite.id)).toBe(false)
  })
})
