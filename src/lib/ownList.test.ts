import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildList, csvCell, filesNeeded, findHeader, jsonBytes, leftOutCsv, missingColumns, plainCell, readColumns, toCsv, MAX_BODY_BYTES, MAX_ROWS,
} from './listColumns'
import { csvWorkbook } from './spreadsheet'

/**
 * The clinic's own list, downloaded and read again. `own-list.csv` is a file the server wrote and `own-list.json` is
 * what must be sent for it; the server's tests hold the same pair (tests/fixtures/list-export) and load the second
 * into an empty directory that comes out the same as the first.
 */
const file = (name: string) => readFileSync(resolve(process.cwd(), 'src/test/sheets', name))
const read = (bytes: Uint8Array) => {
  const { rows, rowNumbers } = csvWorkbook(bytes).sheets[0]
  const at = findHeader(rows)
  const columns = readColumns(rows, at)
  return { rows, at, columns, built: buildList(rows, at, columns, rowNumbers) }
}
const bytes = (rows: string[][]) => new TextEncoder().encode(toCsv(rows))

describe('the clinic’s own download, read again', () => {
  const { columns, built } = read(new Uint8Array(file('own-list.csv')))

  it('matches every column by itself', () => {
    expect(columns.filter((c) => !c.sure || c.field === 'skip')).toEqual([])
    expect(missingColumns(columns)).toEqual([])
  })

  it('sends every office exactly as the directory holds it', () => {
    expect({ columns: built.columns, rows: built.rows }).toEqual(JSON.parse(file('own-list.json').toString('utf8')))
    expect(built.skipped).toEqual([])
    expect(built.notes).toEqual([])
    expect(built.doubtful).toEqual([])
    expect(built.formats).toEqual({})
    expect(built.problem).toBeNull()
  })

  const HEADER = ['name', 'specialty', 'subspecialty', 'tags', 'doctor', 'street', 'town', 'state', 'postal code', 'county',
    'phone', 'fax', 'website', 'new patients', 'children', 'Spanish']
  const office = (over: Record<string, string>) => HEADER.map((c) => over[c] ?? ({ name: 'Bay Example Eye', specialty: 'Ophthalmology' } as Record<string, string>)[c] ?? '')

  it('gives a ZIP its zeros back when a spreadsheet program saved it as a number', () => {
    const got = read(bytes([HEADER, office({ 'postal code': '2886', town: 'Warwick', state: 'RI' })])).built
    expect(got.rows[0][got.columns.indexOf('postal code')]).toBe('02886')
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
      office({ town: 'T'.repeat(201) })])).built
    expect(got.rows).toHaveLength(1)
    expect(got.skipped).toEqual([{ row: 3, reason: 'A cell is longer than 200 characters.' }])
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
      expect(csvCell(text).replace(/^"/, '')).toBe(`'${text}`)
      expect(plainCell(`'${text}`)).toBe(text)
    })

  it.each(["'Tis Example Clinic", 'Bay = Shore', '02886', ''])('and any other cell is left alone: %j', (text) => {
    expect(csvCell(text)).toBe(text)
    expect(plainCell(text)).toBe(text)
  })

  it('comes back as it was in the rows to fix, loaded again', () => {
    const rows = [['Office', 'Phone'], ['=Bay Example', '+1 401 555 0100']]
    const saved = leftOutCsv(rows, readColumns(rows, 0), [{ row: 2, reason: 'No specialty.' }])
    expect(csvWorkbook(new TextEncoder().encode(saved)).sheets[0].rows[1].slice(2)).toEqual(['=Bay Example', '+1 401 555 0100'])
  })
})
