import { describe, expect, it } from 'vitest'
import {
  HEADER_ROW, NAME_ONLY, PLACE_UNSPLIT, SHEET_SPECIALTY, TOTALS_ROW, allSheets, buildList, fieldOfHeader, findHeader,
  guessField, insurerWords, leftOutCsv, planHeading, readColumns, splitPlace, tagWords, type Field,
} from './listColumns'

/**
 * How a front desk heads its columns: abbreviations, punctuation, questions, Spanish, line breaks, an EHR's
 * export names. Each heading is read as the field it means, or (for a plan or a heading that says nothing) as no
 * field by itself.
 */
const HEADINGS: [string, Field | null][] = [
  // The office's name
  ['Practice Name', 'name'], ['PRACTICE NAME', 'name'], ['Practice Nm', 'name'], ['Office', 'name'],
  ['Office Name:', 'name'], ['Name', 'name'], ['Provider', 'name'], ['Provider Name', 'name'], ['PROV_NAME', 'name'],
  ['Clinic', 'name'], ['Facility Name', 'name'], ['Referral To', 'name'], ['Refer to', 'name'],
  ['Specialist Office', 'name'], ['Site Name', 'name'], ['Location Name', 'name'], ['Dept Name', 'name'],
  ['Nombre', 'name'], ['Name of Practice', 'name'], ['Business Name', 'name'], ['Practice\nName', 'name'],
  ['Organization Name', 'name'], ['Group Name', 'name'], ['Doctor', 'doctor'],
  // Specialty and subspecialty
  ['Specialty', 'specialty'], ['Speciality', 'specialty'], ['Provider Type', 'specialty'], ['Spec.', 'specialty'],
  ['SPCLTY', 'specialty'], ['Dept', 'specialty'], ['Department', 'specialty'], ['Type of Practice', 'specialty'],
  ['Especialidad', 'specialty'], ['Specialty Desc', 'specialty'], ['SPECIALTY_DESCRIPTION', 'specialty'],
  ['Primary Specialty', 'specialty'], ['Kind of doctor', 'specialty'], ['Service Line', 'specialty'],
  ['Subspecialty', 'subspecialty'], ['Sub-Specialty', 'subspecialty'], ['Area of Focus', 'subspecialty'],
  ['Clinical Focus', 'subspecialty'],
  // Tags
  ['Services', 'tags'], ['Services Offered', 'tags'], ['Procedures', 'tags'], ['Conditions Treated', 'tags'],
  ['Tests offered', 'tags'], ['Special Services', 'tags'], ['Servicios', 'tags'], ['Keywords', 'tags'],
  ['Tags', 'tags'], ['What they do', 'tags'],
  // Places
  ['City', 'town'], ['Town', 'town'], ['City/Town', 'town'], ['CITY_NAME', 'town'], ['Ciudad', 'town'],
  ['State', 'state'], ['ST', 'state'], ['St.', 'state'], ['State Code', 'state'], ['Estado', 'state'],
  ['Location', 'townState'], ['City, State', 'townState'], ['City/State', 'townState'], ['City St Zip', 'townState'],
  ['Town & State', 'townState'], ['Office Location', 'townState'], ['CSZ', 'townState'],
  ['Full Address', 'address'], ['Office Address', 'address'], ['Mailing Address', 'address'],
  ['Practice Address', 'address'], ['Dirección', 'address'],
  ['Address', 'street'], ['Street', 'street'], ['Street Address', 'street'], ['Address 1', 'street'],
  ['ADDR_LINE_1', 'street'], ['Address Line 1', 'street'], ['Addr1', 'street'],
  ['Address 2', 'street2'], ['ADDR_LINE_2', 'street2'], ['Suite', 'street2'], ['Ste #', 'street2'],
  ['Suite/Unit', 'street2'], ['Bldg', 'street2'], ['Floor', 'street2'],
  ['County', 'county'], ['Parish', 'county'], ['Cnty', 'county'],
  ['Zip', 'postal'], ['ZIP Code', 'postal'], ['Zip+4', 'postal'], ['Postal Code', 'postal'], ['ZIP_CD', 'postal'],
  ['Código Postal', 'postal'],
  // Phone and fax
  ['Phone', 'phone'], ['Phone #', 'phone'], ['Tel', 'phone'], ['Tel.', 'phone'], ['Telephone', 'phone'],
  ['Main Phone', 'phone'], ['Scheduling Phone', 'phone'], ['Appt Line', 'phone'], ['Teléfono', 'phone'],
  ['PHONE_NBR', 'phone'], ['Office Phone Number', 'phone'], ['Ph', 'phone'], ['Referral Phone', 'phone'],
  ['Fax', 'fax'], ['Fax #', 'fax'], ['FAX_NBR', 'fax'], ['Referral Fax', 'fax'], ['Fax referrals to', 'fax'],
  ['Main Office Fax', 'fax'], ['Fx', 'fax'],
  ['Tel / Fax', 'phoneFax'], ['Phone/Fax', 'phoneFax'], ['Phone & Fax', 'phoneFax'], ['Contact', 'phoneFax'],
  ['Contact Info', 'phoneFax'], ['Ph/Fx', 'phoneFax'], ['Phone\nFax', 'phoneFax'],
  ['Website', 'website'], ['Web Site', 'website'], ['URL', 'website'], ['www', 'website'], ['Página Web', 'website'],
  // Yes and no questions
  ['Accepting New Pts?', 'newPatients'], ['Accepting New Patients?', 'newPatients'], ['New Pts (Y/N)', 'newPatients'],
  ['Taking new patients?', 'newPatients'], ['NP?', 'newPatients'], ['Open Panel', 'newPatients'],
  ['Panel Status', 'newPatients'], ['Nuevos Pacientes', 'newPatients'], ['ACCEPTING_NEW_PT_YN', 'newPatients'],
  ['Kids?', 'children'], ['Peds?', 'children'], ['Pediatric', 'children'], ['Sees Children?', 'children'],
  ['Niños', 'children'], ['PEDI_YN', 'children'], ['Kids (Y/N)', 'children'],
  ['Habla Español', 'spanish'], ['Se Habla Español?', 'spanish'], ['Spanish', 'spanish'],
  ['Spanish Speaking?', 'spanish'], ['Español', 'spanish'], ['Bilingual (Spanish)', 'spanish'],
  ['SPANISH_YN', 'spanish'],
  // The wait and the ages; "Age" alone may be a patient's
  ['Wait time', 'waitTime'], ['WAIT_TIME', 'waitTime'], ['Wait', 'waitTime'], ['Booking delay', 'waitTime'],
  ['New patient wait', 'waitTime'], ['Waitlist', null], ['Wait (weeks)', null], ['Next available', null],
  ['Ages Seen', 'agesSeen'], ['Ages', 'agesSeen'], ['Age range', 'agesSeen'], ['Ages accepted', 'agesSeen'], ['Age', null],
  // Insurance
  ['Ins. Accepted', 'insuranceList'], ['Insurance', 'insuranceList'], ['Insurances Accepted', 'insuranceList'],
  ['Insurance Taken', 'insuranceList'], ['Plans Accepted', 'insuranceList'], ['Payers', 'insuranceList'],
  ['Accepted Insurance', 'insuranceList'], ['Health Plans', 'insuranceList'], ['Seguros', 'insuranceList'],
  ['In-Network', 'insuranceList'], ['INS_ACCEPTED', 'insuranceList'], ['Participating Plans', 'insuranceList'],
  ['Insurance\nAccepted', 'insuranceList'],
  // Headings that name no field by themselves (a plan is told by its cells, a note never loads)
  ['Takes Medicaid?', null], ['Sunshine Health', null], ['Aetna', null], ['Comments', null],
  ['Notes', null], ['NOTES_TXT', null], ['Last Updated', null], ['ID', null], ['Rating', null], ['__proto__', null],
  ['constructor', null], ['toString', null], ['hasOwnProperty', null], ['', null], ['?', null],
]

