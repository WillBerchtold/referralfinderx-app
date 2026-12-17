import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DecompressionStream, ReadableStream } from 'node:stream/web'
import {
  DAMAGED, OLD_XLS, PASSWORD, OTHER_KIND, SpreadsheetError, TOO_BIG, TOO_WIDE, cellAt, csvWorkbook, decodeText, excelDate,
  numberText, readCsv, readWorkbook, guessSeparator,
} from './spreadsheet'
import { crc32 } from 'node:zlib'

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
      const sheet = book.sheets[0]
      // Each row by its number in the sheet: only rows that hold something are kept.
      const rows = (n: number) => sheet.rows[sheet.rowNumbers!.indexOf(n + 1)]
      // The title row is merged across: its value fills the range.
      expect(rows(0)[0]).toBe('Eastside Example Health: Specialist Referral List')
      expect(rows(0)[13]).toBe('Eastside Example Health: Specialist Referral List')
      // A date cell reads as a date.
      expect(rows(1)[1]).toBe('2026-03-04')
      expect(rows(3)[0]).toBe('Practice Name')
      const first = rows(4)
      expect(first[5]).toBe('02903') // a ZIP saved as a number with a 00000 format keeps its zero
      expect(first[6]).toBe('P: 401-555-0101  F: 401-555-0102')
      expect(first[7]).toBe('TRUE')
      // The merged town fills the rows under it.
      expect(rows(5)[4]).toBe('Providence, RI')
      expect(rows(6)[4]).toBe('Providence, RI')
      // A phone saved as a number reads as its digits, never "4.0155E+09".
      expect(rows(5)[6]).toBe('4015550103')
      // A formula reads as its saved value; a cell that only looks like a formula stays text.
      expect(rows(6)[0]).toBe('Mill River Eye Example')
      expect(rows(6)[2]).toBe('7 Demo Road') // an inline string
      expect(rows(10)[0]).toBe('=1+1')
      // A blank row is not kept, and the rows keep the sheet's numbers.
      expect(sheet.rowNumbers).not.toContain(8)
      expect(sheet.rowNumbers!.slice(0, 2)).toEqual([1, 2])
      // A ZIP saved as a plain number loses its zero here; the column's own reading puts it back.
      expect(rows(8)[5]).toBe('2910')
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

// ── Workbooks made to hurt a reader ─────────────────────────────────────────

