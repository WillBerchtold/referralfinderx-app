import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi } from './fixtureApi'
import { specialtyCounts, subspecialtyCounts } from './fixtureData'

// Two gaps the guide's stills used to patch over while the page loaded.
// The catalog's Delete preview asks how many offices a specialty or a tag touches; the fixture answers from its own
// counts, so "Affects N offices." shows in /ui-shell and the Tags picker has the Allergy tag whose look-alike note
// the picker is built to show.

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

async function run<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return p
}

describe('the fixture answers the Delete preview', () => {
  it('counts the offices of a specialty from its own list', async () => {
    const row = specialtyCounts[0]
    expect(await run(fixtureApi.specialtyAffected!(row.value))).toMatchObject({ count: row.count, offices: [] })
    expect(await run(fixtureApi.specialtyAffected!('No such specialty'))).toMatchObject({ count: 0 })
  })

  it('counts the offices of a tag from its own list', async () => {
    const row = subspecialtyCounts[0]
    expect(await run(fixtureApi.subspecialtyAffected!(row.value))).toMatchObject({ count: row.count, offices: [] })
  })
})

describe('the Tags picker', () => {
  it('has the Allergy subspecialty beside the specialty of the same name', async () => {
    const tags = await run(fixtureApi.listSearchTags!())
    expect(tags).toContainEqual({ value: 'Allergy', count: 2, type: 'subspecialty' })
  })
})