describe('a front desk’s column headings', () => {
  it(`reads ${HEADINGS.length} headings as the field each means`, () => {
    expect(HEADINGS.length).toBeGreaterThanOrEqual(150)
    const read = HEADINGS.map(([h]) => [h, fieldOfHeader(h)])
    expect(read).toEqual(HEADINGS)
  })

  it('a plan heading written as a question is read by its plain words', () => {
    expect(planHeading('Takes Medicaid?')).toBe('Medicaid')
    expect(planHeading('Accepts Aetna?')).toBe('Aetna')
    expect(planHeading('In-network with Tufts?')).toBe('Tufts')
    expect(planHeading('¿Aceptan Medicaid?')).toBe('Medicaid')
    expect(planHeading('Medicare (Y/N)')).toBe('Medicare')
    expect(planHeading('Sunshine Health')).toBe('Sunshine Health')
  })
})

describe('the cells are evidence', () => {
  const known = { tags: tagWords(['EKG', 'Stress Test', 'MRI', 'CT Scan', 'Ultrasound', 'Colonoscopy']),
    insurers: insurerWords(['Aetna', 'Cigna', 'Humana', 'Florida Blue']) }

  it('a column of insurer names is a list of plans, whatever it is called; one of tags is a tags list', () => {
    expect(guessField('Services', ['Aetna, Cigna', 'Humana Medicare; BCBS', 'Medicaid'], known)).toBe('insuranceList')
    expect(guessField('Accepted', ['Aetna, Cigna', 'UHC, Medicare', 'Florida Blue'], known)).toBe('insuranceList')
    expect(guessField('Services', ['EKG; stress test', 'CT, MRI, Ultrasound', 'colonoscopy'], known)).toBe('tags')
    expect(guessField('Offered', ['EKG; stress test', 'CT, MRI, Ultrasound', 'colonoscopy'], known)).toBe('tags')
    // A list column of Y and N is one plan.
    expect(guessField('Insurance', ['Y', 'N', 'Y'], known)).toBe('insurer')
    expect(guessField('Takes Medicaid?', ['Y', 'N', 'yes'], known)).toBe('insurer')
  })

  it('a place column is read by what its cells hold', () => {
    expect(guessField('Location', ['100 Sample St, Suite 4, Tampa, FL 33602', '9 Example Ave, Miami, FL 33130'])).toBe('address')
    expect(guessField('Location', ['St Pete', 'Key West FL', 'Jacksonville Beach, FL 32250'])).toBe('townState')
    expect(guessField('City', ['Tampa', 'Miami'])).toBe('town')
  })
})

