import { describe, expect, it } from 'vitest'
import { fixtureApi } from './fixtureApi'
import { directoryFixtureApi } from './directoryFixture'
import { fixtureProfile, offices } from './fixtureData'
import type { DirectoryEntry } from '../lib/directory'
import type { CustomColumn, Office, OfficeFilters, OfficePage } from '../lib/types'

/**
 * The dev fixture answers Advanced settings' Custom fields and Closed
 * offices tabs, its search honors tag, insurance and age filters, and no fixture name is
 * a real person's (dev only; none of this reaches the bundle).
 */

const list = (filters: OfficeFilters) => fixtureApi.listOffices!(filters) as Promise<OfficePage>
const ALL: OfficeFilters = { limit: 5000 }
const tokens = (o: Office) => o.subspecialty.split(',').map((t) => t.trim().toLowerCase())
const nodeIds = (entries: DirectoryEntry[]) =>
  entries.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]).map((o) => o.id)

describe('fixture: Advanced settings lists', () => {
  it('lists custom fields', async () => {
    const cols = await (fixtureApi.listCustomColumns!() as Promise<CustomColumn[]>)
    expect(cols.length).toBeGreaterThan(0)
    for (const c of cols) expect(c.name.trim()).not.toBe('')
  })

  it('lists the closed offices, each with its closure', async () => {
    const rows = await (fixtureApi.listClosedOffices!() as Promise<Office[]>)
    expect(rows.length).toBeGreaterThanOrEqual(1)
    expect(rows.map((o) => o.provider_name)).toContain('Wardlow Neurology & Sleep')
    for (const o of rows) {
      expect(o.is_closed).toBe(true)
      expect(o.closure?.closed_on).toBeTruthy()
    }
  })
})

describe('fixture search honours tag, insurance and age filters', () => {
  it('a tag pick keeps only offices carrying it; two picks are AND', async () => {
    const all = await list(ALL)
    const one = await list({ ...ALL, tags: ['any:Heart Failure'] })
    expect(one.total).toBeGreaterThan(0)
    expect(one.total).toBeLessThan(all.total)
    for (const o of one.rows) expect(tokens(o)).toContain('heart failure')
    const typed = await list({ ...ALL, tags: ['subspecialty:Heart Failure'] })
    expect(typed.total).toBe(one.total)
    const both = await list({ ...ALL, tags: ['any:Heart Failure', 'any:Sports Medicine'] })
    expect(both.total).toBeLessThanOrEqual(one.total)
    for (const o of both.rows) expect(tokens(o)).toEqual(expect.arrayContaining(['heart failure', 'sports medicine']))
  })

  it('an insurance pick keeps only offices that accept it once unknown answers are off', async () => {
    const all = await list({ ...ALL, show_unknown: false })
    const ashcombe = await list({ ...ALL, insurances: ['Ashcombe Health'], show_unknown: false })
    expect(ashcombe.total).toBeGreaterThan(0)
    expect(ashcombe.total).toBeLessThan(all.total)
    for (const o of ashcombe.rows) expect(o.insurance['Ashcombe Health']).toBe('accepted')
  })

  it('an age narrows the list once unknown answers are off', async () => {
    const all = await list({ ...ALL, show_unknown: false })
    const child = await list({ ...ALL, age_from_months: 96, age_under_months: 108, show_unknown: false })
    expect(child.total).toBeLessThan(all.total)
    for (const o of child.rows) expect(o.age_match).not.toBeNull()
  })

  it('the "By group" tree drops offices a filter excludes', async () => {
    const plain = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology' })
    expect(nodeIds(plain).length).toBeGreaterThan(0)
    // A tag no Cardiology office carries empties the tree.
    expect(nodeIds(await directoryFixtureApi.directorySearch({ specialty: 'Cardiology', tags: ['any:Eating Disorders'] }))).toEqual([])
    // A plan, with unknown answers off, keeps only the nodes whose office accepts it.
    const ashcombe = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology', insurances: ['Ashcombe Health'], show_unknown: false })
    const kept = nodeIds(ashcombe)
    expect(kept.length).toBeLessThan(nodeIds(plain).length)
    for (const id of kept) expect(offices.find((o) => o.id === id)?.insurance['Ashcombe Health']).toBe('accepted')
  })
})

describe('fixture names are fictional', () => {
  it('the signed-in fixture user is the fictional morgan.ellery', () => {
    expect(fixtureProfile.username).toBe('morgan.ellery')
  })
})
