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

import { isBinary, notPlain, plainAnswer, planEntry, saysUnknown, type AnswerKind } from './plainAnswers'

export const MAX_ROWS = 5000
export const MAX_CELL = 200
/** A tags cell holds several names. They are kept with the subspecialty in one text, the one the office editor
 *  saves, so the cap is the editor's. */
export const MAX_TAGS_CELL = 400
/** A wait time is a few words: the office editor's cap. */
export const MAX_WAIT_CELL = 120
export const MAX_INSURER_NAME = 120
/** The API's request limit, less room for the rest of the body. */
export const MAX_BODY_BYTES = 1_000_000 - 20_000

export type Field =
  | 'skip' | 'name' | 'specialty' | 'subspecialty' | 'town' | 'state' | 'townState' | 'address' | 'street'
  | 'street2' | 'postal' | 'phone' | 'fax' | 'phoneFax' | 'website' | 'newPatients' | 'waitTime' | 'children' | 'agesSeen' | 'spanish'
  | 'insurer' | 'insuranceList' | 'tags' | 'tagYN' | 'county' | 'doctor' | 'doctorFirst' | 'doctorLast' | 'doctorCredentials' | 'nameOrDoctor'

/** The choices beside each column, in the order the menu lists them. */
export const FIELD_LABEL: Record<Field, string> = {
  skip: 'Do not load',
  name: 'Office name',
  doctor: 'Doctor (one person who sees patients)',
  nameOrDoctor: 'Office or doctor, row by row (a doctor loads under the doctor)',
  doctorFirst: 'Doctor’s first name',
  doctorLast: 'Doctor’s last name',
  doctorCredentials: 'Doctor’s credentials (MD, NP)',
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
  waitTime: 'Wait time ("2 weeks")',
  children: 'Sees children',
  agesSeen: 'Ages seen ("5 to 12", "18+")',
  spanish: 'Spanish spoken',
  insurer: 'Insurance plan (Y or N)',
  insuranceList: 'Insurance plans taken, listed in one cell',
}
export const FIELD_ORDER = Object.keys(FIELD_LABEL) as Field[]

/** The columns a server may be too old to take: it refuses a list that holds a column it does not know, so each is
 *  offered and sent only when the server names it (`GET /list-import`, `columns`). */
const NEWER_COLUMN: ReadonlyMap<Field, string> = new Map<Field, string>([['waitTime', 'wait time'], ['agesSeen', 'ages seen']])

/** Whether the server takes the column a field fills. */
export function isTaken(field: Field, columns: readonly string[] | undefined): boolean {
  const column = NEWER_COLUMN.get(field)
  return column === undefined || !!columns?.includes(column)
}

/** Fields a spreadsheet can fill once; `skip` and `insurer` can be chosen for any number of columns. */
export const MANY: ReadonlySet<Field> = new Set(['skip', 'insurer', 'tagYN', 'insuranceList'])

/** The columns of the clinic's own list as this app downloads it (`POST /list-export`), and the field each fills. */
const OWN_COLUMNS: ReadonlyMap<string, Field> = new Map<string, Field>([
  ['name', 'name'], ['specialty', 'specialty'], ['subspecialty', 'subspecialty'], ['tags', 'tags'], ['doctor', 'doctor'],
  ['street', 'street'], ['town', 'town'], ['state', 'state'], ['postal code', 'postal'], ['county', 'county'],
  ['phone', 'phone'], ['fax', 'fax'], ['website', 'website'], ['new patients', 'newPatients'], ['children', 'children'],
  ['Spanish', 'spanish'],
])
/** Two more, which a file saved from an older server does not have; it is still that download. */
const OWN_NEWER: ReadonlyMap<string, Field> = new Map([...NEWER_COLUMN].map(([field, column]) => [column, field]))
const ownField = (title: string): Field | undefined => OWN_COLUMNS.get(title) ?? OWN_NEWER.get(title)
/** Of those, the ones not sent as written, for the rows a person adds: a state by its name or "R.I." is its two
 *  letters, a ZIP saved as a number gets its zeros back, and answers are read. */
const OWN_READ: ReadonlySet<Field> = new Set(['state', 'postal', 'newPatients', 'children', 'spanish'])
/** The cells with a cap of their own, by column, as the server has them; any other holds `MAX_CELL`. */
const CELL_CAPS: ReadonlyMap<string, number> = new Map([['tags', MAX_TAGS_CELL], ['wait time', MAX_WAIT_CELL]])
/** The same for that download: what the office itself may hold, and everyone a doctor cell names. */
const OWN_CELL_CAPS: ReadonlyMap<string, number> = new Map([...CELL_CAPS, ['name', 400], ['subspecialty', 400],
  ['street', 300], ['website', 500], ['doctor', 10_000]])

/** Its insurance columns, one for each plan: "insurer:Example Health". */
const OWN_PLAN = /^insurer\s*:\s*/i

/** Whether a header row is that download's: every column it has always had, by name. Its cells are then sent as written;
 *  splitting a street or writing a phone number another way would change the clinic's own records. The rules it needs
 *  (here and on the server, which is told with `own_list`) are for this file alone. */
export function isOwnList(header: string[] | undefined): boolean {
  const held = new Set((header ?? []).map((h) => (h ?? '').trim()))
  return [...OWN_COLUMNS.keys()].every((c) => held.has(c))
}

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
  'referral office', 'site', 'site name', 'location name', 'group practice', 'medical group', 'practice group',
  'business name', 'vendor', 'agency', 'referral to', 'refer to', 'referring to', 'practice nm', 'prov name',
  'office nm', 'name of practice', 'name of office', 'specialist office', 'referral provider', 'referral site',
  'nombre', 'nombre de la oficina', 'consultorio', 'dept name', 'department name', 'clinic site', 'practice location')
alias('doctor', 'doctor', 'doctors', 'doctor name', 'physician', 'physicians', 'physician name', 'specialist',
  'specialists', 'specialist name', 'clinician', 'clinicians', 'clinician name', 'rendering provider',
  'rendering provider name', 'attending', 'provider full name', 'md', 'md name', 'dr', 'dr name', 'medico', 'doctor a',
  'provider s name', 'physician full name', 'referring to doctor', 'doctor or provider', 'name of doctor')
alias('nameOrDoctor', 'dr facility', 'doctor facility', 'doctor or facility', 'dr or facility', 'provider facility',
  'provider or facility', 'facility doctor', 'facility or doctor', 'doctor practice', 'doctor or practice',
  'dr practice', 'provider practice', 'provider or practice', 'physician facility', 'physician or facility',
  'doctor office', 'doctor or office', 'office or doctor', 'practice or doctor', 'name doctor or facility')
alias('doctorFirst', 'first name', 'first', 'provider first name', 'doctor first name', 'physician first name', 'fname',
  'first nm', 'given name', 'prov first name', 'nombre de pila')
alias('doctorLast', 'last name', 'last', 'provider last name', 'doctor last name', 'physician last name', 'lname',
  'last nm', 'surname', 'family name', 'prov last name', 'apellido')
alias('doctorCredentials', 'credentials', 'credential', 'degree', 'degrees', 'suffix', 'provider credentials',
  'license type', 'prov type', 'title md do np')
