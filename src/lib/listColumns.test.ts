import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DecompressionStream, ReadableStream } from 'node:stream/web'
import { readWorkbook } from './spreadsheet'
import {
  MAX_LISTED_PLANS, MAX_ROWS, NOTES_REASON, buildList, csvCell, findHeader, guessField, insuranceNames, insurerMark, insurerWords, leftOutCsv, phoneNumbers,
  readColumns, rowWords, sampleCsv, splitAddress, splitPlace, splitTownState, zipText, type Column,
} from './listColumns'
import { readCsv } from './spreadsheet'

Object.assign(globalThis, { DecompressionStream, ReadableStream })

/** The columns a server names since it takes them. */
const NEWER = ['wait time', 'ages seen']

const messySheet = async () => {
  const book = await readWorkbook(new Uint8Array(readFileSync(resolve(__dirname, '../test/sheets/messy-referral-list.xlsx'))), 'x.xlsx')
  return book.sheets[0]
}

describe('the columns of a messy spreadsheet', () => {
  it('finds the header under the title rows and reads each column as its field', async () => {
    const sheet = await messySheet()
    const rows = sheet.rows
    const header = findHeader(rows)
    // Row 4 of the file (a blank row above it is not kept).
    expect(sheet.rowNumbers![header]).toBe(4)
    const cols = readColumns(rows, header)
    expect(Object.fromEntries(cols.map((c) => [c.header, c.field]))).toEqual({
      'Practice Name': 'name', Specialty: 'specialty', 'Street Address': 'street', Suite: 'street2',
      'City, State': 'townState', Zip: 'postal', 'Phone / Fax': 'phoneFax', 'Accepting New Pts?': 'newPatients',
      'Peds?': 'children', Spanish: 'spanish', Website: 'website', 'Example Health Plan': 'skip',
      'Harbor Example Plan': 'skip', Notes: 'skip',
    })
    // Plans of the clinic's own, by headings the standard list does not know: asked, nothing chosen.
    expect(cols.filter((c) => c.doubt).map((c) => c.header)).toEqual(['Example Health Plan', 'Harbor Example Plan'])
    const notes = cols.find((c) => c.header === 'Notes')!
    expect(notes.locked).toBe(NOTES_REASON)
    expect(cols[0].samples).toEqual(['Harborview Cardiology Example', 'Bayside Dermatology Example', 'Mill River Eye Example'])
  })

  it('sends only the chosen columns, split and cleaned, numbered by their row in the file', async () => {
    const sheet = await messySheet()
    const rows = sheet.rows
    const header = findHeader(rows)
    // The person answers the two plan columns: a Y is that plan taken.
    const cols = readColumns(rows, header).map((c) => (c.doubt ? { ...c, field: 'insurer' as const } : c))
    const list = buildList(rows, header, cols, sheet.rowNumbers)
    expect(list.columns).toEqual(['name', 'specialty', 'street', 'town', 'state', 'postal code', 'phone', 'fax',
      'website', 'new patients', 'children', 'Spanish', 'insurer:Example Health Plan', 'insurer:Harbor Example Plan'])
    expect(list.fileRows).toEqual([5, 6, 7, 9, 10, 11, 12, 13, 14, 15])
    const row = (fileRow: number) => Object.fromEntries(list.columns.map((c, i) => [c, list.rows[list.fileRows.indexOf(fileRow)][i]]))
    expect(row(5)).toMatchObject({ name: 'Harborview Cardiology Example', street: '100 Example Way, Suite 2', town: 'Providence',
      state: 'RI', 'postal code': '02903', phone: '401-555-0101', fax: '401-555-0102', 'new patients': 'Yes',
      'insurer:Example Health Plan': 'Y', 'insurer:Harbor Example Plan': 'N' })
    expect(row(6)).toMatchObject({ town: 'Providence', phone: '401-555-0103', fax: '' })
    expect(row(7)).toMatchObject({ name: 'Mill River Eye Example', phone: '401-555-0105', fax: '401-555-0106' })
    expect(row(9)).toMatchObject({ 'postal code': '02910', town: 'Cranston' })
    expect(row(11)).toMatchObject({ name: '=1+1' })
    expect(row(14)).toMatchObject({ phone: '401-555-0115', fax: '401-555-0116' })
    // The notes column's text is never sent, and so never checked as a cell.
    expect(JSON.stringify(list.rows)).not.toContain('DOB')
    expect(list.patientRows).toEqual([])
    expect(list.problem).toBeNull()
  })
})

