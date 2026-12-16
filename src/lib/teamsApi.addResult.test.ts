import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `POST /teams` with an active team's name answers 201 with the stored team
 * and `X-Add-Result: existing` (a 409 there is flagged by ZAP rule 10104).
 * The app keeps what a Master sees: that answer becomes the 409 "A team with
 * that name already exists.", so
 * TeamsTab and TeamSetup show the same message and never treat the stored team
 * as a new one. An older API's 409 still comes through unchanged.
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }))

import { ApiError } from './api'
import { TEAM_NAME_TAKEN, teamsApi } from './teamsApi'

const fetchSpy = vi.fn()
const STORED = { id: 't-ref', name: 'Referrals', kind: 'team', takes_tickets: true }

function answer(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Promise.resolve(new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', ...headers },
  }))
}

beforeEach(() => {
  fetchSpy.mockReset()
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => vi.unstubAllGlobals())

describe('teamsApi.createTeam: new versus a name already in use', () => {
  it('a new team (201, created) is the team', async () => {
    fetchSpy.mockImplementation(() => answer(201, STORED, { 'X-Add-Result': 'created' }))
    await expect(teamsApi.createTeam({ name: 'Referrals', ceiling: 'staff' })).resolves.toEqual(STORED)
  })

  it('201 with existing is the old 409 and its message, not a new team', async () => {
    fetchSpy.mockImplementation(() => answer(201, STORED, { 'X-Add-Result': 'existing' }))
    const err = await teamsApi.createTeam({ name: 'referrals', ceiling: 'staff' }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    expect(err.message).toBe(TEAM_NAME_TAKEN)
    expect(TEAM_NAME_TAKEN).toBe('A team with that name already exists.')
  })

  it("the older API's 409 still reads as its own sentence", async () => {
    fetchSpy.mockImplementation(() => answer(409, { detail: 'A team with that name already exists.' }))
    const err = await teamsApi.createTeam({ name: 'referrals', ceiling: 'staff' }).catch((e) => e)
    expect(err.status).toBe(409)
    expect(err.message).toBe(TEAM_NAME_TAKEN)
  })

  it('an answer with no add header (the older API) is the team', async () => {
    fetchSpy.mockImplementation(() => answer(201, STORED))
    await expect(teamsApi.createTeam({ name: 'Referrals', ceiling: 'staff' })).resolves.toEqual(STORED)
  })
})