describe('a place in one cell', () => {
  it('is split on its own: street, suite, town, state, ZIP', () => {
    const cases: [string, Partial<NonNullable<ReturnType<typeof splitPlace>>>][] = [
      ['100 Sample St, Suite 4, Tampa, FL 33602', { street: '100 Sample St, Suite 4', town: 'Tampa', state: 'FL', postal: '33602' }],
      ['St Pete', { street: '', town: 'St Pete', state: '', postal: '' }],
      ['Ft. Lauderdale', { town: 'Ft. Lauderdale', state: '' }],
      ['Key West FL', { town: 'Key West', state: 'FL' }],
      ['Jacksonville Beach, FL 32250', { town: 'Jacksonville Beach', state: 'FL', postal: '32250' }],
      ['Valdosta, Georgia', { town: 'Valdosta', state: 'GA' }],
      ['Springfield FL', { town: 'Springfield', state: 'FL' }],
      ['12 Main St\nWest Warwick, Rhode Island 02893-1234', { street: '12 Main St', town: 'West Warwick', state: 'RI', postal: '02893-1234' }],
      ['Providence RI 02903', { town: 'Providence', state: 'RI', postal: '02903' }],
    ]
    for (const [cell, want] of cases) expect(splitPlace(cell), cell).toMatchObject(want)
  })

  it('never makes a town of a part with a street number or a suite', () => {
    expect(splitPlace('100 Sample St')).toMatchObject({ street: '100 Sample St', town: '' })
    expect(splitPlace('Suite 4, FL')).toMatchObject({ street: 'Suite 4', town: '', state: 'FL' })
    expect(splitPlace('100 Sample St Tampa FL 33602')).toMatchObject({ town: '', state: 'FL', postal: '33602' })
    expect(splitPlace('PO Box 12, Miami, FL')).toMatchObject({ street: 'PO Box 12', town: 'Miami', state: 'FL' })
    expect(splitPlace('')).toBeNull()
  })

  it('a place that cannot be split needs a look; it never becomes a town', () => {
    const rows = [['Name', 'Location', 'Phone'], ['Bay Example', '100 Sample St Tampa FL 33602', '813-555-0100'],
      ['Gulf Example', 'Tampa, FL', '813-555-0101']]
    const list = buildList(rows, 0, readColumns(rows, 0))
    expect(list.skipped).toEqual([{ row: 2, reason: PLACE_UNSPLIT }])
    expect(list.rows.map((r) => r[list.columns.indexOf('town')])).toEqual(['Tampa'])
  })
})

