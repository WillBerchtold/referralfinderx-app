/**
 * A spreadsheet read on this computer: .xlsx (a zip of XML parts) or .csv, with no package. Nothing here sends
 * anything anywhere; the file stays in the browser.
 *
 * - `.xlsx`: the zip's central directory is read, each part inflated with the browser's own
 *   `DecompressionStream`, the unzipped size capped (`MAX_UNZIPPED_BYTES`). Every sheet is read: shared and inline
 *   strings, numbers (a number shown with a zero-padded format keeps its zeros, so a ZIP saved as a number reads
 *   "02906"), dates as YYYY-MM-DD, booleans, a formula's saved value (never the formula), and merged cells (the
 *   top-left value fills the range). Sheets are offered fullest first. A part that declares a document type
 *   (entities) is refused before it is parsed.
 * - Only the rows and columns that hold something are kept, each row with its own number: a cell far out
 *   (XFD1048576) or one very wide line never builds a grid of empty cells (`MAX_SHEET_ROWS`, `MAX_SHEET_COLUMNS`).
 * - `.csv` (or tab-separated text): UTF-8, UTF-16 with its byte-order mark, else Windows-1252; comma, semicolon or
 *   tab, whichever the first lines use; quoted cells with line breaks and doubled quotes.
 * - In the clinic's own download, known by its header row, the ' before a cell that starts like a formula
 *   ("'+1 401...") comes off (`plainCell`), and that header settles the separator.
 * - An old `.xls`, a password-protected file, or a damaged one gets one plain sentence saying what to do.
 */
import { isOwnList, plainCell } from './listColumns'

export interface Sheet {
  name: string
  /** Rows of cells as text, every row as long as the widest. Only rows and columns that hold something are kept. */
  rows: string[][]
  /** The sheet's own number of each row (row i is the sheet's row `rowNumbers[i]`); without it, row i + 1. */
  rowNumbers?: number[]
  /** For rows read from several sheets together: the sheet and row each came from. */
  origin?: { sheet: string; row: number }[]
  /** Non-blank cells: the sheets are offered fullest first. */
  filled: number
  hidden: boolean
}

export interface Workbook {
  kind: 'xlsx' | 'csv'
  sheets: Sheet[]
}

export class SpreadsheetError extends Error {}

/** The largest file read at all, so a huge file never freezes the tab. */
export const MAX_FILE_BYTES = 15_000_000
/** The most an .xlsx may hold once unzipped. */
export const MAX_UNZIPPED_BYTES = 80_000_000

export const OLD_XLS =
  'This is an older Excel file (.xls). Open it in Excel, choose File > Save As, save it as an Excel Workbook ' +
  '(.xlsx) or as CSV, then choose the new file.'
export const PASSWORD =
  'This spreadsheet is protected with a password, so it cannot be read here. Open it in Excel, remove the ' +
  'password (File > Info > Protect Workbook), save it, then choose it again.'
export const DAMAGED =
  'This file could not be opened. It may be damaged or not a spreadsheet. Open it in Excel and save it again as ' +
  '.xlsx or .csv, then choose the new file.'
export const TOO_BIG = 'This file is too large to read here. Save only the sheet of offices, then choose that file.'
export const OTHER_KIND =
  'Choose an Excel workbook (.xlsx) or a CSV file. If your spreadsheet is in another program, save it as one of ' +
  'those first.'
export const EMPTY = 'This spreadsheet has no rows to read.'
export const TOO_WIDE =
  'This sheet has more filled columns than a list of offices needs. Save only the columns of offices, then choose ' +
  'that file.'

/** The most filled rows and columns a sheet is read with: a cell far out (XFD1048576) or one very wide line never
 *  makes the tab build a grid of empty cells. */
export const MAX_SHEET_ROWS = 50_000
export const MAX_SHEET_COLUMNS = 300

// ── CSV ─────────────────────────────────────────────────────────────────────

/** The text of a CSV file's bytes: UTF-8 (with or without its mark), UTF-16 with its mark, else Windows-1252. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(start))
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const SEPARATORS = [',', ';', '\t']
/** The first rows, among which a header row is looked for; and the text that is sure to hold the download's. */
const TOP_ROWS = 20
const HEADER_TEXT = 60_000

/** The separator the first lines use most, outside quotes: comma, semicolon or tab. The clinic's own download is
 *  known by its header row: its doctors are joined with ";", which can outnumber its commas. */
