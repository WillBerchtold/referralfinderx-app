import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildList, csvCell, filesNeeded, findHeader, jsonBytes, leftOutCsv, missingColumns, ownCsvCell, plainCell, planOfColumn, readColumns, toCsv,
  MAX_BODY_BYTES, MAX_ROWS,
} from './listColumns'
import { csvWorkbook } from './spreadsheet'

/**
 * The clinic's own list, downloaded and read again. `own-list.csv` is a file the server wrote and `own-list.json` is
 * what must be sent for it; the server's tests hold the same pair (tests/fixtures/list-export) and load the second
 * into an empty directory that comes out the same as the first. The rules it needs are for this file alone: the last
 * part holds what any other spreadsheet gets.
 */
const file = (name: string) => readFileSync(resolve(process.cwd(), 'src/test/sheets', name))
const NEWER = ['wait time', 'ages seen']
const read = (bytes: Uint8Array, taken: string[] | undefined = NEWER) => {
  const { rows, rowNumbers } = csvWorkbook(bytes).sheets[0]
  const at = findHeader(rows)
  const columns = readColumns(rows, at, { columns: taken })
  return { rows, at, columns, built: buildList(rows, at, columns, rowNumbers) }
}
const bytes = (rows: string[][]) => new TextEncoder().encode(toCsv(rows, ownCsvCell))

const HEADER = ['name', 'specialty', 'subspecialty', 'tags', 'doctor', 'street', 'town', 'state', 'postal code', 'county',
  'phone', 'fax', 'website', 'new patients', 'wait time', 'children', 'ages seen', 'Spanish']
const office = (over: Record<string, string>) => HEADER.map((c) => over[c] ?? ({ name: 'Bay Example Eye', specialty: 'Ophthalmology' } as Record<string, string>)[c] ?? '')

