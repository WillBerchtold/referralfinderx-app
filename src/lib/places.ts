import type { PlaceKind, PlaceOption } from './types'

export type { PlaceKind, PlaceOption, PlacesResponse, PlaceId, TownId, CountyId, PlaceAliasId, AreaId } from './types'

/*
 * The "Town or county" picker's vocabulary -- typed ids, the labels a clinic reads, the name
 * search (with the short forms people type), the grouped list, and the
 * one-time conversion of old text values (pasted links, browser Recents).
 * Screen words are town, county and area only.
 */

const TYPED_ID = /^(?:town:[0-9A-Za-z]+|county:[0-9A-Za-z]+|place:[0-9A-Za-z]+:[^,\s]+|area:[0-9]+|own:[1-9][0-9]*)$/

/** True for a typed id (`town:`, `county:`, `place:`, `area:`, or `own:` for a town the clinic keeps as typed);
 *  anything else is legacy text. */
export function isPlaceId(value: string): boolean {
  return TYPED_ID.test(value)
}

/** The kind a typed id names, or null for legacy text. */
export function placeIdKind(value: string): PlaceKind | null {
  if (!isPlaceId(value)) return null
  // A clinic's own town is a town on screen.
  if (value.startsWith('own:')) return 'town'
  return value.slice(0, value.indexOf(':')) as PlaceKind
}

/** A place's town: `place:4103907000:whiteaker` -> `town:4103907000`. */
export function townOfPlaceId(placeId: string): string | null {
  const m = /^place:([0-9A-Za-z]+):/.exec(placeId)
  return m ? `town:${m[1]}` : null
}

/** The town a place option sits under: its `parent`, else the town its id names. */
function parentOf(o: PlaceOption): string | null {
  if (o.kind !== 'place') return null
  const p = o.parent ?? townOfPlaceId(o.id)
  if (!p) return null
  return p.startsWith('town:') ? p : `town:${p}`
}

/** A county option's id as a town's `county_id` may give it (bare fips or typed). */
function countyKey(id: string | null | undefined): string {
  if (!id) return ''
  return id.startsWith('county:') ? id : `county:${id}`
}

// ─── Name search ──────────────────────────────────────────────────────────

/**
 * Short forms people type for a name. Whole words only; each side is tried, so "Mt Horeb" finds "Mount Horeb" and
 * "Saint Johns" finds "St. Johns".
 */
export const PLACE_SHORT_FORMS: Readonly<Record<string, string>> = {
  mt: 'mount',
  ft: 'fort',
  st: 'saint',
  n: 'north',
  s: 'south',
  e: 'east',
  w: 'west',
  no: 'north',
  so: 'south',
  twp: 'township',
}

/** Lower case, accents off, dots and apostrophes dropped, other marks as spaces. */
export function normalizePlaceText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const LONG_TO_SHORT: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PLACE_SHORT_FORMS)
    .filter(([, long]) => !long.includes(' '))
    .map(([short, long]) => [long, short]),
)

/** The typed text and its spelled-out (and shortened) forms, normalized. */
export function queryVariants(query: string): string[] {
  const q = normalizePlaceText(query)
  if (!q) return []
  const words = q.split(' ')
  const long = words.map((w) => PLACE_SHORT_FORMS[w] ?? w).join(' ')
  const short = words.map((w) => LONG_TO_SHORT[w] ?? w).join(' ')
  return Array.from(new Set([q, long, short]))
}

/** Whether a label holds any of the variants (normalized; "includes", as today's pickers). */
function textMatches(label: string, variants: string[]): boolean {
  if (variants.length === 0) return true
  const t = normalizePlaceText(label)
  // Labels' own short forms are spelled out too ("St. Johns" vs "Saint").
  const tl = t.split(' ').map((w) => PLACE_SHORT_FORMS[w] ?? w).join(' ')
  return variants.some((v) => t.includes(v) || tl.includes(v))
}

/** Whether `label` starts with what was typed (those rows lead their group). */
function startsWithQuery(label: string, variants: string[]): boolean {
  const t = normalizePlaceText(label)
  return variants.some((v) => t.startsWith(v))
}

// ─── Labels ───────────────────────────────────────────────────────────────

const STATE_TAIL = /, [A-Z]{2}$/

/**
 * Each option's label as the picker shows it. The API's label already says
 * the county of a name repeated inside one state ("Berwick, Adams County")
 * and, for a clinic in several states, the state of a name repeated across
 * them ("Jefferson, WI"). Kept honest here too: two options of one kind that
 * would still read the same get their state, and then their county.
 */
