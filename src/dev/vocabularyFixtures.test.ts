import { afterEach, describe, expect, it } from 'vitest'
import { fixtureApi, shellProfile } from './fixtureApi'
import { fixtureProfile, offices } from './fixtureData'
import { directoryFixtureApi } from './directoryFixture'
import { exactMatch, jointNames } from '../lib/vocabularyHints'

/**
 * The dev fixtures every screenshot uses — the Release 1 switch on `/me`, search tags of every
 * type, suggest answers with `exact`, similar offices with each reason, the
 * Cancer Center office and Elena Marshvale. Fictional names, `.example` sites,
 * 262-555-01xx numbers throughout.
 */
afterEach(() => {
  window.history.replaceState({}, '', '/')
})

describe('/me carries the Release 1 switch', () => {
  it('answers release1: true by default', async () => {
    expect(fixtureProfile.release1).toBe(true)
    const me = await fixtureApi.me!()
    expect(me.release1).toBe(true)
  })

  it('leaves the release1 key out with ?release1=0 (the held view)', async () => {
    window.history.replaceState({}, '', '/ui-shell?release1=0')
    const me = await fixtureApi.me!()
    expect('release1' in me).toBe(false)
    expect(shellProfile({ ...fixtureProfile }, '?release1=0')).not.toHaveProperty('release1')
    expect(shellProfile({ ...fixtureProfile }, '')).toHaveProperty('release1', true)
  })
})