/** A workbook of the given parts, stored without compression. */
function workbook(parts: Record<string, string>): Uint8Array {
  const enc = new TextEncoder()
  const local: number[] = []
  const central: number[] = []
  const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff]
  const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff]
  let count = 0
  for (const [name, text] of Object.entries(parts)) {
    const data = enc.encode(text)
    const nameBytes = enc.encode(name)
    const crc = crc32(data) >>> 0
    const offset = local.length
    local.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc),
      ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...nameBytes, ...data)
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(crc),
      ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset), ...nameBytes)
    count += 1
  }
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(central.length),
    ...u32(local.length), ...u16(0)]
  return new Uint8Array([...local, ...central, ...end])
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const bookOf = (sheetXml: string) => workbook({
  '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="Offices" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml': sheetXml,
})
const inline = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`

describe('a file made to freeze or flood the reader', () => {
  it('a cell far out (XFD1048576) keeps only the rows and columns that hold something', async () => {
    const xml = `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData>`
      + `<row r="1">${inline('A1', 'Name')}${inline('B1', 'Town')}</row>`
      + `<row r="2">${inline('A2', 'Bay Example')}${inline('B2', 'Tampa')}</row>`
      + `<row r="1048576">${inline('XFD1048576', 'far away')}</row></sheetData></worksheet>`
    const started = performance.now()
    const book = await readWorkbook(bookOf(xml), 'far.xlsx')
    expect(performance.now() - started).toBeLessThan(1000)
    const sheet = book.sheets[0]
    expect(sheet.rows).toEqual([['Name', 'Town', ''], ['Bay Example', 'Tampa', ''], ['', '', 'far away']])
    expect(sheet.rowNumbers).toEqual([1, 2, 1048576])
  })

  it('a merged range across the whole sheet is not filled cell by cell', async () => {
    const xml = `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData>`
      + `<row r="1">${inline('A1', 'Name')}${inline('B1', 'Town')}</row></sheetData>`
      + `<mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells></worksheet>`
    const book = await readWorkbook(bookOf(xml), 'merged.xlsx')
    expect(book.sheets[0].rows).toEqual([['Name', 'Town']])
  })

  it('many merged ranges together fill at most MAX_MERGED_FILL cells, then the file is refused', async () => {
    // Two ranges of 125,000 cells each (1,000 rows by 250 columns between them): each under the one-range cap,
    // 250,000 cells together, inside the row and column caps.
    const xml = `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1">${inline('A1', 'x')}</row>`
      + `<row r="501">${inline('A501', 'y')}</row></sheetData>`
      + `<mergeCells count="2"><mergeCell ref="A1:IP500"/><mergeCell ref="A501:IP1000"/></mergeCells></worksheet>`
    const started = performance.now()
    expect(await refusal(bookOf(xml), 'merged-many.xlsx')).toBe(TOO_BIG)
    expect(performance.now() - started).toBeLessThan(2000)
  })

  it('the same merged range repeated stops early: the work is counted, not the cells filled', async () => {
    const sheet = (times: number) => `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1">${inline('A1', 'x')}</row></sheetData>`
      + `<mergeCells count="${times}">${'<mergeCell ref="A1:J100"/>'.repeat(times)}</mergeCells></worksheet>`
    // 4,000 times a range of 1,000 cells: filled once, visited 4,000,000 times without the cap.
    let started = performance.now()
    expect(await refusal(bookOf(sheet(4000)), 'repeat.xlsx')).toBe(TOO_BIG)
    expect(performance.now() - started).toBeLessThan(1500)
    // 10,000 ranges: more than a sheet may have.
    started = performance.now()
    expect(await refusal(bookOf(sheet(10_000)), 'repeat-many.xlsx')).toBe(TOO_BIG)
    expect(performance.now() - started).toBeLessThan(1500)
    // A range repeated a few times is read as it always was.
    const book = await readWorkbook(bookOf(sheet(3)), 'few.xlsx')
    expect(book.sheets[0].rows.length).toBe(100)
  })

  it('the row and column caps hold while the cells are built, not after', async () => {
    // 400 columns in one row: refused at the 301st cell, before the rest are built.
    const wide = Array.from({ length: 400 }, (_, i) => `<c t="inlineStr"><is><t>v${i}</t></is></c>`).join('')
    expect(await refusal(bookOf(`<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1">${wide}</row></sheetData></worksheet>`), 'wide.xlsx')).toBe(TOO_WIDE)
    // A merged column of 60,000 rows: more rows than a list may have.
    const tall = `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1">${inline('A1', 'x')}</row></sheetData>`
      + `<mergeCells count="1"><mergeCell ref="A1:A60000"/></mergeCells></worksheet>`
    expect(await refusal(bookOf(tall), 'tall.xlsx')).toBe(TOO_BIG)
  })

  it('a part that declares entities is refused before it is parsed', async () => {
    const bomb = `<?xml version="1.0"?><!DOCTYPE w [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">`
      + `<!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]><worksheet xmlns="${MAIN}"><sheetData>`
      + `<row r="1">${inline('A1', '&c;')}</row></sheetData></worksheet>`
    expect(await refusal(bookOf(bomb), 'bomb.xlsx')).toBe(DAMAGED)
  })

  it('a very wide CSV line is refused in one sentence, and a wide one with few filled cells is read', () => {
    const wide = `Name,Town${',x'.repeat(5000)}\nBay Example,Tampa\n`
    expect(() => csvWorkbook(new TextEncoder().encode(wide), 'wide')).toThrow(TOO_WIDE)
    const sparse = `Name,Town${','.repeat(200_000)}\nBay Example,Tampa\n`
    const started = performance.now()
    const book = csvWorkbook(new TextEncoder().encode(sparse), 'sparse')
    expect(performance.now() - started).toBeLessThan(1000)
    expect(book.sheets[0].rows).toEqual([['Name', 'Town'], ['Bay Example', 'Tampa']])
  })
})
