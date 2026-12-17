/**
 * A clinic's spreadsheet of offices, turned into what is sent to load it (`POST /list-import/preview` and
 * `/apply`). Only the columns the person chose leave this computer, under the list's own names.
 *
 * - `findHeader` finds the row that names the columns (title rows above it are skipped).
 * - `guessField` reads each column's name (and, for an address or a town, its cells) as the field it fills.
 * - `buildList` splits what the common spreadsheet puts in one cell (a whole address, "City, ST", a phone and a
 *   fax), keeps a ZIP's leading zeros, reads Y/N insurance cells, joins a row's tags (a Tags cell, and the heading
 *   of each Y/N column headed by a known tag where the row says yes), and runs the patient-information check on every
 *   cell it would send, naming rows only. Rows it cannot send say why, by their row in the file.
 * - `leftOutCsv` is the rows that were not added, with the reason beside each, ready to fix and load again.
 */
import { detectSensitive } from './sensitiveData'

export const MAX_ROWS = 5000
export const MAX_CELL = 200
/** A tags cell holds several names. */
export const MAX_TAGS_CELL = 1000
export const MAX_INSURER_NAME = 120
/** The API's request limit, less room for the rest of the body. */
export const MAX_BODY_BYTES = 1_000_000 - 20_000

export type Field =
  | 'skip' | 'name' | 'specialty' | 'subspecialty' | 'town' | 'state' | 'townState' | 'address' | 'street'
  | 'street2' | 'postal' | 'phone' | 'fax' | 'phoneFax' | 'website' | 'newPatients' | 'children' | 'spanish'
  | 'insurer' | 'insuranceList' | 'tags' | 'tagYN' | 'county'

/** The choices beside each column, in the order the menu lists them. */
export const FIELD_LABEL: Record<Field, string> = {
  skip: 'Do not load',
  name: 'Office name',
  specialty: 'Specialty',
  subspecialty: 'Subspecialty',
  tags: 'Tags (services, procedures, conditions, tests), listed in one cell',
  tagYN: 'A tag (Y or N): the column heading is the tag',
  address: 'Full address (street, town, state, ZIP)',
  street: 'Street',
  street2: 'Street, second line (suite)',
  townState: 'Town and state ("Providence, RI")',
  town: 'Town',
  state: 'State',
  county: 'County',
  postal: 'ZIP code',
  phone: 'Phone',
  fax: 'Fax',
  phoneFax: 'Phone and fax in one cell',
  website: 'Website',
  newPatients: 'Taking new patients',
  children: 'Sees children',
  spanish: 'Spanish spoken',
  insurer: 'Insurance plan (Y or N)',
  insuranceList: 'Insurance plans taken, listed in one cell',
}
export const FIELD_ORDER = Object.keys(FIELD_LABEL) as Field[]

/** Fields a spreadsheet can fill once; `skip` and `insurer` can be chosen for any number of columns. */
export const MANY: ReadonlySet<Field> = new Set(['skip', 'insurer', 'tagYN'])

export const NOTES_REASON = 'Notes are never loaded: they can hold patient information.'

const NOTES_WORDS = /note|comment|remark|memo|annotation/i
const NOT_NOTES = /memorial/gi

/** A notes column in any spelling (notes, Comments, remarks, memo...), as the server reads one; "Memorial" is not. */
export function isNotesColumn(header: string): boolean {
  return NOTES_WORDS.test((header ?? '').replace(NOT_NOTES, ' '))
}

const words = (s: string) => (s.toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g) ?? []).join(' ')

/** Header spellings, by their words (case, spacing and punctuation do not matter). */
const ALIASES: Record<string, Field> = {}
const alias = (field: Field, ...names: string[]) => names.forEach((n) => (ALIASES[words(n)] = field))
alias('name', 'name', 'office', 'office name', 'practice', 'practice name', 'provider', 'provider name', 'clinic',
  'clinic name', 'facility', 'facility name', 'organization', 'organization name', 'group', 'group name',
  'referral office', 'specialist', 'specialist name', 'doctor', 'physician', 'site', 'site name', 'location name',
  'business name', 'vendor', 'agency')