describe('GET /subspecialties?scope=search', () => {
  it('lists a tag option of every type, plus an untyped token', async () => {
    const tags = await fixtureApi.listSearchTags!()
    const byValue = new Map(tags.map((t) => [t.value, t]))
    expect(byValue.get('Allergy Skin Testing')).toMatchObject({ type: 'test' })
    expect(byValue.get('Allergy Immunotherapy')).toMatchObject({ type: 'procedure' })
    expect(byValue.get('Echocardiography')).toMatchObject({ type: 'test' })
    expect(new Set(tags.map((t) => t.type))).toEqual(
      new Set(['subspecialty', 'service', 'procedure', 'test', 'condition', undefined]),
    )
    const untyped = tags.find((t) => t.type === undefined)!
    expect(untyped.value).toBeTruthy()
    expect(untyped.count).toBeGreaterThan(0)
    for (const t of tags) {
      expect(t.value).toBeTruthy()
      expect(t.count).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('GET /vocabulary/suggest', () => {
  it('marks the exact entry, joint entries included', async () => {
    const heme = await fixtureApi.suggestVocabulary!('specialty', 'Hematology')
    expect(exactMatch(heme)?.canonical).toBe('Hematology')
    const joint = await fixtureApi.suggestVocabulary!('specialty', 'PT/OT')
    const exact = exactMatch(joint)!
    expect(exact.rule).toBe('joint')
    expect(jointNames(exact)).toEqual(['Physical Therapy', 'Occupational Therapy'])
  })

  it('answers the Allergy family and Eating Disorders notes, and the Neurology note', async () => {
    const allergy = await fixtureApi.suggestVocabulary!('tag', 'Allergy')
    const allergyEntry = allergy.find((m) => m.canonical === 'Allergy')!
    expect(allergyEntry.note).toBeTruthy()
    expect(allergyEntry.look_alikes.length).toBeGreaterThan(0)
    const eating = await fixtureApi.suggestVocabulary!('tag', 'Eating Disorders')
    const eatingEntry = exactMatch(eating)!
    expect(eatingEntry.note).toBeTruthy()
    expect(eatingEntry.look_alikes).toEqual([])
    const neuro = await fixtureApi.suggestVocabulary!('specialty', 'Neurology')
    expect(exactMatch(neuro)?.note).toBe(
      'Neurology is the specialty for the brain and nerves. ' +
        'Neurotology is a subspecialty of ear doctors, for complex hearing and balance problems.',
    )
  })

  it('pins the Allergy and Eating Disorders notes word for word', async () => {
    const allergy = await fixtureApi.suggestVocabulary!('specialty', 'Allergy')
    expect(allergy.find((m) => m.canonical === 'Allergy')?.note).toBe(
      'Allergy is the specialty. Allergy shots are the procedure Allergy Immunotherapy. ' +
        'Hay fever is the condition Seasonal Allergies; ENT offices treat it too.',
    )
    const eating = await fixtureApi.suggestVocabulary!('condition', 'Eating Disorders')
    expect(exactMatch(eating)?.note).toBe(
      'Name the specific eating disorder in the office\u2019s notes, not as another condition.',
    )
  })

  it('marks OBGYN and GI exact with their canonical names', async () => {
    const obgyn = await fixtureApi.suggestVocabulary!('specialty', 'OBGYN')
    const obgynExact = exactMatch(obgyn)!
    expect(obgynExact.exact).toBe(true)
    expect(obgynExact.canonical).toBe('Obstetrics and Gynecology')
    const gi = await fixtureApi.suggestVocabulary!('specialty', 'GI')
    const giExact = exactMatch(gi)!
    expect(giExact.exact).toBe(true)
    expect(giExact.canonical).toBe('Gastroenterology')
  })

  it('answers the joint Hematology and Oncology as one exact entry standing for two', async () => {
    const found = await fixtureApi.suggestVocabulary!('specialty', 'Hematology and Oncology')
    const exact = exactMatch(found)!
    expect(exact.rule).toBe('joint')
    expect(jointNames(exact)).toEqual(['Hematology', 'Oncology'])
  })
})

describe('GET /offices/similar', () => {
  it('answers a row for each of the five reasons', async () => {
    const rows = await fixtureApi.similarOffices!('Brindlecove Urology', '9083 Scenic Drive, Suite 3')
    expect(new Set(rows.map((r) => r.reason))).toEqual(
      new Set([
        'same_name',
        'same_name_different_suite',
        'same_address',
        'name_contains',
        'similar_name',
      ]),
    )
    for (const r of rows) expect(typeof r.address_line).toBe('string')
  })

  it('holds the same_address row back until a street is typed', async () => {
    const withoutStreet = await fixtureApi.similarOffices!('Brindlecove Urology')
    expect(withoutStreet.map((r) => r.reason)).not.toContain('same_address')
    const withStreet = await fixtureApi.similarOffices!('Brindlecove Urology', '9083 Scenic Drive')
    expect(withStreet.map((r) => r.reason)).toContain('same_address')
  })
})

describe('the Cancer Center office and Elena Marshvale', () => {
  it('carries Hematology (main) + Oncology on the office', async () => {
    const office = offices.find((o) => o.provider_name.includes('Cancer Center'))!
    expect(office).toBeTruthy()
    expect(office.specialty).toBe('Hematology')
    expect(office.specialties).toEqual([
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ])
    expect(office.website).toContain('.example')
  })

  it('lists Elena Marshvale MD with both specialties and an NPI, beside a person without one', async () => {
    const marsh = await directoryFixtureApi.getDirectoryPerson(6)
    expect(marsh.display).toBe('Elena Marshvale, MD')
    expect(marsh.specialties).toEqual([
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ])
    expect(marsh.npi).toBeTruthy()
    const office = offices.find((o) => o.provider_name.includes('Cancer Center'))!
    const record = await directoryFixtureApi.getDirectoryOffice(office.id)
    const npis = record.people.map((p) => p.npi)
    expect(npis).toContain(marsh.npi)
    expect(npis.some((n) => !n)).toBe(true)
  })
})

/**
 * The fixture states the screenshot run captures.
 */
describe('fixture states the screenshot run captures', () => {
  it('lists an Allergy option in both pickers, so the look-alike note has an option', async () => {
    const specialties = await fixtureApi.listSpecialties!()
    expect(specialties.find((v) => v.value === 'Allergy')).toBeTruthy()
    const subspecialties = await fixtureApi.listSubspecialties!()
    expect(subspecialties.find((v) => v.value === 'Allergy')).toBeTruthy()
  })

  it('"university gi" reads the Umberton Gastroenterology rows', async () => {
    const rows = await fixtureApi.similarOffices!('university gi')
    expect(rows.map((r) => r.provider_name)).toEqual([
      'Umberton Gastroenterology',
      'Umberton Gastroenterology',
      'Umberton Gastroenterology and Hepatology',
    ])
    expect(rows.map((r) => r.reason)).toEqual(['same_name', 'same_name', 'name_contains'])
  })

  it('a Briarcombe practice carries two specialties', async () => {
    const group = await directoryFixtureApi.getDirectoryGroup(10)
    const practice = group.practices.find((p) => p.name === 'Cardiovascular Institute')!
    expect(practice.specialties?.map((s) => s.name)).toEqual(['Cardiology', 'Cardiac Surgery'])
  })

  it('a person in the Waterman place record carries two specialties', async () => {
    const place = await directoryFixtureApi.getDirectoryPlace(32)
    const people = place.offices.flatMap((o) => o.people)
    const two = people.find((p) => (p.specialties?.length ?? 0) >= 2)!
    expect(two.display).toContain('Castrovane')
    expect(two.specialties?.map((s) => s.name)).toEqual(['Cardiology', 'Internal Medicine'])
  })
})

/**
 * The held view (`?release1=0`) omits
 * `specialties` and people's `npi` from every read — keys absent, never
 * null — exactly as the API omits them for a held clinic. Group rows keep
 * today's string list.
 */
describe('held view omits the Release 1 keys', () => {
  it('directory and office reads carry no specialties or npi', async () => {
    window.history.replaceState({}, '', '/ui-shell?release1=0')
    try {
      const entries = await directoryFixtureApi.directorySearch({ specialty: 'Hematology' })
      const node = entries.map((e) => e.office).find(Boolean)!
      expect('specialties' in node).toBe(false)
      for (const p of node.people) {
        expect('specialties' in p).toBe(false)
        expect('npi' in p).toBe(false)
      }
      const person = await directoryFixtureApi.getDirectoryPerson(6)
      expect('specialties' in person).toBe(false)
      expect('npi' in person).toBe(false)
      const office = await directoryFixtureApi.getDirectoryOffice(
        offices.find((o) => o.provider_name.includes('Cancer Center'))!.id,
      )
      for (const p of office.people) {
        expect('specialties' in p).toBe(false)
        expect('npi' in p).toBe(false)
      }
      const list = await fixtureApi.listOffices!()
      for (const row of list.rows) expect('specialties' in row).toBe(false)
      // The shared consts are never mutated by a held read (the release1
      // re-read below would otherwise come back stripped).
      expect('specialties' in offices.find((o) => o.provider_name.includes('Cancer Center'))!).toBe(true)
    } finally {
      window.history.replaceState({}, '', '/')
    }
    // Release 1 reads still carry both.
    const marsh = await directoryFixtureApi.getDirectoryPerson(6)
    expect(marsh.specialties?.length).toBe(2)
    expect(marsh.npi).toBeTruthy()
  })

  it('group rows keep the plain string list on a held read', async () => {
    window.history.replaceState({}, '', '/ui-shell?release1=0')
    try {
      const groups = await fixtureApi.listOfficeGroups!({ limit: 1000 })
      const cancer = groups.rows.find((g) => g.provider_name.includes('Cancer Center'))!
      expect(cancer.specialties).toEqual(['Hematology'])
      for (const s of cancer.sites) expect('specialties' in s).toBe(false)
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })
})
