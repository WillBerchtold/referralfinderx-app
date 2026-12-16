import { describe, expect, it } from 'vitest'
import { csvCell, namesLine, showsMain, specialtyList } from './specialtyNames'

/**
 * Several specialties per record. `specialties` is the server list (main first); when it is absent
 * the record's own `specialty` text stands in as the single main name.
 */
describe('specialtyList', () => {
  it('falls back to the specialty text as the single main name when specialties is absent', () => {
    expect(specialtyList({ specialty: 'Cardiology' })).toEqual([{ name: 'Cardiology', main: true }])
  })

  it('is empty when neither specialties nor specialty is present', () => {
    expect(specialtyList({ specialty: '' })).toEqual([])
    expect(specialtyList({})).toEqual([])
  })

  it('keeps the server list as sent', () => {
    const list = [
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ]
    expect(specialtyList({ specialties: list, specialty: 'Hematology' })).toEqual(list)
  })
})

describe('namesLine', () => {
  it('joins names with " · ", the main one first', () => {
    expect(
      namesLine([
        { name: 'Oncology', main: false },
        { name: 'Hematology', main: true },
      ]),
    ).toBe('Hematology · Oncology')
  })

  it('reads a single name alone', () => {
    expect(namesLine([{ name: 'Cardiology', main: true }])).toBe('Cardiology')
  })
})

describe('csvCell', () => {
  it('joins names with "; ", the main one first', () => {
    expect(
      csvCell([
        { name: 'Oncology', main: false },
        { name: 'Hematology', main: true },
      ]),
    ).toBe('Hematology; Oncology')
  })
})

describe('showsMain', () => {
  it('shows the Main mark only from two names', () => {
    const one = [{ name: 'Cardiology', main: true }]
    const two = [
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ]
    expect(showsMain([])).toBe(false)
    expect(showsMain(one)).toBe(false)
    expect(showsMain(two)).toBe(true)
  })
})