alias('specialty', 'specialty', 'speciality', 'specialties', 'specialty type', 'department', 'dept', 'service',
  'services', 'type', 'provider type', 'office type', 'category', 'specialty area')
alias('subspecialty', 'subspecialty', 'sub specialty', 'subspecialties', 'focus', 'sub type', 'subtype')
alias('tags', 'tags', 'tag', 'keywords', 'key words', 'procedures', 'procedures offered', 'conditions',
  'conditions treated', 'tests', 'tests offered', 'services offered', 'special services', 'other services')
alias('county', 'county', 'county name', 'parish', 'borough')
alias('town', 'town', 'city', 'municipality', 'city town', 'town city', 'locality')
alias('state', 'state', 'st', 'state code', 'province', 'state province')
alias('townState', 'city state', 'town state', 'city st', 'city and state', 'town and state', 'location')
alias('address', 'full address', 'complete address', 'mailing address', 'office address', 'physical address')
alias('street', 'address', 'street', 'street address', 'address 1', 'address1', 'address line 1', 'addr',
  'street 1', 'street1', 'address line1')
alias('street2', 'address 2', 'address2', 'address line 2', 'suite', 'unit', 'ste', 'street 2', 'floor',
  'suite unit', 'address line2')
alias('postal', 'zip', 'zip code', 'zipcode', 'postal code', 'postcode', 'zip 4', 'postal')
alias('phone', 'phone', 'phone number', 'telephone', 'telephone number', 'tel', 'main phone', 'office phone',
  'phone no', 'ph', 'contact number', 'main number', 'number', 'scheduling phone', 'appointment phone', 'phone 1')
alias('fax', 'fax', 'fax number', 'fax no', 'referral fax', 'office fax', 'fax 1', 'main fax')
alias('phoneFax', 'phone fax', 'phone and fax', 'phone fax number', 'phone fax numbers', 'contact', 'contact info',
  'phone numbers', 'numbers', 'tel fax')
alias('website', 'website', 'web site', 'url', 'web', 'homepage', 'home page', 'web address', 'site url')
alias('newPatients', 'new patients', 'accepting new patients', 'taking new patients', 'accepting', 'new pts',
  'accepts new patients', 'new patient', 'accepting patients', 'open to new patients', 'np')
alias('children', 'children', 'pediatric', 'pediatrics', 'pedi', 'peds', 'sees children', 'kids', 'treats children',
  'sees kids', 'children seen', 'accepts children')
alias('spanish', 'spanish', 'spanish spoken', 'speaks spanish', 'habla espanol', 'spanish speaking',
  'spanish speaker', 'se habla espanol')

const STATE_CODES = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV ' +
  'NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY').split(' '))
export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine',
  MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas',
  UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
}
const STATE_BY_NAME = new Map(Object.entries(STATE_NAMES).map(([c, n]) => [n.toLowerCase(), c]))

/** "RI", "ri", "R.I.", "Rhode Island" -> "RI"; anything else "". */
export function stateCode(text: string): string {
  const t = text.trim().replace(/\./g, '')
  if (STATE_CODES.has(t.toUpperCase())) return t.toUpperCase()
  return STATE_BY_NAME.get(t.toLowerCase().replace(/\s+/g, ' ')) ?? ''
}

const YN = new Map<string, string>([
  ['y', 'Y'], ['yes', 'Y'], ['x', 'Y'], ['true', 'Y'], ['accepted', 'Y'], ['accepts', 'Y'], ['in network', 'Y'],
  ['n', 'N'], ['no', 'N'], ['false', 'N'], ['declined', 'N'], ['not accepted', 'N'], ['out of network', 'N'],
  ['u', 'U'], ['unknown', 'U'], ['?', 'U'],
])

/** An insurance cell as the list keeps it: Y, N, U, or '' (blank); `null` for anything else. */
export function insurerMark(cell: string): string | null {
  const t = cell.trim().toLowerCase().replace(/[✓✔]/g, 'x')
  if (!t) return ''
  if (t === '?') return 'U'
  return YN.get(words(t)) ?? null
}