alias('specialty', 'specialty', 'speciality', 'type of doctor', 'type of provider', 'kind of provider', 'doctor type',
  'physician type', 'specialist type', 'type of specialist', 'specialties', 'specialty type', 'department', 'dept', 'service',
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
  'pedi yn')
alias('waitTime', 'wait time', 'wait times', 'wait', 'waiting time', 'current wait', 'booking delay', 'appointment wait',
  'new patient wait', 'new patient wait time', 'wait for new patients', 'tiempo de espera')
// Never "age" alone: a column with that heading may be a patient's.
alias('agesSeen', 'ages seen', 'ages', 'age range', 'age ranges', 'age group', 'age groups', 'ages accepted', 'ages served',
  'ages treated', 'patient ages', 'edades')
alias('spanish', 'spanish', 'spanish spoken', 'speaks spanish', 'habla espanol', 'spanish speaking',
  'spanish speaker', 'se habla espanol', 'espanol', 'spanish staff', 'spanish yn', 'bilingual spanish',
  'spanish interpreter', 'interpreter spanish')
alias('insuranceList', 'insurance', 'insurances', 'insurance accepted', 'insurances accepted', 'ins accepted',
  'ins', 'insurance taken', 'insurances taken', 'plans', 'plans accepted', 'accepted plans', 'payers',
  'payers accepted', 'accepted insurance', 'carriers', 'insurance plans', 'ins plans', 'networks', 'in network',
  'in network with', 'participating plans', 'seguros', 'aseguranzas', 'insurance list', 'payer list',
  'health plans', 'health plans accepted', 'contracted plans', 'ins taken')

const STATE_CODES = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV ' +
  'NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI AE').split(' '))
export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine',
  MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas',
  UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  PR: 'Puerto Rico',
}
const STATE_BY_NAME = new Map([...Object.entries(STATE_NAMES).map(([c, n]): [string, string] => [n.toLowerCase(), c]),
  ['virgin islands', 'VI'], ['us virgin islands', 'VI']])

/** "RI", "ri", "R.I.", "Rhode Island" -> "RI"; anything else "". */
export function stateCode(text: string): string {
  const t = text.trim().replace(/\./g, '')
  if (STATE_CODES.has(t.toUpperCase())) return t.toUpperCase()
  return STATE_BY_NAME.get(t.toLowerCase().replace(/\s+/g, ' ')) ?? ''
}

/** An insurance cell as the list keeps it, by the closed yes or no rule (plainAnswers.ts): Y, N, U (a cell that
 *  says plainly it is not known: "U", "N/A", "?"), or '' (blank); `null` for anything else. `binary`: the column
 *  holds nothing but 0 and 1. */
/** Whether a column's cells are yes/no marks: most (four in five) are a plain answer or a plain unknown, one at
 *  least a yes or no. Only which field the column is; each cell is still read alone. */
function markColumn(filled: string[], binary: boolean): boolean {
  const marks = filled.map((c) => insurerMark(c, binary))
  return marks.some((m) => m === 'Y' || m === 'N') && marks.filter((m) => m !== null).length >= 0.8 * filled.length
}

export function insurerMark(cell: string, binary = false): string | null {
  const a = plainAnswer(cell, 'insurer', binary)
  if (a === 'Y' || a === 'N' || a === '') return a
  return saysUnknown(cell) ? 'U' : null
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
 *  first row as full as the fullest. Title rows above it are skipped. -1 when the sheet has no column names: its
 *  first row is already an office (a phone number, a ZIP code or a "Town, ST" in it, and no names we know). */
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
  const first = top.find((r) => r.some((c) => c.trim()))
  if (first && first.some((c) => phoneNumbers(c).length > 0 || /\b\d{5}(?:-\d{4})?\s*$/.test(c.trim()))) {
    return top.indexOf(first) - 1
  }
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
  const lists = all.filter((x) => (fieldsOf(x.names).has('name') || fieldsOf(x.names).has('doctor')) && fieldsOf(x.names).size >= 2)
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
  /** True when the heading and the cells agree on the field; false when the screen asks about the column. */
  sure: boolean
  /** For a column it is not sure of: the fields it could fill, the likeliest first (`field` is the first). */
  likely?: Field[]
  /** Read the other way round, as the person chose: a plan named is not taken, a Y is a no. Never set by the
   *  heading alone. */
  negated?: boolean
  /** Its heading has a negative or doubtful sense ("Ins NOT accepted", "Pediatric exclusion"): asked, with
   *  nothing chosen, until the person says what a Y (or a plan named) means. */
  doubt?: boolean
  /** A plan's column in the clinic's own download: its heading is the plan's name, whatever words it holds. */
  ownPlan?: boolean
}

// ── Headings and cells that say no ──────────────────────────────────────────

/** A negation in a heading, read by its words; "Y/N", "Yes/No", "Phone No." and "No. of" are not one. */
const NEGATION = /\b(?:not|non|no|doesn t|doesnt|don t|dont|won t|wont|isn t|declined|declines|denied|excluded|excludes|excluding|except|refuses|refused|out of network|oon|never)\b/
const NOT_NEGATION = /\b(?:yes no|y n|y or n|yes or no|no fault|no of|no number)\b|\bno$/g

