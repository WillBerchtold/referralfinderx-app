import { describe, expect, it } from 'vitest'
import { faxWords, type FaxSearch } from './faxWords'

const none: FaxSearch = {
  name: '', byPerson: false, specialty: '', tags: [], insurances: [], places: [], age: '',
  spanish: false, newPatients: true, includeClosed: false,
}

describe('faxWords (the search in words, for the fax header line)', () => {
  it('says nothing for no search, even with the Taking and Include closed modifiers on', () => {
    expect(faxWords(none)).toBe('')
    expect(faxWords({ ...none, includeClosed: true })).toBe('')
  })

  it('reads the standard’s two samples', () => {
    expect(faxWords({ ...none, specialty: 'Cardiology', places: ['Twin Lakes'], spanish: true, newPatients: false }))
      .toBe('Cardiology in Twin Lakes, Spanish spoken')
    expect(faxWords({ ...none, specialty: 'Cardiology', insurances: ['Northfield Health Plan'] }))
      .toBe('Cardiology, taking new patients, accepts Northfield Health Plan')
  })

  it('names, tags, ages, many plans and places in plain words', () => {
    expect(faxWords({ ...none, name: 'Brindlecove', newPatients: false })).toBe('Named “Brindlecove”')
    expect(faxWords({ ...none, name: 'Lena', byPerson: true, newPatients: false })).toBe('Someone named “Lena”')
    expect(faxWords({ ...none, specialty: 'Urology', tags: ['Stones', 'Robotic surgery'], age: 'Age 7', newPatients: false }))
      .toBe('Urology, with Stones and Robotic surgery, age 7')
    expect(faxWords({ ...none, places: ['Twin Lakes', 'Sheboygan', 'Jefferson'], insurances: ['A', 'B', 'C'], includeClosed: true }))
      .toBe('Offices in 3 towns or counties, taking new patients, accepts any of 3 plans, closed offices included')
  })
})
