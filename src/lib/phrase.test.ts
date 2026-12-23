import { describe, expect, it } from 'vitest'
import { buildPlaceIndex, findPlace, placeById, placeLabel, resetPlacesForTests, setZipsForTests } from '../map/placeIndex'
import { NO_PHRASE, keepPlace, readPhrase, writePhrase, type PhraseVocabulary } from './phrase'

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
      ...NO_PHRASE, specialty: 'Cardiology', location: 'town:5507953000', taking: true, rest: [],
    })
    expect(readPhrase('Pediatricians near Jefferson who take Northfield', lists)).toMatchObject({
      specialty: 'Pediatrics', location: 'town:5505509280', plan: 'Northfield Health Plan',
    })
    expect(readPhrase('orthopedic surgeons, Medicare', lists)).toMatchObject({ specialty: 'Orthopedics', plan: 'Medicare', rest: [] })
  })

  it('takes the longest place it names: a county over its town', () => {
    expect(readPhrase('ENT in Milwaukee County', lists).location).toBe('county:55079')
  })

  it('reads Saint and St., Mount and Mt., Fort and Ft. as one, whichever way the town is written', () => {
    const places = [
      { id: 'town:2758000', label: 'St. Paul', state: 'MN' },
      { id: 'town:4157150', label: 'Mount Hood, OR', state: 'OR' },
      { id: 'town:9', label: 'Ft. Meade, FL', state: 'FL' },
    ]
    const at = (text: string) => readPhrase(text, { ...lists, places })
    for (const text of ['ENT in saint paul', 'ENT in St. Paul', 'ENT in st paul', 'ENT in Saint Paul, MN', 'ENT in saint paul minnesota'])
      expect(at(text), text).toMatchObject({ specialty: 'ENT', location: 'town:2758000', rest: [] })
    expect(at('ENT in Mt. Hood')).toMatchObject({ location: 'town:4157150', rest: [] })
    expect(at('ENT in fort meade fl')).toMatchObject({ location: 'town:9', rest: [] })
  })

  it('leaves a town its own spelling when the directory holds both', () => {
    const places = [{ id: 'town:2964550', label: 'St. Joseph', state: 'MO' }, { id: 'town:own', label: 'Saint Joseph', state: 'MO' }]
    expect(readPhrase('ENT in saint joseph', { ...lists, places }).location).toBe('town:own')
    expect(readPhrase('ENT in st. joseph mo', { ...lists, places }).location).toBe('town:2964550')
  })

  it('never breaks on extra words: they are left over, the rest still applies', () => {
    const reading = readPhrase('cardiology in Milwaukee for my aunt soon', lists)
    expect(reading).toMatchObject({ specialty: 'Cardiology', location: 'town:5507953000' })
    expect(reading.rest).toEqual(['my', 'aunt', 'soon'])
    expect(readPhrase('', lists)).toEqual({ ...NO_PHRASE, rest: [] })
  })

  it('reads back as a phrase the box can show', () => {
    const filters = { ...NO_PHRASE, specialty: 'Cardiology', location: 'town:5505509280', plan: 'Medicare', taking: true }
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
      ...NO_PHRASE, specialty: 'Cardiology', location: 'city:3916000', taking: true, rest: [],
    })
    expect(readPhrase('Cleveland', census).location).toBe('city:3916000')
    // The sample's own Milwaukee comes first; "Columbus, GA" is not the sample's Columbus, Ohio.
    expect(readPhrase('in Milwaukee', census).location).toBe('town:5507953000')
    expect(readPhrase('pediatrician columbus ohio', census)).toMatchObject({ location: 'town:3904918000', rest: [] })
    expect(readPhrase('pediatrician in Columbus, GA', census).location).toBe('city:1319000')
    expect(writePhrase({ ...NO_PHRASE, location: 'city:3916000' }, census)).toBe('in Cleveland, OH')
    // A bare ZIP code: the search, never a patient's number.
    setZipsForTests('0', { '02903': [-71.41, 41.819] })
    expect(readPhrase('02903', census)).toMatchObject({ location: 'zip:02903', within: 10, rest: [] })
    expect(writePhrase({ ...NO_PHRASE, specialty: 'ENT', location: 'zip:02903', within: 10 }, census)).toBe('ENT within 10 miles of ZIP 02903')
    expect(readPhrase('ENT in ZIP 02903', census)).toMatchObject({ specialty: 'ENT', location: 'zip:02903', within: 10, rest: [] })
    resetPlacesForTests()
  })

  it('reads a distance around the place, and near as one', () => {
    const milwaukee = { ...NO_PHRASE, specialty: 'Cardiology', location: 'town:5507953000', rest: [] }
    for (const text of ['cardiologist within 5 miles of Milwaukee', 'cardiologist 5 mi from Milwaukee', 'cardiology in Milwaukee within 5 miles'])
      expect(readPhrase(text, lists), text).toEqual({ ...milwaukee, within: 5 })
    expect(readPhrase('cardiologist near Milwaukee', lists)).toEqual({ ...milwaukee, within: 10 })
    expect(readPhrase('cardiologist in Milwaukee', lists)).toEqual(milwaukee)
    const text = writePhrase({ ...milwaukee, within: 1 }, lists)
    expect(text).toBe('cardiologist within 1 mile of Milwaukee')
    expect(readPhrase(text, lists)).toEqual({ ...milwaukee, within: 1 })
    // Farther than the page can look: left over.
    expect(readPhrase('cardiologist within 500 miles of Milwaukee', lists)).toMatchObject({ within: null, rest: ['500', 'miles'] })
  })

  it('reads Spanish and children, and pediatric beside another specialty', () => {
    expect(readPhrase('cardiologist who speaks Spanish', lists)).toMatchObject({ specialty: 'Cardiology', spanish: true, rest: [] })
    for (const text of ['cardiologist for my child', 'cardiologist for children', 'pediatric cardiologist'])
      expect(readPhrase(text, lists), text).toMatchObject({ specialty: 'Cardiology', children: true })
    expect(readPhrase('pediatric ENT', lists)).toMatchObject({ specialty: 'ENT', children: true, rest: [] })
    expect(readPhrase('pediatric doctor', lists)).toMatchObject({ specialty: 'Pediatrics', children: false, rest: [] })
    const filters = { ...NO_PHRASE, specialty: 'ENT', location: 'town:5507953000', plan: 'Medicaid', spanish: true, children: true }
    const text = writePhrase(filters, lists)
    expect(text).toBe('ENT for children in Milwaukee who speaks Spanish and takes Medicaid')
    expect(readPhrase(text, lists)).toEqual({ ...filters, rest: [] })
  })

  it('takes as many words of a plan\'s name as are typed', () => {
    const plans = { ...lists, plans: ['Upland Crest Health', 'Northfield Health Plan', 'Northfield Dental'] }
    expect(readPhrase('ENT upland crest', plans)).toMatchObject({ plan: 'Upland Crest Health', rest: [] })
    expect(readPhrase('ENT upland', plans)).toMatchObject({ plan: 'Upland Crest Health', rest: [] })
    // Two plans start with it: neither is meant.
    expect(readPhrase('ENT northfield', plans)).toMatchObject({ plan: null, rest: ['northfield'] })
    expect(readPhrase('ENT northfield health', plans)).toMatchObject({ plan: 'Northfield Health Plan', rest: [] })
  })

  it('keeps the place of the page when the words name none', () => {
    const page = { ...NO_PHRASE, specialty: 'ENT', location: 'town:5507953000', within: 10 }
    expect(keepPlace(readPhrase('cardiologist', lists), page)).toMatchObject({ specialty: 'Cardiology', location: 'town:5507953000', within: 10 })
    expect(keepPlace(readPhrase('cardiologist within 2 miles', lists), page)).toMatchObject({ location: 'town:5507953000', within: 2 })
    expect(keepPlace(readPhrase('cardiologist in Jefferson', lists), page)).toMatchObject({ location: 'town:5505509280', within: null })
    // Nowhere to measure from: the distance is left over.
    expect(keepPlace(readPhrase('cardiologist within 2 miles', lists), NO_PHRASE)).toMatchObject({ location: null, within: null, rest: ['2 miles'] })
  })
})
