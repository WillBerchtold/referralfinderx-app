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
/** A tags cell holds several names. They are kept with the subspecialty in one text, the one the office editor
 *  saves, so the cap is the editor's. */
export const MAX_TAGS_CELL = 400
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
export const MANY: ReadonlySet<Field> = new Set(['skip', 'insurer', 'tagYN', 'insuranceList'])

export const NOTES_REASON = 'Notes are never loaded: they can hold patient information.'

const NOTES_WORDS = /note|comment|remark|memo|annotation/i
const NOT_NOTES = /memorial/gi

/** A notes column in any spelling (notes, Comments, remarks, memo...), as the server reads one; "Memorial" is not. */
export function isNotesColumn(header: string): boolean {
  return NOTES_WORDS.test((header ?? '').replace(NOT_NOTES, ' '))
}

/** A text's plain words: lower case, accents set aside ("Español" is "espanol"), punctuation and underscores as
 *  spaces ("ADDR_LINE_1" is "addr line 1"). */
export const words = (s: string) =>
  (s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+/g) ?? []).join(' ')

/** Header spellings, by their words (case, spacing and punctuation do not matter). A Map, so a heading such as
 *  "constructor" or "__proto__" is only ever a heading. */
const ALIASES = new Map<string, Field>()
const alias = (field: Field, ...names: string[]) => names.forEach((n) => ALIASES.set(words(n), field))
alias('name', 'name', 'office', 'office name', 'practice', 'practice name', 'provider', 'provider name', 'clinic',
  'clinic name', 'facility', 'facility name', 'organization', 'organization name', 'group', 'group name',
  'referral office', 'specialist', 'specialist name', 'doctor', 'physician', 'site', 'site name', 'location name',
  'business name', 'vendor', 'agency', 'referral to', 'refer to', 'referring to', 'practice nm', 'prov name',
  'office nm', 'name of practice', 'name of office', 'specialist office', 'referral provider', 'referral site',
  'nombre', 'nombre de la oficina', 'consultorio', 'dept name', 'department name', 'clinic site', 'practice location')
alias('specialty', 'specialty', 'speciality', 'specialties', 'specialty type', 'department', 'dept', 'service',
  'type', 'provider type', 'office type', 'category', 'specialty area', 'spec', 'spclty', 'specialty desc',
  'specialty description', 'dept specialty', 'type of practice', 'practice type', 'kind of doctor', 'field',
  'especialidad', 'service line', 'referral type', 'specialty name')
alias('subspecialty', 'subspecialty', 'sub specialty', 'subspecialties', 'focus', 'sub type', 'subtype',
  'secondary specialty', 'area of focus', 'clinical focus')
alias('tags', 'tags', 'tag', 'keywords', 'key words', 'procedures', 'procedures offered', 'conditions',
  'conditions treated', 'tests', 'tests offered', 'services offered', 'special services', 'other services',
  'services', 'services provided', 'what they do', 'treats', 'offers', 'procedures done', 'servicios')
alias('county', 'county', 'county name', 'parish', 'borough', 'cnty', 'county nm')
alias('town', 'town', 'city', 'municipality', 'city town', 'town city', 'locality', 'city name', 'town name',
  'ciudad', 'pueblo', 'village')
alias('state', 'state', 'st', 'state code', 'province', 'state province', 'state abbr', 'state abbreviation',
  'state c', 'estado', 'st abbr')
alias('townState', 'city state', 'town state', 'city st', 'city and state', 'town and state', 'location', 'locations',
  'office location', 'where', 'area', 'city state zip', 'town state zip', 'city st zip', 'csz')
alias('address', 'full address', 'complete address', 'mailing address', 'office address', 'physical address',
  'location address', 'practice address', 'full addr', 'direccion')
alias('street', 'address', 'street', 'street address', 'address 1', 'address1', 'address line 1', 'addr',
  'street 1', 'street1', 'address line1', 'addr line 1', 'addr1', 'addr 1', 'add1', 'add 1', 'street addr',
  'address line one', 'address 1st line')
alias('street2', 'address 2', 'address2', 'address line 2', 'suite', 'unit', 'ste', 'street 2', 'floor',
  'suite unit', 'address line2', 'addr line 2', 'addr2', 'addr 2', 'add2', 'suite number', 'suite no', 'room',
  'building', 'bldg')
alias('postal', 'zip', 'zip code', 'zipcode', 'postal code', 'postcode', 'zip 4', 'postal', 'zip cd', 'zip5',
  'zip 5', 'codigo postal')
alias('phone', 'phone', 'phone number', 'telephone', 'telephone number', 'tel', 'main phone', 'office phone',
  'phone no', 'ph', 'contact number', 'main number', 'number', 'scheduling phone', 'appointment phone', 'phone 1',
  'phone num', 'phone nbr', 'tel no', 'tel number', 'phone 1st', 'scheduling', 'appt line', 'appointment line',
  'referral phone', 'office number', 'telefono', 'phone num 1', 'primary phone', 'work phone', 'call')