describe('cells', () => {
  it('addresses, towns, phones, ZIPs and insurance marks', () => {
    expect(splitAddress('12 Main St, Suite 4, Providence, RI 02903')).toEqual(
      { street: '12 Main St, Suite 4', town: 'Providence', state: 'RI', postal: '02903' })
    expect(splitAddress('12 Main St\nWest Warwick, Rhode Island 02893-1234')).toEqual(
      { street: '12 Main St', town: 'West Warwick', state: 'RI', postal: '02893-1234' })
    expect(splitAddress('12 Main St')).toBeNull()
    expect(splitTownState('Providence, RI')).toEqual({ town: 'Providence', state: 'RI', postal: undefined })
    expect(splitTownState('East Providence RI 02914')).toEqual({ town: 'East Providence', state: 'RI', postal: '02914' })
    expect(splitTownState('Providence')).toEqual({ town: 'Providence' })
    expect(phoneNumbers('Ph (401) 555-0100 ext 12; Fax: 401.555.0101')).toEqual([
      { number: '401-555-0100 x12', label: 'phone' }, { number: '401-555-0101', label: 'fax' }])
    expect(phoneNumbers('+1 401 555 0100')).toEqual([{ number: '401-555-0100', label: '' }])
    expect(zipText('2903')).toBe('02903')
    expect(zipText('029031234')).toBe('02903-1234')
    expect(['Yes', 'x', '✓', 'no', '', '?', 'maybe', 'N/A', 'Y - except HMO'].map((c) => insurerMark(c))).toEqual(['Y', 'Y', 'Y', 'N', '', 'U', 'U', 'U', null])
    expect(rowWords([9, 4])).toBe('rows 4 and 9')
    expect(rowWords([1, 2, 3, 4, 5, 6, 7])).toBe('rows 1, 2, 3, 4, 5 and 2 more')
  })

  it('reads "Address" holding whole addresses as a full address; a Y/N column is a plan only when its heading says so', () => {
    expect(guessField('Address', ['1 A St, Providence, RI 02903', '2 B St, Warwick, RI 02886'])).toBe('address')
    expect(guessField('Address', ['1 A St', '2 B St'])).toBe('street')
    expect(guessField('Location', ['Providence, RI', 'Warwick, RI'])).toBe('townState')
    expect(guessField('Tidewell Health Plan', ['Y', 'N', ''])).toBe('insurer')
    expect(guessField('Tidewell Example', ['Y', 'N', ''])).toBe('skip')
    expect(guessField('Referral needed?', ['Y', 'N', ''])).toBe('skip')
    expect(guessField('Comments', ['Y'])).toBe('skip')
    expect(guessField('Phone #', ['401-555-0100'])).toBe('phone')
  })
})

const plain = (text: string) => readCsv(text)