export function guessSeparator(text: string): string {
  const top = text.slice(0, HEADER_TEXT)
  const own = SEPARATORS.find((s) => readCsv(top, s).slice(0, TOP_ROWS).some(isOwnList))
  if (own) return own
  const head = text.slice(0, 20_000)
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  let lines = 0
  for (const ch of head) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && ch in counts) counts[ch] += 1
    else if (!quoted && ch === '\n' && ++lines >= 30) break
  }
  const [best, n] = Object.entries(counts).sort((x, y) => y[1] - x[1])[0]
  return n > 0 ? best : ','
}

/**
 * The records of a CSV text, each a list of cells as written (quotes removed, doubled quotes made single). A blank
 * line is kept as an empty record, so a record's place is its line in the file. Lenient where spreadsheets are: a
 * quote inside an unquoted cell is kept as a character, and text after a closing quote stays with the cell.
 */
export function readCsv(text: string, separator = ','): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const out: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let i = 0
  const endRow = () => {
    row.push(cell)
    cell = ''
    out.push(row.length === 1 && row[0] === '' ? [] : row)
    row = []
  }
  while (i < src.length) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        quoted = false
        i += 1
        continue
      }
      cell += ch
      i += 1
      continue
    }
    if (ch === '"' && cell === '') {
      quoted = true
      i += 1
    } else if (ch === separator) {
      row.push(cell)
      cell = ''
      i += 1
    } else if (ch === '\r' || ch === '\n') {
      endRow()
      i += ch === '\r' && src[i + 1] === '\n' ? 2 : 1
    } else {
      cell += ch
      i += 1
    }
  }
  if (cell !== '' || row.length > 0) endRow()
  return out
}

/** Filled cells by row and column (from 0), as a sheet's grid is built: only cells that hold something. The
 *  row and column caps are kept as each cell is put, so a crafted file is refused before its cells are built. */
class Cells extends Map<number, Map<number, string>> {
  readonly columns = new Set<number>()
  /** Cells the merged ranges have visited, filled or not, across the sheet: the work of the merge loop. */
  merged = 0
}

/** The most cells the merged ranges of one sheet may visit, all ranges together (the same range repeated counts
 *  each time), and the most merged ranges a sheet may have. */
export const MAX_MERGED_FILL = 200_000
export const MAX_MERGED_RANGES = 5_000

/**
 * The grid of the rows and columns that hold something, each row as long as the widest, with each row's own
 * number. A sheet with more filled rows or columns than a list needs is refused in one sentence.
 */
function compact(cells: Cells): { rows: string[][]; rowNumbers: number[]; filled: number } {
  const used = [...cells.keys()].filter((r) => (cells.get(r)?.size ?? 0) > 0).sort((a, b) => a - b)
  if (used.length > MAX_SHEET_ROWS) throw new SpreadsheetError(TOO_BIG)
  const columns = new Set<number>()
  for (const r of used) {
    for (const c of cells.get(r)!.keys()) {
      columns.add(c)
      if (columns.size > MAX_SHEET_COLUMNS) throw new SpreadsheetError(TOO_WIDE)
    }
  }
  const order = [...columns].sort((a, b) => a - b)
  const own = used.slice(0, TOP_ROWS).some((r) => isOwnList([...cells.get(r)!.values()]))
  let filled = 0
  const rows = used.map((r) => {
    const row = cells.get(r)!
    filled += row.size
    return order.map((c) => (own ? plainCell(row.get(c) ?? '') : row.get(c) ?? ''))
  })
  return { rows, rowNumbers: used.map((r) => r + 1), filled }
}

function put(cells: Cells, r: number, c: number, text: string) {
  if (text.trim() === '') return
  let row = cells.get(r)
  if (!row) {
    if (cells.size >= MAX_SHEET_ROWS) throw new SpreadsheetError(TOO_BIG)
    cells.set(r, (row = new Map()))
  }
  if (!cells.columns.has(c)) {
    if (cells.columns.size >= MAX_SHEET_COLUMNS) throw new SpreadsheetError(TOO_WIDE)
    cells.columns.add(c)
  }
  row.set(c, text)
}