export function placeLabels(options: readonly PlaceOption[]): Map<string, string> {
  const out = new Map<string, string>()
  const countyName = new Map<string, string>()
  for (const o of options) {
    out.set(o.id, o.label.trim() || o.id)
    if (o.kind === 'county') countyName.set(countyKey(o.id), o.label.replace(STATE_TAIL, ''))
  }
  const repeatKeys = (pick: (o: PlaceOption) => string) => {
    const seen = new Map<string, PlaceOption[]>()
    for (const o of options) {
      const k = `${o.kind}|${pick(o).toLowerCase()}`
      const list = seen.get(k)
      if (list) list.push(o)
      else seen.set(k, [o])
    }
    return [...seen.values()].filter((list) => list.length > 1)
  }
  // A name in two of the clinic's states: its state.
  for (const group of repeatKeys((o) => out.get(o.id) ?? '')) {
    const states = new Set(group.map((o) => o.state))
    if (states.size < 2) continue
    for (const o of group) {
      const l = out.get(o.id) ?? ''
      if (o.state && !STATE_TAIL.test(l)) out.set(o.id, `${l}, ${o.state}`)
    }
  }
  // A name still repeated inside one state: its county.
  for (const group of repeatKeys((o) => out.get(o.id) ?? '')) {
    for (const o of group) {
      const county = countyName.get(countyKey(o.county_id))
      const l = out.get(o.id) ?? ''
      if (county && !l.includes(county)) {
        const tail = STATE_TAIL.exec(l)?.[0] ?? ''
        out.set(o.id, `${l.slice(0, l.length - tail.length)}, ${county}${tail}`)
      }
    }
  }
  return out
}

/*
 * The labels last read, for the lines drawn with no picker loaded (a Recent
 * or Saved row): Search remembers them when its list lands. Memory only.
 */
const knownLabels = new Map<string, string>()

/** Keeps the labels of a loaded list for `placeWord`. */
export function rememberPlaceLabels(labels: ReadonlyMap<string, string>): void {
  for (const [id, label] of labels) knownLabels.set(id, label)
}

/** For tests: forgets every remembered label. */
export function forgetPlaceLabels(): void {
  knownLabels.clear()
}

const KIND_WORD: Record<PlaceKind, string> = { town: 'a town', county: 'a county', place: 'a town', area: 'an area' }

/** A place's spelled-out key ("whiteaker" -> "Whiteaker"). */
function keyWords(placeId: string): string {
  const key = placeId.split(':').slice(2).join(':')
  return key.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}

/**
 * A location value in words: the label read for it, legacy text as typed,
 * and for an id never read a plain word ("a town") -- never the id itself.
 */
export function placeWord(value: string, labels?: ReadonlyMap<string, string>): string {
  const known = labels?.get(value) ?? knownLabels.get(value)
  if (known) return known
  const kind = placeIdKind(value)
  if (!kind) return value
  if (kind === 'place') return keyWords(value) || KIND_WORD.place
  return KIND_WORD[kind]
}

// ─── The grouped list ─────────────────────────────────────────────────────

export interface PlaceRow {
  option: PlaceOption
  label: string
  /** 1 for a place drawn under its town. */
  depth: 0 | 1
}

export interface PlaceGroup {
  kind: 'area' | 'county' | 'town'
  title: string
  rows: PlaceRow[]
}

export const GROUP_TITLE: Record<PlaceGroup['kind'], string> = { area: 'Areas', county: 'Counties', town: 'Towns' }

/** Rows the list draws before "Type to see N more". */
export const PLACE_VISIBLE_LIMIT = 50

export interface GroupOptions {
  /** The kinds offered (a form picks towns and places only). */
  kinds?: readonly PlaceKind[]
  labels?: ReadonlyMap<string, string>
  limit?: number
}

/**
 * The picker's list for `query`: Areas, Counties, Towns, each A-Z with the
 * names that start with the typed text first. A town's places sit under it,
 * indented. A town is listed when its name or one of its places matches
 * (typing "Whit" lists Eugene with "Whiteaker (Eugene)" under it); a town
 * that matches brings all its places.
 */