describe('patient information, long cells, too many rows', () => {
  const header = 'Name,Town,State,Phone,Specialty'
  it('names every row that looks like it holds patient information, in any sent column, never the value', () => {
    for (const col of [0, 1, 3, 4]) {
      const r = ['Example A', 'Providence', 'RI', '401-555-0100', 'Cardiology']
      r[col] = 'DOB: 01/02/1990'
      const rows = plain(`${header}\nExample B,Cranston,RI,401-555-0101,Urology\n${r.map(csvCell).join(',')}\n`)
      const list = buildList(rows, 0, readColumns(rows, 0))
      expect(list.patientRows).toEqual([3])
    }
  })

  it('a cell over 200 characters leaves its row out, with its reason; over 5,000 rows is refused plainly', () => {
    const rows = plain(`${header}\n${'x'.repeat(201)},Providence,RI,,\nOk Example,Providence,RI,,\n`)
    const list = buildList(rows, 0, readColumns(rows, 0))
    expect(list.skipped).toEqual([{ row: 2, reason: 'A cell is longer than 200 characters.' }])
    expect(list.fileRows).toEqual([3])
    const many = [['Name', 'Town'], ...Array.from({ length: MAX_ROWS + 1 }, (_, i) => [`Example ${i}`, 'Providence'])]
    expect(buildList(many, 0, readColumns(many, 0)).problem).toMatch(/^This spreadsheet has 5,001 rows\. Up to 5,000/)
  })

  it('a 5,000-row list fits in one request', () => {
    const many = [['Name', 'Specialty', 'Town', 'State', 'Phone', 'ZIP'],
      ...Array.from({ length: MAX_ROWS }, (_, i) => [`Example Practice ${i}`, 'Family Medicine', 'Providence', 'RI', `401-555-${String(i).padStart(4, '0')}`, '02903'])]
    const list = buildList(many, 0, readColumns(many, 0))
    expect(list.rows).toHaveLength(MAX_ROWS)
    expect(new TextEncoder().encode(JSON.stringify({ columns: list.columns, rows: list.rows })).length).toBeLessThan(980_000)
  })
})

