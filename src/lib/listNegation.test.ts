import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildList, doubtKey, findHeader, insurerWords, readColumns, tagWords, type Column, type Field } from './listColumns'
import { readCsv } from './spreadsheet'

/**
 * Headings and cells read by the closed yes or no rule: a yes or no field is sure only by a plain heading; any
 * other heading that points to it is asked, with nothing chosen when its sense is doubtful ("Closed to new
 * patients"); a cell is an answer only when it is a plain one. Nothing is ever turned round by guessing: only the
 * person's choice reads a column the other way. And a column that names a doctor on some rows and a facility on
 * others. Invented offices only.
 */

const evidence = {
  tags: tagWords(['EKG']),
  insurers: insurerWords(['Aetna', 'Cigna', 'Medicaid', 'Medicare', 'Amerigroup', 'CareSource', 'Ambetter', 'Humana', 'BCBS', 'Tufts']),
  specialties: tagWords(['Cardiology', 'Radiology', 'Pain Management', 'Endocrinology']),
}
const col = (rows: string[][], header: string) => readColumns(rows, 0, evidence).find((c) => c.header === header)!
/** The columns as read, with the person's choices for some of them: a field, read the other way round or not. */
const chose = (rows: string[][], picks: Record<string, [Field, boolean]> = {}): Column[] =>
  readColumns(rows, 0, evidence).map((c) => (picks[c.header] ? { ...c, field: picks[c.header][0], negated: picks[c.header][1] } : c))
const sent = (rows: string[][], picks: Record<string, [Field, boolean]> = {}, decided = new Map<string, 'Y' | 'N'>()) => {
  const b = buildList(rows, 0, chose(rows, picks), undefined, { decided, insurers: evidence.insurers })
  return { b, cell: (row: number, column: string) => b.rows[row][b.columns.indexOf(column)] }
}

interface Heading { heading: string; field: Field | null; read: string; preselect: string }
const HEADINGS = (JSON.parse(readFileSync(resolve(__dirname, '../test/plain-answers.json'), 'utf-8')) as { headings: Heading[] }).headings
const YES_NO_FIELDS: Field[] = ['newPatients', 'children', 'spanish', 'insurer', 'insuranceList']
const cellsFor = (field: Field | null) => (field === 'insuranceList' ? ['Aetna; Medicaid', 'Cigna', 'Tufts']
  : field === null ? ['0+', '18+', 'All ages'] : ['Y', 'N', 'Y'])

describe('the shared headings', () => {
  it.each(HEADINGS.map((h) => [h.heading, h] as const))('%j', (_h, h) => {
    const rows = [['Name', h.heading], ...cellsFor(h.field).map((c, i) => [`Office ${i} Example`, c])]
    const c = col(rows, h.heading)
    // Never read the other way round by the heading alone.
    expect(c.negated).toBeFalsy()
    if (h.read === 'sure') expect([c.field, c.sure]).toEqual([h.field, true])
    else if (h.read === 'not yes/no') {
      expect(YES_NO_FIELDS).not.toContain(c.field)
      expect(c.likely?.[0] && ['newPatients', 'children', 'spanish'].includes(c.likely[0])).toBeFalsy()
    } else {
      // Asked, nothing chosen: not loaded until the person says what a Y (or a plan named) means.
      expect([c.field, c.sure, c.doubt]).toEqual(['skip', false, true])
      expect(c.likely).toContain(h.field)
    }
  })
})

describe('a column read the other way round, as the person chose', () => {
  it('a list of plans NOT taken: each plain name is not taken; a name with its own qualifier is unknown', () => {
    const rows = [['Name', 'Specialty', 'Ins NOT accepted'], ['A Example', 'Cardiology', 'Medicaid, Peach State, No Aetna']]
    const { b, cell } = sent(rows, { 'Ins NOT accepted': ['insuranceList', true] })
    expect(b.columns).toEqual(['name', 'specialty', 'insurer:Medicaid', 'insurer:Peach State', 'insurer:Aetna'])
    expect([cell(0, 'insurer:Medicaid'), cell(0, 'insurer:Peach State'), cell(0, 'insurer:Aetna')]).toEqual(['N', 'N', 'U'])
  })

  it('a Y/N plan column: a plain Y is a no, by the plan it names; anything else unknown', () => {
    const rows = [['Name', 'Specialty', 'Not taking Medicaid'], ['A Example', 'Cardiology', 'Y'], ['B Example', 'Allergy', 'N'],
      ['C Example', 'Allergy', 'N/A']]
    expect(col(rows, 'Not taking Medicaid')).toMatchObject({ field: 'skip', doubt: true, likely: ['skip', 'insurer'] })
    const { b, cell } = sent(rows, { 'Not taking Medicaid': ['insurer', true] })
    expect(b.columns).toContain('insurer:Medicaid')
    expect([cell(0, 'insurer:Medicaid'), cell(1, 'insurer:Medicaid'), cell(2, 'insurer:Medicaid')]).toEqual(['N', 'Y', 'U'])
  })

  it('yes/no fields: only a plain yes or no turns round; blank, unknown and N/A stay unknown', () => {
    const rows = [['Name', 'Specialty', 'Not taking new patients', 'No kids'],
      ['A Example', 'Cardiology', 'Y', 'N'], ['B Example', 'Allergy', 'no', 'yes'], ['C Example', 'Allergy', 'maybe', ''],
      ['D Example', 'Allergy', 'N/A', 'Unknown']]
    const { b, cell } = sent(rows, { 'Not taking new patients': ['newPatients', true], 'No kids': ['children', true] })
    expect([cell(0, 'new patients'), cell(0, 'children')]).toEqual(['No', 'Yes'])
    expect([cell(1, 'new patients'), cell(1, 'children')]).toEqual(['Yes', 'No'])
    expect([cell(2, 'new patients'), cell(2, 'children')]).toEqual(['', ''])
    expect([cell(3, 'new patients'), cell(3, 'children')]).toEqual(['', ''])
    expect(b.doubtful.map((d) => [d.text, d.count])).toEqual([['maybe', 1], ['N/A', 1]])
  })
})