// ── The header row ──────────────────────────────────────────────────────────

/** The field a header names by itself, or null. */
export function fieldOfHeader(header: string): Field | null {
  const h = header.trim()
  if (!h || isNotesColumn(h)) return null
  if (/^insurer\s*:/i.test(h)) return 'insurer'
  const w = words(h.replace(/#/g, ' number '))
  return ALIASES[w] ?? ALIASES[w.replace(/ number$/, '')] ?? CONTAINS.find(([re]) => re.test(w))?.[1] ?? null
}

/** A header no spelling above names, read by the words it holds ("Accepting New Pts?", "Main Office Fax"). */
const CONTAINS: [RegExp, Field][] = [
  [/\bnew (?:patients?|pts?)\b|\baccepting\b/, 'newPatients'],
  [/\bspanish\b|\bespanol\b/, 'spanish'],
  [/\bpedi|\bchild|\bkids?\b/, 'children'],
  [/\bphone\b.*\bfax\b|\bfax\b.*\bphone\b/, 'phoneFax'],
  [/\bfax\b/, 'fax'],
  [/\bphone\b|\btelephone\b/, 'phone'],
  [/\bzip\b|\bpostal\b/, 'postal'],
  [/\bwebsite\b|\burl\b/, 'website'],
  [/\bsub ?specialt/, 'subspecialty'],
  [/\bspecialt/, 'specialty'],
  [/\bcity\b|\btown\b/, 'town'],
  [/\bstreet\b|\baddress\b/, 'street'],
  [/\b(?:practice|office|clinic|provider|facility) name\b/, 'name'],
]

/** The row (from 0) that names the columns: the one with the most recognized names among the first 20, else the
 *  first row as full as the fullest. Title rows above it are skipped. */
export function findHeader(rows: string[][]): number {
  const top = rows.slice(0, 20)
  let best = -1
  let bestScore = 0
  top.forEach((r, i) => {
    const score = r.filter((c) => fieldOfHeader(c) !== null).length
    if (score > bestScore) {
      best = i
      bestScore = score
    }
  })
  if (best >= 0 && bestScore >= 2) return best
  const widest = top.reduce((w, r) => Math.max(w, r.filter((c) => c.trim()).length), 0)
  const full = top.findIndex((r) => r.filter((c) => c.trim()).length >= Math.max(2, Math.ceil(widest * 0.6)))
  return full >= 0 ? full : 0
}

// ── The columns ─────────────────────────────────────────────────────────────

export interface Column {
  index: number
  header: string
  /** Up to three filled values, as the file has them. */
  samples: string[]
  field: Field
  /** Set for a notes column: it cannot be loaded, and this says why. */
  locked?: string
}

const ADDRESS = /,\s*([A-Za-z .]+?)[\s,]+([A-Za-z]{2}|[A-Za-z]+(?: [A-Za-z]+)?)\.?[\s,]+(\d{5}(?:-\d{4})?)\s*$/

const share = (cells: string[], test: (c: string) => boolean) => {
  const filled = cells.filter((c) => c.trim())
  return filled.length ? filled.filter(test).length / filled.length : 0
}

/** The field a column fills: its header, then its cells for a column that holds more than its name says (an
 *  address column holding whole addresses, a town column holding "City, ST"), or an unnamed Y/N column. */
export function guessField(header: string, cells: string[], knownTags?: ReadonlySet<string>): Field {
  const byName = fieldOfHeader(header)
  if (header.trim() && isNotesColumn(header)) return 'skip'
  if (byName === 'street' || byName === 'address') {
    return share(cells, (c) => splitAddress(c) !== null) >= 0.5 ? 'address' : byName === 'address' ? 'address' : 'street'
  }
  if (byName === 'town' || byName === 'townState') {
    return share(cells, (c) => splitTownState(c)?.state !== undefined && /[, ]/.test(c.trim())) >= 0.5 ? 'townState' : 'town'
  }
  if (byName === 'phone') {
    return share(cells, (c) => phoneNumbers(c).length > 1 && /fax|\bf\b/i.test(c)) >= 0.3 ? 'phoneFax' : 'phone'
  }
  if (byName) return byName
  const filled = cells.filter((c) => c.trim())
  // "Insurance", "Plans accepted": a list of names in each cell ("Aetna; Medicaid"), unless it holds Y and N.
  if (/\b(insurances?|plans?|payers?|carriers?)\b/i.test(header) && filled.length > 0
      && !filled.every((c) => { const m = insurerMark(c); return m !== null && m !== '' })) return 'insuranceList'
  const yesNo = filled.length > 0 && filled.every((c) => { const m = insurerMark(c); return m !== null && m !== '' })
  // A Y/N column headed by a standard tag ("Sleep Study") marks the offices with that tag.
  if (yesNo && knownTags?.has(words(header))) return 'tagYN'
  if (header.trim() && header.trim().length <= MAX_INSURER_NAME && yesNo) return 'insurer'
  return 'skip'
}

/** The standard tag names, as `guessField` compares a heading with them. */
export function tagWords(names: readonly string[]): Set<string> {
  return new Set(names.map(words).filter(Boolean))
}

/** The columns of a sheet under its header row, each with its guess and samples. `knownTags` (from `tagWords`) lets
 *  a Y/N column headed by a standard tag be read as that tag. */
export function readColumns(rows: string[][], headerRow: number, knownTags?: ReadonlySet<string>): Column[] {
  const header = rows[headerRow] ?? []
  const data = rows.slice(headerRow + 1)
  const used = new Set<Field>()
  return header.map((h, index) => {
    const cells = data.map((r) => r[index] ?? '')
    // Three different values, so a column of one town repeated still shows what else it holds.
    const samples = [...new Set(cells.map((c) => c.trim()).filter(Boolean))].slice(0, 3)
    if (h.trim() && isNotesColumn(h)) return { index, header: h.trim(), samples, field: 'skip' as Field, locked: NOTES_REASON }
    let field = guessField(h, cells, knownTags)
    if (!MANY.has(field) && used.has(field)) field = 'skip'
    used.add(field)
    return { index, header: h.trim() || `Column ${index + 1}`, samples, field }
  }).filter((c) => c.header || c.samples.length)
}

// ── Splitting cells ─────────────────────────────────────────────────────────

/** "12 Main St, Suite 4, Providence, RI 02903" -> street, town, state, ZIP; null when it cannot be split. */
export function splitAddress(cell: string): { street: string; town: string; state: string; postal: string } | null {
  const text = cell.replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' ').trim()
  const m = ADDRESS.exec(text)
  if (!m) return null
  const state = stateCode(m[2])
  if (!state) return null
  const head = text.slice(0, m.index).trim()
  const parts = head.split(/\s*,\s*/)
  const town = (m[1] ?? '').trim()
  if (!town || !parts.length) return null
  return { street: parts.join(', '), town, state, postal: m[3] }
}

/** "Providence, RI" (or "Providence RI 02903", "Providence, Rhode Island") -> town, state and ZIP; the cell as the
 *  town when it names no state. */
export function splitTownState(cell: string): { town: string; state?: string; postal?: string } | null {
  const text = cell.replace(/\s+/g, ' ').trim()
  if (!text) return null
  const zip = /[\s,]+(\d{5}(?:-\d{4})?)$/.exec(text)
  const rest = zip ? text.slice(0, zip.index) : text
  const code = /^(.+?)[\s,]+([A-Za-z]{2})\.?$/.exec(rest)
  if (code && stateCode(code[2])) return { town: code[1].replace(/,$/, '').trim(), state: stateCode(code[2]), postal: zip?.[1] }
  const lower = rest.toLowerCase()
  for (const [st, name] of Object.entries(STATE_NAMES)) {
    const n = name.toLowerCase()
    if (lower.endsWith(n) && /[\s,]$/.test(rest.slice(0, rest.length - n.length))) {
      const town = rest.slice(0, rest.length - n.length).replace(/[\s,]+$/, '').trim()
      if (town) return { town, state: st, postal: zip?.[1] }
    }
  }
  return { town: text }
}

const PHONE = /(?:\+?1[\s.-]*)?\(?(\d{3})\)?[\s.-]*(\d{3})[\s.-]*(\d{4})(?:\s*(?:x|ext\.?|extension)\s*(\d{1,6}))?/gi

export interface Phone {
  number: string
  /** 'fax' or 'phone' when the cell labels it, else ''. */
  label: '' | 'fax' | 'phone'
}

/** The phone numbers in a cell, in order, each with the label written before it ("Fax: ...", "P 401..."). */
export function phoneNumbers(cell: string): Phone[] {
  const out: Phone[] = []
  let last = 0
  for (const m of cell.matchAll(PHONE)) {
    const before = cell.slice(last, m.index).toLowerCase()
    last = (m.index ?? 0) + m[0].length
    const label = /fax|\bf\s*[:.)-]?\s*$/.test(before) ? 'fax' : /ph|tel|phone|main|office|\bp\s*[:.)-]?\s*$|\bt\s*[:.)-]?\s*$/.test(before) ? 'phone' : ''
    out.push({ number: `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` x${m[4]}` : ''}`, label })
  }
  return out
}

