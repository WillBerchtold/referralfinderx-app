import { describe, expect, it } from 'vitest'
import { directoryFixtureApi, directoryLoaders } from './directoryFixture'
import { scheduledClosingOffice, worstCaseLongOffice } from './fixtureData'

// The scheduled-closure offices answer the office
// record read an opened result row makes (officeDetailsData `fromRow`), with
// their people, so /ui-shell never shows "Couldn't load the people here."

describe('the fixture office record read for the scheduled-closure offices', () => {
  it('answers for the office with a closing day ahead (id 819), with two people', async () => {
    expect(scheduledClosingOffice.id).toBe(819)
    const record = await directoryFixtureApi.getDirectoryOffice(819)
    expect(record.office_id).toBe(819)
    expect(record.people.map((p) => p.display)).toEqual(['Adaeze N. Okonvale, MD', 'Tomas Lindvane, RPSGT'])
    expect(record.people_count).toBe(2)
    expect(record.place).toBeNull()
  })

  it('answers for the longest-named office, with one person', async () => {
    const record = await directoryFixtureApi.getDirectoryOffice(worstCaseLongOffice.id)
    expect(record.office_id).toBe(worstCaseLongOffice.id)
    expect(record.people.map((p) => p.display)).toEqual(['Grace E. Abernmoor, DPT'])
    expect(record.people_count).toBe(1)
  })

  it('answers each of those people\'s own record, working at that office', async () => {
    for (const [id, office] of [[8, 819], [9, 819], [10, worstCaseLongOffice.id]] as const) {
      const person = await directoryLoaders.loadPerson(id)
      expect(person.works_at.map((w) => w.office_id)).toEqual([office])
    }
  })
})