describe('cells by the closed rule', () => {
  it('a yes or no cell is sent as a plain Yes or No, or left blank and counted', () => {
    const rows = [['Name', 'Specialty', 'New patients', 'Children', 'Spanish'],
      ['A Example', 'Cardiology', 'Y - 3 month wait', 'Kids only', 'Sí'],
      ['B Example', 'Allergy', 'N - full until Feb', 'Ages 0+', 'not sure'],
      ['C Example', 'Allergy', 'Closed Saturdays', '0+', 'N/A'],
      ['D Example', 'Allergy', 'No', 'Adults only', 'N/A']]
    const { b, cell } = sent(rows)
    expect(['new patients', 'children', 'Spanish'].map((k) => cell(0, k))).toEqual(['', 'Yes', 'Yes'])
    expect(['new patients', 'children', 'Spanish'].map((k) => cell(1, k))).toEqual(['', '', ''])
    expect(['new patients', 'children', 'Spanish'].map((k) => cell(2, k))).toEqual(['', '', ''])
    expect(['new patients', 'children', 'Spanish'].map((k) => cell(3, k))).toEqual(['No', 'No', ''])
    // Each value once per column, most offices first, to be asked in the review.
    expect(b.doubtful.map((d) => [d.column, d.text, d.count])).toEqual([['Spanish', 'N/A', 2], ['Children', '0+', 1],
      ['Children', 'Ages 0+', 1], ['New patients', 'Closed Saturdays', 1], ['New patients', 'N - full until Feb', 1],
      ['New patients', 'Y - 3 month wait', 1], ['Spanish', 'not sure', 1]])
  })

  it('an entry naming a known plan beside self-pay is asked as that plan, never left out as self-pay', () => {
    const rows = [['Name', 'Specialty', 'Insurance'], ['A Example', 'Therapy', 'Self-pay & Aetna'], ['B Example', 'Therapy', 'Self-pay']]
    const b = buildList(rows, 0, chose(rows, {}), undefined, { insurers: insurerWords(['Aetna', 'Self-pay']) })
    expect(b.doubtful.map((d) => [d.text, d.plan])).toEqual([['Self-pay & Aetna', 'Aetna']])
    expect(b.notes.map((n) => n.reason)).toContainEqual('The insurance cell says “Self-pay”, which names no plan; it was left out.')
  })

  it('the person answers a doubtful value once; it is sent as a plain yes or no on every row with it', () => {
    const rows = [['Name', 'Specialty', 'New patients', 'Medicaid', 'Insurance'],
      ['A Example', 'Cardiology', 'Y - 3 month wait', 'Y - dropped 2025', 'Aetna inactive'],
      ['B Example', 'Allergy', 'Y - 3 month wait', 'Y', 'Aetna']]
    const decided = new Map<string, 'Y' | 'N'>([[doubtKey(2, 'Y - 3 month wait'), 'Y'], [doubtKey(3, 'Y - dropped 2025'), 'N'],
      [doubtKey(4, 'Aetna inactive'), 'N']])
    const before = sent(rows, { Medicaid: ['insurer', false] })
    expect(before.b.doubtful.map((d) => [d.text, d.field, d.plan])).toEqual([['Y - 3 month wait', 'newPatients', undefined],
      ['Aetna inactive', 'insuranceList', 'Aetna'], ['Y - dropped 2025', 'insurer', 'Medicaid']])
    // No new patients answer is plain yet, so the column is not sent at all.
    expect(before.b.columns).not.toContain('new patients')
    expect([before.cell(0, 'insurer:Medicaid'), before.cell(0, 'insurer:Aetna')]).toEqual(['U', 'U'])
    // "Aetna inactive" is Aetna, asked: not a new plan of the clinic's own.
    expect(before.b.columns.filter((c) => c.startsWith('insurer:'))).toEqual(['insurer:Medicaid', 'insurer:Aetna'])
    const { cell } = sent(rows, { Medicaid: ['insurer', false] }, decided)
    expect([cell(0, 'new patients'), cell(1, 'new patients')]).toEqual(['Yes', 'Yes'])
    expect([cell(0, 'insurer:Medicaid'), cell(0, 'insurer:Aetna'), cell(1, 'insurer:Aetna')]).toEqual(['N', 'N', 'Y'])
  })

  it('a lone 0 or 1 is an answer only in a column that holds nothing but 0 and 1', () => {
    const rows = [['Name', 'Specialty', 'Spanish', 'Medicaid'],
      ['A Example', 'Cardiology', '1', '1'], ['B Example', 'Allergy', '0', 'yes']]
    const { b, cell } = sent(rows, { Medicaid: ['insurer', false] })
    expect([cell(0, 'Spanish'), cell(1, 'Spanish')]).toEqual(['Yes', 'No'])
    expect([cell(0, 'insurer:Medicaid'), cell(1, 'insurer:Medicaid')]).toEqual(['U', 'Y'])
    expect(b.doubtful.map((d) => d.text)).toEqual(['1'])
  })

  it('a plan named with a plain no is not taken; one with any other qualifier is unknown with a note; never taken', () => {
    const rows = [['Name', 'Specialty', 'Insurance'],
      ['A Example', 'Cardiology', 'Aetna; No Medicaid; BCBS (no HMO)'], ['B Example', 'Allergy', 'All except Medicaid; Cigna - pending']]
    const { b, cell } = sent(rows)
    expect(b.columns).toEqual(['name', 'specialty', 'insurer:Aetna', 'insurer:Medicaid', 'insurer:BCBS', 'insurer:Cigna'])
    expect([cell(0, 'insurer:Aetna'), cell(0, 'insurer:Medicaid'), cell(0, 'insurer:BCBS')]).toEqual(['Y', 'N', 'U'])
    expect([cell(1, 'insurer:Medicaid'), cell(1, 'insurer:Cigna')]).toEqual(['N', 'U'])
    expect(b.notes.find((n) => n.row === 2)?.reason).toMatch(/“BCBS \(no HMO\)”, which is not a plain plan name, so BCBS is left unknown/)
    expect(b.doubtful.map((u) => u.text)).toEqual(['BCBS (no HMO)', 'Cigna - pending'])
  })

  it('one column says taken and another not taken: unknown, and listed', () => {
    const rows = [['Name', 'Specialty', 'Accepts', 'Ins NOT accepted'], ['A Example', 'Cardiology', 'Medicaid, Aetna', 'Medicaid']]
    const { b, cell } = sent(rows, { 'Ins NOT accepted': ['insuranceList', true] })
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
  const cell = (b: ReturnType<typeof buildList>, name: string, column: string) => {
    const r = b.rows.find((x) => x.includes(name))!
    return r[b.columns.indexOf(column)]
  }

  it('asks what "Ins NOT accepted" means, with nothing chosen; reads "Dr. / Facility" as an office or a doctor', () => {
    expect(cols.find((c) => c.header === 'Ins NOT accepted')).toMatchObject({ field: 'skip', sure: false, doubt: true })
    expect(cols.find((c) => c.header === 'Dr. / Facility')?.field).toBe('nameOrDoctor')
    expect(cols.find((c) => c.header === 'Accepts')).toMatchObject({ field: 'insuranceList', sure: true })
    // Until it is answered, none of its plans is loaded as taken.
    const b = buildList(rows, h, cols)
    expect(cell(b, 'Dr. Lee Ames (example)', 'insurer:Medicaid')).not.toBe('Y')
  })

  it('once the person says its plans are not taken: Medicaid not taken on the first row, Peach State not at Example Womens Health', () => {
    const b = buildList(rows, h, cols.map((c) => (c.header === 'Ins NOT accepted' ? { ...c, field: 'insuranceList' as Field, negated: true } : c)))
    expect(cell(b, 'Dr. Lee Ames (example)', 'insurer:Medicaid')).toBe('N')
    expect(cell(b, 'Example Womens Health', 'insurer:Peach State')).toBe('N')
    expect(cell(b, 'Example Womens Health', 'insurer:Medicaid')).toBe('Y')
    // "N - full until Feb" is not a plain no: asked in the review, unknown until answered.
    expect(cell(b, 'Example Womens Health', 'new patients')).toBe('')
    expect(b.doubtful.some((d) => d.text === 'N - full until Feb' && d.field === 'newPatients')).toBe(true)
  })
})