/** A ZIP as the list keeps it: a ZIP saved as a number gets its leading zeros back; 9 digits read as ZIP+4. */
export function zipText(cell: string): string {
  const t = cell.trim()
  if (/^\d{3,4}$/.test(t)) return t.padStart(5, '0')
  if (/^\d{9}$/.test(t)) return `${t.slice(0, 5)}-${t.slice(5)}`
  if (/^\d{7,8}$/.test(t)) return `${t.padStart(9, '0').slice(0, 5)}-${t.padStart(9, '0').slice(5)}`
  return t
}

// ── What is sent ────────────────────────────────────────────────────────────

export interface Note {
  /** The row in the file (as Excel numbers it). */
  row: number
  reason: string
}

export interface BuiltList {
  /** The list's own column names, in the order the cells are sent. */
  columns: string[]
  rows: string[][]
  /** The file row of each sent row. */
  fileRows: number[]
  /** Rows not sent, each with its reason. */
  skipped: Note[]
  /** Sent rows with something said about a cell (a second phone number left out...). */
  notes: Note[]
  /** Rows that look like they hold patient information: nothing is sent while there are any. */
  patientRows: number[]
  /** A column name that looks like it holds patient information. */
  patientColumns: string[]
  /** Whether any chosen column gives a row its state. */
  hasState: boolean
  /** One plain sentence when the list cannot be sent at all, else null. */
  problem: string | null
  /** Cells written another way and sent in one standard form, per kind: how many, and the first as an example. */
  formats: Partial<Record<FormatKind, { count: number; from: string; to: string }>>
}