describe('the clinic’s own download, read again', () => {
  const { columns, built } = read(new Uint8Array(file('own-list.csv')))

  it('matches every column by itself', () => {
    expect(columns.filter((c) => !c.sure || c.field === 'skip')).toEqual([])
    expect(missingColumns(columns)).toEqual([])
  })

  it('sends every office exactly as the directory holds it', () => {
    expect({ columns: built.columns, rows: built.rows, own_list: built.ownList }).toEqual(JSON.parse(file('own-list.json').toString('utf8')))
    expect(built.skipped).toEqual([])
    expect(built.notes).toEqual([])
    expect(built.doubtful).toEqual([])
    expect(built.formats).toEqual({})
    expect(built.problem).toBeNull()
  })

  it('is known without its waits and ages, as an older server writes it', () => {
    const older = HEADER.filter((c) => !NEWER.includes(c))
    const got = read(bytes([older, older.map((c) => ({ name: 'Bay Example Eye', street: '10 Post Road, Warwick, RI 02886' })[c] ?? '')])).built
    expect(got.ownList).toBe(true)
    expect(got.rows[0][got.columns.indexOf('street')]).toBe('10 Post Road, Warwick, RI 02886')
  })

  it('leaves out its waits and ages, and asks nothing, where the server is too old to take them', () => {
    const rows = [HEADER, office({ 'wait time': '2 weeks', 'ages seen': 'All ages', phone: '401-555-0100' })]
    const { columns: cols, built: got } = read(bytes(rows), [])
    expect(cols.filter((c) => c.field === 'skip').map((c) => [c.header, c.sure])).toEqual([['wait time', true], ['ages seen', true]])
    expect(got.ownList).toBe(true)
    expect(got.columns).toEqual(['name', 'doctor', 'specialty', 'phone'])
  })

  it('gives a ZIP its zeros back when a spreadsheet program saved it as a number', () => {
    const got = read(bytes([HEADER, office({ 'postal code': '2886', town: 'Warwick', state: 'RI' })])).built
    expect(got.rows[0][got.columns.indexOf('postal code')]).toBe('02886')
  })

  it('reads the state of an office a person added, however it is written', () => {
    const rows = ['R.I.', 'Rhode Island', 'ri'].map((state) => office({ town: 'Warwick', state }))
    const got = read(bytes([HEADER, ...rows])).built
    expect(got.rows.map((r) => r[got.columns.indexOf('state')])).toEqual(['RI', 'RI', 'RI'])
  })

  it.each([',', ';', '\t'])('is read by its header row when its doctors hold more ";" than it has commas: saved with %j', (separator) => {
    const doctors = Array.from({ length: 20 }, (_, i) => `Rita Example${i}`).join('; ')
    const rows = Array.from({ length: 10 }, (_, i) => office({ name: `Example Office ${i}`, doctor: doctors, town: 'Warwick', state: 'RI' }))
    // As the server writes it, and as a spreadsheet program saves it with another separator.
    const cell = (v: string) => (separator !== ',' && v.includes(separator) ? `"${v}"` : v)
    const got = read(new TextEncoder().encode([HEADER, ...rows].map((r) => r.map(cell).join(separator)).join('\r\n'))).built
    expect(got.rows).toHaveLength(10)
    expect(got.rows.map((r) => r[got.columns.indexOf('doctor')])).toEqual(rows.map(() => doctors))
    expect([got.ownList, got.skipped, got.problem]).toEqual([true, [], null])
  })

  it('keeps a plan by its name, whatever its words, with its answers', () => {
    const plans = ['Remarkable Health', 'Takes Medicaid?', 'Non-Medicaid', 'Out of Network Plans', 'Medicaid', 'No Fault', 'Memo Plan A+', 'Memo Plan A']
    const answers = ['Yes', 'No', 'Yes', 'No', 'No', 'Yes', 'Yes', 'No']
    const { columns: cols, built: got } = read(bytes([[...HEADER, ...plans.map((p) => `insurer:${p}`)], [...office({}), ...answers]]))
    expect(cols.slice(-plans.length).map((c) => [c.field, c.sure, planOfColumn(c)])).toEqual(plans.map((p) => ['insurer', true, p]))
    expect(got.columns.slice(-plans.length)).toEqual(plans.map((p) => `insurer:${p}`))
    expect(got.rows[0].slice(-plans.length)).toEqual(answers.map((a) => a[0]))
    expect([got.combined, got.doubtful]).toEqual([[], []])
  })

  it('never splits a street or rewrites a phone in it, and still does in any other spreadsheet', () => {
    const cells = { street: '10 Post Road, Warwick, RI 02886', phone: '4015550100 or 401-555-0101' }
    const own = read(bytes([HEADER, office(cells)])).built
    expect(own.rows[0][own.columns.indexOf('street')]).toBe(cells.street)
    expect(own.rows[0][own.columns.indexOf('phone')]).toBe(cells.phone)
    const other = read(bytes([['Office', 'Specialty', 'Street', 'Phone'], ['Bay Example Eye', 'Ophthalmology', cells.street, cells.phone]])).built
    expect(other.rows[0][other.columns.indexOf('street')]).toBe('10 Post Road')
    expect(other.rows[0][other.columns.indexOf('phone')]).toBe('401-555-0100')
  })

  it('keeps two plans whose names differ only by a word the import usually drops', () => {
    const plans = ['insurer:Example Health', 'insurer:Example Health Accepted']
    const got = read(bytes([[...HEADER, ...plans], [...office({}), 'Yes', 'No']])).built
    expect(got.columns.slice(-2)).toEqual(plans)
    expect(got.rows[0].slice(-2)).toEqual(['Y', 'N'])
  })

  it('takes a long name, street and list of doctors, and says which row is too long', () => {
    const doctors = Array.from({ length: 60 }, (_, i) => `Rita Example${i}, MD`).join('; ')
    const got = read(bytes([HEADER, office({ name: 'N'.repeat(400), doctor: doctors, street: '1 '.padEnd(300, 'x') }),
      office({ town: 'T'.repeat(201) }), office({ 'wait time': 'w'.repeat(120) }), office({ 'wait time': 'w'.repeat(121) })])).built
    expect(got.rows).toHaveLength(2)
    expect(got.skipped).toEqual([{ row: 3, reason: 'A cell is longer than 200 characters.' }, { row: 5, reason: 'A cell is longer than 120 characters.' }])
  })

  it('says how many files a longer list makes, by its rows or by its size', () => {
    const many = Array.from({ length: MAX_ROWS * 3 + 1 }, (_, i) => office({ name: `Example Office ${i}`, phone: '401-555-0100' }))
    expect(read(bytes([HEADER, ...many])).built.problem).toBe(
      'This spreadsheet has 15,001 rows. Up to 5,000 can be loaded at once: split it into 4 files and load each.')
    const wide = Array.from({ length: MAX_ROWS + 1 }, (_, i) => office({ name: `Example Office ${i}`, website: `https://example.example/${'x'.repeat(400)}` }))
    const list = read(bytes([HEADER, ...wide])).built
    const each = Math.ceil(list.rows.length / filesNeeded(list))
    expect(filesNeeded(list)).toBeGreaterThan(2)
    expect(list.problem).toContain(`split it into ${filesNeeded(list)} files`)
    expect(jsonBytes({ columns: list.columns, rows: list.rows.slice(-each) })).toBeLessThan(MAX_BODY_BYTES)
  })
})