alias('fax', 'fax', 'fax number', 'fax no', 'referral fax', 'office fax', 'fax 1', 'main fax', 'fax num', 'fax nbr',
  'fax line', 'referrals fax', 'fax for referrals', 'fax referrals to', 'fx')
alias('phoneFax', 'phone fax', 'phone and fax', 'phone fax number', 'phone fax numbers', 'contact', 'contact info',
  'phone numbers', 'numbers', 'tel fax', 'telephone fax', 'ph fax', 'phone fx', 'contact numbers', 'contact information')
alias('website', 'website', 'web site', 'url', 'web', 'homepage', 'home page', 'web address', 'site url', 'www',
  'web page', 'webpage', 'link', 'online', 'pagina web', 'sitio web')
alias('newPatients', 'new patients', 'accepting new patients', 'taking new patients', 'accepting', 'new pts',
  'accepts new patients', 'new patient', 'accepting patients', 'open to new patients', 'np', 'accepting new pts',
  'new pts y n', 'accepting new pt yn', 'accepting new pt', 'open panel', 'panel open', 'panel status',
  'taking new', 'new pt', 'nuevos pacientes', 'accepting np')
alias('children', 'children', 'pediatric', 'pediatrics', 'pedi', 'peds', 'sees children', 'kids', 'treats children',
  'sees kids', 'children seen', 'accepts children', 'pediatric patients', 'sees peds', 'peds ok', 'ninos',
  'age range', 'ages', 'ages seen', 'pedi yn')
alias('spanish', 'spanish', 'spanish spoken', 'speaks spanish', 'habla espanol', 'spanish speaking',
  'spanish speaker', 'se habla espanol', 'espanol', 'spanish staff', 'spanish yn', 'bilingual spanish',
  'spanish interpreter', 'interpreter spanish')
alias('insuranceList', 'insurance', 'insurances', 'insurance accepted', 'insurances accepted', 'ins accepted',
  'ins', 'insurance taken', 'insurances taken', 'plans', 'plans accepted', 'accepted plans', 'payers',
  'payers accepted', 'accepted insurance', 'carriers', 'insurance plans', 'ins plans', 'networks', 'in network',
  'in network with', 'participating plans', 'seguros', 'aseguranzas', 'insurance list', 'payer list',
  'health plans', 'health plans accepted', 'contracted plans', 'ins taken')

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
  ['si', 'Y'], ['1', 'Y'],
  ['n', 'N'], ['no', 'N'], ['false', 'N'], ['declined', 'N'], ['not accepted', 'N'], ['out of network', 'N'],
  ['0', 'N'],
  ['u', 'U'], ['unknown', 'U'], ['?', 'U'], ['not sure', 'U'], ['pending', 'U'],
])

/** An insurance cell as the list keeps it: Y, N, U, or '' (blank); `null` for anything else. */
export function insurerMark(cell: string): string | null {
  const t = cell.trim().toLowerCase().replace(/[✓✔]/g, 'x')
  if (!t) return ''
  if (t === '?') return 'U'
  return YN.get(words(t)) ?? null
}

// ── The header row ──────────────────────────────────────────────────────────

/** Words around a heading's subject that say nothing about it: "Takes Medicaid?", "Kids? (Y/N)", "Office Name:". */
const QUESTION_WORDS = /^(?:(?:do|does) (?:you|we|they|it|the office) )?(?:takes?|taking|accepts?|accepting|accepted|participates? in|participating in|contracted with|in network (?:with|for)|in network|credentialed (?:with|for)|aceptan?|aceptamos) /
const TAIL_WORDS = /\s+(?:y n|yes no|y or n|yn|accepted|in network|taken|ok|flag|ind|indicator)$/

/** An insurance heading without the words around the plan's name ("Takes Medicaid?" is "Medicaid"); the heading
 *  itself when nothing is left. The server reads a heading the same way. */
export function planHeading(header: string): string {
  const text = header.replace(/\s+/g, ' ').trim()
  const plain = text
    .replace(/^[¿¡]?\s*(?:(?:do|does)\s+(?:you|we|they|it|the\s+office)\s+)?(?:takes?|taking|accepts?|accepting|accepted|participates?\s+in|participating\s+in|contracted\s+with|in[\s-]+network\s+(?:with|for)|in[\s-]+network|credentialed\s+(?:with|for)|aceptan?|aceptamos)\s+/i, '')
    .replace(/(?:\s+(?:accepted|in[\s-]+network|taken)|\s*\(?\s*(?:y\s*\/\s*n|yes\s*\/\s*no)\s*\)?)?\s*[?:]*\s*$/i, '')
    .replace(/^[\s?¿:-]+|[\s?¿:-]+$/g, '')
  return plain || text
}

