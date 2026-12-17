import { describe, expect, it } from 'vitest'
import { buildList, findHeader, insurerWords, looksLikePerson, missingColumns, readColumns, tagWords } from './listColumns'

/**
 * Lists kept by doctor, and a screen that says when it is not sure: which column is the doctor and which the office
 * (by the cells as well as the heading), Y/N columns that are plans only when the heading says so, the columns
 * asked about, and files with no column names. Invented offices and people only.
 */

const evidence = {
  tags: tagWords(['Echocardiogram', 'Stress Test', 'EKG']),
  insurers: insurerWords(['Med Mutual', 'CareSource', 'Molina']),
  specialties: tagWords(['Cardiology', 'Allergy', 'Orthopedics', 'Neurology', 'Ophthalmology', 'Behavioral Health', 'Podiatry']),
}
const fieldsOf = (rows: string[][], h = 0) => Object.fromEntries(readColumns(rows, h, evidence).map((c) => [c.header, c.field]))
const unsureOf = (rows: string[][], h = 0) => readColumns(rows, h, evidence).filter((c) => !c.sure).map((c) => c.header)

/** A list kept the way a front desk in Ohio keeps one: a row per doctor, the group beside it. */
const OHIO = [
  ['Specialist', 'Group', 'Type of\nDoctor', 'Street', 'City/State/Zip', 'Office #', 'Fax #', 'New Pts', 'Peds',
    'Interpreter/Spanish', 'Medicare', 'Medicaid', 'Med Mutual', 'CareSource', 'What they do', 'Referral needed?', 'Last Called'],
  ['Ames, Rita MD (example)', 'Buckeye Cardiology Example', 'Cardiology', '1 Example Way', 'Columbus, OH 43215',
    '614-555-0100', '614-555-0101', 'Y', 'N', 'Y', 'x', 'x', 'x', '', 'echo, stress test, EKG', 'Y', '1/5/2026'],
  ['Bowen, Sam DO (example)', 'Buckeye Cardiology Example', 'Cardiology', '1 Example Way', 'Columbus, OH 43215',
    '614-555-0100', '614-555-0101', 'Y', 'N', '', 'x', '', 'x', 'x', 'echo', 'N', '2/9/2026'],
  ['Cole, Pat NP (example)', 'Lakefront Allergy Example', 'Allergy', '9 Sample Rd', 'Cleveland Hts OH 44118',
    '216-555-0102', '', 'closed', 'Y', '', '', 'x', '', 'x', 'allergy shots', 'Y', '3/1/2026'],
  ['Diaz, Kim MD (example)', 'Queen City Ortho Example', 'Orthopedics', '5 Demo Ave', 'Cincinnati, Ohio',
    '513-555-0103', '513-555-0104', 'Y 18+', 'N', 'Y', 'x', 'x', '', '', 'joints', 'N', '3/2/2026'],
]

describe('a list kept by doctor', () => {
  it('reads the doctor column and the group column by their cells, and every Ohio heading in any line break', () => {
    const fields = fieldsOf(OHIO)
    expect(fields).toMatchObject({
      Specialist: 'doctor', Group: 'name', 'Type of Doctor': 'specialty', 'City/State/Zip': 'townState', 'Office #': 'phone',
      'Fax #': 'fax', 'New Pts': 'newPatients', Peds: 'children', 'Interpreter/Spanish': 'skip', Medicare: 'insurer',
      Medicaid: 'insurer', 'Med Mutual': 'insurer', CareSource: 'insurer', 'What they do': 'tags', 'Last Called': 'skip',
    })
    // "Referral needed?" is never a plan: it is asked, "Do not load" first.
    expect(fields['Referral needed?']).toBe('skip')
    // "Interpreter/Spanish" is not a plain Spanish heading: asked, nothing chosen.
    expect(unsureOf(OHIO)).toEqual(['Interpreter/Spanish', 'Referral needed?'])
    expect(readColumns(OHIO, 0, evidence).find((c) => c.header === 'Referral needed?')?.likely?.slice(0, 2)).toEqual(['skip', 'insurer'])
  })

  it('reads a heading in any case and line break', () => {
    expect(fieldsOf([['TYPE OF DOCTOR', 'what  they\ndo', 'interpreter / spanish', 'Name'], ['Cardiology', 'EKG', 'Y', 'A Example']]))
      .toMatchObject({ 'TYPE OF DOCTOR': 'specialty', 'what they do': 'tags', 'interpreter / spanish': 'skip' })
  })

  it('a column of people under an office heading is the doctor; a doctor heading over offices is asked', () => {
    expect(fieldsOf([['Name', 'Specialty'], ['Ames, Rita MD', 'Cardiology'], ['Sam Bowen, DO', 'Cardiology']]).Name).toBe('doctor')
    const offices = [['Doctor', 'Specialty'], ['Harbor Example Clinic', 'Cardiology'], ['Bay Example Medical Group', 'Allergy']]
    expect(fieldsOf(offices).Doctor).toBe('name')
    expect(unsureOf(offices)).toEqual(['Doctor'])
  })

  it('of two office columns, the one whose names repeat is the office and the one of people the doctor', () => {
    const rows = [['Practice', 'Provider'],
      ['Harbor Example Group', 'Lee Park'], ['Harbor Example Group', 'Ana Ortiz, DPM'], ['Bay Example Clinic', 'Ames, Rita']]
    expect(fieldsOf(rows)).toEqual({ Practice: 'name', Provider: 'doctor' })
  })

  it('sends the doctor, and the office name when there is one', () => {
    const cols = readColumns(OHIO, 0, evidence)
    const built = buildList(OHIO, 0, cols)
    expect(built.problem).toBeNull()
    expect(built.columns.slice(0, 2)).toEqual(['name', 'doctor'])
    expect(built.rows[0].slice(0, 2)).toEqual(['Buckeye Cardiology Example', 'Ames, Rita MD (example)'])
  })

  it('first and last name in two columns are sent as one doctor', () => {
    const rows = [['First Name', 'Last Name', 'Practice', 'Specialty'], ['Rita', 'Ames', 'Harbor Example', 'Cardiology'],
      ['Sam', 'Bowen', '', 'Cardiology']]
    const cols = readColumns(rows, 0, evidence)
    expect(cols.map((c) => c.field)).toEqual(['doctorFirst', 'doctorLast', 'name', 'specialty'])
    const built = buildList(rows, 0, cols)
    expect(built.columns).toEqual(['name', 'doctor', 'specialty'])
    // A row with no office name but a doctor is not a row to look at: it is loaded under the doctor.
    expect(built.rows).toEqual([['Harbor Example', 'Rita Ames', 'Cardiology'], ['', 'Sam Bowen', 'Cardiology']])
  })

  it('a credentials column joins the doctor’s name', () => {
    const rows = [['Last Name', 'First Name', 'Credentials', 'Specialty'], ['Ives', 'Max', 'OD', 'Optometry']]
    const cols = readColumns(rows, 0, evidence)
    expect(cols.map((c) => c.field)).toEqual(['doctorLast', 'doctorFirst', 'doctorCredentials', 'specialty'])
    expect(buildList(rows, 0, cols).rows).toEqual([['Max Ives, OD', 'Optometry']])
  })

  it('a doctor column alone is enough; neither a name nor a doctor stops the review', () => {
    const rows = [['Doctor', 'Specialty'], ['Ames, Rita MD', 'Cardiology']]
    expect(missingColumns(readColumns(rows, 0, evidence))).toEqual([])
    expect(buildList(rows, 0, readColumns(rows, 0, evidence)).problem).toBeNull()
    const none = [['Town', 'Phone'], ['Warwick', '401-555-0100']]
    expect(missingColumns(readColumns(none, 0, evidence))).toEqual(['name', 'specialty'])
  })
})

