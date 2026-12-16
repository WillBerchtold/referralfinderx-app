import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi } from './fixtureApi'
import { neuroEyeInstitute, offices, radiationOncologyCenter, specialistReferredOf } from './fixtureData'

// The `specialist_referred` field on the fixture. The note is the API's
// sentence, byte for byte; at least three specialties carry it, neuro-ophthalmology
// among them, on the picker's list, the start page's counts, a result row and the
// record's specialty list.

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers() })

async function run<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return p
}

const NOTE = (by: string) => `Usually referred by a specialist (${by})`

describe('"Usually referred by a specialist" in the fixture', () => {
  it('matches the engine list by name or also-named, ignoring case, with the exact sentence', () => {
    expect(specialistReferredOf('neuro-ophthalmology')).toEqual({
      referred_by: 'ophthalmology or neurology', note: NOTE('ophthalmology or neurology'),
    })
    expect(specialistReferredOf('NEURO OPHTHALMOLOGY')?.note).toBe(NOTE('ophthalmology or neurology'))
    expect(specialistReferredOf('Radiation Oncology')?.note).toBe(NOTE('oncology or a cancer surgeon'))
    expect(specialistReferredOf('Cardiology')).toBeNull()
    expect(specialistReferredOf('')).toBeNull()
    expect(specialistReferredOf(null)).toBeNull()
  })

  it('the Specialty picker\'s list carries it on at least three specialties, neuro-ophthalmology among them', async () => {
    const list = await run(fixtureApi.listSpecialties!())
    const flagged = list.filter((v) => v.specialist_referred)
    expect(flagged.length).toBeGreaterThanOrEqual(3)
    expect(flagged.map((v) => v.value)).toEqual(expect.arrayContaining(['Neuro-ophthalmology', 'Radiation Oncology', 'Maternal-Fetal Medicine']))
    for (const v of flagged) expect(v.specialist_referred!.note).toBe(NOTE(v.specialist_referred!.referred_by))
    // Every other option reads as no note.
    expect(list.find((v) => v.value === 'Cardiology')?.specialist_referred).toBeUndefined()
    expect(list.find((v) => v.value === 'Allergy')?.specialist_referred).toBeUndefined()
  })

  it('the subspecialty list and the start page\'s counts carry it too', async () => {
    const subs = await run(fixtureApi.listSubspecialties!())
    expect(subs.find((v) => v.value === 'Electrophysiology')?.specialist_referred?.referred_by).toBe('cardiology')
    const counts = await run(fixtureApi.directoryFilterCounts!({}))
    const neuro = counts.specialties.find((v) => v.value === 'Neuro-ophthalmology')
    expect(neuro?.count).toBeGreaterThan(0)
    expect(neuro?.specialist_referred?.note).toBe(NOTE('ophthalmology or neurology'))
  })

  it('an office row and the record carry it on the specialty object', () => {
    expect(offices).toContain(neuroEyeInstitute)
    expect(offices).toContain(radiationOncologyCenter)
    expect(neuroEyeInstitute.specialty).toBe('Neuro-ophthalmology')
    expect(neuroEyeInstitute.specialties?.[0]).toMatchObject({
      name: 'Neuro-ophthalmology', main: true,
      specialist_referred: { referred_by: 'ophthalmology or neurology', note: NOTE('ophthalmology or neurology') },
    })
  })

  it('a search for the specialty finds its office', async () => {
    const found = await run(fixtureApi.listOffices!({ specialty: 'Neuro-ophthalmology' }))
    expect(found.rows.map((o) => o.id)).toContain(neuroEyeInstitute.id)
    const record = await run(fixtureApi.getOffice!(neuroEyeInstitute.id))
    expect(record.specialties?.[0].specialist_referred?.note).toBe(NOTE('ophthalmology or neurology'))
  })
})

describe('the picker rows and the catalog screen', () => {
  it('Neuro-ophthalmology carries its note in the picker\'s list, and so do the subspecialties the engine lists', async () => {
    const list = await run(fixtureApi.listSpecialties!())
    expect(list.find((v) => v.value === 'Neuro-ophthalmology')?.specialist_referred?.note).toBe(NOTE('ophthalmology or neurology'))
    expect(list.find((v) => v.value === 'Radiation Oncology')?.specialist_referred?.note).toBe(NOTE('oncology or a cancer surgeon'))
    expect(list.find((v) => v.value === 'Maternal-Fetal Medicine')?.specialist_referred).toBeTruthy()
    const subs = await run(fixtureApi.listSubspecialties!())
    expect(subs.find((v) => v.value === 'Electrophysiology')?.specialist_referred?.referred_by).toBe('cardiology')
  })

  it('returns one reserved row (Primary Care) only when the catalog asks for the reserved names', async () => {
    const plain = await run(fixtureApi.listSpecialties!())
    expect(plain.some((v) => v.reserved)).toBe(false)
    expect(plain.some((v) => v.value === 'Primary Care')).toBe(false)
    const withReserved = await run(fixtureApi.listSpecialties!({ includeReserved: true }))
    const reserved = withReserved.filter((v) => v.reserved)
    expect(reserved).toEqual([{ value: 'Primary Care', count: 0, reserved: true }])
    expect(withReserved.filter((v) => !v.reserved)).toEqual(plain)
  })
})

describe('Undo history rows never claim an undo that cannot exist', () => {
  it('the saved points are ones the server writes, and none removes a custom column or adds a mapping', async () => {
    const points = await run(fixtureApi.listSnapshots!())
    expect(points.length).toBeGreaterThan(0)
    for (const p of points) {
      expect(p.action, p.id).not.toBe('custom_column_removed')
      expect(p.action, p.id).not.toBe('location_mapping_added')
      expect(p.description, p.id).not.toMatch(/Parking/)
    }
    expect(points.find((p) => p.id === 'snap-3')?.description).toBe('Renamed “Pediatric Cardio” to “Pediatric Cardiology”')
  })
})
