import { describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { applyOfficeFilters, applySpanishOne, fixtureFilterCounts } from './fixtureApi'
import { insurancePlans, locationMappings, offices } from './fixtureData'
import type { OfficeFilters } from '../lib/types'

// The filter-counts stand-in's parity. Each count
// is the fixture's own search with only that one criterion (the filter
// `listOffices` answers with) under the page's Taking modifier; Include
// closed is the closed offices the chip would add. Counts only.

const n = (f: OfficeFilters) => applyOfficeFilters(offices, f).length

describe('fixtureFilterCounts', () => {
  for (const modifier of [
    { new_patients: true, show_unknown: true }, { new_patients: true, show_unknown: false }, {},
    { new_patients: true, show_unknown: true, include_closed: true },
  ] as { new_patients?: boolean; show_unknown?: boolean; include_closed?: boolean }[]) {
    it(`each count equals a one-criterion search (${JSON.stringify(modifier)})`, () => {
      const c = fixtureFilterCounts(modifier)
      const base: OfficeFilters = {
        new_patients: modifier.new_patients || undefined,
        show_unknown: modifier.show_unknown ?? true,
        include_closed: ('include_closed' in modifier && modifier.include_closed) || undefined,
      }
      expect(c.spanish).toBe(n({ ...base, spanish: true }))
      expect(c.new_patients).toBe(n({ new_patients: true, show_unknown: base.show_unknown, include_closed: base.include_closed }))
      expect(c.include_closed).toBe(n({ ...base, include_closed: true }) - n({ ...base, include_closed: undefined }))
      for (const p of insurancePlans) {
        expect(c.insurances.find((r) => r.value === p.name)?.count).toBe(n({ ...base, insurances: [p.name] }))
      }
      const town = locationMappings[0].town
      expect(c.towns.find((r) => r.value === town)?.count).toBe(n({ ...base, locations: [town] }))
      const region = locationMappings[0].region
      expect(c.counties.find((r) => r.value === region)?.count).toBe(n({ ...base, locations: [region] }))
      // Every specialty the picker lists, each its own one-specialty search.
      const listed = [...new Set(offices.map((o) => o.specialty.trim()).filter(Boolean))]
      expect(c.specialties.map((r) => r.value)).toEqual(expect.arrayContaining(listed))
      for (const row of c.specialties) expect(row.count).toBe(n({ ...base, specialty: row.value }))
    })
  }

  it('new_patients_taking counts only the offices recorded as taking, whatever the "or not recorded" toggle says', () => {
    const accepted = (inclClosed?: boolean) => offices.filter((o) => o.new_patients === 'accepted' && (inclClosed || !o.is_closed)).length
    for (const show_unknown of [true, false]) {
      expect(fixtureFilterCounts({ new_patients: true, show_unknown }).new_patients_taking).toBe(accepted())
      expect(fixtureFilterCounts({ new_patients: true, show_unknown, include_closed: true }).new_patients_taking).toBe(accepted(true))
    }
  })

  it('Include closed counts only the closed offices it adds, never the open list with them', () => {
    const c = fixtureFilterCounts({})
    expect(c.include_closed).toBe(offices.filter((o) => o.is_closed).length)
    expect(c.include_closed).toBeLessThan(n({ include_closed: true }))
  })

  it('carries counts only: no office row, no name, no source field', () => {
    const c = fixtureFilterCounts({ new_patients: true, show_unknown: true })
    // The API's own keys (its filter-counts response), plus
    // The geography `places` rows keyed by typed id.
    expect(Object.keys(c).sort()).toEqual(['counties', 'include_closed', 'insurances', 'new_patients', 'new_patients_taking', 'places', 'spanish', 'specialties', 'towns'])
    for (const row of [...c.insurances, ...c.towns, ...c.counties, ...(c.places ?? [])]) {
      expect(Object.keys(row).sort()).toEqual(['count', 'value'])
    }
    // The Specialty rows may also carry the specialist-referred note: a plain count, plus
    // `specialist_referred` where the API's list has the specialty.
    for (const row of c.specialties) {
      const keys = Object.keys(row).sort()
      expect(keys.filter((k) => k !== 'specialist_referred')).toEqual(['count', 'value'])
      if ('specialist_referred' in row) expect(row.specialist_referred?.note).toMatch(/^Usually referred by a specialist \(.+\)$/)
    }
  })

  it('paints "Spanish spoken · 1 office" from a directory that holds one Spanish office', () => {
    const one = offices.filter((o) => !o.is_closed).slice(0, 40).map((o, i) => ({ ...o, spanish: i === 3 ? 'accepted' as const : 'declined' as const }))
    expect(fixtureFilterCounts({ new_patients: true, show_unknown: true }, one).spanish).toBe(
      applyOfficeFilters(one, { new_patients: true, show_unknown: true, spanish: true }).length,
    )
  })

  it('?spanish=one leaves one Spanish office, so the start chip and the list both say 1', () => {
    const rows = offices.map((o) => ({ ...o }))
    expect(applySpanishOne(rows, '')).toBeNull()
    expect(rows.filter((o) => o.spanish === 'accepted').length).toBe(offices.filter((o) => o.spanish === 'accepted').length)
    const kept = applySpanishOne(rows, '?role=staff&spanish=one')
    expect(kept).not.toBeNull()
    const standing = { new_patients: true, show_unknown: true }
    expect(fixtureFilterCounts(standing, rows).spanish).toBe(1)
    expect(applyOfficeFilters(rows, { ...standing, spanish: true }).map((o) => o.id)).toEqual([kept])
    // The shared fixture is untouched by a test.
    expect(offices.filter((o) => o.spanish === 'accepted').length).toBeGreaterThan(1)
  })
})
