import { describe, expect, it } from 'vitest'
import { faxWords, type FaxSearch } from './faxWords'

const none: FaxSearch = {
  name: '', byPerson: false, specialty: '', tags: [], insurances: [], places: [], age: '',
  spanish: false, newPatients: true, showUnknown: false, includeClosed: false,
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

  it('says how far and from where, when a distance is set', () => {
    expect(faxWords({ ...none, specialty: 'Cardiology', within: { miles: 10, of: 'Milwaukee' }, newPatients: false })).toBe('Cardiology within 10 miles of Milwaukee')
    expect(faxWords({ ...none, within: { miles: 1, of: 'the point you set' }, newPatients: false })).toBe('Offices within 1 mile of the point you set')
    expect(faxWords({ ...none, places: ['Milwaukee'], within: { miles: 5, of: 'its center' }, newPatients: false })).toBe('Offices in Milwaukee, within 5 miles of its center')
  })

  it('does not say an office takes a plan or new patients where the list also holds the ones with no answer', () => {
    const open = { ...none, showUnknown: true, insurances: ['Medicare'] }
    expect(faxWords({ ...open, insurances: [], specialty: 'Cardiology' })).toBe('Cardiology, taking new patients or not recorded')
    expect(faxWords({ ...open, newPatients: false, insurances: ['Medicare', 'Medicaid'] })).toBe('Medicare or Medicaid accepted or not sure')
    expect(faxWords({ ...open, newPatients: false, insurances: ['A', 'B', 'C'] })).toBe('Any of 3 plans accepted or not sure')
  })

  it('says "or not sure" once when it holds for new patients and the plans, at the end of the line', () => {
    const open = { ...none, showUnknown: true, insurances: ['Medicare'] }
    expect(faxWords(open)).toBe('New patients and Medicare: yes or not sure')
    expect(faxWords({ ...open, specialty: 'Cardiology', within: { miles: 5, of: 'Milwaukee' }, spanish: true }))
      .toBe('Cardiology within 5 miles of Milwaukee, Spanish spoken, new patients and Medicare: yes or not sure')
    expect(faxWords({ ...open, insurances: ['Medicare', 'Medicaid'] })).toBe('New patients, and Medicare or Medicaid: yes or not sure')
    expect(faxWords({ ...open, insurances: ['A', 'B', 'C'] })).toBe('New patients and any of 3 plans: yes or not sure')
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
