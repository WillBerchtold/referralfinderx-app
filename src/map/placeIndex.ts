import type { Outline } from './outlines'
import { sitePath } from '../lib/site'

/**
 * Every U.S. state, county, town and ZIP area the search box knows: the
 * Census Bureau's names, points and borders, cut by scripts/map/places.mjs
 * and served from the site's own address. The name index loads the first
 * time the box is used; ZIP points and borders load per file when wanted.
 * Nothing typed leaves the browser: every lookup runs here.
 *
 * Ids: `state:SS`, `county:SSCCC`, `city:SSPPPPP` (state and place codes),
 * `city:SSCCCSSSSS` (a town or township government: state, county and
 * subdivision codes), `zip:DDDDD`.
 */
export const PLACES_BASE = sitePath('/map/places')

export type PlaceKind = 'state' | 'county' | 'town' | 'zip'
export interface Place {
  id: string
  kind: PlaceKind
  /** The name alone: "Cleveland", "Cuyahoga County", "Ohio", "02903". */
  name: string
  /** Postal code of the state: "OH". */
  state: string
  pop: number
  lon: number
  lat: number
  /** The name as typed, plain (see plain()). */
  key: string
  /** The same name with "St.", "Mt." or "Ft." spelled the other way. */
  alt?: string
  /** Which one, where a state has several of the name: "Mercer County", "Burlington County, township". */
  note?: string
}

export interface PlaceIndex {
  all: Place[]
  byId: Map<string, Place>
  /** By plain name ("cleveland", "cuyahoga county", "ohio"), most populous first. */
  byName: Map<string, Place[]>
}

type Row = [string, string, number, number, number, string?]
interface IndexFile { states: Record<string, { state: [string, string, number, number, number]; counties: Row[]; towns: Row[] }> }

export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
}
export const STATE_FIPS: Record<string, string> = {
  AL: '01', AK: '02', AZ: '04', AR: '05', CA: '06', CO: '08', CT: '09', DE: '10', DC: '11', FL: '12', GA: '13',
  HI: '15', ID: '16', IL: '17', IN: '18', IA: '19', KS: '20', KY: '21', LA: '22', ME: '23', MD: '24', MA: '25',
  MI: '26', MN: '27', MS: '28', MO: '29', MT: '30', NE: '31', NV: '32', NH: '33', NJ: '34', NM: '35', NY: '36',
  NC: '37', ND: '38', OH: '39', OK: '40', OR: '41', PA: '42', RI: '44', SC: '45', SD: '46', TN: '47', TX: '48',
  UT: '49', VT: '50', VA: '51', WA: '53', WV: '54', WI: '55', WY: '56', PR: '72',
}
const POSTAL = Object.fromEntries(Object.entries(STATE_FIPS).map(([p, f]) => [f, p]))
/** A state's postal code from its full name or code, lower case in: "ohio" and "oh" are OH. */
const STATE_WORD = new Map<string, string>([
  ...Object.entries(STATE_NAMES).map(([p, n]) => [n.toLowerCase(), p] as [string, string]),
  ...Object.keys(STATE_NAMES).map(p => [p.toLowerCase(), p] as [string, string]),
  ['washington dc', 'DC'], ['d c', 'DC'],
])