export type FormatKind = 'state' | 'phone' | 'fax' | 'postal'
export const FORMAT_LABEL: Record<FormatKind, string> = { state: 'State', phone: 'Phone', fax: 'Fax', postal: 'ZIP code' }

/** The names in a cell of an insurance list column: "Aetna; Medicaid, Tufts" -> three names. */
export function insuranceNames(cell: string): string[] {
  return cell.split(/\s*(?:[;,|\n]|\s\/\s)\s*/).map((n) => n.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** The most distinct plan names one list column may hold. */
export const MAX_LISTED_PLANS = 60

/** The list screen of the server (app/list_import.py), run here first: phrases that name a person. */
const PATIENT_PHRASES = [
  /\b\d{3}-\d{2}-\d{4}\b/, /\bsocial security\b/i, /\bdate of birth\b/i, /\bd\.?o\.?b\.?\s*[:=]/i,
  /\bmedical record (?:number|no\.?|#)/i, /\bmrn\s*[:#=]/i, /\bpatient(?:'s)? name\s*[:=]/i,
]

export function looksLikePatientInformation(text: string): boolean {
  return !!text && (detectSensitive(text).length > 0 || PATIENT_PHRASES.some((p) => p.test(text)))
}

/** Rows as a sentence: "row 4", "rows 4 and 9", "rows 4, 9 and 12", "rows 4, 9, 12 and 3 more". */
export function rowWords(rows: number[]): string {
  const r = [...new Set(rows)].sort((a, b) => a - b)
  if (r.length === 1) return `row ${r[0]}`
  const shown = r.slice(0, 5)
  const more = r.length - shown.length
  if (more > 0) return `rows ${shown.join(', ')} and ${more} more`
  return `rows ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

/**
 * The list as it is sent, from the sheet's rows, its header row and the person's choices. `fileRowOf(i)` is the
 * row in the file of `rows[i]` (row 1 is the sheet's first).
 */
export function buildList(rows: string[][], headerRow: number, columns: Column[]): BuiltList {
  const chosen = columns.filter((c) => c.field !== 'skip' && !c.locked)
  const has = (f: Field) => chosen.some((c) => c.field === f)
  const insurers = chosen.filter((c) => c.field === 'insurer')
  const out: string[] = []
  const want = (name: string, when: boolean) => when && out.push(name)
  want('name', has('name'))
  want('specialty', has('specialty'))
  want('subspecialty', has('subspecialty'))
  want('tags', has('tags') || has('tagYN'))
  want('county', has('county'))
  want('street', has('street') || has('street2') || has('address'))
  want('town', has('town') || has('townState') || has('address'))
  want('state', has('state') || has('townState') || has('address'))
  want('postal code', has('postal') || has('address') || has('townState'))
  want('phone', has('phone') || has('phoneFax'))
  want('fax', has('fax') || has('phoneFax') || has('phone'))
  want('website', has('website'))
  want('new patients', has('newPatients'))
  want('children', has('children'))
  want('Spanish', has('spanish'))
  const insurerNames = insurers.map((c) => c.header.trim().replace(/^insurer\s*:\s*/i, '').replace(/\s+/g, ' ').slice(0, MAX_INSURER_NAME))
  insurerNames.forEach((n) => out.push(`insurer:${n}`))
  // A column that lists plans by name: each name it holds is a plan of its own, yes where a row names it.
  const lists = chosen.filter((c) => c.field === 'insuranceList')
  const listed = new Map<string, string>()
  for (const c of lists) {
    for (const r of rows.slice(headerRow + 1)) {
      for (const n of insuranceNames(r[c.index] ?? '')) {
        const name = n.slice(0, MAX_INSURER_NAME)
        const key = name.toLowerCase()
        if (insurerNames.some((x) => x.toLowerCase() === key)) continue
        // One plan per name whatever its case; a capitalized spelling is the one kept ("Medicaid" over "medicaid").
        const had = listed.get(key)
        if (!had || (had === had.toLowerCase() && name !== name.toLowerCase())) listed.set(key, name)
      }
    }
  }
  for (const name of listed.values()) out.push(`insurer:${name}`)
  const insurerAt = (name: string) => out.findIndex((c) => c.toLowerCase() === `insurer:${name.toLowerCase()}`)
  const at = (name: string) => out.indexOf(name)

  const built: BuiltList = {
    columns: out, rows: [], fileRows: [], skipped: [], notes: [], patientRows: [], patientColumns: [],
    hasState: has('state') || has('townState') || has('address'), problem: null, formats: {},
  }
  const tidy = (kind: FormatKind, from: string, to: string) => {
    if (!to || from === to) return
    const f = built.formats[kind]
    if (f) f.count += 1
    else built.formats[kind] = { count: 1, from, to }
  }
  for (const n of listed.values()) if (looksLikePatientInformation(n)) built.patientColumns.push(n)
  if (listed.size > MAX_LISTED_PLANS) {
    built.problem = `The insurance column names ${listed.size} different plans. Up to ${MAX_LISTED_PLANS} can be loaded at once: check it for spelling differences, or set it to Do not load.`
    return built
  }
  for (const n of insurerNames) if (looksLikePatientInformation(n)) built.patientColumns.push(n)
  if (!has('name')) {
    built.problem = 'Choose the column that holds the office name.'
    return built
  }
  const seenInsurer = new Set<string>()
  for (const n of insurerNames) {
    if (seenInsurer.has(n.toLowerCase())) {
      built.problem = 'Two insurance columns have the same name. Rename one in your spreadsheet, or set it to Do not load.'
      return built
    }
    seenInsurer.add(n.toLowerCase())
  }

  rows.slice(headerRow + 1).forEach((r, i) => {
    const fileRow = headerRow + 2 + i
    if (!r.some((c) => (c ?? '').trim())) return
    const cell = (c: Column) => (r[c.index] ?? '').replace(/\s+/g, ' ').trim()
    const row = out.map(() => '')
    const set = (name: string, value: string) => {
      const k = at(name)
      if (k >= 0 && value && !row[k]) row[k] = value
    }
    const notes: string[] = []
    const tags: string[] = []
    let skip = ''
    for (const c of chosen) {
      const v = cell(c)
      if (!v) continue
      switch (c.field) {
        case 'name': set('name', v); break
        case 'specialty': set('specialty', v); break
        case 'subspecialty': set('subspecialty', v); break
        case 'county': set('county', v); break
        case 'tags': tags.push(v); break
        case 'tagYN': if (insurerMark(v) === 'Y') tags.push(c.header.replace(/\s+/g, ' ').trim()); break
        case 'town': set('town', v); break
        case 'state': tidy('state', v, stateCode(v)); set('state', stateCode(v) || v); break
        case 'website': set('website', v); break
        case 'newPatients': set('new patients', v); break
        case 'children': set('children', v); break
        case 'spanish': set('Spanish', v); break
        case 'postal': tidy('postal', v, zipText(v)); set('postal code', zipText(v)); break
        case 'street': {
          const k = at('street')
          row[k] = row[k] ? `${v}, ${row[k]}` : v
          break
        }
        case 'street2': {
          const k = at('street')
          row[k] = row[k] ? `${row[k]}, ${v}` : v
          break
        }
        case 'townState': {
          const s = splitTownState(v)
          if (s) {
            set('town', s.town)
            if (s.state) set('state', s.state)
            if (s.postal) set('postal code', s.postal)
          }
          break
        }
        case 'address': {
          const s = splitAddress(r[c.index] ?? '')
          if (s) {
            const k = at('street')
            row[k] = row[k] ? `${s.street}, ${row[k]}` : s.street
            set('town', s.town)
            set('state', s.state)
            set('postal code', s.postal)
          } else {
            set('street', v)
            notes.push('The address could not be split into street, town, state and ZIP.')
          }
          break
        }
        case 'phone':
        case 'fax':
        case 'phoneFax': {
          const found = phoneNumbers(v)
          if (!found.length) {
            set(c.field === 'fax' ? 'fax' : 'phone', v)
            break
          }
          // Labeled numbers go where their label says; unlabeled ones fill the column's own field (a phone and fax
          // column: the phone, then the fax). Any further number is said, not kept.
          const order: ('phone' | 'fax')[] = c.field === 'fax' ? ['fax'] : c.field === 'phone' ? ['phone'] : ['phone', 'fax']
          let next = 0
          for (const p of found) {
            const to = p.label || order[next++]
            if (!to) {
              notes.push(`The ${c.field === 'fax' ? 'fax' : 'phone'} cell holds more than one number; the first was kept.`)
              continue
            }
            if (found.length === 1) tidy(to, v, p.number)
            set(to, p.number)
          }
          break
        }
        case 'insuranceList': {
          for (const n of insuranceNames(v)) {
            const k = insurerAt(n.slice(0, MAX_INSURER_NAME))
            if (k >= 0) row[k] = 'Y'
          }
          break
        }
        case 'insurer': {
          const mark = insurerMark(v)
          const k = insurerAt(insurerNames[insurers.indexOf(c)])
          if (mark === null) notes.push(`An insurance cell says something other than yes or no; it was kept as unknown.`)
          row[k] = mark ?? 'U'
          break
        }
      }
    }
    if (tags.length) row[at('tags')] = tags.join('; ')
    row.forEach((v, k) => {
      const cap = out[k] === 'tags' ? MAX_TAGS_CELL : MAX_CELL
      if (v.length > cap) skip = `A cell is longer than ${cap.toLocaleString('en-US')} characters.`
    })
    if (row.some(looksLikePatientInformation)) built.patientRows.push(fileRow)
    if (skip) {
      built.skipped.push({ row: fileRow, reason: skip })
      return
    }
    built.rows.push(row)
    built.fileRows.push(fileRow)
    for (const reason of new Set(notes)) built.notes.push({ row: fileRow, reason })
  })
  // A field a split column could fill but never did (no fax in any phone cell) is not sent. Insurance columns stay:
  // each was matched to a plan.
  const used = built.columns.map((c, i) => c === 'name' || c.startsWith('insurer:') || built.rows.some((r) => r[i] !== ''))
  if (used.includes(false)) {
    built.columns = built.columns.filter((_, i) => used[i])
    built.rows = built.rows.map((r) => r.filter((_, i) => used[i]))
  }
  if (built.rows.length + built.skipped.length === 0) built.problem = 'This sheet has no rows under its column names.'
  else if (built.rows.length > MAX_ROWS) {
    built.problem = `This spreadsheet has ${built.rows.length.toLocaleString('en-US')} rows. Up to ${MAX_ROWS.toLocaleString('en-US')} can be loaded at once: split it into two files and load each.`
  }
  return built
}

/** The UTF-8 size of a value as JSON, the way the request carries it. */
export function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

// ── The CSV files ───────────────────────────────────────────────────────────

/** A cell as CSV: quoted when needed, and a cell a spreadsheet would read as a formula starts with ' so it stays text. */
export function csvCell(value: string): string {
  const v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function toCsv(rows: string[][]): string {
  return `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/**
 * The rows that were not added, as the file had them (the chosen columns, under their own names), with the row in
 * the file and the reason first: fix them and load the file again.
 */
export function leftOutCsv(rows: string[][], columns: Column[], leftOut: Note[]): string {
  const kept = columns.filter((c) => c.field !== 'skip' && !c.locked)
  const byRow = new Map<number, string[]>()
  for (const n of leftOut) byRow.set(n.row, [...(byRow.get(n.row) ?? []), n.reason])
  const out = [['Row in your file', 'Why it was left out', ...kept.map((c) => c.header)]]
  for (const row of [...byRow.keys()].sort((a, b) => a - b)) {
    const r = rows[row - 1] ?? []
    out.push([String(row), byRow.get(row)!.join(' '), ...kept.map((c) => r[c.index] ?? '')])
  }
  return toCsv(out)
}

/** The sample spreadsheet: invented offices, 555 numbers, laid out the way clinics keep theirs. */
export const SAMPLE_ROWS: string[][] = [
  ['Office Name', 'Specialty', 'Address', 'City', 'State', 'ZIP', 'Phone', 'Fax', 'Accepting New Patients',
    'Sees Children', 'Spanish Spoken', 'Website', 'Example Health Plan'],
  ['Harborview Cardiology Example', 'Cardiology', '100 Example Way, Suite 2', 'Providence', 'RI', '02903',
    '401-555-0101', '401-555-0102', 'Yes', 'No', 'Yes', 'harborview-cardiology.example', 'Y'],
  ['Bayside Dermatology Example', 'Dermatology', '22 Sample Street', 'Warwick', 'RI', '02886', '(401) 555-0103',
    '(401) 555-0104', 'No', 'Yes', '', '', 'N'],
  ['Mill River Eye Example', 'Ophthalmology', '7 Demo Road', 'Pawtucket', 'RI', '02860', '401.555.0105', '',
    '', '', 'No', 'millriver-eye.example', ''],
  ['Lantern Pediatric Example', 'Pediatrics', '45 Placeholder Avenue', 'Cranston', 'RI', '02910', '401-555-0107',
    '401-555-0108', 'Yes', 'Yes', 'Yes', '', 'Y'],
]

export const sampleCsv = () => toCsv(SAMPLE_ROWS)