export function csvWorkbook(bytes: Uint8Array, name = 'Sheet'): Workbook {
  const text = decodeText(bytes)
  const cells = new Cells()
  readCsv(text, guessSeparator(text)).forEach((r, i) => r.forEach((c, j) => put(cells, i, j, c)))
  const { rows, rowNumbers, filled } = compact(cells)
  if (filled === 0) throw new SpreadsheetError(EMPTY)
  return { kind: 'csv', sheets: [{ name, rows, rowNumbers, filled, hidden: false }] }
}

// ── The zip ─────────────────────────────────────────────────────────────────

interface ZipEntry {
  name: string
  method: number
  compressed: number
  size: number
  offset: number
}

const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8)
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000

function zipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i -= 1) {
    if (u32(bytes, i) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new SpreadsheetError(DAMAGED)
  const count = u16(bytes, end + 10)
  let at = u32(bytes, end + 16)
  const out = new Map<string, ZipEntry>()
  const names = new TextDecoder('utf-8')
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.length || u32(bytes, at) !== 0x02014b50) throw new SpreadsheetError(DAMAGED)
    const flags = u16(bytes, at + 8)
    const nameLen = u16(bytes, at + 28)
    const extraLen = u16(bytes, at + 30)
    const commentLen = u16(bytes, at + 32)
    const name = names.decode(bytes.subarray(at + 46, at + 46 + nameLen))
    if (flags & 1) throw new SpreadsheetError(PASSWORD)
    out.set(name, {
      name, method: u16(bytes, at + 10), compressed: u32(bytes, at + 20), size: u32(bytes, at + 24),
      offset: u32(bytes, at + 42),
    })
    at += 46 + nameLen + extraLen + commentLen
  }
  return out
}

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data)
      controller.close()
    },
  })
  // The DOM types take only ArrayBuffer-backed chunks here; these bytes come from a file read, which is one.
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw') as ReadableWritablePair<Uint8Array, Uint8Array>)
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > limit) {
      await reader.cancel()
      throw new SpreadsheetError(TOO_BIG)
    }
    parts.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

class Zip {
  private used = 0
  private bytes: Uint8Array
  private entries: Map<string, ZipEntry>
  constructor(bytes: Uint8Array, entries: Map<string, ZipEntry>) {
    this.bytes = bytes
    this.entries = entries
  }

  has(name: string) {
    return this.entries.has(name)
  }

  async text(name: string): Promise<string | null> {
    const e = this.entries.get(name)
    if (!e) return null
    const at = e.offset
    if (at + 30 > this.bytes.length || u32(this.bytes, at) !== 0x04034b50) throw new SpreadsheetError(DAMAGED)
    const start = at + 30 + u16(this.bytes, at + 26) + u16(this.bytes, at + 28)
    const data = this.bytes.subarray(start, start + e.compressed)
    const room = MAX_UNZIPPED_BYTES - this.used
    let raw: Uint8Array
    if (e.method === 0) raw = data
    else if (e.method === 8) {
      try {
        raw = await inflate(data, room)
      } catch (err) {
        if (err instanceof SpreadsheetError) throw err
        throw new SpreadsheetError(DAMAGED)
      }
    } else throw new SpreadsheetError(DAMAGED)
    this.used += raw.length
    if (this.used > MAX_UNZIPPED_BYTES) throw new SpreadsheetError(TOO_BIG)
    return new TextDecoder('utf-8').decode(raw)
  }
}

// ── The workbook's XML ──────────────────────────────────────────────────────

function parseXml(text: string): Document {
  // A workbook's parts never declare a document type; one that does (entities that expand to gigabytes) is refused
  // before it is parsed.
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new SpreadsheetError(DAMAGED)
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new SpreadsheetError(DAMAGED)
  return doc
}

/** Elements by local name, whatever prefix the file gives the namespace. */
function all(node: Document | Element, local: string): Element[] {
  return Array.from(node.getElementsByTagNameNS('*', local))
}

function kids(node: Element, local: string): Element[] {
  return Array.from(node.children).filter((c) => c.localName === local)
}

/** A shared or inline string: its plain text, or the text of its runs (phonetic hints left out). */
function stringItem(si: Element): string {
  const t = kids(si, 't')
  if (t.length) return t.map((x) => x.textContent ?? '').join('')
  return kids(si, 'r').map((r) => kids(r, 't').map((x) => x.textContent ?? '').join('')).join('')
}

/** "B12" -> [11, 1] (row, column, from 0). */
export function cellAt(ref: string): [number, number] {
  const m = /^([A-Z]+)(\d+)$/.exec(ref.toUpperCase())
  if (!m) return [-1, -1]
  let col = 0
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
  return [Number(m[2]) - 1, col - 1]
}