describe('rows that are not offices', () => {
  it('totals, the column names again and a name alone need a look', () => {
    const rows = [['Practice Name', 'Specialty', 'City', 'Phone'],
      ['Bay Example', 'Cardiology', 'Tampa', '813-555-0100'],
      ['Practice Name', 'Specialty', 'City', 'Phone'],
      ['Gulf Example', '', '', ''],
      ['TOTAL', '12', '', ''],
      ['Grand total:', '', '', ''],
      ['Shore Example', 'Dermatology', 'Miami', ''],
      ['Total records: 9', '', '', ''],
      ['Total Care Example', 'Pediatrics', 'Ocala', '']]
    const list = buildList(rows, 0, readColumns(rows, 0))
    expect(list.skipped).toEqual([
      { row: 3, reason: HEADER_ROW }, { row: 4, reason: NAME_ONLY }, { row: 5, reason: TOTALS_ROW }, { row: 6, reason: TOTALS_ROW },
      { row: 8, reason: TOTALS_ROW },
    ])
    // An office whose name starts with "Total" is an office.
    expect(list.fileRows).toEqual([2, 7, 9])
  })
})

describe('two columns that answer one plan', () => {
  it('are sent as one, combined where they agree and unknown where they differ', () => {
    const rows = [['Name', 'Town', 'State', 'Takes Medicaid?', 'Ins. Accepted'],
      ['A Example', 'Tampa', 'FL', 'Y', 'Medicaid, Aetna'],
      ['B Example', 'Miami', 'FL', 'N', 'Medicaid'],
      ['C Example', 'Ocala', 'FL', 'N', 'Aetna'],
      ['D Example', 'Doral', 'FL', '', 'Self pay only']]
    const list = buildList(rows, 0, readColumns(rows, 0, { insurers: insurerWords([]) }))
    expect(list.problem).toBeNull()
    expect(list.columns.filter((c) => c.startsWith('insurer:'))).toEqual(['insurer:Medicaid', 'insurer:Aetna'])
    expect(list.combined).toEqual([{ plan: 'Medicaid', columns: ['Takes Medicaid?', 'Ins. Accepted'] }])
    const medicaid = list.columns.indexOf('insurer:Medicaid')
    expect(list.rows.map((r) => r[medicaid])).toEqual(['Y', 'U', 'N', ''])
    expect(list.notes).toEqual([
      { row: 3, reason: 'Two columns answer Medicaid differently on this row, so it is left unknown.' },
      { row: 5, reason: 'The insurance cell says “Self pay only”, which names no plan; it was left out.' },
    ])
  })
})

