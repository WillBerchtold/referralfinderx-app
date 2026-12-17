import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DecompressionStream, ReadableStream } from 'node:stream/web'
import {
  DAMAGED, OLD_XLS, PASSWORD, OTHER_KIND, SpreadsheetError, cellAt, decodeText, excelDate, numberText, readCsv,
  readWorkbook, guessSeparator,
} from './spreadsheet'

// The browser has both; the test page does not, so Node's own stand in.
Object.assign(globalThis, { DecompressionStream, ReadableStream })

const sheetFile = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, '../test/sheets', name)))

async function refusal(bytes: Uint8Array, name: string): Promise<string> {
  const err = await readWorkbook(bytes, name).catch((e: unknown) => e)
  expect(err).toBeInstanceOf(SpreadsheetError)
  return (err as Error).message
}

describe('a messy .xlsx made the way a clinic keeps one', () => {
  for (const file of ['messy-referral-list.xlsx', 'messy-referral-list-resaved.xlsx']) {
    it(`reads ${file}: the fullest sheet first, hidden last, values as the sheet shows them`, async () => {
      const book = await readWorkbook(sheetFile(file), file)
      expect(book.kind).toBe('xlsx')
      expect(book.sheets.map((s) => s.name)).toEqual(['Referral Offices', 'Read me', 'Old list'])
      expect(book.sheets[2].hidden).toBe(true)
      const rows = book.sheets[0].rows
      // The title row is merged across: its value fills the range.
      expect(rows[0][0]).toBe('Eastside Example Health: Specialist Referral List')
      expect(rows[0][13]).toBe('Eastside Example Health: Specialist Referral List')
      // A date cell reads as a date.
      expect(rows[1][1]).toBe('2026-03-04')
      expect(rows[3][0]).toBe('Practice Name')
      const first = rows[4]
      expect(first[5]).toBe('02903') // a ZIP saved as a number with a 00000 format keeps its zero
      expect(first[6]).toBe('P: 401-555-0101  F: 401-555-0102')
      expect(first[7]).toBe('TRUE')
      // The merged town fills the rows under it.
      expect(rows[5][4]).toBe('Providence, RI')
      expect(rows[6][4]).toBe('Providence, RI')
      // A phone saved as a number reads as its digits, never "4.0155E+09".
      expect(rows[5][6]).toBe('4015550103')
      // A formula reads as its saved value; a cell that only looks like a formula stays text.
      expect(rows[6][0]).toBe('Mill River Eye Example')
      expect(rows[6][2]).toBe('7 Demo Road') // an inline string
      expect(rows[10][0]).toBe('=1+1')
      // A blank row stays a blank row, so row numbers are the sheet's.
      expect(rows[7].every((c) => c === '')).toBe(true)
      // A ZIP saved as a plain number loses its zero here; the column's own reading puts it back.
      expect(rows[8][5]).toBe('2910')
    })
  }

  it('says what to do with an old .xls, a password-protected file, a damaged one or another kind', async () => {
    expect(await refusal(sheetFile('old-format.xls'), 'list.xls')).toBe(OLD_XLS)
    const ole = new Uint8Array(4096)
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    const wide = Array.from('EncryptedPackage').flatMap((c) => [c.charCodeAt(0), 0])
    ole.set(wide, 1200)
    expect(await refusal(ole, 'list.xlsx')).toBe(PASSWORD)
    const good = sheetFile('messy-referral-list.xlsx')
    expect(await refusal(good.slice(0, 2000), 'list.xlsx')).toBe(DAMAGED)
    const broken = good.slice()
    broken.fill(7, 200, 1400)
    expect([DAMAGED]).toContain(await refusal(broken, 'list.xlsx'))
    expect(await refusal(new Uint8Array([1, 0, 2, 0, 3]), 'list.pdf')).toBe(OTHER_KIND)
  })
})

describe('a CSV', () => {
  it('reads quotes, line breaks inside quotes, CRLF and keeps blank lines in place', () => {
    expect(readCsv('a,"b, c","say ""hi"""\r\n\r\n"two\nlines",x\n')).toEqual([
      ['a', 'b, c', 'say "hi"'], [], ['two\nlines', 'x'],
    ])
  })

  it('reads Windows-1252, UTF-8 with its mark, and UTF-16', () => {
    expect(decodeText(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe('Café')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x43, 0x61, 0x66, 0xc3, 0xa9]))).toBe('Café')
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x43, 0, 0xe9, 0]))).toBe('Cé')
  })

  it('finds a semicolon or tab separator', async () => {
    expect(guessSeparator('name;town\nA;B\n')).toBe(';')
    expect(guessSeparator('name\ttown\n')).toBe('\t')
    const book = await readWorkbook(new TextEncoder().encode('Name;Town\nCafé Example;Providence\n'), 'list.csv')
    expect(book.sheets[0].rows).toEqual([['Name', 'Town'], ['Café Example', 'Providence']])
  })
})

describe('cells', () => {
  it('cell references, day numbers and numbers', () => {
    expect(cellAt('B12')).toEqual([11, 1])
    expect(cellAt('AA1')).toEqual([0, 26])
    expect(excelDate(46085)).toBe('2026-03-04')
    expect(excelDate(1)).toBe('1900-01-01')
    expect(numberText('2903', { date: false, zeros: 5 })).toBe('02903')
    expect(numberText('4015550100')).toBe('4015550100')
    expect(numberText('0.1')).toBe('0.1')
  })
})
