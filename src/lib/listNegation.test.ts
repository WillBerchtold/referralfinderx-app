import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildList, findHeader, insurerWords, negatedHeading, planItem, readColumns, tagWords } from './listColumns'
import { readCsv } from './spreadsheet'

/**
 * A heading or a cell that says no is never read as a yes: "Ins NOT accepted" lists plans not taken, "No Medicaid"
 * in a list of plans is not taken, "Not taking new patients" turns a Y into a no. And a column that names a doctor
 * on some rows and a facility on others. Invented offices only.
 */

const evidence = {
  tags: tagWords(['EKG']),
  insurers: insurerWords(['Aetna', 'Cigna', 'Medicaid', 'Medicare', 'Amerigroup', 'CareSource', 'Ambetter', 'Humana', 'BCBS']),
  specialties: tagWords(['Cardiology', 'Radiology', 'Pain Management', 'Endocrinology']),
}
const col = (rows: string[][], header: string) => readColumns(rows, 0, evidence).find((c) => c.header === header)!
const sent = (rows: string[][]) => {
  const b = buildList(rows, 0, readColumns(rows, 0, evidence))
  return { b, cell: (row: number, column: string) => b.rows[row][b.columns.indexOf(column)] }
}

describe('a heading that says no', () => {
  it.each([
    'Ins NOT accepted', 'Not taking new patients', 'No kids', 'Non-participating plans', "Doesn't take",
    "Won't accept", 'Declined', 'Excluded plans', 'All except', 'Refuses', 'Out of network', 'OON',
  ])('%s', (h) => expect(negatedHeading(h)).toBe(true))

  it.each(['New patients? (Y/N)', 'Medicaid Yes/No', 'Phone No.', 'No. of providers', 'No-Fault', 'Notes', 'Nonesuch Mutual'])(
    '%s is not one', (h) => expect(negatedHeading(h)).toBe(false))

  it('a list of plans NOT taken is read that way, asked, never folded among the sure columns', () => {
    const rows = [['Name', 'Specialty', 'Ins NOT accepted'], ['A Example', 'Cardiology', 'Medicaid, Peach State']]
    const c = col(rows, 'Ins NOT accepted')
    expect([c.field, c.negated, c.sure]).toEqual(['insuranceList', true, false])
    const { b, cell } = sent(rows)
    expect(b.columns).toEqual(['name', 'specialty', 'insurer:Medicaid', 'insurer:Peach State'])
    expect([cell(0, 'insurer:Medicaid'), cell(0, 'insurer:Peach State')]).toEqual(['N', 'N'])
  })

  it('a Y/N plan column that says not is a no where Y, by the plan it names', () => {
    const rows = [['Name', 'Specialty', 'Not taking Medicaid'], ['A Example', 'Cardiology', 'Y'], ['B Example', 'Allergy', 'N']]
    const c = col(rows, 'Not taking Medicaid')
    expect([c.field, c.negated, c.sure]).toEqual(['insurer', true, false])
    const { b, cell } = sent(rows)
    expect(b.columns).toContain('insurer:Medicaid')
    expect([cell(0, 'insurer:Medicaid'), cell(1, 'insurer:Medicaid')]).toEqual(['N', 'Y'])
  })

  it('a yes/no field that says not turns round: "Not taking new patients", "No kids"', () => {
    const rows = [['Name', 'Specialty', 'Not taking new patients', 'No kids'],
      ['A Example', 'Cardiology', 'Y', 'N'], ['B Example', 'Allergy', 'no', 'yes'], ['C Example', 'Allergy', 'maybe', '']]
    expect(col(rows, 'Not taking new patients')).toMatchObject({ field: 'newPatients', negated: true, sure: false })
    expect(col(rows, 'No kids')).toMatchObject({ field: 'children', negated: true, sure: false })
    const { b, cell } = sent(rows)
    expect([cell(0, 'new patients'), cell(0, 'children')]).toEqual(['No', 'Yes'])
    expect([cell(1, 'new patients'), cell(1, 'children')]).toEqual(['Yes', 'No'])
    // Anything else is unknown, and said.
    expect(cell(2, 'new patients')).toBe('')
    expect(b.notes.some((n) => n.reason.includes('could not be read the other way round'))).toBe(true)
  })
})

