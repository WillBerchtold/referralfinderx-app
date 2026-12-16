import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
// The fixture replaces the network entirely; the real client module it
// imports alongside is never called, so it needs no environment here.
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi } from './fixtureApi'
import { AGE_FIXTURE_IDS, offices } from './fixtureData'
import type { Office, OfficeFilters, OfficeSortKey } from '../lib/types'

// The dev fixture API filters by age the way the API does, and no longer
// sorts by `pedi`. Each age tier is checked in its evaluation order and sorted
// by its tier number, plus the three legacy tests; `/ui-shell` then shows the
// dividers, labels and Ages column the real API would feed. The fixture's offices are looked up by the part
// they play here, never by name.

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

async function list(filters: OfficeFilters): Promise<Office[]> {
  // The fixture holds ~900 offices. The age query sorts by tier rather than
  // excluding a non-matching office, so a limit below the fixture's total
  // size can leave a specific hand-authored id (AGE_FIXTURE_IDS) ranked past
  // the page. The limit stands in for "everything".
  const pending = fixtureApi.listOffices!({ limit: 5000, ...filters })
  await vi.runAllTimersAsync()
  return (await pending).rows
}

const CHILD = { age_from_months: 0, age_under_months: 216 }
const ADULT = { age_from_months: 216 }
const AGE_7 = { age_from_months: 84, age_under_months: 96 }

const byId = (rows: Office[], id: number) => rows.find((o) => o.id === id)

describe('the fixture: Ages seen on every office', () => {
  it('carries the server fields, with the cell sentence', () => {
    for (const o of offices) {
      expect(Array.isArray(o.age_ranges)).toBe(true)
      expect(typeof o.ages_text).toBe('string')
    }
    const allAges = offices.find((o) => o.id === AGE_FIXTURE_IDS.allAges)!
    expect(allAges.ages_text).toBe('All ages')
    const markedYes = offices.find((o) => o.id === AGE_FIXTURE_IDS.markedYes)!
    expect(markedYes.ages_text).toBe('Sees children · ages not confirmed')
    const programOnly = offices.find((o) => o.id === AGE_FIXTURE_IDS.programOnly)!
    expect(programOnly.ages_text).toBe('Ages 3 through 17 (Sample Child Program); other programs not recorded')
  })
})

describe('the fixture: the age filter', () => {
  it('on the Child chip: own rows first, the mark next, partial, then not recorded, then marked not pediatric', async () => {
    const rows = await list({ ...CHILD, show_unknown: true })
    expect(byId(rows, AGE_FIXTURE_IDS.allAges)?.age_match).toBe('match')
    expect(byId(rows, AGE_FIXTURE_IDS.markedYes)?.age_match).toBe('likely')
    expect(byId(rows, AGE_FIXTURE_IDS.markedYes)?.age_match_text).toBe('Sees children · ages not confirmed')
    expect(byId(rows, AGE_FIXTURE_IDS.underThree)?.age_match).toBe('partial')
    expect(byId(rows, AGE_FIXTURE_IDS.underThree)?.age_match_text).toBe('Sees part of this age group')
    expect(byId(rows, AGE_FIXTURE_IDS.unmarked)?.age_match).toBe('not_recorded')
    expect(byId(rows, AGE_FIXTURE_IDS.markedNo)?.age_match).toBe('marked_not_pediatric')
    // Only its own office-wide answer can hide an office.
    expect(byId(rows, AGE_FIXTURE_IDS.adultsOnly)).toBeUndefined()
    const order = ['match', 'likely', 'partial', 'via_clinician', 'clinician_conflict', 'not_recorded', 'marked_not_pediatric']
    const ranks = rows.map((o) => order.indexOf(o.age_match ?? ''))
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  })

  it('with Show unknown off keeps tiers 0 to 3 only', async () => {
    const rows = await list({ ...CHILD, show_unknown: false })
    expect(rows.every((o) => ['match', 'likely', 'partial', 'via_clinician'].includes(o.age_match ?? ''))).toBe(true)
    expect(byId(rows, AGE_FIXTURE_IDS.markedNo)).toBeUndefined()
  })

  it('on the Adult chip: a Pedi-no office is likely, and a program row that overlaps is a match', async () => {
    const rows = await list({ ...ADULT, show_unknown: true })
    expect(byId(rows, AGE_FIXTURE_IDS.markedNo)?.age_match).toBe('likely')
    expect(byId(rows, AGE_FIXTURE_IDS.markedNo)?.age_match_text).toBe('Does not see children · ages not confirmed')
    expect(byId(rows, AGE_FIXTURE_IDS.adultsOnly)?.age_match).toBe('match')
    // The Pedi-yes mark reaches only the Adult band's edge: not recorded.
    expect(byId(rows, AGE_FIXTURE_IDS.markedYes)?.age_match).toBe('not_recorded')
    expect(byId(rows, AGE_FIXTURE_IDS.underThree)).toBeUndefined()
  })

  it('an exact age matches by overlap and needs no cover', async () => {
    const rows = await list({ ...AGE_7, show_unknown: false })
    expect(byId(rows, AGE_FIXTURE_IDS.allAges)?.age_match).toBe('match')
    expect(byId(rows, AGE_FIXTURE_IDS.programOnly)?.age_match).toBe('match')
    expect(byId(rows, AGE_FIXTURE_IDS.underThree)).toBeUndefined()
  })

  it('maps the old flags to the chips, and refuses both together in the server\'s words', async () => {
    const viaFlag = await list({ pedi_only: true, show_unknown: true })
    expect(byId(viaFlag, AGE_FIXTURE_IDS.markedYes)?.age_match).toBe('likely')
    const pending = fixtureApi.listOffices!({ pedi_only: true, adult_only: true })
    const settled = expect(pending).rejects.toThrow('Choose Child or Adult, not both.')
    await vi.runAllTimersAsync()
    await settled
  })

  it('without an age, leaves age_match empty', async () => {
    const rows = await list({})
    expect(rows.every((o) => o.age_match === null || o.age_match === undefined)).toBe(true)
  })
})