describe('a person, by the cell', () => {
  it.each([
    ['Ames, Rita MD', true], ['Rita Ames, M.D.', true], ['Dr. Sam Bowen', true], ['Kim Diaz LCSW', true],
    ['Jo Fay, DPM (example)', true], ['Ames, Rita', true], ['Harbor Example Clinic', false],
    ['Buckeye Cardiology Example', false], ['Smith & Jones Medical Group', false], ['Example Health, Inc.', false],
  ])('%s', (cell, person) => expect(looksLikePerson(cell)).toBe(person))
})

describe('a Y/N column is a plan only when it says so', () => {
  it('only by a whole heading the standard list knows; a name of its own beside one is asked, nothing chosen', () => {
    const rows = [['Name', 'Specialty', 'Tarn Example', 'Aetna', 'Medicaid', 'Glimmer Example', 'Medicaid termed', 'Wheelchair access', 'Same day?'],
      ['A Example', 'Cardiology', 'Y', 'N', 'Y', 'Y', 'Y', 'N', 'Y']]
    const fields = fieldsOf(rows)
    expect([fields.Aetna, fields.Medicaid]).toEqual(['insurer', 'insurer'])
    // A plan of the clinic's own, a known plan with more words, or anything else: asked, "Do not load" first.
    expect([fields['Tarn Example'], fields['Glimmer Example'], fields['Medicaid termed'], fields['Wheelchair access']]).toEqual(['skip', 'skip', 'skip', 'skip'])
    expect(unsureOf(rows)).toEqual(['Tarn Example', 'Glimmer Example', 'Medicaid termed', 'Wheelchair access', 'Same day?'])
  })

  it('a full text column it cannot match is asked about, never just left out', () => {
    const rows = [['Name', 'Specialty', 'Contact person'], ['A Example', 'Cardiology', 'ask for Pat'], ['B Example', 'Allergy', 'front desk']]
    expect(unsureOf(rows)).toEqual(['Contact person'])
  })

  it('a column of dates is not loaded, and not asked', () => {
    const rows = [['Name', 'Specialty', 'Updated on'], ['A Example', 'Cardiology', '1/5/2026'], ['B Example', 'Allergy', '2026-02-09']]
    expect(fieldsOf(rows)['Updated on']).toBe('skip')
    expect(unsureOf(rows)).toEqual([])
  })
})

describe('a file with no column names', () => {
  const rows = [
    ['Harbor Example Cardiology', 'Cardiology', '1 Example Way, Warwick, RI 02886', '401-555-0100', 'Ames, Rita MD'],
    ['Bay Example Allergy', 'Allergy', '9 Sample Rd, Cranston, RI 02910', '401-555-0101', 'Bowen, Sam DO'],
    ['Mill Example Ortho', 'Orthopedics', '5 Demo Ave, Providence, RI 02903', '401-555-0102', 'Diaz, Kim MD'],
  ]
  it('starts at the first row, and reads each column from its cells', () => {
    const h = findHeader(rows)
    expect(h).toBe(-1)
    const cols = readColumns(rows, h, evidence)
    // "Rita MD" is never a town in Maryland: a column of people is the doctor.
    expect(cols.map((c) => [c.header, c.field])).toEqual([
      ['Column 1', 'name'], ['Column 2', 'specialty'], ['Column 3', 'address'], ['Column 4', 'phone'], ['Column 5', 'doctor']])
    // What only the cells say is asked, the likeliest answer first; a phone or a whole address is sure.
    expect(cols.map((c) => c.sure)).toEqual([false, false, true, true, false])
    const built = buildList(rows, h, cols)
    expect(built.problem).toBeNull()
    expect(built.rows).toHaveLength(3)
  })
})
