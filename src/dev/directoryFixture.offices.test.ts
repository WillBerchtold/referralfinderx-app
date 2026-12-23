import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { OfficeNode } from '../lib/directory'
import { directoryFixtureApi } from './directoryFixture'
import { TREE_ROW_IDS } from './fixtureApi'
import { MORE_FIRST_ID, corvaneDermatology, enableMoreSample, loadMoreSample, offices } from './fixtureData'

// Opening any office of the sample reads its record: its people, or that nobody is linked to it. A read that fails
// is for an office the sample does not hold.

const read = directoryFixtureApi.getDirectoryOffice

describe('the office record read of the sample', () => {
  beforeAll(async () => {
    enableMoreSample(() => {})
    await loadMoreSample()
  })
  // Hundreds of reads: answered at once, not after the sample's pause.
  beforeEach(() => {
    const real = globalThis.setTimeout
    vi.stubGlobal('setTimeout', (run: () => void) => real(run, 0))
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('answers for every office, the later cities\' too', async () => {
    expect(offices.some((o) => o.id >= MORE_FIRST_ID)).toBe(true)
    const records = await Promise.all(offices.map((o) => read(o.id)))
    expect(records.map((r) => r.office_id)).toEqual(offices.map((o) => o.id))
    for (const r of records) expect(r.people_count, String(r.office_id)).toBe(r.people.length)
  })

  it('lists the same people, practice and group as the office\'s card in By group', async () => {
    let withPeople = 0
    for (const specialty of ['Cardiology', 'Endocrinology', 'Hematology', 'Physical Therapy']) {
      const check = async (o: OfficeNode, group: string | null, place: number | null) => {
        const record = await read(o.id)
        expect(record.people, o.name).toEqual(o.people)
        expect(record.practice, o.name).toEqual(o.practice)
        expect(record.group?.name ?? null, o.name).toBe(group)
        expect(record.place?.id ?? null, o.name).toBe(place)
        if (o.people.length) withPeople++
      }
      for (const e of await directoryFixtureApi.directorySearch({ specialty })) {
        const group = e.group?.name ?? null
        for (const p of e.places) for (const o of p.offices) await check(o, group, p.id)
        for (const o of e.offices ?? []) await check(o, group, null)
        if (e.office) await check(e.office, null, null)
      }
    }
    expect(withPeople).toBeGreaterThanOrEqual(7)
  })

  it('answers with nobody linked for an office drawn in no group', async () => {
    expect(await read(corvaneDermatology.id)).toEqual({
      office_id: corvaneDermatology.id, group: null, practice: null, place: null,
      people: [], people_count: 0, contact_lines: [], tags: [],
    })
  })

  it('keeps the drawn offices\' labels, and still refuses an id the sample does not hold', async () => {
    expect((await read(TREE_ROW_IDS.sheboygan)).tags.length).toBeGreaterThan(0)
    await expect(read(987654321)).rejects.toThrow()
  })
})