/** Whether a heading says the opposite of its field ("Ins NOT accepted", "Not taking new patients", "No kids"). */
export function negatedHeading(header: string): boolean {
  const w = words(header.replace(/\bno\.\s*(?=of\b|\d)/gi, 'number ').replace(/\//g, ' '))
  return NEGATION.test(w.replace(NOT_NEGATION, ' ').replace(/\s+/g, ' ').trim())
}

/** The heading with its negation taken out, so the field it names can be read ("Ins NOT accepted" is "Ins
 *  accepted", "Not taking Medicaid" is "taking Medicaid"). */
export function withoutNegation(header: string): string {
  return header.replace(/\b(?:not|non|no|doesn['’]?t|don['’]?t|won['’]?t|isn['’]?t|declined|declines|denied|excluded|excludes|excluding|except|refuses|refused|out[\s-]+of[\s-]+network|oon|never)\b[-\s]*/gi, ' ')
    .replace(/\s+/g, ' ').trim()
}

/** The plan a Y/N column answers, by its plain words, any negation taken out ("Not taking Medicaid" is Medicaid). */
export function planOfColumn(c: { header: string; negated?: boolean; doubt?: boolean; ownPlan?: boolean }): string {
  const h = c.header.replace(/^insurer\s*:\s*/i, '')
  if (c.ownPlan) return h.replace(/\s+/g, ' ').trim()
  return planHeading(c.negated || c.doubt ? withoutNegation(h) : h)
}

/** The yes or no fields: a Y (or, for a list, a plan named) is loaded one way or the other round. */
export const YES_NO: ReadonlySet<Field> = new Set(['insuranceList', 'insurer', 'newPatients', 'children', 'spanish'])

/** What a Y is loaded as, read as the heading says and the other way round ("Y is loaded as: taking new
 *  patients"). `plan`: the plan a Y/N column answers. */
export function senseLabel(field: Field, reversed: boolean, plan = 'the plan'): string {
  switch (field) {
    case 'insuranceList': return `Each plan named is loaded as: ${reversed ? 'not taken' : 'taken'}`
    case 'insurer': return `Y is loaded as: ${plan} ${reversed ? 'not taken' : 'taken'}`
    case 'newPatients': return `Y is loaded as: ${reversed ? 'not taking' : 'taking'} new patients`
    case 'children': return `Y is loaded as: ${reversed ? 'does not see' : 'sees'} children`
    case 'spanish': return `Y is loaded as: Spanish ${reversed ? 'not spoken' : 'spoken'}`
    default: return ''
  }
}

/** The headings each yes or no field is sure of, by their words (a "Y/N" or "?" after them aside). Any other
 *  heading that points to the field is asked about. */
const PLAIN_HEADINGS: Partial<Record<Field, ReadonlySet<string>>> = {
  newPatients: new Set(['new patients', 'new patient', 'accepting new patients', 'taking new patients', 'new pts',
    'new pt', 'accepting new pts', 'accepting new pt', 'open to new patients', 'accepting np', 'accepts new patients',
    'accepting patients', 'taking new', 'nuevos pacientes']),
  children: new Set(['children', 'pediatric', 'pediatrics', 'pedi', 'peds', 'sees children', 'kids', 'sees kids',
    'treats children', 'children seen', 'accepts children', 'sees peds', 'ninos']),
  spanish: new Set(['spanish', 'spanish spoken', 'speaks spanish', 'habla espanol', 'se habla espanol', 'espanol',
    'spanish speaking']),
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
  /** The specialty names and their other spellings, folded (`tagWords` of the server's `specialties`). */
  specialties?: ReadonlySet<string>
  /** The columns the server takes, by name (`isTaken`). */
  columns?: readonly string[]
}

/** The field a header names by itself, less one the server does not take. */
function fieldNamed(header: string, evidence: Evidence): Field | null {
  const field = fieldOfHeader(header)
  return field && isTaken(field, evidence.columns) ? field : null
}

// ── What a cell looks like ──────────────────────────────────────────────────

/** Credentials written after a person's name: "Rita Ames, MD", "Ames, Rita M.D. (example)". */
const CREDENTIAL = /(?:^|[\s,])(?:M\.?D|D\.?O|NP|NP-C|PA|PA-C|APRN|CNP|CRNP|FNP|FNP-C|FNP-BC|DNP|RN|LCSW|LICSW|LISW|LMSW|MSW|LPCC?|LMFT|LMHC|Psy\.?D|Ph\.?D|DPM|DDS|DMD|O\.?D|Au\.?D|DPT|PT|OTR\/?L?|SLP|CCC-SLP|PMHNP|PMHNP-BC|CNM|BCBA|MBBS|FACC|FACS|FAAP)\.?(?:\s*,\s*[A-Z-]{2,7}\.?)*\s*(?:\([^)]*\))?\s*$/
/** "Ames, Rita": a family name, a comma, a given name. */
const LAST_FIRST = /^[A-Z][A-Za-z'’-]+(?:\s[A-Z][A-Za-z'’-]+)?,\s*[A-Z][a-z]+\b/
const HONORIFIC = /^\s*(?:dr|doctor)\.?\s+[A-Z]/i
const ORGANIZATION = /\b(?:inc|llc|pllc|pc|p\.c|group|associates|assoc|center|centre|clinic|health|medical|hospital|practice|partners|services|institute|care|example)\b/i

/** A cell that names a person who sees patients (a credential, "Dr.", or "Last, First"), not an office. */
export function looksLikePerson(cell: string): boolean {
  const c = cell.replace(/\s+/g, ' ').trim()
  if (!c) return false
  if (CREDENTIAL.test(c) || HONORIFIC.test(c)) return true
  return LAST_FIRST.test(c) && !ORGANIZATION.test(c.replace(/\([^)]*\)/g, ''))
}

const DATE = /^(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{2,4})$/i
const URL_CELL = /^(?:https?:\/\/|www\.)\S+$|^[a-z0-9-]+\.(?:com|org|net|gov|edu|us|health)(?:\/\S*)?$/i
const ZIP_ONLY = /^\d{5}(?:-\d{4})?$/

/** A specialty as written in a cell, compared with the known names: "Cardiologist" is Cardiology. */
function isSpecialty(cell: string, known: ReadonlySet<string>): boolean {
  const w = words(cell)
  if (!w) return false
  if (known.has(w)) return true
  const forms = [w.replace(/ists?$/, 'y'), w.replace(/ists?$/, 'ics'), w.replace(/ists?$/, ''), w.replace(/s$/, '')]
  return forms.some((f) => f !== w && known.has(f))
}

/** Words that make a Y/N column's heading an insurance plan: an insurer, a program or a word of insurance. */
const INSURANCE_WORDS = /\b(?:ins|insurance|insurer|insurers|plan|plans|payer|payers|carrier|carriers|network|medicaid|medicare|medicaide|hmo|ppo|epo|tricare|champva|chip|mutual|bcbs|blue|cross|shield|uhc|united|unitedhealthcare|healthcare|advantage|marketplace|managed|mco|commercial|dual|duals|caresource|molina|anthem|aetna|cigna|humana|ambetter|wellcare|tufts|kaiser|oscar|seguro|seguros)\b/

