import { describe, it, expect } from 'vitest'
import { describeSavedFilter, savedAgeBand } from './savedFilters'
import type { SavedFilterPayload } from './types'

// Only the keys under test; the function reads nothing else.
const payload = (p: Partial<SavedFilterPayload>) => p as SavedFilterPayload

// New patients and Show unknown are both on by default, so a description
// names only the state the author chose against the default.

describe('describeSavedFilter and the two default-on toggles', () => {
  it('says nothing about New patients when it is on or absent', () => {
    expect(describeSavedFilter(payload({ specialty: ['Cardiology'] }))).toEqual(['Specialty: Cardiology'])
    expect(describeSavedFilter(payload({ specialty: ['Cardiology'], new_patients: true }))).toEqual(['Specialty: Cardiology'])
  })

  it('names the off state in the words the chip uses', () => {
    expect(describeSavedFilter(payload({ new_patients: false }))).toEqual(['Including offices not taking new patients'])
    expect(describeSavedFilter(payload({ show_unknown: false }))).toEqual(['Hiding unknown'])
  })

  it('still reads as matching everyone when nothing was chosen', () => {
    expect(describeSavedFilter(payload({}))).toEqual(['No criteria — matches every provider'])
  })
})

// Saved searches keep the band
// only (`age_band`, "child" or "adult"). Old saved filters translate:
// `pedi_only` becomes the Child chip, `adult_only` the Adult chip, and both
// together are removed with a note, said once.
describe('the age band in a saved filter', () => {
  it('names the band in the chip words', () => {
    expect(describeSavedFilter(payload({ age_band: 'child' }))).toEqual(['Child (under 18)'])
    expect(describeSavedFilter(payload({ age_band: 'adult' }))).toEqual(['Adult (18 and over)'])
    expect(describeSavedFilter(payload({ age_band: null }))).toEqual(['No criteria — matches every provider'])
  })

  it("reads an old filter's flags as the chips they became", () => {
    expect(describeSavedFilter(payload({ pedi_only: true }))).toEqual(['Child (under 18)'])
    expect(describeSavedFilter(payload({ adult_only: true }))).toEqual(['Adult (18 and over)'])
    // Both together matched nothing, and are removed on apply.
    expect(describeSavedFilter(payload({ pedi_only: true, adult_only: true }))).toEqual([
      'No criteria — matches every provider',
    ])
  })

  it('translates the old flags, and flags both for the one-time note', () => {
    expect(savedAgeBand(payload({ pedi_only: true }))).toEqual({ band: 'child', removedBoth: false })
    expect(savedAgeBand(payload({ adult_only: true }))).toEqual({ band: 'adult', removedBoth: false })
    expect(savedAgeBand(payload({ pedi_only: true, adult_only: true }))).toEqual({ band: null, removedBoth: true })
    expect(savedAgeBand(payload({}))).toEqual({ band: null, removedBoth: false })
    // A saved band wins over stray old flags, and anything else is no band.
    expect(savedAgeBand(payload({ age_band: 'adult', pedi_only: true }))).toEqual({ band: 'adult', removedBoth: false })
    expect(savedAgeBand(payload({ age_band: 'teen' as never }))).toEqual({ band: null, removedBoth: false })
  })
})

// The saved label is Tags, for new wires and old filters.
describe('tags in a saved filter', () => {
  it('reads tags wires with their type under "Tags"', () => {
    expect(describeSavedFilter(payload({ tags: ['test:Allergy Skin Testing'] } as never))).toEqual([
      'Tags: Test: Allergy Skin Testing',
    ])
  })

  it('reads an old filter with only subspecialties as any picks under "Tags"', () => {
    expect(describeSavedFilter(payload({ subspecialties: ['Allergy'] }))).toEqual(['Tags: Allergy'])
  })
})
