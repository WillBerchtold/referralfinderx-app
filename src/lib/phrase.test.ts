import { describe, expect, it } from 'vitest'
import { buildPlaceIndex, findPlace, placeById, placeLabel, resetPlacesForTests, setZipsForTests } from '../map/placeIndex'
import { readPhrase, writePhrase, type PhraseVocabulary } from './phrase'

const lists: PhraseVocabulary = {
  specialties: ['Cardiology', 'Pediatrics', 'Orthopedics', 'ENT', 'Family Medicine'],
  places: [
    { id: 'town:5507953000', label: 'Milwaukee' },
    { id: 'county:55079', label: 'Milwaukee County' },
    { id: 'town:5505509280', label: 'Jefferson, WI' },
  ],
  plans: ['Northfield Health Plan', 'Medicare', 'Medicaid'],
}

describe('a typed phrase', () => {
  it('becomes the search: specialty, place, plan and intake', () => {
    expect(readPhrase('cardiologist in Milwaukee taking new patients', lists)).toEqual({
      specialty: 'Cardiology', location: 'town:5507953000', plan: null, taking: true, rest: [],
    })
    expect(readPhrase('Pediatricians near Jefferson who take Northfield', lists)).toMatchObject({
      specialty: 'Pediatrics', location: 'town:5505509280', plan: 'Northfield Health Plan',
    })
    expect(readPhrase('orthopedic surgeons, Medicare', lists)).toMatchObject({ specialty: 'Orthopedics', plan: 'Medicare', rest: ['surgeons'] })
  })

  it('takes the longest place it names: a county over its town', () => {
    expect(readPhrase('ENT in Milwaukee County', lists).location).toBe('county:55079')
  })

  it('never breaks on extra words: they are left over, the rest still applies', () => {
    const reading = readPhrase('cardiology in Milwaukee for my aunt soon', lists)
    expect(reading).toMatchObject({ specialty: 'Cardiology', location: 'town:5507953000' })
    expect(reading.rest).toEqual(['my', 'aunt', 'soon'])
    expect(readPhrase('', lists)).toEqual({ specialty: null, location: null, plan: null, taking: false, rest: [] })
  })

  it('reads back as a phrase the box can show', () => {
    const filters = { specialty: 'Cardiology', location: 'town:5505509280', plan: 'Medicare', taking: true }
    const text = writePhrase(filters, lists)
    expect(text).toBe('cardiologist in Jefferson who takes Medicare taking new patients')
    expect(readPhrase(text, lists)).toMatchObject(filters)
  })

  it('reads any U.S. place the index knows, around the sample\'s own towns', () => {
    const idx = buildPlaceIndex({ states: {
      39: { state: ['Ohio', 'OH', 11900000, -82.67, 40.19], counties: [], towns: [['16000', 'Cleveland', 362000, -81.68, 41.48]] },
      55: { state: ['Wisconsin', 'WI', 5900000, -89.8, 44.6], counties: [], towns: [['53000', 'Milwaukee', 560000, -87.97, 43.06]] },
      13: { state: ['Georgia', 'GA', 11000000, -83.4, 32.6], counties: [], towns: [['19000', 'Columbus', 200000, -84.87, 32.49]] },
    } } as never)
    const census: PhraseVocabulary = {
      ...lists,
      places: [...lists.places, { id: 'town:3904918000', label: 'Columbus', state: 'OH' }],
      findPlace: (words, filler) => {
        const m = findPlace(idx, words, filler)
        return m && { id: m.place.id, from: m.from, to: m.to }
      },
      placeLabel: id => {
        const p = idx.byId.get(id) ?? placeById(id)
        return p ? placeLabel(p) : undefined
      },
    }
    expect(readPhrase('cardiologist in Cleveland, Ohio taking new patients', census)).toEqual({
      specialty: 'Cardiology', location: 'city:3916000', plan: null, taking: true, rest: [],
    })
    expect(readPhrase('Cleveland', census).location).toBe('city:3916000')
    // The sample's own Milwaukee comes first; "Columbus, GA" is not the sample's Columbus, Ohio.
    expect(readPhrase('in Milwaukee', census).location).toBe('town:5507953000')
    expect(readPhrase('pediatrician columbus ohio', census)).toMatchObject({ location: 'town:3904918000', rest: [] })
    expect(readPhrase('pediatrician in Columbus, GA', census).location).toBe('city:1319000')
    expect(writePhrase({ specialty: null, location: 'city:3916000', plan: null, taking: false }, census)).toBe('in Cleveland, OH')
    // A bare ZIP code: the search, never a patient's number.
    setZipsForTests('0', { '02903': [-71.41, 41.819] })
    expect(readPhrase('02903', census)).toMatchObject({ location: 'zip:02903', rest: [] })
    expect(writePhrase({ specialty: 'ENT', location: 'zip:02903', plan: null, taking: false }, census)).toBe('ENT in ZIP 02903')
    expect(readPhrase('ENT in ZIP 02903', census)).toMatchObject({ specialty: 'ENT', location: 'zip:02903', rest: [] })
    resetPlacesForTests()
  })
})
