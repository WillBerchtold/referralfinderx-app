import { beforeEach, describe, expect, it } from 'vitest'
import { forgetPlaceLabels, rememberPlaceLabels } from '../../lib/places'
import { comboParts, payloadParts, payloadSummary, searchParts } from './summary'
import type { RecentFilterCombo } from '../../lib/useSettings'
import type { SavedFilterPayload } from '../../lib/types'

function combo(over: Partial<RecentFilterCombo> = {}): RecentFilterCombo {
  return {
    name: '', searchField: 'provider_name', specialty: [], subspecialties: [],
    insurances: [], locations: [], ageBand: null, spanish: false,
    newPatients: false, showUnknown: true, includeClosed: false,
    ...over,
  }
}

function payload(over: Partial<SavedFilterPayload> = {}): SavedFilterPayload {
  return {
    name: '', specialty: [], subspecialties: [], insurances: [], locations: [],
    spanish: false, new_patients: false, show_unknown: true,
    ...over,
  }
}

describe('summary.ts: a location reads as the Town or county list names it', () => {
  beforeEach(() => forgetPlaceLabels())

  it('names a typed id by the label the list gave it', () => {
    rememberPlaceLabels(new Map([
      ['town:4103907000', 'Eugene'],
      ['place:4103907000:whiteaker', 'Whiteaker (Eugene)'],
      ['county:55133', 'Waukesha County'],
      ['town:5505509280', 'Jefferson, WI'],
    ]))
    expect(comboParts(combo({ locations: ['place:4103907000:whiteaker', 'county:55133'] }))).toEqual(['Whiteaker (Eugene), Waukesha County'])
    expect(payloadSummary(payload({ locations: ['town:5505509280'] }))).toBe('Jefferson, WI')
  })

  it('never prints an id the list has not named', () => {
    expect(comboParts(combo({ locations: ['town:4103907000'] }))).toEqual(['a town'])
    expect(comboParts(combo({ locations: ['county:41039', 'area:3'] }))).toEqual(['a county, an area'])
    expect(comboParts(combo({ locations: ['place:4103907000:whiteaker'] }))).toEqual(['Whiteaker'])
  })

  it('leaves an old text value as typed', () => {
    expect(comboParts(combo({ locations: ['New Berlin'] }))).toEqual(['New Berlin'])
    expect(comboParts(combo({ locations: ['Oregon'] }))).toEqual(['Oregon'])
  })

  it('collapses a list to a count past three', () => {
    expect(comboParts(combo({ locations: ['town:1', 'New Berlin', 'county:55101', 'Caledonia'] }))).toEqual(['4 places'])
  })

  it('reads "Every office" for a saved search that narrows nothing', () => {
    expect(payloadSummary(payload())).toBe('Every office')
  })
})

describe('summary.ts: tag picks', () => {
  const shape = {
    name: '', searchField: 'provider_name', specialty: [], subspecialties: [],
    insurances: [], locations: [], ageBand: null, spanish: false,
    newPatients: false, showUnknown: true, includeClosed: false,
  }

  it('reads a typed pick with its type', () => {
    expect(searchParts({ ...shape, tags: [{ type: 'procedure', name: 'Allergy Immunotherapy' }] })).toEqual([
      'Procedure: Allergy Immunotherapy',
    ])
  })

  it('reads an any pick by name alone', () => {
    expect(searchParts({ ...shape, tags: [{ type: 'any', name: 'Allergy' }] })).toEqual(['Allergy'])
  })

  it('reads saved tags wires with their type', () => {
    expect(payloadParts(payload({ tags: ['test:Allergy Skin Testing'] } as never))).toEqual([
      'Test: Allergy Skin Testing',
    ])
  })

  it('reads a Recent tags entry with its types', () => {
    expect(comboParts(combo({ tags: ['test:Allergy Skin Testing'] }))).toEqual(['Test: Allergy Skin Testing'])
  })

  it('reads an old Recent entry without tags as today', () => {
    expect(comboParts(combo({ subspecialties: ['Allergy'] }))).toEqual(['Allergy'])
  })
})
