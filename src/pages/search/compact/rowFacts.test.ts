import { describe, expect, it } from 'vitest'
import { checkedWords, faceSpecialties, insuranceFact, oldestCheck, oldestWords, sealKindOf, specialtyTitle } from './rowFacts'

describe('the row’s Last checked words and seal', () => {
  it('a person earns the team tick, no date the empty outline; a date with no person behind it neither', () => {
    expect(sealKindOf('2026-10-02T10:00:00Z', 'Lena Hartlowe')).toBe('team')
    expect(sealKindOf(null, null)).toBe('off')
    expect(sealKindOf('2026-10-02T10:00:00Z', null)).toBeNull()
    expect(sealKindOf('2026-10-02T10:00:00Z', 'ReferralFinderX (automatic)')).toBeNull()
    expect(sealKindOf('2026-10-02T10:00:00Z', 'ReferralFinderX data hygiene engine')).toBeNull()
  })
  it('says it day first, in the standard’s words', () => {
    expect(checkedWords('2026-10-02T10:00:00Z', 'ReferralFinderX data hygiene engine'))
      .toBe('Verified 2 Oct 2026 by ReferralFinderX (automatic)')
    expect(checkedWords('2026-10-14T10:00:00Z', 'Lena Hartlowe')).toBe('Checked 14 Oct 2026 by your team: Lena Hartlowe')
    expect(checkedWords(null, null)).toBe('Not yet verified')
    expect(checkedWords('2026-10-02T10:00:00Z', null)).toBe('Checked 2 Oct 2026')
  })
})

describe('a group row’s oldest site', () => {
  it('is the stalest check, and null the moment one site was never verified', () => {
    const at = (v: string | null) => ({ verified_at: v })
    expect(oldestCheck([])).toBeNull()
    expect(oldestCheck([at('2026-10-02T10:00:00Z'), at('2026-09-18T10:00:00Z')])).toEqual({ at: '2026-09-18T10:00:00Z' })
    expect(oldestCheck([at('2026-10-02T10:00:00Z'), at(null)])).toEqual({ at: null })
    expect(oldestWords({ at: '2026-09-18T10:00:00Z' })).toBe('Oldest site checked 18 Sep 2026')
    expect(oldestWords({ at: null })).toBe('Oldest site not yet verified')
  })
})

describe('the Insurance column', () => {
  const ins = { 'Ashcombe Health': 'accepted', 'Tarnwell Health': 'declined', Medicaid: 'unknown' } as const
  it('answers for the searched plans: Accepts when any is accepted, Does not accept when all are declined', () => {
    expect(insuranceFact({ ...ins }, ['Ashcombe Health'])).toMatchObject({ word: 'Accepts', tone: 'ok', title: 'Ashcombe Health: Accepts' })
    expect(insuranceFact({ ...ins }, ['Tarnwell Health'])).toMatchObject({ word: 'Does not accept', tone: 'no' })
    expect(insuranceFact({ ...ins }, ['Tarnwell Health', 'Medicaid'])).toMatchObject({ word: 'Not sure', tone: 'unk' })
  })
  it('with no plan searched, says how many plans it takes; nothing while the facts are out', () => {
    expect(insuranceFact({ ...ins }, [])).toMatchObject({ word: '1 plan', title: 'Accepts 1 of the 3 plans on file' })
    expect(insuranceFact({}, [])).toMatchObject({ word: 'Not recorded' })
    expect(insuranceFact(null, ['Ashcombe Health'])).toBeNull()
  })
  it('with no plan answered yet, is not sure -- never "0 plans"', () => {
    expect(insuranceFact({ 'Ashcombe Health': 'unknown', 'Tarnwell Health': 'unknown' }, [])).toMatchObject({ word: 'Not sure', tone: 'unk' })
    expect(insuranceFact({ 'Ashcombe Health': 'declined', 'Tarnwell Health': 'unknown' }, [])).toMatchObject({ word: '0 plans', tone: 'unk' })
  })
})

describe('the Insurance column, plans from the standard list', () => {
  const list = new Set(['Ashcombe Health — Commercial', 'Tarnwell Health — Medicaid'])
  it('a searched list plan with no answer reads "Not yet checked", not "Not sure"', () => {
    expect(insuranceFact({ Other: 'accepted' }, ['Ashcombe Health — Commercial'], list))
      .toMatchObject({ word: 'Not yet checked', tone: 'unk', title: 'Ashcombe Health — Commercial: Not yet checked' })
  })
  it('a row that says unknown, or a plan not from the list, keeps "Not sure"', () => {
    expect(insuranceFact({ 'Ashcombe Health — Commercial': 'unknown' }, ['Ashcombe Health — Commercial'], list)).toMatchObject({ word: 'Not sure' })
    expect(insuranceFact({}, ['Typed Plan'], list)).toMatchObject({ word: 'Not sure' })
    expect(insuranceFact({ Other: 'accepted' }, ['Ashcombe Health — Commercial'])).toMatchObject({ word: 'Not sure' })
  })
  it('an answer still wins: accepted, declined, and a mix with an unchecked plan', () => {
    expect(insuranceFact({ 'Ashcombe Health — Commercial': 'accepted' }, ['Ashcombe Health — Commercial', 'Tarnwell Health — Medicaid'], list)).toMatchObject({ word: 'Accepts' })
    expect(insuranceFact({ 'Ashcombe Health — Commercial': 'declined' }, ['Ashcombe Health — Commercial'], list)).toMatchObject({ word: 'Does not accept' })
    expect(insuranceFact({ 'Ashcombe Health — Commercial': 'declined' }, ['Ashcombe Health — Commercial', 'Tarnwell Health — Medicaid'], list)).toMatchObject({ word: 'Not yet checked' })
  })
})

describe('the specialty a face shows', () => {
  it('the model’s list, else the source’s list or its specialty text', () => {
    expect(faceSpecialties({ specialties: [{ name: 'Urology', main: true }], node: null, row: null })).toEqual([{ name: 'Urology', main: true }])
    expect(faceSpecialties({ specialties: [], node: null, row: { specialty: 'Cardiology' } as never })).toEqual([{ name: 'Cardiology', main: true }])
    expect(specialtyTitle([{ name: 'Oncology', main: false }, { name: 'Hematology', main: true }])).toBe('Hematology (main), Oncology')
  })
})