/** Lower case, no accents, no dots, hyphens and commas as spaces: "St. Louis" is "st louis". */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[.'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

const SHORT = new Map([['saint', 'st'], ['sainte', 'ste'], ['mount', 'mt'], ['fort', 'ft']])
const LONG = new Map([...SHORT].map(([long, short]) => [short, long]))

/** A plain name with its short words spelled out, or the other way: "st paul" and "saint paul". Null when it has none. */
export function otherSpelling(key: string): string | null {
  const other = key.split(' ').map(w => SHORT.get(w) ?? LONG.get(w) ?? w).join(' ')
  return other === key ? null : other
}

/** The words people use for a place's state after its name: "oh", "ohio". */
function stateTails(postal: string) {
  return [postal.toLowerCase(), STATE_NAMES[postal].toLowerCase()]
}

export function buildPlaceIndex(file: IndexFile): PlaceIndex {
  const all: Place[] = []
  for (const [fips, s] of Object.entries(file.states)) {
    const postal = POSTAL[fips]
    if (!postal) continue
    const [name, , pop, lon, lat] = s.state
    all.push({ id: 'state:' + fips, kind: 'state', name, state: postal, pop, lon, lat, key: plain(name) })
    for (const [code, n, p, x, y] of s.counties) all.push({ id: 'county:' + fips + code, kind: 'county', name: n, state: postal, pop: p, lon: x, lat: y, key: plain(n) })
    for (const [code, n, p, x, y, note] of s.towns) all.push({ id: 'city:' + fips + code, kind: 'town', name: n, state: postal, pop: p, lon: x, lat: y, key: plain(n), ...(note ? { note } : {}) })
  }
  const byId = new Map(all.map(p => [p.id, p]))
  const byName = new Map<string, Place[]>()
  for (const p of all) {
    const other = otherSpelling(p.key)
    if (other) p.alt = other
    for (const key of other ? [p.key, other] : [p.key]) {
      const list = byName.get(key)
      if (list) list.push(p)
      else byName.set(key, [p])
    }
  }
  for (const list of byName.values()) list.sort((a, b) => rank(b) - rank(a))
  return { all, byId, byName }
}

/** Who wins a bare name: the most people, a state counting for less than a city of the same name ("New York"). */
export function rank(p: Place): number {
  return p.kind === 'state' ? p.pop * 0.4 : p.kind === 'county' ? p.pop * 0.5 : p.pop
}

let index: PlaceIndex | null = null
let indexLoad: Promise<PlaceIndex | null> | undefined
const listeners = new Set<() => void>()

/** The name index, loaded once (a failed load is tried again next time). */
export function loadPlaceIndex(fetcher: typeof fetch = fetch): Promise<PlaceIndex | null> {
  if (index) return Promise.resolve(index)
  const load = indexLoad ??= fetcher(PLACES_BASE + '/index.json', { credentials: 'omit' })
    .then(r => (r.ok ? r.json() : null))
    .then((data: IndexFile | null) => {
      if (!data?.states) return null
      index = buildPlaceIndex(data)
      listeners.forEach(f => f())
      return index
    })
    .catch(() => null)
  load.then(found => { if (!found && indexLoad === load) indexLoad = undefined })
  return load
}

/** The index if it has loaded, else null. */
export function peekPlaceIndex(): PlaceIndex | null {
  return index
}

/** Called when the index or a ZIP file arrives. */
export function onPlacesLoaded(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const zipFiles = new Map<string, Record<string, [number, number]> | null>()
const zipLoads = new Map<string, Promise<void>>()

/** Loads the points of the ZIP areas that start with this digit. */
export function loadZips(digit: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (!/^\d$/.test(digit) || zipFiles.has(digit)) return Promise.resolve()
  let load = zipLoads.get(digit)
  if (!load) {
    load = fetcher(`${PLACES_BASE}/zip-${digit}.json`, { credentials: 'omit' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => { if (data) { zipFiles.set(digit, data); listeners.forEach(f => f()) } })
      .catch(() => undefined)
      .finally(() => zipLoads.delete(digit))
    zipLoads.set(digit, load)
  }
  return load
}

/** A ZIP area, once its file has loaded. */
export function zipPlace(code: string): Place | null {
  const point = zipFiles.get(code[0])?.[code]
  return point ? { id: 'zip:' + code, kind: 'zip', name: code, state: '', pop: 0, lon: point[0], lat: point[1], key: code } : null
}

/** Any place by id, from what has loaded. */
export function placeById(id: string): Place | null {
  if (id.startsWith('zip:')) return zipPlace(id.slice(4))
  return index?.byId.get(id) ?? null
}

/** How a place reads on a chip and in the list: "Cleveland, OH", "Cuyahoga County, OH", "Ohio", "ZIP 02903". */
export function placeLabel(p: Place): string {
  if (p.kind === 'state') return p.name
  if (p.kind === 'zip') return 'ZIP ' + p.name
  return `${p.name}, ${p.state}`
}

/** True for the ids this file answers for. */
export function isIndexId(id: string): boolean {
  return /^(state:\d{2}|county:\d{5}|city:(\d{7}|\d{10})|zip:\d{5})$/.test(id)
}

// ─── Reading a place out of words ─────────────────────────────────────────

const LEAD = new Set(['in', 'near', 'around', 'at', 'by', 'zip', 'from', 'of'])
const MAX_WORDS = 5
/** Words a town's name may carry or not: "Burlington Township", "South Kingstown town". */
const TOWN_WORDS = new Set(['town', 'township', 'twp'])

export interface PlaceMatch { place: Place; from: number; to: number }

/**
 * A state named in the words at `at`: its postal code and how many words it
 * takes. A two-letter code counts only last or before a filler word, since
 * "in", "or" and "me" are also words.
 */
function stateAt(words: readonly string[], at: number, filler: ReadonlySet<string> = new Set()): { postal: string; length: number } | null {
  for (let n = 3; n >= 1; n--) {
    if (at + n > words.length) continue
    const said = words.slice(at, at + n).join(' ')
    const postal = STATE_WORD.get(said)
    if (!postal) continue
    if (said.length === 2 && at + n < words.length && !filler.has(words[at + n])) continue
    return { postal, length: n }
  }
  return null
}

/** The state a text starts with, if it names one ("wi", ", ohio"): its postal code. */
export function stateAfter(text: string, filler?: ReadonlySet<string>): string | null {
  const words = plain(text).split(' ').filter(Boolean)
  return words.length ? stateAt(words, 0, filler)?.postal ?? null : null
}

/**
 * The place a list of plain words names, if any: a ZIP code, or a state,
 * county or town by name, with or without its state after it ("cleveland",
 * "cleveland oh", "cleveland ohio"). A name counts where "in", "near" and
 * the like come before it, or where it is all the words there are
 * (`filler` words aside), so stray words never become a place. When a name
 * fits several places, the most populous wins.
 */
export function findPlace(idx: PlaceIndex | null, words: readonly string[], filler: ReadonlySet<string> = new Set()): PlaceMatch | null {
  const meaningful = words.map((w, i) => (filler.has(w) ? -1 : i)).filter(i => i >= 0)
  const alone = (from: number, to: number) => meaningful.every(i => i >= from && i < to)
  const led = (from: number) => from > 0 && LEAD.has(words[from - 1])
  let best: (PlaceMatch & { size: number }) | null = null
  for (let from = 0; from < words.length; from++) {
    if (filler.has(words[from]) && !STATE_WORD.has(words[from])) continue
    if (/^\d{5}$/.test(words[from])) {
      // Five digits are a ZIP code wherever they stand.
      const zip = zipPlace(words[from])
      if (zip) return { place: zip, from, to: from + 1 }
      continue
    }
    if (!idx) continue
    for (let n = Math.min(MAX_WORDS, words.length - from); n >= 1; n--) {
      const found = idx.byName.get(words.slice(from, from + n).join(' '))
      if (!found) continue
      let to = from + n
      let choices = found
      if (TOWN_WORDS.has(words[to])) {
        // "Burlington Township": the township first, where the name has several.
        const word = words[to] === 'twp' ? 'township' : words[to]
        const kind = found.filter(p => p.kind === 'town' && p.note?.split(', ').pop() === word)
        choices = kind.length ? [...kind, ...found.filter(p => !kind.includes(p))] : found
        to++
      }
      const tail = stateAt(words, to, filler)
      if (tail) {
        const inState = choices.filter(p => p.state === tail.postal && p.kind !== 'state')
        // "Cleveland, Tennessee" is never the Cleveland in Ohio.
        if (!inState.length) continue
        choices = inState
        to += tail.length
      }
      if (!(led(from) || alone(from, to))) continue
      const size = to - from
      if (!best || size > best.size) best = { place: choices[0], from, to, size }
      break
    }
  }
  return best && { place: best.place, from: best.from, to: best.to }
}

/**
 * Places for the list under the box, for a fragment being typed ("clev",
 * "cleveland o", "0290"): names that start with it, the most populous first,
 * an exact name before the rest.
 */
export function suggestPlaces(idx: PlaceIndex | null, fragment: string, limit = 5): Place[] {
  const text = plain(fragment)
  if (/^\d{3,5}$/.test(text)) {
    const file = zipFiles.get(text[0])
    if (!file) return []
    return Object.keys(file).filter(z => z.startsWith(text)).slice(0, limit).map(z => zipPlace(z)!).filter(Boolean)
  }
  if (!idx || text.length < 2) return []
  // "burlington township", "south kingstown t": the name, its town word optional.
  const town = text.match(/^(.+?) (to|tow|town|towns|townsh|townshi|township|tw|twp)$/)?.[1]
  // "cleveland oh": a name and the start of its state.
  const hits: Place[] = []
  for (const p of idx.all) for (const name of p.alt ? [p.key, p.alt] : [p.key]) {
    if (name.startsWith(text) || (town && p.kind === 'town' && name === town)) { hits.push(p); continue }
    if (p.kind !== 'state' && text.startsWith(name + ' ')) {
      const rest = text.slice(name.length + 1)
      if (stateTails(p.state).some(t => t.startsWith(rest))) hits.push(p)
    }
  }
  return hits.sort((a, b) => Number(b.key === text || b.alt === text) - Number(a.key === text || a.alt === text) || rank(b) - rank(a))
    .filter((p, i, list) => list.findIndex(q => q.id === p.id) === i).slice(0, limit)
}

// ─── Borders ──────────────────────────────────────────────────────────────

type BorderFile = { state?: Outline; counties?: Record<string, Outline> } | Record<string, Outline>
const borderFiles = new Map<string, Promise<BorderFile | null>>()

function borderFile(name: string, fetcher: typeof fetch): Promise<BorderFile | null> {
  let load = borderFiles.get(name)
  if (!load) {
    load = fetcher(`${PLACES_BASE}/borders/${name}`, { credentials: 'omit' })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
    borderFiles.set(name, load)
    load.then(file => { if (!file) borderFiles.delete(name) })
  }
  return load
}

/** One place's border, from its state's or its ZIP prefix's file. */
export async function loadBorder(id: string, fetcher: typeof fetch = fetch): Promise<Outline | null> {
  const [kind, code] = id.split(':')
  if (!code) return null
  if (kind === 'zip') return ((await borderFile(`zip-${code.slice(0, 3)}.json`, fetcher)) as Record<string, Outline> | null)?.[code] ?? null
  if (kind === 'town') {
    // The directory's own town id, state + county + code: a town government by all of it, a city without its county.
    const towns = (await borderFile(`${code.slice(0, 2)}-towns.json`, fetcher)) as Record<string, Outline> | null
    return towns?.[code] ?? towns?.[code.slice(0, 2) + code.slice(5)] ?? null
  }
  if (kind === 'city') return ((await borderFile(`${code.slice(0, 2)}-towns.json`, fetcher)) as Record<string, Outline> | null)?.[code] ?? null
  const file = await borderFile(`${code.slice(0, 2)}.json`, fetcher) as { state?: Outline; counties?: Record<string, Outline> } | null
  if (kind === 'state') return file?.state ?? null
  if (kind === 'county') return file?.counties?.[code] ?? null
  return null
}

/** Tests only: forget everything loaded. */
export function resetPlacesForTests() {
  index = null
  indexLoad = undefined
  zipFiles.clear()
  zipLoads.clear()
  borderFiles.clear()
}

/** Tests only: put a ZIP file in place. */
export function setZipsForTests(digit: string, data: Record<string, [number, number]>) {
  zipFiles.set(digit, data)
}

/** Straight-line miles between two points. */
export function milesBetween(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const r = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2
  return 3958.8 * 2 * Math.asin(Math.sqrt(h))
}
