import { describe, expect, it } from 'vitest'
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
})