const BUILTIN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

interface NumberStyle {
  date: boolean
  /** The width of an all-zeros format ("00000"): the number keeps its leading zeros. */
  zeros: number
}

function numberStyles(styles: Document | null): NumberStyle[] {
  if (!styles) return []
  const custom = new Map<number, string>()
  for (const f of all(styles, 'numFmt')) custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '')
  const xfs = all(styles, 'cellXfs')[0]
  if (!xfs) return []
  return kids(xfs, 'xf').map((xf) => {
    const id = Number(xf.getAttribute('numFmtId') ?? 0)
    const code = custom.get(id) ?? ''
    const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
    const zeros = /^0+$/.test(plain.split(';')[0]) ? plain.split(';')[0].length : 0
    return { date: BUILTIN_DATES.has(id) || (!!code && /[dmy]/i.test(plain) && !/^[#0.,%E+-]*$/i.test(plain)), zeros }
  })
}

/** An Excel day number as YYYY-MM-DD. */
export function excelDate(serial: number, from1904 = false): string {
  const days = Math.floor(serial) + (from1904 ? 1462 : 0)
  // Day 60 is the 29 February 1900 Excel keeps for an old program's sake; days after it are one ahead.
  const ms = Date.UTC(1899, 11, days > 60 ? 30 : 31) + days * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

/** A number as the sheet shows it: the zeros its format keeps, else the plain digits (never "4.0155e9"). */
export function numberText(raw: string, style?: NumberStyle, from1904 = false): string {
  const n = Number(raw)
  if (!Number.isFinite(n)) return raw
  if (style?.date) return excelDate(n, from1904)
  if (style?.zeros && Number.isInteger(n)) return String(n).padStart(style.zeros, '0')
  if (Number.isInteger(n) && Math.abs(n) < 1e21) return BigInt(n).toString()
  return String(Number(n.toPrecision(15)))
}

async function readSheet(zip: Zip, path: string, shared: string[], styles: NumberStyle[], from1904: boolean) {
  const xml = await zip.text(path)
  if (xml === null) throw new SpreadsheetError(DAMAGED)
  const doc = parseXml(xml)
  const cells = new Cells()
  let last = -1
  for (const row of all(doc, 'row')) {
    const r = row.getAttribute('r') ? Number(row.getAttribute('r')) - 1 : last + 1
    last = r
    if (!(r >= 0 && r <= 1_048_575)) continue
    let next = 0
    for (const c of kids(row, 'c')) {
      const ref = c.getAttribute('r')
      const col = ref ? cellAt(ref)[1] : next
      next = col + 1
      if (col < 0 || col > 16_383) continue
      const type = c.getAttribute('t') ?? 'n'
      const v = kids(c, 'v')[0]?.textContent ?? ''
      let text = ''
      if (type === 's') text = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') text = kids(c, 'is').map(stringItem).join('')
      else if (type === 'str') text = v
      else if (type === 'b') text = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : ''
      else if (type === 'e') text = ''
      else if (v !== '') text = numberText(v, styles[Number(c.getAttribute('s') ?? 0)], from1904)
      put(cells, r, col, text)
    }
  }
  // Merged cells: the top-left value fills the range. All ranges together visit at most MAX_MERGED_FILL cells, and
  // a sheet has at most MAX_MERGED_RANGES of them, so a crafted file stops early.
  const ranges = all(doc, 'mergeCell')
  if (ranges.length > MAX_MERGED_RANGES) throw new SpreadsheetError(TOO_BIG)
  for (const m of ranges) {
    const [a, b] = (m.getAttribute('ref') ?? '').split(':')
    if (!a || !b) continue
    const [r1, c1] = cellAt(a)
    const [r2, c2] = cellAt(b)
    if (r1 < 0 || r2 < r1 || c2 < c1 || (r2 - r1 + 1) * (c2 - c1 + 1) > 200_000) continue
    const value = cells.get(r1)?.get(c1) ?? ''
    if (!value) continue
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        cells.merged += 1
        if (cells.merged > MAX_MERGED_FILL) throw new SpreadsheetError(TOO_BIG)
        if (!cells.get(r)?.get(c)) put(cells, r, c, value)
      }
    }
  }
  return compact(cells)
}

function resolve(target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const parts = `xl/${target}`.split('/')
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.' && p !== '') out.push(p)
  }
  return out.join('/')
}