describe('the files a person downloads', () => {
  it.each(['=1+1', '  =1+1', ' +SUM(A1)', '\t-2', ' @cmd', '\u00a0=HYPERLINK("x")', '\uff1d1+1'])('a formula after spaces stays text: %j', (cell) => {
    expect(csvCell(cell).replace(/^"/, '').startsWith("'")).toBe(true)
  })

  it('the rows left out, with the reason first; a formula-like cell stays text', () => {
    const rows = plain('Name,Town\n=1+1,Atlantis\nOk,Providence\n')
    const cols: Column[] = readColumns(rows, 0)
    const csv = leftOutCsv(rows, cols, [{ row: 2, reason: 'The town was not found in Rhode Island.' }])
    expect(csv).toBe('﻿Row in your file,Why it was left out,Name,Town\r\n2,The town was not found in Rhode Island.,\'=1+1,Atlantis\r\n')
  })

  it.each([[NEWER, 15], [undefined, 13]])('the sample spreadsheet loads as it is: every column recognized, invented 555 numbers only (server columns: %j)', (columns, count) => {
    const rows = readCsv(sampleCsv(columns).slice(1))
    const cols = readColumns(rows, findHeader(rows), { insurers: insurerWords([]), columns })
    expect(cols).toHaveLength(count)
    expect(cols.filter((c) => c.field === 'skip' || !c.sure)).toEqual([])
    const list = buildList(rows, 0, cols)
    expect(list.skipped).toEqual([])
    expect(list.problem).toBeNull()
    expect(list.rows.every((r) => r[list.columns.indexOf('phone')].includes('-555-'))).toBe(true)
  })
})

describe('An insurance column that lists plans by name', () => {
  it('is recognized by its heading when its cells hold names, not Y and N', () => {
    expect(guessField('Insurance', ['Aetna; Medicaid', 'Tufts'])).toBe('insuranceList')
    expect(guessField('Plans accepted', ['Aetna, Tufts'])).toBe('insuranceList')
    expect(guessField('Example Health Plan', ['Y', 'N'])).toBe('insurer')
  })

  it('splits on semicolons, commas, bars and line breaks', () => {
    expect(insuranceNames('Aetna; Medicaid,Tufts | Neighborhood\nMedicare  Advantage')).toEqual(
      ['Aetna', 'Medicaid', 'Tufts', 'Neighborhood', 'Medicare Advantage'])
  })

  it('becomes one Y column per plan named, yes on each row that names it, blank elsewhere', () => {
    const rows = [['Name', 'Insurance', 'Tufts'], ['Harbor Example', 'Aetna; medicaid', 'N'], ['Bay Example', 'Medicaid, tufts', '']]
    const list = buildList(rows, 0, readColumns(rows, 0, { insurers: insurerWords(['Tufts']) }))
    expect(list.columns).toEqual(['name', 'insurer:Tufts', 'insurer:Aetna', 'insurer:Medicaid'])
    // A name a Y/N column already has is that column: the list's yes is added to it.
    expect(list.rows).toEqual([['Harbor Example', 'N', 'Y', 'Y'], ['Bay Example', 'Y', '', 'Y']])
  })

  it('stops with one sentence when a column names more plans than can be loaded at once', () => {
    const rows = [['Name', 'Insurance'], ...Array.from({ length: MAX_LISTED_PLANS + 1 }, (_, i) => [`Office ${i}`, `Plan ${i}`])]
    expect(buildList(rows, 0, readColumns(rows, 0)).problem).toMatch(/names 61 different plans/)
  })
})

describe('Cells written another way', () => {
  it('are sent in one form and counted per kind, with the first as an example', () => {
    const rows = [['Name', 'State', 'Phone', 'ZIP'], ['A', 'Ohio', '(614) 555-0100', '43215'], ['B', 'Oh.', '614.555.0101', '432151234'],
      ['C', 'OH', '614-555-0102', '43215']]
    const list = buildList(rows, 0, readColumns(rows, 0))
    expect(list.rows.map((r) => r[list.columns.indexOf('state')])).toEqual(['OH', 'OH', 'OH'])
    expect(list.formats.state).toEqual({ count: 2, from: 'Ohio', to: 'OH' })
    expect(list.formats.phone).toEqual({ count: 2, from: '(614) 555-0100', to: '614-555-0100' })
    expect(list.formats.postal).toEqual({ count: 1, from: '432151234', to: '43215-1234' })
  })
})

describe('A ZIP code that lost its first zero', () => {
  const load = (rows: string[][], given = {}) => {
    const built = buildList(rows, 0, readColumns(rows, 0), undefined, given)
    return { ...built, zips: built.rows.map((r) => r[built.columns.indexOf('postal code')] ?? '') }
  }
  const sheet = [['Name', 'Town', 'State', 'ZIP'], ['A', 'Warwick', 'RI', '2886'], ['B', 'Boston', 'Massachusetts', '21081234'],
    ['C', 'Bangor', 'ME', '04401'], ['D', 'Columbus', 'OH', '4321'], ['E', 'Akron', 'OH', '4321'], ['F', 'Dover', 'NH', '2886']]

  it('gets it back where the state has that ZIP, and is counted', () => {
    const got = load(sheet)
    expect(got.zips.slice(0, 3)).toEqual(['02886', '02108-1234', '04401'])
    expect(got.zeros).toEqual({ count: 2, from: '2886', to: '02886' })
    expect(got.formats.postal).toBeUndefined()
  })

  it('is left blank and asked where the state has no such ZIP, once per value and state', () => {
    const got = load(sheet)
    expect(got.zips.slice(3)).toEqual(['', '', ''])
    expect(got.shortZips.map((z) => [z.text, z.zip, z.state, z.count])).toEqual([['4321', '04321', 'OH', 2], ['2886', '02886', 'NH', 1]])
    const answered = load(sheet, { decided: new Map([[got.shortZips[1].key, 'Y']]) })
    expect(answered.zips.slice(3)).toEqual(['', '', '02886'])
    expect(answered.shortZips).toHaveLength(2)
  })

  it('knows the ZIP codes of Fishers Island, Puerto Rico, the Virgin Islands and military mail', () => {
    const got = load([['Name', 'Town', 'State', 'ZIP'], ['A', 'Fishers Island', 'NY', '6390'], ['B', 'San Juan', 'Puerto Rico', '969'],
      ['C', 'Christiansted', 'U.S. Virgin Islands', '820'], ['D', 'APO', 'AE', '9012'], ['E', 'Yonkers', 'NY', '6391']])
    expect(got.zips).toEqual(['06390', '00969', '00820', '09012', ''])
    expect(got.shortZips.map((z) => z.text)).toEqual(['6391'])
    expect(splitTownState('San Juan, PR 00901')).toEqual({ town: 'San Juan', state: 'PR', postal: '00901' })
    expect(splitTownState('St. Thomas, Virgin Islands 00802')).toEqual({ town: 'St. Thomas', state: 'VI', postal: '00802' })
  })

  it('goes by the state given for the rows that have none', () => {
    const rows = [['Name', 'Town', 'ZIP'], ['A', 'Warwick', '2886']]
    expect(load(rows).shortZips[0]).toMatchObject({ text: '2886', state: '' })
    expect(load(rows, { stateFor: () => 'RI' })).toMatchObject({ zips: ['02886'], shortZips: [] })
  })

  it('is read in a cell that holds the whole place, only after a state that has it', () => {
    expect(splitTownState('Providence, RI 2903')).toEqual({ town: 'Providence', state: 'RI', postal: '02903' })
    expect(splitAddress('12 Main St, Suite 4, Newark, New Jersey 7102-1234')).toEqual(
      { street: '12 Main St, Suite 4', town: 'Newark', state: 'NJ', postal: '07102-1234' })
    expect(splitTownState('Columbus, OH 4321')).toBeNull()
    expect(splitPlace('12 Main St, Suite 2903')).toMatchObject({ street: '12 Main St, Suite 2903', postal: '' })
    expect(load([['Name', 'Location'], ['A', 'Providence, RI 2903'], ['B', 'Warwick, RI 02886']])).toMatchObject(
      { zips: ['02903', '02886'], zeros: { count: 1, from: '2903', to: '02903' } })
  })
})

describe('Wait times and ages', () => {
  const sheet = [['Office', 'Wait', 'Ages'], ['Bay Example', ' <2  weeks', '5-12; 18+'], ['Cove Example', '', ''], ['Dune Example', 'w'.repeat(121), '']]

  it('are sent as typed, to a server that takes them', () => {
    const cols = readColumns(sheet, 0, { columns: NEWER })
    expect(cols.map((c) => [c.field, c.sure])).toEqual([['name', true], ['waitTime', true], ['agesSeen', true]])
    const list = buildList(sheet, 0, cols)
    expect(list.columns).toEqual(['name', 'wait time', 'ages seen'])
    expect(list.rows[0]).toEqual(['Bay Example', '<2 weeks', '5-12; 18+'])
    expect(list.skipped.find((s) => s.row === 4)?.reason).toBe('A cell is longer than 120 characters.')
  })

  it('are asked about and never sent by themselves to one that does not name them', () => {
    const cols = readColumns(sheet, 0)
    expect(cols.map((c) => [c.field, c.sure])).toEqual([['name', true], ['skip', false], ['skip', false]])
    expect(cols.flatMap((c) => c.likely ?? []).filter((f) => f === 'waitTime' || f === 'agesSeen')).toEqual([])
    expect(buildList(sheet, 0, cols).columns).toEqual(['name'])
  })

  it.each([
    ['Wait (weeks)', '4', 'waitTime'], ['Avg wait', '4 weeks', 'waitTime'], ['Approx. waiting time', 'soon', 'waitTime'],
    ['Age limits', '5-12', 'agesSeen'], ['Age restrictions', 'Adults', 'agesSeen'], ['Patient age range', '18+', 'agesSeen'],
    ['Edades atendidas', '5 a 12', 'agesSeen'],
  ])('are the first choice for a heading that holds the words: %s', (heading, cell, field) => {
    const rows = [['Office', 'Specialty', heading], ['Bay Example', 'Cardiology', cell], ['Cove Example', 'Urology', cell]]
    const col = readColumns(rows, 0, { columns: NEWER })[2]
    expect([col.field, col.sure, col.likely?.[0]]).toEqual([field, false, field])
    // Never offered to a server that does not take them.
    expect(readColumns(rows, 0)[2].likely ?? []).not.toContain(field)
  })

  it.each(['Age', 'Patient age', 'Age at visit', 'Wait list', 'Waiting room', 'Languages'])('are not the first choice for %s', (heading) => {
    const rows = [['Office', 'Specialty', heading], ['Bay Example', 'Cardiology', '45'], ['Cove Example', 'Urology', 'some']]
    expect(['waitTime', 'agesSeen']).not.toContain(readColumns(rows, 0, { columns: NEWER })[2].field)
  })

  it.each([
    ['Wait (weeks)', ['4', '1', '2-3', '2 to 3', '6+', '4 weeks', '3 months', 'None', 'call'],
      ['4 weeks', '1 week', '2-3 weeks', '2 to 3 weeks', '6+ weeks', '4 weeks', '3 months', 'None', 'call']],
    ['Avg. wait time in business days', ['10'], ['10 business days']],
    ['Wait (days/weeks)', ['4'], ['4']],
    ['Wait', ['4'], ['4']],
  ])('a bare number takes the one unit its heading names: %s', (heading, cells, sent) => {
    const rows = [['Office', 'Specialty', heading], ...cells.map((c, i) => [`Bay ${i} Example`, 'Cardiology', c])]
    const list = buildList(rows, 0, readColumns(rows, 0, { columns: NEWER }))
    expect(list.rows.map((r) => r[list.columns.indexOf('wait time')])).toEqual(sent)
    const changed = cells.filter((c, i) => c !== sent[i]).length
    expect(list.formats.waitTime).toEqual(changed ? { count: changed, from: cells[0], to: sent[0] } : undefined)
  })
})

describe('Tags and county', () => {
  const KNOWN = new Set(['sleep study', 'vasectomy', 'mohs surgery'])
  const sheet = [
    ['Office', 'Town', 'State', 'County', 'Tags', 'Sleep Study', 'Vasectomy', 'Harbor Example Plan'],
    ['Bay Sleep Example', 'Hamilton', 'NJ', 'Mercer County', 'Night clinic; EMG', 'Y', 'N', 'Y'],
    ['Bay Skin Example', 'Hamilton', 'NJ', 'Atlantic', '', 'no', 'yes', 'N'],
    ['Bay Feet Example', 'Hamilton', 'NJ', '', 'Mohs surgery, EMG', '', '', ''],
  ]

  it('reads a Tags column, a County column, and Y/N columns headed by a known tag', () => {
    const cols = readColumns(sheet, 0, KNOWN)
    // "Harbor Example Plan" is no plan the standard list knows: asked, nothing chosen.
    expect(cols.map((c) => c.field)).toEqual(['name', 'town', 'state', 'county', 'tags', 'tagYN', 'tagYN', 'skip'])
    // Without the standard tags, each Y/N column is asked about, not loaded until answered.
    const bare = readColumns(sheet, 0)
    expect(bare.map((c) => c.field).slice(5)).toEqual(['skip', 'skip', 'skip'])
    expect(bare[5].sure).toBe(false)
    expect(guessField('Procedures offered', ['Vasectomy; Mohs surgery'])).toBe('tags')
    expect(guessField('Keywords', ['EMG'])).toBe('tags')
    expect(guessField('County', ['Kent'])).toBe('county')
  })

  it('sends one tags cell per row: the Tags cell, then each Y/N heading marked yes', () => {
    const built = buildList(sheet, 0, readColumns(sheet, 0, KNOWN).map((c) => (c.doubt ? { ...c, field: 'insurer' as const } : c)))
    const at = (name: string) => built.columns.indexOf(name)
    expect(built.columns).toContain('tags')
    expect(built.columns).toContain('county')
    expect(built.columns.filter((c) => c.startsWith('insurer:'))).toEqual(['insurer:Harbor Example Plan'])
    expect(built.rows.map((r) => r[at('tags')])).toEqual([
      'Night clinic; EMG; Sleep Study', 'Vasectomy', 'Mohs surgery, EMG',
    ])
    expect(built.rows.map((r) => r[at('county')])).toEqual(['Mercer County', 'Atlantic', ''])
  })

  it('a tags cell may hold up to 400 characters, the office editor\'s cap', () => {
    const long = Array.from({ length: 25 }, (_, i) => `Example tag ${i}`).join('; ')
    expect(long.length).toBeGreaterThan(200)
    const ok = buildList([['Office', 'Tags'], ['Bay Example', long]], 0, readColumns([['Office', 'Tags'], ['Bay Example', long]], 0))
    expect(ok.skipped).toEqual([])
    const tooLong = [['Office', 'Tags'], ['Bay Example', 'x'.repeat(401)]]
    expect(buildList(tooLong, 0, readColumns(tooLong, 0)).skipped[0].reason).toMatch(/400/)
  })
})