describe('headings such as __proto__ and constructor', () => {
  it('are only headings', () => {
    // Asked, and answered as plans by the person.
    const rows = [['Name', 'Town', 'State', 'Aetna', '__proto__', 'constructor', 'Medicaid', 'Ins'], ['A Example', 'Tampa', 'FL', 'Y', 'Y', 'N', 'N', 'toString, __proto__']]
    const cols = readColumns(rows, 0, { insurers: insurerWords([]) })
    expect(cols.filter((c) => !c.sure).map((c) => c.header)).toEqual(['__proto__', 'constructor'])
    const list = buildList(rows, 0, cols.map((c) => (!c.sure ? { ...c, field: 'insurer' as const } : c)))
    expect(list.problem).toBeNull()
    expect(list.columns).toEqual(['name', 'town', 'state', 'insurer:Aetna', 'insurer:__proto__', 'insurer:constructor', 'insurer:Medicaid', 'insurer:toString'])
    expect(list.rows[0].slice(3)).toEqual(['Y', 'Y', 'N', 'N', 'Y'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('two header rows, with insurer groups above', () => {
  it('a name below that is only a line takes its group in front; a name of its own stays', () => {
    const rows = [['', '', '', 'Aetna', 'Aetna', 'Tufts', 'Tufts', 'Medicaid plans'],
      ['Practice', 'City', 'State', 'Commercial', 'Medicare', 'Commercial', 'Medicaid', 'Neighborhood Example Health'],
      ['A Example', 'Boston', 'MA', 'Y', 'N', 'Y', 'Y', 'N']]
    const header = findHeader(rows)
    expect(header).toBe(1)
    const cols = readColumns(rows, header, { insurers: insurerWords(['Tufts']) })
    expect(cols.map((c) => [c.header, c.field])).toEqual([['Practice', 'name'], ['City', 'town'], ['State', 'state'],
      ['Aetna Commercial', 'insurer'], ['Aetna Medicare', 'insurer'], ['Tufts Commercial', 'insurer'], ['Tufts Medicaid', 'insurer'],
      ['Neighborhood Example Health', 'insurer']])
  })

  it('a title row above is not a group', () => {
    const rows = [['Our referral list', 'Our referral list', ''], ['Practice', 'City', 'Aetna'], ['A Example', 'Boston', 'Y']]
    expect(readColumns(rows, 1).map((c) => c.header)).toEqual(['Practice', 'City', 'Aetna'])
  })
})

describe('a workbook of one sheet per specialty', () => {
  const sheet = (name: string, rows: string[][], hidden = false) =>
    ({ name, rows, rowNumbers: rows.map((_, i) => i + 1), filled: rows.flat().filter(Boolean).length, hidden })

  it('is read as one list; the sheet’s name fills the specialty; each row keeps its sheet and row', () => {
    const together = allSheets([
      sheet('Cardiology', [['Practice', 'City', 'Phone'], ['A Example', 'Tampa', '813-555-0100'], ['B Example', 'Miami', '305-555-0100']]),
      sheet('Dermatology', [['Title row', '', ''], ['Practice', 'City', 'Fax'], ['C Example', 'Ocala', '352-555-0100']]),
      sheet('Old', [['Practice', 'City'], ['D Example', 'Doral']], true),
    ])!
    expect(together.name).toBe('All 2 sheets')
    expect(together.rows[0]).toEqual(['Practice', 'City', 'Phone', 'Fax', SHEET_SPECIALTY])
    expect(together.rows.slice(1)).toEqual([
      ['A Example', 'Tampa', '813-555-0100', '', 'Cardiology'], ['B Example', 'Miami', '305-555-0100', '', 'Cardiology'],
      ['C Example', 'Ocala', '', '352-555-0100', 'Dermatology']])
    expect(together.origin[3]).toEqual({ sheet: 'Dermatology', row: 3 })
    const cols = readColumns(together.rows, 0)
    expect(cols.find((c) => c.header === SHEET_SPECIALTY)?.field).toBe('specialty')
  })

  it('a sheet that is not a list is left out; one list alone is not joined', () => {
    expect(allSheets([sheet('Offices', [['Practice', 'City', 'Phone'], ['A Example', 'Tampa', '813-555-0100']]),
      sheet('Read me', [['How to use this file'], ['Add a row per office']])])).toBeNull()
    const together = allSheets([
      sheet('Read me', [['How to use this file'], ['Add a row per office']]),
      sheet('Cardiology', [['Practice', 'City'], ['A Example', 'Tampa']]),
      sheet('Dermatology', [['Practice', 'City'], ['B Example', 'Miami']])])!
    expect(together.name).toBe('All 2 sheets')
    expect(together.rows.map((r) => r[0])).toEqual(['Practice', 'A Example', 'B Example'])
  })
})

describe('the rows to fix', () => {
  it('are named by their row in the file, or by their sheet', () => {
    const rows = [['Name', 'Town'], ['TOTAL', '']]
    const csv = leftOutCsv(rows, readColumns(rows, 0), [{ row: 7, reason: 'A totals row, not an office.' }], [1, 7], (n) => `Row ${n} of Cardiology`)
    expect(csv.split('\r\n')[1]).toBe('Row 7 of Cardiology,"A totals row, not an office.",TOTAL,')
  })
})