export async function xlsxWorkbook(bytes: Uint8Array): Promise<Workbook> {
  const zip = new Zip(bytes, zipEntries(bytes))
  if (!zip.has('xl/workbook.xml')) throw new SpreadsheetError(zip.has('content.xml') ? OTHER_KIND : DAMAGED)
  const book = parseXml((await zip.text('xl/workbook.xml')) ?? '')
  const from1904 = ['1', 'true'].includes(all(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '')
  const rels = parseXml((await zip.text('xl/_rels/workbook.xml.rels')) ?? '<Relationships/>')
  const targets = new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '']))
  const sharedXml = await zip.text('xl/sharedStrings.xml')
  const shared = sharedXml ? all(parseXml(sharedXml), 'si').map(stringItem) : []
  const stylesXml = await zip.text('xl/styles.xml')
  const styles = numberStyles(stylesXml ? parseXml(stylesXml) : null)
  const sheets: Sheet[] = []
  for (const s of all(book, 'sheet')) {
    const id = s.getAttribute('r:id') ?? Array.from(s.attributes).find((a) => a.localName === 'id')?.value ?? ''
    const target = targets.get(id)
    if (!target || !/worksheet/i.test(target) && !/sheet/i.test(target)) continue
    const path = resolve(target)
    if (!zip.has(path)) continue
    const { rows, rowNumbers, filled } = await readSheet(zip, path, shared, styles, from1904)
    sheets.push({ name: s.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows, rowNumbers, filled,
      hidden: (s.getAttribute('state') ?? 'visible') !== 'visible' })
  }
  if (!sheets.some((s) => s.filled > 0)) throw new SpreadsheetError(EMPTY)
  return { kind: 'xlsx', sheets: orderSheets(sheets) }
}

/** Shown sheets before hidden ones, each fullest first; empty sheets left out. */
export function orderSheets(sheets: Sheet[]): Sheet[] {
  return sheets.filter((s) => s.filled > 0).sort((a, b) => Number(a.hidden) - Number(b.hidden) || b.filled - a.filled)
}

// ── The file ────────────────────────────────────────────────────────────────

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

/** Whether the bytes hold `word` written as UTF-16 (the way an Office container names its parts). */
function holdsWide(bytes: Uint8Array, word: string): boolean {
  const wide = Uint8Array.from(Array.from(word).flatMap((ch) => [ch.charCodeAt(0), 0]))
  outer: for (let i = 0; i + wide.length <= bytes.length; i += 1) {
    for (let j = 0; j < wide.length; j += 1) if (bytes[i + j] !== wide[j]) continue outer
    return true
  }
  return false
}

/** The workbook in a file's bytes, or a `SpreadsheetError` whose message says what to do. */
export async function readWorkbook(bytes: Uint8Array, fileName: string): Promise<Workbook> {
  if (bytes.length > MAX_FILE_BYTES) throw new SpreadsheetError(TOO_BIG)
  const lower = fileName.toLowerCase()
  if (OLE.every((b, i) => bytes[i] === b)) {
    throw new SpreadsheetError(holdsWide(bytes, 'EncryptedPackage') || holdsWide(bytes, 'EncryptionInfo') ? PASSWORD : OLD_XLS)
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      return await xlsxWorkbook(bytes)
    } catch (err) {
      if (err instanceof SpreadsheetError) throw err
      throw new SpreadsheetError(DAMAGED)
    }
  }
  if (/\.(xlsx|xlsm)$/.test(lower)) throw new SpreadsheetError(DAMAGED)
  if (/\.(xls|ods|numbers|xlsb|pdf|docx?)$/.test(lower)) throw new SpreadsheetError(lower.endsWith('.xls') ? OLD_XLS : OTHER_KIND)
  // Text: a CSV or tab-separated file. A file with zero bytes or binary noise is not one.
  if (bytes.length === 0) throw new SpreadsheetError(EMPTY)
  const probe = bytes.subarray(0, 4096)
  const isWide = (probe[0] === 0xff && probe[1] === 0xfe) || (probe[0] === 0xfe && probe[1] === 0xff)
  if (!isWide && probe.some((b) => b === 0)) throw new SpreadsheetError(OTHER_KIND)
  return csvWorkbook(bytes, fileName.replace(/\.[^.]*$/, '') || 'Sheet')
}