describe('a cell that says no, in a list of plans', () => {
  it.each([
    ['No Medicaid', 'Medicaid', 'N'], ['not Medicaid', 'Medicaid', 'N'], ['All except Medicaid', 'Medicaid', 'N'],
    ['Aetna - out of network', 'Aetna', 'N'], ['Medicaid: no', 'Medicaid', 'N'], ['Cigna (not accepted)', 'Cigna', 'N'],
    ['BCBS (no HMO)', 'BCBS', 'U'], ['Aetna', 'Aetna', 'Y'], ['No-Fault', 'No-Fault', 'Y'],
  ])('%s', (cell, name, mark) => expect(planItem(cell)).toMatchObject({ name, mark }))

  it('a plan named with a no is not taken; an unclear one is unknown with a note; never taken', () => {
    const rows = [['Name', 'Specialty', 'Insurance'],
      ['A Example', 'Cardiology', 'Aetna; No Medicaid; BCBS (no HMO)'], ['B Example', 'Allergy', 'All except Medicaid']]
    const { b, cell } = sent(rows)
    expect(b.columns).toEqual(['name', 'specialty', 'insurer:Aetna', 'insurer:Medicaid', 'insurer:BCBS'])
    expect([cell(0, 'insurer:Aetna'), cell(0, 'insurer:Medicaid'), cell(0, 'insurer:BCBS')]).toEqual(['Y', 'N', 'U'])
    expect(cell(1, 'insurer:Medicaid')).toBe('N')
    expect(b.notes.find((n) => n.row === 2)?.reason).toMatch(/some BCBS plans are not taken, so BCBS is left unknown/)
  })

  it('one column says taken and another not taken: unknown, and listed', () => {
    const rows = [['Name', 'Specialty', 'Accepts', 'Ins NOT accepted'], ['A Example', 'Cardiology', 'Medicaid, Aetna', 'Medicaid']]
    const { b, cell } = sent(rows)
    expect(cell(0, 'insurer:Medicaid')).toBe('U')
    expect(cell(0, 'insurer:Aetna')).toBe('Y')
    expect(b.notes[0].reason).toMatch(/Two columns answer Medicaid differently/)
  })
})

describe('a column of doctors and facilities', () => {
  it('the likeliest column of names is chosen, for the person to confirm, and read row by row', () => {
    const rows = [['Who', 'Specialty', 'Phone'],
      ['Dr. Lee Ames', 'Cardiology', '404-555-0131'], ['Sample Imaging Center', 'Radiology', '770-555-0133'],
      ['Dr. Kim Ray', 'Cardiology', '404-555-0131'], ['Example Counseling LLC', 'Therapy', '912-555-0142']]
    const who = col(rows, 'Who')
    expect([who.field, who.sure]).toEqual(['nameOrDoctor', false])
    const { b } = sent(rows)
    expect(b.columns.slice(0, 2)).toEqual(['name', 'doctor'])
    // A doctor loads under the doctor; a facility as an office. Two doctors at one address stay two entries.
    expect(b.rows.map((r) => r.slice(0, 2))).toEqual([['', 'Dr. Lee Ames'], ['Sample Imaging Center', ''],
      ['', 'Dr. Kim Ray'], ['Example Counseling LLC', '']])
  })
})

describe('the Georgia list', () => {
  const rows = readCsv(readFileSync(resolve(__dirname, '../test/sheets/georgia-referral-contacts.csv'), 'utf8'))
  const h = findHeader(rows)
  const cols = readColumns(rows, h, evidence)
  const b = buildList(rows, h, cols)
  const cell = (name: string, column: string) => {
    const r = b.rows.find((x) => x.includes(name))!
    return r[b.columns.indexOf(column)]
  }

  it('reads "Ins NOT accepted" as plans not taken, and "Dr. / Facility" as an office or a doctor', () => {
    expect(cols.find((c) => c.header === 'Ins NOT accepted')).toMatchObject({ field: 'insuranceList', negated: true, sure: false })
    expect(cols.find((c) => c.header === 'Dr. / Facility')?.field).toBe('nameOrDoctor')
    expect(cols.find((c) => c.header === 'Accepts')).toMatchObject({ field: 'insuranceList', sure: true })
  })

  it('Medicaid is not taken on the first row, Peach State not at Example Womens Health', () => {
    expect(cell('Dr. Lee Ames (example)', 'insurer:Medicaid')).toBe('N')
    expect(cell('Example Womens Health', 'insurer:Peach State')).toBe('N')
    expect(cell('Example Womens Health', 'insurer:Medicaid')).toBe('Y')
    expect(cell('Example Womens Health', 'new patients')).toBe('N - full until Feb')
  })
})
