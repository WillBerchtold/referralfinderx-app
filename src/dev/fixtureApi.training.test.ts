import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi, setFixtureTicketRole } from './fixtureApi'
import { fixtureProfile, fixtureUsers, offices } from './fixtureData'

// The fixture answers the training read the way the API does, and carries
// the street on the record read.

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers(); setFixtureTicketRole('owner') })

async function run<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return p
}
async function refusal(p: Promise<unknown>): Promise<{ status: number; message: string }> {
  const caught = p.then(() => null, (e: { status: number; message: string }) => e)
  await vi.runAllTimersAsync()
  const e = await caught
  if (!e) throw new Error('expected a refusal')
  return { status: e.status, message: e.message }
}

describe('the street on the record read only', () => {
  it('getOffice carries address_line (a long one among them, and none for some)', async () => {
    const streets = await Promise.all(offices.slice(0, 8).map((o) => run(fixtureApi.getOffice!(o.id)).then((r) => r.address_line)))
    expect(streets.some((s) => typeof s === 'string' && s.length > 60)).toBe(true)
    expect(streets).toContain(null)
    const page = await run(fixtureApi.listOffices!({}))
    expect(page.rows.some((o) => 'address_line' in o)).toBe(false)
  })
})

describe('training layer 1: the tour', () => {
  it('lists every person in the five states, self-reported, and the counts add up', async () => {
    const t = await run(fixtureApi.trainingTours!())
    expect(t.self_reported).toBe(true)
    expect(t.people).toHaveLength(fixtureUsers.length)
    const states = new Set(t.people.map((p) => p.state))
    expect([...states].sort()).toEqual(['finished', 'in_progress', 'not_started', 'paused', 'skipped'])
    for (const p of t.people) {
      if (p.state === 'paused' || p.state === 'in_progress') expect(p.chapter?.title).toBeTruthy()
      else expect(p.chapter).toBeNull()
      if (p.state === 'paused' || p.state === 'finished') expect(p.at).toBeTruthy()
    }
    expect(t.people.find((p) => p.user_id === fixtureProfile.id)?.state).toBe('finished')
  })

  it('answers the API\'s 403 below Master', async () => {
    setFixtureTicketRole('steward')
    expect((await refusal(fixtureApi.trainingTours!())).status).toBe(403)
  })
})