describe('the fixture: sorting', () => {
  it('no longer sorts by pedi: a stale sort=pedi falls back to the name', async () => {
    const stale = await list({ sort: 'pedi' as unknown as OfficeSortKey })
    const byName = await list({ sort: 'provider_name' })
    expect(stale.map((o) => o.id)).toEqual(byName.map((o) => o.id))
  })

  it('groups carry the shared Ages text, or Varies by location', async () => {
    const pending = fixtureApi.listOfficeGroups!({ limit: 500 })
    await vi.runAllTimersAsync()
    const { rows } = await pending
    const mixed = rows.find((g) => g.sites.some((s) => s.id === AGE_FIXTURE_IDS.allAges))!
    expect(mixed.ages_text).toBe('Varies by location')
    expect(mixed.varies).toContain('age_ranges')
  })
})

// This describe runs last in the file (see comment on offices, above): it
// mutates a seeded office in place.
describe('the fixture: the office-wide clear-all stamp', () => {
  it("a Pedi-marked office reads its mark until an explicit 'Clear all ages', never again after", async () => {
    const id = AGE_FIXTURE_IDS.markedYes
    // Baseline, matching the tier test above: no office-wide rows recorded
    // yet, so the mark still reads.
    const before = await list({ ...CHILD, show_unknown: true })
    expect(byId(before, id)?.age_match).toBe('likely')
    expect(byId(before, id)?.age_match_text).toBe('Sees children · ages not confirmed')

    const pending = fixtureApi.updateOfficeAges!(id, { age_ranges: [], age_ranges_cleared: true })
    await vi.runAllTimersAsync()
    const updated = await pending
    expect(updated.ages_text).toBe('Ages not recorded')

    // A naive "no office-wide rows" read would say 'likely' again -- the
    // stamp is what tells the fixture this office was cleared on purpose,
    // not never recorded.
    const after = await list({ ...CHILD, show_unknown: true })
    expect(byId(after, id)?.age_match).toBe('not_recorded')
    expect(byId(after, id)?.age_match_text).toBeNull()
  })

  it("resending the same (empty) office-wide set without the flag leaves the mark reading -- nothing changed, so nothing is stamped", async () => {
    const id = AGE_FIXTURE_IDS.markedNo
    const before = await list({ ...ADULT, show_unknown: true })
    expect(byId(before, id)?.age_match).toBe('likely')

    // Same set as before (empty), sent without `age_ranges_cleared`: no
    // actual change, so `set_age_ranges` stamps nothing (no set changed and
    // clear_all false: nothing is written).
    const pending = fixtureApi.updateOfficeAges!(id, { age_ranges: [] })
    await vi.runAllTimersAsync()
    await pending

    const after = await list({ ...ADULT, show_unknown: true })
    expect(byId(after, id)?.age_match).toBe('likely')
    expect(byId(after, id)?.age_match_text).toBe('Does not see children · ages not confirmed')
  })
})