/** The field a header names by itself, or null. */
export function fieldOfHeader(header: string): Field | null {
  const h = header.replace(/\s+/g, ' ').trim()
  if (!h || isNotesColumn(h)) return null
  if (/^insurer\s*:/i.test(h)) return 'insurer'
  const w = words(h.replace(/#/g, ' number ').replace(/\//g, ' '))
  if (!w) return null
  const tail = w.replace(TAIL_WORDS, '')
  return ALIASES.get(w) ?? ALIASES.get(tail) ?? ALIASES.get(w.replace(/ number$/, ''))
    ?? ALIASES.get(w.replace(QUESTION_WORDS, '')) ?? CONTAINS.find(([re]) => re.test(w))?.[1] ?? null
}

/** A header no spelling above names, read by the words it holds ("Accepting New Pts?", "Main Office Fax"). */
const CONTAINS: [RegExp, Field][] = [
  [/\bnew (?:patients?|pts?|pt)\b|\baccepting (?:new|np)\b|\bopen panel\b|\bpanel (?:open|status)\b/, 'newPatients'],
  [/\bspanish\b|\bespanol\b/, 'spanish'],
  [/\bpedi|\bchild|\bkids?\b|\bninos\b/, 'children'],
  [/\b(?:phone|tel|ph)\b.*\b(?:fax|fx)\b|\bfax\b.*\b(?:phone|tel)\b/, 'phoneFax'],
  [/\bfax\b/, 'fax'],
  [/\bphone\b|\btelephone\b|\btel\b/, 'phone'],
  [/\bzip\b|\bpostal\b/, 'postal'],
  [/\bwebsite\b|\burl\b|\bweb\b/, 'website'],
  [/\bins(?:urances?)?\b.*\b(?:accepted|taken|list)\b|\b(?:plans?|payers?|carriers?) (?:accepted|taken)\b/, 'insuranceList'],
  [/\bsub ?specialt/, 'subspecialty'],
  [/\bspecialt|\bspclty\b/, 'specialty'],
  [/\bservices?\b|\bprocedures?\b|\bconditions?\b/, 'tags'],
  [/\bcity\b.*\bstate\b|\btown\b.*\bstate\b/, 'townState'],
  [/\bcity\b|\btown\b/, 'town'],
  [/\b(?:street|address|addr)\b.*\b(?:2|two|second)\b|\bsuite\b/, 'street2'],
  [/\bstreet\b|\baddress\b|\baddr\b/, 'street'],
  [/\bcounty\b/, 'county'],
  [/\bstate\b/, 'state'],
  [/\b(?:practice|office|clinic|provider|facility|prov|dept|department|organization|group|specialist|business|site) (?:name|nm)\b/, 'name'],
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

/** The column a workbook of one sheet per specialty gets when no sheet has a specialty column: each row's sheet. */
export const SHEET_SPECIALTY = 'Specialty (the sheet\'s name)'

/**
 * The shown sheets of a workbook that are lists, read as one, when they are the same kind of list (each has a name
 * column and at least two of the first one's fields): one sheet per specialty, per region, per year. A sheet that
 * is not a list ("Read me") is left out. Columns are joined
 * by their names; when no sheet has a specialty column, each row's sheet name fills one. Each row keeps the sheet
 * and row it came from. Null when the sheets are not one kind of list.
 */
export function allSheets(sheets: { name: string; rows: string[][]; rowNumbers?: number[]; filled: number; hidden: boolean }[]):
  { name: string; rows: string[][]; rowNumbers: number[]; origin: { sheet: string; row: number }[]; filled: number; hidden: boolean } | null {
  const fieldsOf = (names: string[]) => new Set(names.map(fieldOfHeader).filter((f): f is Field => f !== null))
  const all = sheets.filter((s) => !s.hidden && s.filled > 0).map((s) => {
    const h = findHeader(s.rows)
    return { s, h, names: (s.rows[h] ?? []).map((x) => x.replace(/\s+/g, ' ').trim()) }
  })
  // A sheet of notes ("Read me") is not a list and is left out; the lists must share their fields.
  const lists = all.filter((x) => fieldsOf(x.names).has('name') && fieldsOf(x.names).size >= 2)
  if (lists.length < 2) return null
  const first = fieldsOf(lists[0].names)
  if (lists.some((x) => [...fieldsOf(x.names)].filter((k) => first.has(k)).length < 2)) return null
  const heads = lists
  const bySheet = !heads.some((x) => fieldsOf(x.names).has('specialty'))
  const keys: string[] = []
  const label = new Map<string, string>()
  for (const x of heads) {
    for (const h of x.names) {
      const k = words(h)
      if (!k || label.has(k)) continue
      label.set(k, h)
      keys.push(k)
    }
  }
  const header = keys.map((k) => label.get(k)!)
  if (bySheet) header.push(SHEET_SPECIALTY)
  const rows: string[][] = [header]
  const origin = [{ sheet: '', row: 0 }]
  let filled = header.length
  for (const x of heads) {
    const to = x.names.map((h) => keys.indexOf(words(h)))
    for (let i = x.h + 1; i < x.s.rows.length; i += 1) {
      const r = x.s.rows[i]
      if (!r.some((c) => c.trim())) continue
      const out = header.map(() => '')
      r.forEach((c, j) => {
        if ((to[j] ?? -1) >= 0 && c.trim()) {
          out[to[j]] = c
          filled += 1
        }
      })
      if (bySheet) out[header.length - 1] = x.s.name
      rows.push(out)
      origin.push({ sheet: x.s.name, row: x.s.rowNumbers?.[i] ?? i + 1 })
    }
  }
  return { name: `All ${heads.length} sheets`, rows, rowNumbers: rows.map((_, i) => i + 1), origin, filled, hidden: false }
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

const share = (cells: string[], test: (c: string) => boolean) => {
  const filled = cells.filter((c) => c.trim())
  return filled.length ? filled.filter(test).length / filled.length : 0
}

/** What a column's cells show, beside its heading: the names the server knows (insurers, standard tags). */
export interface Evidence {
  /** The standard tag names (`tagWords`). */
  tags?: ReadonlySet<string>
  /** The insurer names the insurance list knows, folded (`insurerWords`). */
  insurers?: ReadonlySet<string>
}

/** Insurer names people write that a list of plans holds, beyond the insurance list's own names. */
const COMMON_INSURERS = ['bcbs', 'blue cross', 'blue shield', 'blue cross blue shield', 'bluecross blueshield', 'uhc',
  'united', 'united healthcare', 'unitedhealthcare', 'tricare', 'champva', 'medicaid', 'medicare', 'medicare advantage',
  'aetna', 'cigna', 'humana', 'anthem', 'kaiser', 'ambetter', 'molina', 'wellcare', 'caresource', 'centene',
  'oscar', 'hmo', 'ppo', 'chip', 'va', 'workers comp', 'workers compensation', 'commercial']
const LINE_TAIL = /\s(?:medicaid|medicare|commercial|advantage|duals?|hmo|ppo|epo|pos|plans?|choice|community plan|marketplace|exchange)$/

/** The insurer names a list column's cells are compared with: the server's, and the common short forms. */
export function insurerWords(names: readonly string[]): Set<string> {
  return new Set([...names.map(words), ...COMMON_INSURERS].filter(Boolean))
}

function isInsurer(item: string, known: ReadonlySet<string>): boolean {
  let w = words(item)
  for (let i = 0; i < 3 && w; i += 1) {
    if (known.has(w)) return true
    const shorter = w.replace(LINE_TAIL, '')
    if (shorter === w) break
    w = shorter
  }
  return false
}

/** Cells that are lists ("EKG; stress test", "CT, MRI, Ultrasound"): their items. */
const items = (cell: string) => cell.split(/\s*[;,|\n]\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean)

/** The share of filled cells whose items are mostly names in `known` (by `test`). */
function mostlyKnown(cells: string[], test: (item: string) => boolean): number {
  return share(cells, (c) => {
    const list = items(c)
    return list.length > 0 && list.filter(test).length / list.length >= 0.5
  })
}

/** The field a column fills: its heading, then its cells as evidence. A list of names that are mostly insurers is a
 *  list of insurance plans, mostly standard tags a tags list, whatever the column is called; a column of Y and N is
 *  a plan (or a tag, when headed by one); a place column is a town, a town and state, or a whole address by what
 *  its cells hold (each cell is split on its own either way). */
export function guessField(header: string, cells: string[], known?: ReadonlySet<string> | Evidence): Field {
  const evidence: Evidence = known instanceof Set ? { tags: known } : ((known as Evidence | undefined) ?? {})
  const byName = fieldOfHeader(header)
  if (header.trim() && isNotesColumn(header)) return 'skip'
  const filled = cells.filter((c) => c.trim())
  const marks = filled.length > 0 && filled.every((c) => { const m = insurerMark(c); return m !== null && m !== '' })
  if (byName === 'street' || byName === 'address' || byName === 'town' || byName === 'townState') {
    const placed = filled.map((c) => splitPlace(c)).filter((x): x is Place => x !== null)
    const streets = placed.filter((x) => x.street && x.town).length
    const states = placed.filter((x) => x.state).length
    if (byName === 'street' || byName === 'address') return streets >= placed.length / 2 && placed.length ? 'address' : byName
    return streets >= placed.length / 2 && placed.length ? 'address' : states > 0 ? 'townState' : 'town'
  }
  if (byName === 'phone') {
    return share(cells, (c) => phoneNumbers(c).length > 1 && /fax|\bf\b/i.test(c)) >= 0.3 ? 'phoneFax' : 'phone'
  }
  if (byName === 'insuranceList' && marks) return 'insurer'
  const insurers = evidence.insurers ? mostlyKnown(filled, (i) => isInsurer(i, evidence.insurers!)) : 0
  const tags = evidence.tags ? mostlyKnown(filled, (i) => evidence.tags!.has(words(i))) : 0
  const listy = share(filled, (c) => items(c).length > 1)
  if (byName === 'specialty' && filled.length && (tags >= 0.5 && listy >= 0.3)) return 'tags'
  if (byName === 'tags' && filled.length && insurers >= 0.6) return 'insuranceList'
  if (byName) return byName
  if (marks) {
    // A Y/N column headed by a standard tag ("Sleep Study") marks the offices with that tag.
    if (evidence.tags?.has(words(header))) return 'tagYN'
    if (header.trim() && header.trim().length <= MAX_INSURER_NAME) return 'insurer'
    return 'skip'
  }
  if (filled.length && insurers >= 0.6) return 'insuranceList'
  // "Insurance", "Plans accepted": a list of names in each cell ("Aetna; Medicaid").
  if (/\b(insurances?|plans?|payers?|carriers?|seguros?)\b/i.test(header) && filled.length > 0) return 'insuranceList'
  if (filled.length && tags >= 0.6) return 'tags'
  return 'skip'
}

/** The standard tag names, as `guessField` compares a heading with them. */
export function tagWords(names: readonly string[]): Set<string> {
  return new Set(names.map(words).filter(Boolean))
}

/** A heading that is only a line of insurance: under its insurer's group heading it takes the insurer's name. */
const LINE_ONLY = /^(?:commercial|medicaid|medicare|medicare advantage|advantage|duals?|dual eligible|hmo|ppo|epo|pos|marketplace|exchange|chip|individual|employer|group|y n|yes no|accepted|in network|taken)$/

/** Two header rows: a group above ("Aetna" over "Commercial" and "Medicare", often merged) and the names below. A
 *  name below that is only a line takes its group's name in front ("Aetna Commercial"); a name of its own
 *  ("Neighborhood Health" under "Medicaid plans") stays as it is. A row above that is one title across the sheet
 *  is not a group. */
function withGroups(rows: string[][], headerRow: number): string[] {
  const header = (rows[headerRow] ?? []).map((h) => h.replace(/\s+/g, ' ').trim())
  const above = headerRow > 0 ? (rows[headerRow - 1] ?? []).map((h) => h.replace(/\s+/g, ' ').trim()) : []
  const distinct = new Set(above.filter(Boolean))
  if (distinct.size < 2) return header
  return header.map((h, i) => {
    const group = above[i] ?? ''
    if (!group || !h || words(group) === words(h)) return h || group
    return LINE_ONLY.test(words(h)) ? `${group} ${h}` : h
  })
}

/** The columns of a sheet under its header row, each with its guess and samples. `known` (from `tagWords` and
 *  `insurerWords`) lets the cells be read as evidence: a Y/N column headed by a standard tag is that tag, a column
 *  of insurer names a list of plans. */
export function readColumns(rows: string[][], headerRow: number, known?: ReadonlySet<string> | Evidence): Column[] {
  const header = withGroups(rows, headerRow)
  const data = rows.slice(headerRow + 1)
  const used = new Set<Field>()
  return header.map((h, index) => {
    const cells = data.map((r) => r[index] ?? '')
    // Three different values, so a column of one town repeated still shows what else it holds.
    const samples = [...new Set(cells.map((c) => c.trim()).filter(Boolean))].slice(0, 3)
    if (h.trim() && isNotesColumn(h)) return { index, header: h.trim(), samples, field: 'skip' as Field, locked: NOTES_REASON }
    let field = guessField(h, cells, known)
    if (!MANY.has(field) && used.has(field)) field = 'skip'
    used.add(field)
    return { index, header: h.trim() || `Column ${index + 1}`, samples, field }
  }).filter((c) => c.header || c.samples.length)
}

// ── Splitting cells ─────────────────────────────────────────────────────────

/** A place cell split: what of street, town, state and ZIP it holds ('' for each it does not). */
export interface Place {
  street: string
  town: string
  state: string
  postal: string
}

/** A street, a suite or a box: never a town. */
const STREETY = /^\s*(?:#?\d+[a-z]?\b|one\b|p\.?\s*o\.?\s*box\b|box\b)|\b(?:suite|ste|unit|apt|floor|bldg|building|room|rm)\b\.?\s*#?\s*\w|#\s*\d|\d/i

/**
 * One place cell, whatever its column is called, split on its own: "Miami", "Key West FL", "St Pete, FL",
 * "Jacksonville Beach, FL 32250", "Ft. Lauderdale, Florida", "100 Sample St, Suite 4, Tampa, FL 33602". A part with a
 * street number or a suite is never a town: "100 Sample St Tampa FL" has a street and a state but no town it can
 * tell apart. Null for a blank cell.
 */
export function splitPlace(cell: string): Place | null {
  const text = cell.replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' ').trim()
  if (!text) return null
  const parts = text.split(/\s*,\s*/).filter(Boolean)
  const out: Place = { street: '', town: '', state: '', postal: '' }
  const zip = /^(.*?)[\s,]*\b(\d{5}(?:-\d{4})?)$/.exec(parts[parts.length - 1] ?? '')
  if (zip && (parts.length > 1 || zip[1].trim())) {
    out.postal = zip[2]
    if (zip[1].trim()) parts[parts.length - 1] = zip[1].trim()
    else parts.pop()
  }
  const last = parts[parts.length - 1] ?? ''
  const whole = stateCode(last)
  if (whole && (parts.length > 1 || /^[A-Z]{2}\.?$/.test(last) || out.postal)) {
    out.state = whole
    parts.pop()
  } else if (last) {
    // "Key West FL", "Fort Lauderdale Florida": a state at the end of the last part.
    const code = /^(.*\S)\s+([A-Z]{2}|[A-Za-z]\.[A-Za-z]\.)$/.exec(last)
    if (code && stateCode(code[2]) && (/^[A-Z]{2}$/.test(code[2]) || parts.length > 1 || out.postal)) {
      out.state = stateCode(code[2])
      parts[parts.length - 1] = code[1]
    } else {
      const lower = last.toLowerCase()
      for (const [st, name] of Object.entries(STATE_NAMES)) {
        const n = name.toLowerCase()
        if (lower.endsWith(` ${n}`) && lower.length > n.length + 1) {
          out.state = st
          parts[parts.length - 1] = last.slice(0, last.length - n.length).trim()
          break
        }
      }
    }
  }
  const town = parts[parts.length - 1]
  if (town && !STREETY.test(town)) {
    out.town = town.replace(/[.,]+$/, '').trim()
    parts.pop()
  }
  out.street = parts.join(', ')
  return out
}

/** "12 Main St, Suite 4, Providence, RI 02903" -> street, town, state, ZIP; null when it cannot be split into all
 *  four (`splitPlace` gives what it holds). */
export function splitAddress(cell: string): { street: string; town: string; state: string; postal: string } | null {
  const p = splitPlace(cell)
  return p && p.street && p.town && p.state && p.postal ? p : null
}

/** "Providence, RI" (or "Providence RI 02903", "Providence, Rhode Island") -> town, state and ZIP; the cell as the
 *  town when it names no state. Null when the cell is blank or holds no town (a street, a suite). */
export function splitTownState(cell: string): { town: string; state?: string; postal?: string } | null {
  const p = splitPlace(cell)
  if (!p || !p.town) return null
  return { town: p.town, ...(p.state ? { state: p.state } : {}), ...(p.postal ? { postal: p.postal } : {}) }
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
  /** Whether any row has a state (a state column, or a place cell that names one). */
  hasState: boolean
  /** The file rows of sent rows with a name and no state; and the state most rows give (their likely state). */
  noState: number[]
  commonState: string
  /** One plain sentence when the list cannot be sent at all, else null. */
  problem: string | null
  /** Cells written another way and sent in one standard form, per kind: how many, and the first as an example. */
  formats: Partial<Record<FormatKind, { count: number; from: string; to: string }>>
  /** Insurance columns that answer one plan ("Medicaid" listed in one column and a "Takes Medicaid?" column): sent
   *  as one, combined where they agree. */
  combined: { plan: string; columns: string[] }[]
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

/** An insurance list cell that names no plan: "All major", "Self pay only", "Varies", "?". */
const NOT_A_PLAN = /^(?:all|all major|all major plans|all major insurances?|all plans|most|most major|most major plans|most plans|any|self pay|self pay only|selfpay|cash|cash only|cash pay|private pay|private pay only|none|no insurance|n a|na|varies|call|call to verify|call office|ask|unknown|tbd|see notes|see website|other|various)$/

/** A row that is not an office. */
export const TOTALS_ROW = 'A totals row, not an office.'
export const HEADER_ROW = 'The column names again, not an office.'
export const NAME_ONLY = 'Only a name: nothing else (town, phone, specialty, street) to add the office by.'
export const PLACE_UNSPLIT = 'The location could not be split into street, town, state and ZIP.'
const TOTALS = /^\s*(?:grand\s+)?(?:sub\s*)?(?:totals?|sum|count)(?:\s+(?:records?|rows?|offices?|providers?|practices?|count|number))?\s*:?\s*\d*\s*$/i

/**
 * The list as it is sent, from the sheet's rows, its header row and the person's choices. `rowNumbers[i]` is the
 * row in the file of `rows[i]` (without it, row i is row i + 1 of the sheet).
 */
export function buildList(rows: string[][], headerRow: number, columns: Column[], rowNumbers?: number[]): BuiltList {
  const chosen = columns.filter((c) => c.field !== 'skip' && !c.locked)
  const has = (f: Field) => chosen.some((c) => c.field === f)
  const place = (f: Field) => f === 'town' || f === 'townState' || f === 'address'
  const insurers = chosen.filter((c) => c.field === 'insurer')
  const out: string[] = []
  const want = (name: string, when: boolean) => when && out.push(name)
  want('name', has('name'))
  want('specialty', has('specialty'))
  want('subspecialty', has('subspecialty'))
  want('tags', has('tags') || has('tagYN'))
  want('county', has('county'))
  want('street', has('street') || has('street2') || has('address') || has('townState') || has('town'))
  want('town', has('town') || has('townState') || has('address') || has('street'))
  want('state', has('state') || has('townState') || has('address') || has('town') || has('street'))
  want('postal code', has('postal') || has('address') || has('townState') || has('town') || has('street'))
  want('phone', has('phone') || has('phoneFax'))
  want('fax', has('fax') || has('phoneFax') || has('phone'))
  want('website', has('website'))
  want('new patients', has('newPatients'))
  want('children', has('children'))
  want('Spanish', has('spanish'))
  // Insurance columns by the plan they answer: a heading's plain words ("Takes Medicaid?" is Medicaid). Two
  // columns that answer one plan are sent as one, combined row by row where they agree.
  const sentName = new Map<string, string>()
  const planOf = (name: string) => words(planHeading(name))
  const columnsOf = new Map<string, string[]>()
  const insurerNames: string[] = []
  for (const c of insurers) {
    // A heading asked as a question is sent by its plain words ("Takes Medicaid?" is Medicaid).
    const name = planHeading(c.header.trim().replace(/^insurer\s*:\s*/i, '')).slice(0, MAX_INSURER_NAME)
    const key = planOf(name)
    if (!sentName.has(key)) {
      sentName.set(key, name)
      insurerNames.push(name)
    }
    columnsOf.set(key, [...(columnsOf.get(key) ?? []), c.header])
  }
  // A column that lists plans by name: each name it holds is a plan of its own, yes where a row names it.
  const lists = chosen.filter((c) => c.field === 'insuranceList')
  const listed = new Map<string, string>()
  for (const c of lists) {
    for (const r of rows.slice(headerRow + 1)) {
      for (const n of insuranceNames(r[c.index] ?? '')) {
        const name = n.slice(0, MAX_INSURER_NAME)
        const key = planOf(name)
        if (!key || NOT_A_PLAN.test(words(name))) continue
        const cols = columnsOf.get(key) ?? []
        if (!cols.includes(c.header)) columnsOf.set(key, [...cols, c.header])
        // A plan a Y/N column answers too is sent once, as that column (said in the columns step).
        if (sentName.has(key)) continue
        // One plan per name whatever its case; a capitalized spelling is the one kept ("Medicaid" over "medicaid").
        const had = listed.get(key)
        if (!had || (had === had.toLowerCase() && name !== name.toLowerCase())) listed.set(key, name)
      }
    }
  }
  insurerNames.forEach((n) => out.push(`insurer:${n}`))
  for (const [key, name] of listed) {
    sentName.set(key, name)
    out.push(`insurer:${name}`)
  }
  const insurerAt = (name: string) => {
    const sent = sentName.get(planOf(name))
    return sent === undefined ? -1 : out.indexOf(`insurer:${sent}`)
  }
  const at = (name: string) => out.indexOf(name)

  const built: BuiltList = {
    columns: out, rows: [], fileRows: [], skipped: [], notes: [], patientRows: [], patientColumns: [],
    hasState: false, noState: [], commonState: '', problem: null, formats: {},
    combined: [...columnsOf.entries()].filter(([, cols]) => cols.length > 1)
      .map(([key, cols]) => ({ plan: sentName.get(key) ?? key, columns: cols })),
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
  const headerWords = new Set((rows[headerRow] ?? []).map(words).filter(Boolean))
  const states = new Map<string, number>()
  const insurerSlots = out.map((c) => c.startsWith('insurer:'))

  rows.slice(headerRow + 1).forEach((r, i) => {
    const fileRow = rowNumbers ? rowNumbers[headerRow + 1 + i] : headerRow + 2 + i
    if (!r.some((c) => (c ?? '').trim())) return
    const filledCells = r.filter((c) => (c ?? '').trim())
    if (filledCells.length >= 2 && filledCells.filter((c) => headerWords.has(words(c))).length >= Math.max(2, filledCells.length / 2)) {
      built.skipped.push({ row: fileRow, reason: HEADER_ROW })
      return
    }
    const cell = (c: Column) => (r[c.index] ?? '').replace(/\s+/g, ' ').trim()
    const row = out.map(() => '')
    const set = (name: string, value: string) => {
      const k = at(name)
      if (k >= 0 && value && !row[k]) row[k] = value
    }
    const notes: string[] = []
    const tags: string[] = []
    // Each insurance slot's answers from every column that fills it, combined once the row is read.
    const marks = new Map<number, Set<string>>()
    const mark = (k: number, m: string) => {
      if (k < 0) return
      marks.set(k, (marks.get(k) ?? new Set<string>()).add(m))
    }
    let skip = ''
    let unsplit = false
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
        case 'state': tidy('state', v, stateCode(v)); set('state', stateCode(v) || v); break
        case 'website': set('website', v); break
        case 'newPatients': set('new patients', v); break
        case 'children': set('children', v); break
        case 'spanish': set('Spanish', v); break
        case 'postal': tidy('postal', v, zipText(v)); set('postal code', zipText(v)); break
        case 'street2': {
          const k = at('street')
          row[k] = row[k] ? `${row[k]}, ${v}` : v
          break
        }
        case 'street':
        case 'town':
        case 'townState':
        case 'address': {
          // Each cell split on its own, whatever its column is called.
          const p = splitPlace(r[c.index] ?? '')
          if (!p) break
          if (c.field === 'street' && !(p.town && (p.state || p.postal))) {
            // A street cell that is only a street ("100 Sample St, Suite 4").
            const k = at('street')
            row[k] = row[k] ? `${v}, ${row[k]}` : v
            break
          }
          if (p.street) {
            const k = at('street')
            row[k] = row[k] ? `${p.street}, ${row[k]}` : p.street
          }
          if (p.town) set('town', p.town)
          if (p.state) set('state', p.state)
          if (p.postal) set('postal code', p.postal)
          if (place(c.field) && !p.town) unsplit = true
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
            if (NOT_A_PLAN.test(words(n)) || !planOf(n)) {
              notes.push(`The insurance cell says “${n.slice(0, 40)}”, which names no plan; it was left out.`)
              continue
            }
            mark(insurerAt(n.slice(0, MAX_INSURER_NAME)), 'Y')
          }
          break
        }
        case 'insurer': {
          const m = insurerMark(v)
          if (m === null) notes.push(`An insurance cell says something other than yes or no; it was kept as unknown.`)
          mark(insurerAt(planHeading(c.header.trim().replace(/^insurer\s*:\s*/i, '')).slice(0, MAX_INSURER_NAME)), m ?? 'U')
          break
        }
      }
    }
    for (const [k, set_] of marks) {
      const answers = [...set_].filter((m) => m === 'Y' || m === 'N')
      if (answers.length > 1) {
        row[k] = 'U'
        notes.push(`Two columns answer ${out[k].slice(8)} differently on this row, so it is left unknown.`)
      } else row[k] = answers[0] ?? [...set_][0] ?? ''
    }
    if (tags.length) row[at('tags')] = tags.join('; ')
    row.forEach((v, k) => {
      const cap = out[k] === 'tags' ? MAX_TAGS_CELL : MAX_CELL
      if (v.length > cap) skip = `A cell is longer than ${cap.toLocaleString('en-US')} characters.`
    })
    if (row.some(looksLikePatientInformation)) built.patientRows.push(fileRow)
    const name = row[at('name')] ?? ''
    if (!skip && name && TOTALS.test(name)) skip = TOTALS_ROW
    if (!skip && name && !row.some((v, k) => k !== at('name') && (insurerSlots[k] ? v === 'Y' || v === 'N'
        : /[A-Za-z]/.test(v) || (v.replace(/\D/g, '').length >= 7)))) skip = NAME_ONLY
    if (!skip && unsplit && !row[at('town')]) skip = PLACE_UNSPLIT
    if (skip) {
      built.skipped.push({ row: fileRow, reason: skip })
      return
    }
    const st = row[at('state')] ?? ''
    if (st) states.set(st, (states.get(st) ?? 0) + 1)
    else if (name) built.noState.push(fileRow)
    built.rows.push(row)
    built.fileRows.push(fileRow)
    for (const reason of new Set(notes)) built.notes.push({ row: fileRow, reason })
  })
  built.hasState = states.size > 0
  built.commonState = [...states.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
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
export function leftOutCsv(rows: string[][], columns: Column[], leftOut: Note[], rowNumbers?: number[],
  label: (row: number) => string = String): string {
  const kept = columns.filter((c) => c.field !== 'skip' && !c.locked)
  const byRow = new Map<number, string[]>()
  for (const n of leftOut) byRow.set(n.row, [...(byRow.get(n.row) ?? []), n.reason])
  const out = [['Row in your file', 'Why it was left out', ...kept.map((c) => c.header)]]
  const index = new Map((rowNumbers ?? []).map((n, i) => [n, i]))
  for (const row of [...byRow.keys()].sort((a, b) => a - b)) {
    const r = rows[rowNumbers ? index.get(row) ?? -1 : row - 1] ?? []
    out.push([label(row), byRow.get(row)!.join(' '), ...kept.map((c) => r[c.index] ?? '')])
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