describe('a cell that starts like a formula', () => {
  it.each(['=1+1', '+1 401 555 0100', '-5', '@home', ' =1+1', '\u00a0=1+1', '\u2028=1+1', '\uff1d1+1', '\t=1', "'=1+1", "''=1+1", "' =1"])(
    'is written with an apostrophe and read back the same: %j', (text) => {
      expect(ownCsvCell(text).replace(/^"/, '')).toBe(`'${text}`)
      expect(plainCell(`'${text}`)).toBe(text)
    })

  it.each(["'Tis Example Clinic", 'Bay = Shore', '02886', ''])('and any other cell is left alone: %j', (text) => {
    expect(ownCsvCell(text)).toBe(text)
    expect(plainCell(text)).toBe(text)
  })

  it('comes back as it was in the rows to fix, loaded again', () => {
    const rows = [HEADER, office({ name: '=Bay Example', phone: '+1 401 555 0100', street: "'=1 Example Way" })]
    const saved = leftOutCsv(rows, readColumns(rows, 0, { columns: NEWER }), [{ row: 2, reason: 'No specialty.' }])
    expect(csvWorkbook(new TextEncoder().encode(saved)).sheets[0].rows[1].slice(2)).toEqual(rows[1])
  })
})

describe('any other spreadsheet', () => {
  const HEAD = ['Office', 'Provider', 'Specialty', 'Town', 'State']
  const sheet = (...rows: string[][]) => {
    const columns = readColumns([HEAD, ...rows], 0)
    return buildList([HEAD, ...rows], 0, columns)
  }

  it('is not sent as the clinic’s own download', () => {
    const got = sheet(['Bay Example Eye', 'Ames, Rita [MD]', 'Ophthalmology', 'Warwick', 'RI'],
      ['Cove Example Eye', 'Dr. Sam Bowen [DO]', 'Ophthalmology', 'Warwick', 'RI'])
    expect(got.ownList).toBe(false)
    expect(got.rows.map((r) => r[got.columns.indexOf('doctor')])).toEqual(['Ames, Rita [MD]', 'Dr. Sam Bowen [DO]'])
  })

  it('leaves out a row with a cell over 200 characters: a sentence is neither six doctors nor an office name', () => {
    const note = 'Call the front desk first; ask for Example; press two / then hold; leave a number; '.repeat(4).slice(0, 280)
    const got = sheet(['Bay Example Eye', note, 'Ophthalmology', 'Warwick', 'RI'],
      [note, 'Rita Ames, MD', 'Ophthalmology', 'Warwick', 'RI'], ['Cove Example Eye', 'Rita Ames, MD', 'Ophthalmology', 'Warwick', 'RI'])
    expect(got.rows).toHaveLength(1)
    expect(got.skipped).toEqual([2, 3].map((row) => ({ row, reason: 'A cell is longer than 200 characters.' })))
  })

  it('keeps an apostrophe its cells start with, and its plan names are read by their words', () => {
    const file = [['Office', 'Specialty', 'Takes Medicaid?', 'Remarks'], ["'=Bay Example", 'Ophthalmology', 'Y', 'x']]
    const { rows } = csvWorkbook(new TextEncoder().encode(toCsv(file))).sheets[0]
    const columns = readColumns(rows, 0, { insurers: new Set(['medicaid']) })
    expect(rows[1][0]).toBe("'=Bay Example")
    expect(buildList(rows, 0, columns).columns).toContain('insurer:Medicaid')
    expect(columns[3].locked).toBeTruthy()
    expect(csvCell("'=Bay Example")).toBe("'=Bay Example")
  })
})