export function groupPlaces(
  options: readonly PlaceOption[],
  query: string,
  { kinds, labels, limit = PLACE_VISIBLE_LIMIT }: GroupOptions = {},
): { groups: PlaceGroup[]; hidden: number } {
  const labelOf = labels ?? placeLabels(options)
  const allowed = (k: PlaceKind) => !kinds || kinds.includes(k)
  const variants = queryVariants(query)
  const label = (o: PlaceOption) => labelOf.get(o.id) ?? o.label
  const order = (a: PlaceOption, b: PlaceOption) => {
    const sa = startsWithQuery(label(a), variants) ? 0 : 1
    const sb = startsWithQuery(label(b), variants) ? 0 : 1
    return sa - sb || label(a).localeCompare(label(b), 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id)
  }

  const townIds = new Set(options.filter((o) => o.kind === 'town').map((o) => o.id))
  const placesOf = new Map<string, PlaceOption[]>()
  const orphans: PlaceOption[] = []
  for (const o of options) {
    if (o.kind !== 'place' || !allowed('place')) continue
    const parent = parentOf(o)
    if (parent && townIds.has(parent) && allowed('town')) {
      const list = placesOf.get(parent)
      if (list) list.push(o)
      else placesOf.set(parent, [o])
    } else {
      orphans.push(o)
    }
  }

  const simple = (kind: 'area' | 'county'): PlaceRow[] => options
    .filter((o) => o.kind === kind && allowed(kind) && textMatches(label(o), variants))
    .sort(order)
    .map((o) => ({ option: o, label: label(o), depth: 0 }))

  const townRows: PlaceRow[] = []
  type Head = { town: PlaceOption; kids: PlaceOption[] } | { orphan: PlaceOption }
  const heads: Head[] = []
  if (allowed('town')) {
    for (const t of options) {
      if (t.kind !== 'town') continue
      const kids = placesOf.get(t.id) ?? []
      const own = textMatches(label(t), variants)
      const kidHits = own ? kids : kids.filter((k) => textMatches(label(k), variants))
      if (own || kidHits.length) heads.push({ town: t, kids: [...kidHits].sort(order) })
    }
  }
  for (const o of orphans) if (textMatches(label(o), variants)) heads.push({ orphan: o })
  const headOption = (h: Head) => ('town' in h ? h.town : h.orphan)
  // A town found through one of its places sorts by that place's name.
  const sortKey = (h: Head) => ('town' in h && h.kids.length && !textMatches(label(h.town), variants) ? h.kids[0] : headOption(h))
  heads.sort((a, b) => order(sortKey(a), sortKey(b)))
  for (const h of heads) {
    if ('town' in h) {
      townRows.push({ option: h.town, label: label(h.town), depth: 0 })
      for (const k of h.kids) townRows.push({ option: k, label: label(k), depth: 1 })
    } else {
      townRows.push({ option: h.orphan, label: label(h.orphan), depth: 0 })
    }
  }

  const all: PlaceGroup[] = [
    { kind: 'area', title: GROUP_TITLE.area, rows: simple('area') },
    { kind: 'county', title: GROUP_TITLE.county, rows: simple('county') },
    { kind: 'town', title: GROUP_TITLE.town, rows: townRows },
  ]
  let left = limit
  let hidden = 0
  const groups: PlaceGroup[] = []
  for (const g of all) {
    if (g.rows.length === 0) continue
    const keep = g.rows.slice(0, Math.max(0, left))
    hidden += g.rows.length - keep.length
    left -= keep.length
    if (keep.length) groups.push({ ...g, rows: keep })
  }
  return { groups, hidden }
}

// ─── Old text values ──────────────────────────────────────────────────────

/** The values that are legacy text, each once. */
export function legacyTexts(values: readonly string[]): string[] {
  return Array.from(new Set(values.filter((v) => v.trim() && !isPlaceId(v))))
}

/** The legacy answer for one text: its own key, else a key equal but for case and spaces. */
export function legacyFor(legacy: Readonly<Record<string, readonly string[]>>, text: string): readonly string[] | undefined {
  if (Object.prototype.hasOwnProperty.call(legacy, text)) return legacy[text]
  const want = text.trim().toLowerCase()
  const key = Object.keys(legacy).find((k) => k.trim().toLowerCase() === want)
  return key === undefined ? undefined : legacy[key]
}

/**
 * Old text values to typed ids through the API's `legacy` answer: each
 * text becomes every id it maps to; a text with no answer (or no ids) stays
 * as it is -- it is still searched as plain text. Order kept,
 * each value once.
 */
export function convertLegacyLocations(
  values: readonly string[],
  legacy: Readonly<Record<string, readonly string[]>>,
): string[] {
  const out: string[] = []
  const add = (v: string) => { if (!out.includes(v)) out.push(v) }
  for (const v of values) {
    if (isPlaceId(v)) { add(v); continue }
    const ids = (legacyFor(legacy, v) ?? []).filter(isPlaceId)
    if (ids.length) ids.forEach(add)
    else add(v)
  }
  return out
}