/** A Y/N heading that is surely an insurance plan: a known insurer or program, or a word of insurance. */
export function isPlanHeading(header: string, insurers?: ReadonlySet<string>): boolean {
  const plain = planHeading(header)
  if (insurers && isInsurer(plain, insurers)) return true
  return INSURANCE_WORDS.test(words(plain)) || /^insurer\s*:/i.test(header.trim())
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

export function isInsurer(item: string, known: ReadonlySet<string>): boolean {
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
  const byName = fieldNamed(header, evidence)
  if (header.trim() && isNotesColumn(header)) return 'skip'
  const filled = cells.filter((c) => c.trim())
  const marks = filled.length > 0 && markColumn(filled, isBinary(filled))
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
    // A Y/N column headed by a standard tag ("Sleep Study") marks the offices with that tag; one headed by an
    // insurer, a program or a word of insurance is a plan. Anything else ("Referral needed?") is never a plan by
    // itself: `readColumns` asks about it. A plan is sure only by a heading the standard list knows whole.
    if (evidence.tags?.has(words(header))) return 'tagYN'
    if (header.trim() && header.trim().length <= MAX_INSURER_NAME && isPlanHeading(header, evidence.insurers)) return 'insurer'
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
 *  ("Ashcombe Health" under "Medicaid plans") stays as it is. A row above that is one title across the sheet
 *  is not a group. */
function withGroups(rows: string[][], headerRow: number): { names: string[]; groups: string[] } {
  const header = (rows[headerRow] ?? []).map((h) => h.replace(/\s+/g, ' ').trim())
  const above = headerRow > 0 ? (rows[headerRow - 1] ?? []).map((h) => h.replace(/\s+/g, ' ').trim()) : []
  const distinct = new Set(above.filter(Boolean))
  if (distinct.size < 2) return { names: header, groups: [] }
  const names = header.map((h, i) => {
    const group = above[i] ?? ''
    if (!group || !h || words(group) === words(h)) return h || group
    return LINE_ONLY.test(words(h)) ? `${group} ${h}` : h
  })
  return { names, groups: header.map((h, i) => (h && above[i] && words(above[i]) !== words(h) ? above[i] : '')) }
}

/** Whether a heading, as a whole, is a plan or program the standard list knows ("Medicaid", "Takes Aetna?",
 *  "Aetna Medicare"); a known name with more words ("Medicaid termed", "Aetna 2024") is not. */
export function knownPlan(header: string, insurers?: ReadonlySet<string>): boolean {
  return !!insurers && isInsurer(planHeading(header.replace(/^insurer\s*:\s*/i, '')), insurers)
}

/** Headings that hold the words of a wait or of ages with more around them ("Avg wait", "Age limits"): asked, with that
 *  field first. "Age" with nothing that makes it an office's rule may be a patient's, and is not offered first. */
const WAIT_WORDS = /\b(?:waits?|waiting|espera)\b(?! (?:list|room))/
const AGES_WORDS = /\b(?:ages|edades|age (?:range|limit|group|restriction|requirement|minimum|maximum|min|max)s?)\b/

/** What one column is read as, and whether the screen is sure: the heading and the cells together. */
function readOne(header: string, cells: string[], evidence: Evidence, headless: boolean, group = ''): { field: Field; sure: boolean; likely: Field[]; doubt?: boolean } {
  const filled = cells.map((c) => c.trim()).filter(Boolean)
  const binary = isBinary(filled)
  if (!headless && negatedHeading(header)) {
    // A heading with a negation: the field it points to, read with the negation taken out, and asked about with
    // nothing chosen. The person says what a Y (or a plan named) means; it is never turned round by guessing.
    const plain = withoutNegation(header)
    const marks = filled.length > 0 && markColumn(filled, binary)
    let f: Field = fieldNamed(plain, evidence) ?? guessField(plain, cells, evidence)
    if (f === 'insuranceList' && marks) f = 'insurer'
    if (f === 'skip' && marks && plain && isPlanHeading(plain, evidence.insurers)) f = 'insurer'
    return { field: 'skip', sure: false, likely: ['skip', ...(f !== 'skip' ? [f] : [])], ...(YES_NO.has(f) ? { doubt: true } : {}) }
  }
  const byName = headless ? null : fieldNamed(header, evidence)
  const field = headless ? 'skip' : guessField(header, cells, evidence)
  if (byName === 'newPatients' || byName === 'children' || byName === 'spanish') {
    // A yes or no field is sure only by a heading of its closed list; any other heading that points to it is
    // asked, its plain sense chosen first, or nothing chosen when the heading has a doubtful sense.
    const w = words(header.replace(/\//g, ' '))
    if (PLAIN_HEADINGS[byName]!.has(w) || PLAIN_HEADINGS[byName]!.has(w.replace(TAIL_WORDS, ''))) return { field: byName, sure: true, likely: [] }
    return { field: 'skip', sure: false, likely: ['skip', byName], doubt: true }
  }
  if (!filled.length) return { field: byName ?? field, sure: true, likely: [] }
  const marks = markColumn(filled, binary)
  const person = share(filled, looksLikePerson)
  const specialty = evidence.specialties ? share(filled, (c) => isSpecialty(c, evidence.specialties!)) : 0
  const phones = share(filled, (c) => phoneNumbers(c).length > 0)
  // "Ames, Rita MD" splits like a town and state (MD): a person is never a place.
  const places = share(filled, (c) => { if (looksLikePerson(c)) return false; const p = splitPlace(c); return !!p && !!p.town && !!(p.state || p.postal) })
  const dates = share(filled, (c) => DATE.test(c))
  const distinct = new Set(filled.map(words)).size / filled.length
  if (marks && (!byName || byName === 'insuranceList' || byName === 'insurer')) {
    if (field === 'tagYN') return { field, sure: true, likely: [] }
    // A single plan is sure only when its whole heading is a plan the standard list knows, or it sits under an
    // insurer group heading ("Aetna" over "Commercial"); any other heading is asked, nothing chosen.
    const inGroup = !!group && (knownPlan(group, evidence.insurers) || isPlanHeading(group, evidence.insurers))
    if (inGroup) return { field: 'insurer', sure: true, likely: [] }
    if (field === 'insurer') {
      if (knownPlan(header, evidence.insurers)) return { field, sure: true, likely: [] }
      return { field: 'skip', sure: false, likely: ['skip', 'insurer', 'tagYN'], doubt: true }
    }
    return { field: 'skip', sure: false, likely: ['skip', 'insurer', 'tagYN', 'newPatients', 'children', 'spanish'] }
  }
  if (dates >= 0.8 && !byName) return { field: 'skip', sure: true, likely: [] }
  const offices = share(filled, (c) => !looksLikePerson(c))
  if (byName === 'nameOrDoctor') return { field: 'nameOrDoctor', sure: true, likely: [] }
  if (byName === 'name' || byName === 'doctor') {
    // A list kept by doctor: a column of people is the doctor, whatever it is called; one of offices the office;
    // one of both, row by row.
    if (person >= 0.2 && offices >= 0.2 && person < 0.8) return { field: 'nameOrDoctor', sure: false, likely: ['nameOrDoctor', byName, byName === 'name' ? 'doctor' : 'name'] }
    if (person >= 0.5) return { field: 'doctor', sure: byName === 'doctor' || person >= 0.7, likely: ['doctor', 'name'] }
    if (byName === 'doctor' && person < 0.2 && share(filled, (c) => ORGANIZATION.test(c)) >= 0.5) {
      return { field: 'name', sure: false, likely: ['name', 'doctor'] }
    }
    return { field: byName, sure: true, likely: [] }
  }
  if (byName && field !== 'skip') return { field, sure: true, likely: [] }
  // "Accepts" over cells of insurer names: the cells and an acceptance word agree.
  if (field === 'insuranceList' && /\b(?:accepts?|accepted|takes?|taken|in network|participates?)\b/.test(words(header))
    && evidence.insurers && mostlyKnown(filled, (i) => isInsurer(planEntry(i, (n) => isInsurer(n, evidence.insurers!)).name, evidence.insurers!)) >= 0.6) {
    return { field, sure: true, likely: [] }
  }
  // No heading it knows (or none at all): the cells decide, and the screen asks.
  const guesses: Field[] = []
  if (share(filled, (c) => URL_CELL.test(c)) >= 0.6) guesses.push('website')
  if (phones >= 0.6) guesses.push('phone', 'fax', 'phoneFax')
  if (places >= 0.6) guesses.push(share(filled, (c) => !!splitPlace(c)?.street) >= 0.5 ? 'address' : 'townState')
  if (share(filled, (c) => ZIP_ONLY.test(c)) >= 0.8) guesses.push('postal')
  if (person >= 0.8 || (person >= 0.5 && offices < 0.2)) guesses.push('doctor')
  else if (person >= 0.2 && distinct >= 0.6) guesses.push('nameOrDoctor')
  if (specialty >= 0.5) guesses.push('specialty')
  if (evidence.insurers && mostlyKnown(filled, (i) => isInsurer(i, evidence.insurers!)) >= 0.6) guesses.push('insuranceList')
  if (evidence.tags && mostlyKnown(filled, (i) => evidence.tags!.has(words(i))) >= 0.6) guesses.push('tags')
  if (headless && !guesses.length && distinct >= 0.6 && share(filled, (c) => /[a-z]/i.test(c)) >= 0.9) guesses.push('name')
  if (!headless && field !== 'skip') guesses.unshift(field)
  const heading = headless ? '' : words(header)
  const said: Field | null = WAIT_WORDS.test(heading) ? 'waitTime' : AGES_WORDS.test(heading) ? 'agesSeen' : null
  if (said && isTaken(said, evidence.columns)) guesses.unshift(said)
  const strong = headless && guesses.length > 0 && (phones >= 0.8 || places >= 0.8)
  const first = guesses[0] ?? 'skip'
  const rest: Field[] = ['skip', 'name', 'doctor', 'specialty', 'tags']
  return { field: first, sure: strong, likely: [...new Set<Field>([first, ...guesses, ...rest])] }
}

/** The columns of a sheet under its header row (`-1`: the sheet has no column names, every row is an office), each
 *  with its guess, whether the screen is sure of it, and samples. `known` (from `tagWords`, `insurerWords` and the
 *  specialty names) lets the cells be read as evidence: a column of people is the doctor, of insurer names a list
 *  of plans, of specialties the specialty. A Y/N column is sure to be a plan only when its whole heading is a plan
 *  the standard list knows, or it sits under an insurer group heading; otherwise it is asked, nothing chosen. */
export function readColumns(rows: string[][], headerRow: number, known?: ReadonlySet<string> | Evidence): Column[] {
  const evidence: Evidence = known instanceof Set ? { tags: known } : ((known as Evidence | undefined) ?? {})
  const headless = headerRow < 0
  const width = rows.reduce((w, r) => Math.max(w, r.length), 0)
  const { names: named, groups } = withGroups(rows, headerRow)
  const header = Array.from({ length: Math.max(width, named.length) }, (_, i) => named[i] ?? '')
  const data = rows.slice(headerRow + 1)
  const own = !headless && isOwnList(header)
  const cols: Column[] = header.map((h, index) => {
    const cells = data.map((r) => r[index] ?? '')
    // Three different values, so a column of one town repeated still shows what else it holds.
    const samples = [...new Set(cells.map((c) => c.trim()).filter(Boolean))].slice(0, 3)
    const title = h.trim() || `Column ${index + 1}`
    if (own && OWN_PLAN.test(title)) return { index, header: title, samples, field: 'insurer' as Field, sure: true, ownPlan: true }
    const ownFills = own ? ownField(title) : undefined
    if (ownFills) return { index, header: title, samples, field: isTaken(ownFills, evidence.columns) ? ownFills : 'skip' as Field, sure: true }
    if (h.trim() && isNotesColumn(h)) return { index, header: title, samples, field: 'skip' as Field, locked: NOTES_REASON, sure: true }
    const read = readOne(h, cells, evidence, headless || !h.trim(), groups[index] ?? '')
    return { index, header: title, samples, field: read.field, sure: read.sure, ...(read.sure ? {} : { likely: read.likely }),
      ...(read.doubt ? { doubt: true } : {}) }
  })
  // Two columns of offices: the one whose names repeat (a group with several doctors) is the office; the other is
  // the doctor when its cells are people, else it is asked about.
  const names = cols.filter((c) => c.field === 'name')
  if (names.length > 1) {
    const score = (c: Column) => {
      const cells = data.map((r) => (r[c.index] ?? '').trim()).filter(Boolean)
      return { person: share(cells, looksLikePerson), filled: cells.length, repeats: cells.length - new Set(cells.map(words)).size }
    }
    const ranked = [...names].sort((a, b) => {
      const x = score(a), y = score(b)
      return x.person - y.person || y.repeats - x.repeats || y.filled - x.filled
    })
    for (const c of ranked.slice(1)) {
      const at = cols.indexOf(c)
      cols[at] = score(c).person >= 0.3 ? { ...c, field: 'doctor' as Field, sure: true } : { ...c, field: 'skip' as Field, sure: false, likely: ['skip', 'name', 'doctor'] as Field[] }
    }
  }
  // Beside an office column, a column of doctors and offices is the doctor column (the office is named there).
  if (cols.some((c) => c.field === 'name')) {
    cols.forEach((c, i) => {
      if (c.field === 'nameOrDoctor') cols[i] = { ...c, field: 'doctor', likely: c.sure ? undefined : ['doctor', 'skip', 'nameOrDoctor'] }
    })
  }
  // One field, one column: a second column read as the same field is asked about.
  const used = new Set<Field>()
  const out = cols.map((c) => {
    if (c.locked || MANY.has(c.field)) return c
    if (used.has(c.field)) return { ...c, field: 'skip' as Field, sure: false, likely: ['skip', c.field] as Field[] }
    used.add(c.field)
    return c
  }).filter((c) => c.header || c.samples.length)
  // No office name and no doctor: the likeliest column of names is chosen, for the person to confirm.
  const NAMES: Field[] = ['nameOrDoctor', 'name', 'doctor']
  if (missingColumns(out).includes('name')) {
    const texts = (c: Column) => data.map((r) => (r[c.index] ?? '').trim()).filter(Boolean)
    const best = out.filter((c) => !c.locked && c.field === 'skip' && texts(c).length > 0
      && share(texts(c), (v) => /[a-z]/i.test(v) && !DATE.test(v) && phoneNumbers(v).length === 0) >= 0.8)
      .map((c) => {
        const t = texts(c)
        const person = share(t, looksLikePerson)
        const pick: Field = c.likely?.find((f) => NAMES.includes(f)) ?? (person >= 0.8 ? 'doctor' : person >= 0.2 ? 'nameOrDoctor' : 'name')
        return { c, pick, score: new Set(t.map(words)).size / Math.max(1, data.length) + (c.likely?.[0] && NAMES.includes(c.likely[0]) ? 1 : 0) }
      })
      .sort((a, b) => b.score - a.score)[0]
    if (best) {
      const i = out.indexOf(best.c)
      out[i] = { ...best.c, field: best.pick, sure: false, likely: [best.pick, ...NAMES.filter((f) => f !== best.pick), 'skip'] }
    }
  }
  return out
}

/** The columns a list must have before its review: an office name (or a doctor), and a specialty. Those missing. */
export function missingColumns(columns: Column[]): ('name' | 'specialty')[] {
  const has = (f: Field) => columns.some((c) => c.field === f && !c.locked)
  const out: ('name' | 'specialty')[] = []
  if (!has('name') && !has('doctor') && !has('doctorLast') && !has('nameOrDoctor')) out.push('name')
  if (!has('specialty')) out.push('specialty')
  return out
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
  // "Providence, RI 2903": the ZIP that lost its first zero, read only where the cell's own state has it.
  const short = /^(.*[^\s,])[\s,]+(\d{4}(?:-\d{4})?)$/.exec(text)
  if (short) {
    const p = splitPlace(`${short[1]} 0${short[2]}`)
    if (p?.town && isZipOf(p.postal, p.state)) return p
  }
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
      for (const [n, st] of STATE_BY_NAME) {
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

/** The ZIP codes that begin with 0, by state: their first three digits, from and to. */
const ZERO_ZIPS: Record<string, [number, number][]> = {
  CT: [[60, 69]], MA: [[10, 27], [55, 55]], ME: [[39, 49]], NH: [[30, 38]], NJ: [[70, 89]], NY: [[5, 5]],
  PR: [[6, 7], [9, 9]], AE: [[90, 98]], RI: [[28, 29]], VI: [[8, 8]], VT: [[50, 54], [56, 59]],
}

/** Whether a ZIP that begins with 0 is one of the state's. Fishers Island, NY has one among Connecticut's. */
export function isZipOf(zip: string, state: string): boolean {
  if (state === 'NY' && zip.startsWith('06390')) return true
  const start = Number(zip.slice(0, 3))
  return /^0\d{4}/.test(zip) && Object.hasOwn(ZERO_ZIPS, state) && ZERO_ZIPS[state].some(([from, to]) => start >= from && start <= to)
}

/** A ZIP too short to be one: a spreadsheet that reads a ZIP as a number drops its leading zeros. */
const SHORT_ZIP = /^(?:\d{3,4}(?:-\d{4})?|\d{7,8})$/

/** A ZIP as the list writes it: a short one with zeros in front, 9 digits as ZIP+4. Whether a short one is right is
 *  for `isZipOf` to say. */
export function zipText(cell: string): string {
  const t = cell.trim()
  if (/^\d{3,4}(?:-\d{4})?$/.test(t)) return `${'0'.repeat(5 - t.split('-')[0].length)}${t}`
  if (/^\d{9}$/.test(t)) return `${t.slice(0, 5)}-${t.slice(5)}`
  if (/^\d{7,8}$/.test(t)) return `${t.padStart(9, '0').slice(0, 5)}-${t.padStart(9, '0').slice(5)}`
  return t
}

// ── What is sent ────────────────────────────────────────────────────────────

export interface Note {
  /** The row in the file (as Excel numbers it). */
  row: number
  /** The office the row is, where the server names it. */
  name?: string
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
  /** ZIP codes that lost their first zero and got it back, because the state has the ZIP: how many, and the first. */
  zeros: { count: number; from: string; to: string } | null
  /** Short ZIP codes the row's state does not have with the zero back: left blank unless the person says it is right
   *  (`decided`), most offices first. */
  shortZips: ShortZip[]
  /** Insurance columns that answer one plan ("Medicaid" listed in one column and a "Takes Medicaid?" column): sent
   *  as one, combined where they agree. */
  combined: { plan: string; columns: string[] }[]
  /** Values that were not a plain answer (yes or no cells, plan cells, insurance list entries), each once per column,
   *  most offices first: left unknown unless the person answers it in the review (`decided`). */
  doubtful: Doubtful[]
  /** This is the clinic's own download: the server is told, and reads it by the same rules. */
  ownList: boolean
}

/** One value that was not a plain answer, in one column: the review asks it once, Yes / No / Leave unknown. */
export interface Doubtful {
  /** Its key in `decided`: the column and the value. */
  key: string
  column: string
  /** What a Yes means: the field the column fills, and the plan for a plan column or a list entry. */
  field: Field
  plan?: string
  text: string
  /** The offices (rows) with this value. */
  count: number
}

/** One short ZIP code that is not sure, in one state: the review asks it once. */
export interface ShortZip {
  /** Its key in `decided`: a Y reads it as `zip`. */
  key: string
  column: string
  text: string
  /** The five digits it is with its first zero back. */
  zip: string
  /** The row's state, or '' when it gives none. */
  state: string
  count: number
}

/** The key of a value in a column, as `decided` holds it. */
export const doubtKey = (column: number, text: string) => `${column}\u0000${text}`

/** What a Yes to a doubtful value means, in plain words. */
export function yesMeans(d: Pick<Doubtful, 'field' | 'plan'>): string {
  switch (d.field) {
    case 'newPatients': return 'taking new patients'
    case 'children': return 'sees children'
    case 'spanish': return 'Spanish spoken'
    default: return `${d.plan ?? 'the plan'} taken`
  }
}

export type FormatKind = 'state' | 'phone' | 'fax' | 'postal' | 'waitTime'
export const FORMAT_LABEL: Record<FormatKind, string> = { state: 'State', phone: 'Phone', fax: 'Fax', postal: 'ZIP code', waitTime: 'Wait time' }

/** A heading that is a wait and one unit: "Wait (weeks)", "Avg wait time in business days". */
const WAIT_UNIT = /^(?:[a-z]+ ){0,3}(?:wait|waiting|delay)(?: times?)?(?: in)? ((?:business |working )?(?:day|week|month))s?$/
const BARE_NUMBER = /^\d+(?:\.\d+)?(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\+?$/

/** A wait as sent: a bare number takes the unit its heading names ("4" under "Wait (weeks)" is "4 weeks"). */
function waitText(cell: string, header: string): string {
  const unit = BARE_NUMBER.test(cell) ? WAIT_UNIT.exec(words(header))?.[1] : undefined
  return unit ? `${cell} ${unit}${cell === '1' ? '' : 's'}` : cell
}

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
 * row in the file of `rows[i]` (without it, row i is row i + 1 of the sheet). `stateFor`: the state of the rows that
 * give none, from the state most rows give.
 */
export function buildList(rows: string[][], headerRow: number, columns: Column[], rowNumbers?: number[],
  given: { decided?: ReadonlyMap<string, 'Y' | 'N'>; insurers?: ReadonlySet<string>; stateFor?: (common: string) => string } = {}): BuiltList {
  const decided = given.decided ?? new Map<string, 'Y' | 'N'>()
  const known = given.insurers
  // A name that is no plan ("Self-pay", a program of the standard list) is never the insurer an entry is asked about.
  const entry = (item: string) => planEntry(item, known ? (n) => !NOT_A_PLAN.test(words(n)) && isInsurer(n, known) : undefined)
  const chosen = columns.filter((c) => c.field !== 'skip' && !c.locked)
  const has = (f: Field) => chosen.some((c) => c.field === f)
  const place = (f: Field) => f === 'town' || f === 'townState' || f === 'address'
  const insurers = chosen.filter((c) => c.field === 'insurer')
  const out: string[] = []
  const want = (name: string, when: boolean) => when && out.push(name)
  want('name', has('name'))
  want('name', !has('name') && has('nameOrDoctor'))
  want('doctor', has('doctor') || has('doctorFirst') || has('doctorLast') || has('nameOrDoctor'))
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
  want('wait time', has('waitTime'))
  want('children', has('children'))
  want('ages seen', has('agesSeen'))
  want('Spanish', has('spanish'))
  // Insurance columns by the plan they answer: a heading's plain words ("Takes Medicaid?" is Medicaid). Two
  // columns that answer one plan are sent as one, combined row by row where they agree.
  const ownList = isOwnList(rows[headerRow])
  const asWritten = new Set(chosen.filter((c) => ownList && ownField(c.header) === c.field && !OWN_READ.has(c.field)))
  const sentName = new Map<string, string>()
  const planOf = (name: string) => (ownList ? name.toLowerCase() : words(planHeading(name)))
  // A heading asked as a question is sent by its plain words ("Takes Medicaid?" is Medicaid); in the clinic's own
  // download it is the plan's name.
  const planName = (c: Column) => (c.ownPlan ? planOfColumn(c)
    : planHeading(withoutNegation(c.header.trim().replace(/^insurer\s*:\s*/i, '')))).slice(0, MAX_INSURER_NAME)
  const columnsOf = new Map<string, string[]>()
  const insurerNames: string[] = []
  for (const c of insurers) {
    const name = planName(c)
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
      for (const n of insuranceNames(r[c.index] ?? '').map((x) => entry(x).name)) {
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
    hasState: false, noState: [], commonState: '', problem: null, formats: {}, zeros: null, shortZips: [], doubtful: [], ownList,
    combined: [...columnsOf.entries()].filter(([, cols]) => cols.length > 1)
      .map(([key, cols]) => ({ plan: sentName.get(key) ?? key, columns: cols })),
  }
  const tidy = (kind: FormatKind, from: string, to: string) => {
    if (!to || from === to) return
    const f = built.formats[kind]
    if (f) f.count += 1
    else built.formats[kind] = { count: 1, from, to }
  }
  const zeroBack = (from: string, to: string) => {
    if (built.zeros) built.zeros.count += 1
    else built.zeros = { count: 1, from, to }
  }
  /** The short ZIP codes of the rows sent: read once every row's state is known. */
  const short: { row: string[]; column: Column; text: string }[] = []
  for (const n of listed.values()) if (looksLikePatientInformation(n)) built.patientColumns.push(n)
  if (listed.size > MAX_LISTED_PLANS) {
    built.problem = `The insurance column names ${listed.size} different plans. Up to ${MAX_LISTED_PLANS} can be loaded at once: check it for spelling differences, or set it to Do not load.`
    return built
  }
  for (const n of insurerNames) if (looksLikePatientInformation(n)) built.patientColumns.push(n)
  if (!has('name') && !has('doctor') && !has('doctorLast') && !has('nameOrDoctor')) {
    built.problem = 'Choose the column that holds the office name, or the doctor.'
    return built
  }
  const headerWords = new Set((rows[headerRow] ?? []).map(words).filter(Boolean))
  const states = new Map<string, number>()
  // A lone 0 or 1 is an answer only in a column that holds nothing but 0 and 1.
  const binary = new Set(chosen.filter((c) => isBinary(rows.slice(headerRow + 1).map((r) => r[c.index] ?? ''))).map((c) => c.index))
  const doubts = new Map<string, Doubtful>()
  /** A value that is not a plain answer: counted once per row, and the person's answer to it if any. */
  const doubt = (c: Column, text: string, plan?: string): 'Y' | 'N' | 'U' => {
    const key = doubtKey(c.index, text)
    const d = doubts.get(key)
    if (d) d.count += 1
    else doubts.set(key, { key, column: c.header, field: c.field, ...(plan ? { plan } : {}), text, count: 1 })
    return decided.get(key) ?? 'U'
  }
  /** A yes or no cell by the closed rule, turned round where the person chose to read it the other way; a value that
   *  is not plain is asked in the review, its answer read as it is said ("Yes: taking new patients"). */
  const answerOf = (c: Column, v: string, kind: AnswerKind, plan?: string): 'Y' | 'N' | 'U' => {
    const said = plainAnswer(v, kind, binary.has(c.index))
    if (said === 'Y' || said === 'N') return c.negated ? (said === 'Y' ? 'N' : 'Y') : said
    return notPlain(v, kind, binary.has(c.index)) ? doubt(c, v, plan) : 'U'
  }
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
    let first = ''
    let last = ''
    let creds = ''
    let shortZip: Column | null = null
    let zeroed = ''
    for (const c of chosen) {
      const v = cell(c)
      if (!v) continue
      if (asWritten.has(c)) {
        set(c.header, v)
        continue
      }
      switch (c.field) {
        case 'name': set('name', v); break
        case 'doctor': set('doctor', v); break
        case 'doctorFirst': first = v; break
        case 'doctorLast': last = v; break
        case 'doctorCredentials': creds = v; break
        case 'specialty': set('specialty', v); break
        case 'subspecialty': set('subspecialty', v); break
        case 'county': set('county', v); break
        case 'tags': tags.push(v); break
        case 'tagYN': if (plainAnswer(v, 'insurer', binary.has(c.index)) === 'Y') tags.push(c.header.replace(/\s+/g, ' ').trim()); break
        case 'state': tidy('state', v, stateCode(v)); set('state', stateCode(v) || v); break
        case 'website': set('website', v); break
        case 'waitTime': tidy('waitTime', v, waitText(v, c.header)); set('wait time', waitText(v, c.header)); break
        case 'agesSeen': set('ages seen', v); break
        case 'newPatients':
        case 'children':
        case 'spanish': {
          const to = c.field === 'newPatients' ? 'new patients' : c.field === 'children' ? 'children' : 'Spanish'
          const kind: AnswerKind = c.field === 'newPatients' ? 'new_patients' : c.field === 'children' ? 'pedi' : 'spanish'
          // Sent as a plain Yes or No; anything else is left blank (unknown), and counted for the review.
          const a = answerOf(c, v, kind)
          if (a !== 'U') set(to, a === 'Y' ? 'Yes' : 'No')
          break
        }
        case 'postal':
          if (row[at('postal code')]) break
          if (SHORT_ZIP.test(v)) shortZip = c
          else tidy('postal', v, zipText(v))
          set('postal code', SHORT_ZIP.test(v) ? v : zipText(v))
          break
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
          if (p.postal && !row[at('postal code')]) {
            if (!v.includes(p.postal)) zeroed = p.postal
            set('postal code', p.postal)
          }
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
          for (const item of insuranceNames(v)) {
            const { name: n, mark: said, note } = entry(item)
            if (NOT_A_PLAN.test(words(n)) || !planOf(n)) {
              notes.push(`The insurance cell says “${item.slice(0, 40)}”, which names no plan; it was left out.`)
              continue
            }
            if (note) notes.push(note)
            // A column the person chose to read as plans NOT taken: a plain name there is not taken. An entry that is
            // not a plain name ("Aetna inactive", "No Medicaid" under "Not accepted") is asked in the review.
            const plain = c.negated ? (said === 'Y' ? 'N' : 'U') : said
            const answer = plain === 'U' ? doubt(c, item, n.slice(0, MAX_INSURER_NAME)) : plain
            mark(insurerAt(n.slice(0, MAX_INSURER_NAME)), answer)
          }
          break
        }
        case 'insurer': {
          const plan = planName(c)
          mark(insurerAt(plan), answerOf(c, v, 'insurer', plan))
          break
        }
        case 'nameOrDoctor':
          if (looksLikePerson(v)) set('doctor', v)
          else set('name', v)
          break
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
    // A doctor's name in two columns: one name, as a person writes it.
    if ((first || last) && !row[at('doctor')]) {
      row[at('doctor')] = `${`${first} ${last}`.replace(/\s+/g, ' ').trim()}${creds ? `, ${creds}` : ''}`
    } else if (creds && row[at('doctor')] && !row[at('doctor')].includes(creds)) row[at('doctor')] = `${row[at('doctor')]}, ${creds}`
    row.forEach((v, k) => {
      const cap = (ownList ? OWN_CELL_CAPS : CELL_CAPS).get(out[k]) ?? MAX_CELL
      if (v.length > cap) skip = `A cell is longer than ${cap.toLocaleString('en-US')} characters.`
    })
    if (row.some(looksLikePatientInformation)) built.patientRows.push(fileRow)
    // The office's name, or the doctor's when the row names no office (it is loaded under the doctor).
    const name = row[at('name')] || row[at('doctor')] || ''
    const own = (k: number) => k === at('name') || k === at('doctor')
    if (!skip && name && TOTALS.test(name)) skip = TOTALS_ROW
    if (!skip && name && !row.some((v, k) => !own(k) && (insurerSlots[k] ? v === 'Y' || v === 'N'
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
    if (zeroed) zeroBack(zeroed.slice(1), zeroed)
    if (shortZip) short.push({ row, column: shortZip, text: row[at('postal code')] })
    for (const reason of new Set(notes)) built.notes.push({ row: fileRow, reason })
  })
  built.doubtful = [...doubts.values()].sort((a, b) => b.count - a.count || a.column.localeCompare(b.column) || a.text.localeCompare(b.text))
  built.hasState = states.size > 0
  built.commonState = [...states.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  // A short ZIP is read with its first zero back where the row's state has that ZIP; any other is asked, and left
  // blank until it is answered: a digit may be missing anywhere in it.
  const noStateIs = given.stateFor ? given.stateFor(built.commonState) : built.commonState
  const unsure = new Map<string, ShortZip>()
  for (const { row, column, text } of short) {
    const zip = zipText(text)
    const state = row[at('state')] || noStateIs
    if (isZipOf(zip, state)) zeroBack(text, zip)
    else {
      const key = doubtKey(column.index, `${text} ${state}`)
      const asked = unsure.get(key)
      if (asked) asked.count += 1
      else unsure.set(key, { key, column: column.header, text, zip, state, count: 1 })
      if (decided.get(key) !== 'Y') {
        row[at('postal code')] = ''
        continue
      }
    }
    row[at('postal code')] = zip
  }
  built.shortZips = [...unsure.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text) || a.state.localeCompare(b.state))
  // A field a split column could fill but never did (no fax in any phone cell) is not sent. Insurance columns stay:
  // each was matched to a plan.
  const used = built.columns.map((c, i) => c === 'name' || c === 'doctor' || c.startsWith('insurer:') || built.rows.some((r) => r[i] !== ''))
  if (used.includes(false)) {
    built.columns = built.columns.filter((_, i) => used[i])
    built.rows = built.rows.map((r) => r.filter((_, i) => used[i]))
  }
  if (built.rows.length + built.skipped.length === 0) built.problem = 'This sheet has no rows under its column names.'
  else if (built.rows.length > MAX_ROWS) {
    built.problem = `This spreadsheet has ${built.rows.length.toLocaleString('en-US')} rows. Up to ${MAX_ROWS.toLocaleString('en-US')} can be loaded at once: split it into ${filesNeeded(built)} files and load each.`
  }
  return built
}

/** The UTF-8 size of a value as JSON, the way the request carries it. */
export function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

/** How many files a list too long for one load is split into: by its rows and by the size of what is sent for them,
 *  with a tenth to spare, since rows differ in length. */
export function filesNeeded({ columns, rows }: Pick<BuiltList, 'columns' | 'rows'>): number {
  return Math.max(Math.ceil(rows.length / MAX_ROWS), Math.ceil(jsonBytes({ columns, rows }) / (MAX_BODY_BYTES * 0.9)))
}

// ── The CSV files ───────────────────────────────────────────────────────────

const quoted = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** A cell as CSV: quoted when needed, and a cell a spreadsheet would read as a formula (after any spaces) starts
 *  with ' so it stays text. */
export function csvCell(value: string): string {
  // Spaces (or other blank characters) before the sign do not stop a spreadsheet reading a formula.
  return quoted(/^[\s\u00a0\u2000-\u200b\u3000\ufeff]*[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/.test(value) ? `'${value}` : value)
}

/** The start of a cell the clinic's own download guards with a ' (app/list_export.py on the server): a formula's
 *  start, after any blanks and any apostrophes the cell already has. */
const GUARDED = /^'*[\s\u200b]*[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/

/** A cell of that download as CSV. One that already starts with ' gets one more, so `plainCell` gives back exactly
 *  what was written. */
export function ownCsvCell(value: string): string {
  return quoted(GUARDED.test(value) ? `'${value}` : value)
}

/** A cell of that download read back: the ' put before a formula sign comes off. */
export function plainCell(text: string): string {
  return text.startsWith("'") && GUARDED.test(text) ? text.slice(1) : text
}

export function toCsv(rows: string[][], cell = csvCell): string {
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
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
  return toCsv(out, isOwnList(out[0]) ? ownCsvCell : csvCell)
}

/** The sample spreadsheet: invented offices, 555 numbers, laid out the way clinics keep theirs. */
export const SAMPLE_ROWS: string[][] = [
  ['Office Name', 'Specialty', 'Address', 'City', 'State', 'ZIP', 'Phone', 'Fax', 'Accepting New Patients',
    'Wait Time', 'Sees Children', 'Ages Seen', 'Spanish Spoken', 'Website', 'Medicaid'],
  ['Harborview Cardiology Example', 'Cardiology', '100 Example Way, Suite 2', 'Providence', 'RI', '02903',
    '401-555-0101', '401-555-0102', 'Yes', '3 weeks', 'No', '18 and over', 'Yes', 'harborview-cardiology.example', 'Y'],
  ['Bayside Dermatology Example', 'Dermatology', '22 Sample Street', 'Warwick', 'RI', '02886', '(401) 555-0103',
    '(401) 555-0104', 'No', '4 to 6 months', 'Yes', 'All ages', '', '', 'N'],
  ['Mill River Eye Example', 'Ophthalmology', '7 Demo Road', 'Pawtucket', 'RI', '02860', '401.555.0105', '',
    '', '', '', '', 'No', 'millriver-eye.example', ''],
  ['Lantern Pediatric Example', 'Pediatrics', '45 Placeholder Avenue', 'Cranston', 'RI', '02910', '401-555-0107',
    '401-555-0108', 'Yes', '<2 weeks', 'Yes', '0 to 17', 'Yes', '', 'Y'],
]

/** The sample as a file, with only the columns the server takes. */
export function sampleCsv(columns?: readonly string[]): string {
  const taken = SAMPLE_ROWS[0].map((h) => isTaken(fieldOfHeader(h) ?? 'skip', columns))
  return toCsv(SAMPLE_ROWS.map((r) => r.filter((_, i) => taken[i])))
}
