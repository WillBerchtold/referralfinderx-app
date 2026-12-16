import type { DirectoryEntry, OfficeNode, PlaceNode } from './directory'
import type { InsuranceStatus, Office, SpecialtyName } from './types'
import {
  directOffices,
  entryDrawnAs,
  initials,
  matchedOffices,
  phoneText,
  placeBuilding,
  regionUnlessTown,
  splitDisplay,
} from './directory'
import { formatAgeRange, formatRanges } from './ages'
import { specialtyList } from './specialtyNames'

/** The new-patients cell: dot tone and word. `Closed` wins over the answer. */
export type NpTone = 'ok' | 'no' | 'unk'
export interface NewPatientsWord { tone: NpTone; word: 'Taking' | 'Not taking' | 'Not sure' | 'Closed' }
export function newPatientsWord(value: string | null | undefined, closed?: boolean): NewPatientsWord {
  if (closed) return { tone: 'no', word: 'Closed' }
  if (value === 'accepted') return { tone: 'ok', word: 'Taking' }
  if (value === 'declined') return { tone: 'no', word: 'Not taking' }
  return { tone: 'unk', word: 'Not sure' }
}

/** The closed face's ages chip. */
export interface AgesChip {
  /** What the chip shows: "18+", "0–18", "All ages", "Ages?", or the sentence. */
  text: string
  /** The `title` attribute: the full sentence. */
  title: string
  /** The sr-only words read instead of `text`. */
  sr: string
  /** True only for "Ages?" (class `cr-warn`). */
  warn: boolean
  /** True when `text` is the full sentence, so the chip may ellipsize. */
  long: boolean
  /**
   * The clean short form a narrow
   * cell shows whole -- "18+", "6 mo–17", "No children", "Children" -- with
   * the sentence kept in `title` and `sr`. Absent where `text` is short
   * already. `shortWarn`: the short form says something to check ("No
   * children" from "Does not see children · ages not confirmed").
   */
  short?: string
  shortWarn?: boolean
}

/** A bound in years ("17", "2.5"), or in months under two years ("6 mo"). */
function ageBound(months: number): string {
  if (months % 12 === 0) return `${months / 12}`
  if (months < 24) return `${months} mo`
  return `${Math.round((months / 12) * 10) / 10}`
}

/** One range's short form: "18+", "Under 12", "6 mo–17", "5 only". */
export function shortAgeRange(min: number, under: number | null): string {
  if (under === null) return min === 0 ? 'All ages' : `${ageBound(min)}+`
  if (min === 0) return `Under ${ageBound(under)}`
  if (min % 12 === 0 && under === min + 12) return `${min / 12} only`
  const top = under % 12 === 0 ? `${under / 12 - 1}` : ageBound(under - 1)
  return `${ageBound(min)}–${top}`
}

/** The short form of the server's own ages words (an office with no ranges). */
function shortAgesText(t: string): { short: string; shortWarn?: boolean } {
  if (/does not see children|no children/i.test(t)) return { short: 'No children', shortWarn: true }
  if (/adults only/i.test(t)) return { short: 'Adults only' }
  if (/sees children/i.test(t)) return { short: 'Children' }
  const span = /^ages? (\d+) (?:through|to) (\d+)\b/i.exec(t)
  if (span) return { short: `${span[1]}–${span[2]}` }
  const up = /^ages? (\d+) and (?:up|over)\b/i.exec(t)
  if (up) return { short: `${up[1]}+` }
  const first = t.split(' · ')[0].trim()
  return { short: first.length <= 12 ? first : 'See details' }
}
export function agesChip(joined: Pick<Office, 'age_ranges' | 'ages_text'> | null | undefined): AgesChip | null {
  if (joined == null) return null
  const ranges: Array<readonly [number, number | null]> = (joined.age_ranges ?? []).map((r) => [
    r.min_age_months,
    r.under_age_months,
  ])
  if (ranges.length === 0) {
    const t = (joined.ages_text ?? '').trim()
    if (!t || t === 'Ages not recorded') {
      return { text: 'Ages?', title: 'Ages not recorded, call to check', sr: 'Ages not recorded', warn: true, long: false }
    }
    return { text: t, title: t, sr: t, warn: false, long: true, ...shortAgesText(t) }
  }
  if (ranges.length === 1) {
    const [m, u] = ranges[0]
    if (m === 0 && u === null) {
      return { text: 'All ages', title: 'All ages', sr: 'All ages', warn: false, long: false }
    }
    if (u === null && m % 12 === 0 && m >= 36) {
      const sentence = formatAgeRange(m, u)
      return { text: `${m / 12}+`, title: sentence, sr: sentence, warn: false, long: false }
    }
    if (u !== null && m % 12 === 0 && u % 12 === 0 && u >= 36 && u / 12 - 1 > m / 12) {
      const sentence = formatAgeRange(m, u)
      return { text: `${m / 12}–${u / 12 - 1}`, title: sentence, sr: sentence, warn: false, long: false }
    }
    const sentence = formatAgeRange(m, u)
    return { text: sentence, title: sentence, sr: sentence, warn: false, long: true, short: shortAgeRange(m, u) }
  }
  const sentence = formatRanges(ranges)
  const parts = ranges.map(([m, u]) => shortAgeRange(m, u))
  const all = parts.join(', ')
  return {
    text: sentence, title: sentence, sr: sentence, warn: false, long: true,
    short: all.length <= 12 ? all : `${parts[0]} +${parts.length - 1}`,
  }
}

/** One office as both faces and the details block see it. */
export interface CompactOffice {
  id: number
  /** place = an office in a place; direct = a group's office with no place;
   *  lone = an office with no group; row = an Every office row. */
  source: 'place' | 'direct' | 'lone' | 'row'
  /** Short label: the link text, the h3, the closed face. */
  label: string
  /** The unshortened name; the details block shows "Full name" only when it differs from `label`. */
  fullName: string
  /** The town alone ('' when none). */
  town: string
  /** List's town cell. */
  rowTown: string
  /** Cards' where line. */
  cardWhere: string
  /** Display numbers through `phoneText`; '' when none. */
  phone: string
  /** 'tel:+1XXXXXXXXXX' for 10 digits, 'tel:+<digits>' otherwise, '' when no digits. */
  phoneHref: string
  fax: string
  np: NewPatientsWord
  /** null while the facts join is out, or when the chip would only repeat the age section's heading. */
  ages: AgesChip | null
  /** The joined row says Spanish is spoken ('accepted'): Cards shows the "Spanish" chip. */
  spanish: boolean
  /** `people_count` from the tree; null in Every office (no count before a read). */
  peopleCount: number | null
  /** At most 3, in tree order: the Cards faces. [] in Every office. */
  faces: { id: number; initials: string }[]
  /** The group's name ('' for none) -- Every office prints it after the town. */
  groupName: string
  /**
   * The specialties every result shows before its
   * town, main first. The server list, or the office's own specialty text as
   * the one name (a held office), so no result goes without its specialty.
   */
  specialties: SpecialtyName[]
  /** The row's place words after the specialty: the town, its county where
   *  it says something the town does not (`regionUnlessTown`), and in Every
   *  office the group. The part of the row that shortens first. */
  rowPlace: string
  /** When the office was last checked, and by whom (the engine or a person);
   *  By group reads the verifier from the facts join, so it is null until
   *  that join lands. */
  verifiedAt: string | null
  verifiedBy: string | null
  /** The insurance answers, from the row or the facts join; null while the join is out. */
  insurance: Record<string, InsuranceStatus> | null
  /** The Spanish answer itself (the face's `spanish` flag is only "accepted"); null while the join is out. */
  spanishAnswer: InsuranceStatus | null
  /** The office's tags as names (its subspecialty text, split), for the row's
   *  tag shapes and the 1920 Tags column. [] while the join is out. */
  tagNames: string[]
  /** Raw sources, for the details block's adapters. */
  node: OfficeNode | null
  place: PlaceNode | null
  row: Office | null
  /** The `/offices` row joined by id (By group), or the row itself (Every office); null while the join is out. */
  facts: Office | null
  /** The Eastern day an approved closing takes effect,
   *  while the office is open (`closing_on`); null when none, when closed,
   *  or while the join is out. Optional so a face built by hand need not say it. */
  closingOn?: string | null
}

/** A leftover that is only a company suffix means the prefix was not a group
 *  name at all: keep the full name. */
const LEGAL_SUFFIX = /^(inc|llc|pc|ltd|corp)\.?$/i
const FILLER = /\b(and|of|the|at|in|for)\b|[\s\-–—:,·|/&().']+/g
/** Words that say what a place does, never whose it is: a name made only of
 *  these (plus its town) is not an office name ("Ophthalmology", "Women's
 *  Care", "Cancer Institute", "Ashlowe Neurology"). */
/** A street address inside a name ("9 Pellwyn Road", "1 Corporate Place, Suite 2"). */
const STREET =
  /\b\d+[a-z]?\s+(?:[\w.'-]+\s+){0,4}?(street|st|road|rd|avenue|ave|place|pl|way|drive|dr|lane|ln|boulevard|blvd|highway|hwy|square|sq|parkway|pkwy|court|ct|row|broadway|turnpike|tpke|pike|trail|trl|circle|cir|terrace|plaza)\b\.?|\b(suite|ste|floor|building|bldg)\s+\w+/gi
const SERVICE_WORDS =
  /\b(adult|pediatric|paediatric|children's|childrens|women's|womens|men's|general|interventional|surgical|surgery|surgeons?|medicine|medical|care|center|centre|clinic|clinics|services?|department|division|office|location|program|programme|unit|institute|cancer|heart|vascular|health|specialists?|associates|group|practice|cardiology|cardiac|dermatology|neurology|neurosurgery|neuroradiology|ophthalmology|eye|rheumatology|gastroenterology|gi|pulmonology|pulmonary|plastic|reconstructive|palliative|hospice|psychiatry|psychiatric|forensic|psychology|behavioral|oncology|hematology|urology|audiology|podiatry|orthopedics|orthopaedics|orthopedic|sports|spine|pain|endocrinology|diabetes|nephrology|renal|kidney|gynecology|obstetrics|ob|gyn|obgyn|midwifery|infectious|disease|diseases|allergy|immunology|otolaryngology|ent|sleep|wound|nutrition|genetics|recovery|rehabilitation|rehab|therapy|physical|occupational|speech|electroconvulsive|transplant|breast|colorectal|thoracic|bariatric|weight|loss|maternal|fetal|neonatology|radiation|dentistry|dental|oral|maxillofacial)\b/gi

/** True when `rest` says nothing beyond the generic words (the office's town,
 *  its place, its specialty): "Sussex", "Cardiology — Oshkosh". */
function onlyGeneric(rest: string, generic: readonly string[]): boolean {
  let left = rest.toLowerCase()
  for (const g of [...generic].map((x) => x.trim().toLowerCase()).filter(Boolean).sort((a, b) => b.length - a.length)) {
    left = left.split(g).join(' ')
  }
  return left.replace(STREET, ' ').replace(SERVICE_WORDS, ' ').replace(FILLER, '').trim() === ''
}

/** The office's name under its group's band, without repeating the group's
 *  name. A name that is left as only a town or a service ("Sussex",
 *  "Cardiology — Oshkosh") or as nothing at all ("Oconomowoc" for "Example
 *  Cardiovascular and Vein Center, LLC") is wrong, so the full
 *  name shows instead, and a full name that is itself only a service or a
 *  town gets its group's name in front. `generic` holds those words (town,
 *  place, specialty). */
export function shortOfficeLabel(
  fullName: string,
  groupName: string | null | undefined,
  fallbacks: readonly string[] = [],
  generic: readonly string[] = [],
): string {
  const name = fullName.trim()
  const g = (groupName ?? '').trim()
  if (g && name.toLowerCase().startsWith(g.toLowerCase())) {
    const next = name.length === g.length ? '' : (name[g.length] ?? '')
    // An apostrophe right after the group name is not a word boundary
    // ("Example Health's ..."), and neither is a Unicode letter or digit.
    if (next === '' || (!/[\p{L}\p{N}]/u.test(next) && next !== "'" && next !== '’')) {
      let rest = name
        .slice(g.length)
        .replace(/^[\s\-–—:,·|/]+/, '')
        .trim()
      // One wrapping pair of parentheses strips ("(Bald Hill)" -> "Bald Hill").
      if (rest.length >= 2 && rest.startsWith('(') && rest.endsWith(')')) {
        rest = rest.slice(1, -1).trim()
      }
      // A rest that starts mid-phrase ("for Children Neurology Clinic" from "Example Health for
      // Children ...") is not a name on its own: the card keeps the whole name.
      if (rest && /^(for|at|of|in|on|and|by|the)\b/i.test(rest)) return name
      if (rest && !LEGAL_SUFFIX.test(rest) && !onlyGeneric(rest, [...generic, ...fallbacks])) return rest
      // Only the town is left ("Example Cardiologists, Sussex"): the
      // card prints the town on its own line, so the name is the group's.
      if (rest && fallbacks.some((f) => f.trim() && f.trim().toLowerCase() === rest.toLowerCase())) {
        return name.slice(0, g.length).trim()
      }
      return name
    }
  }
  // A name that is only a service or a town ("Ophthalmology" under Example
  // Health) reads with its group's name in front.
  if (name && g && onlyGeneric(name, [...generic, ...fallbacks])) return `${g} ${name}`
  if (name) return name
  for (const f of fallbacks) {
    if (f.trim()) return f.trim()
  }
  return ''
}
export interface OfficeRowsOptions {
  /** TreeContext.facts. */
  facts?: Map<number, Office> | null
  /** True when the ages chip would only repeat the section heading (agesRepeatSection). */
  agesRepeat?: (joined: Office) => boolean
}

function phoneHrefFor(raw: string | null | undefined): string {
  // No number, no tel: link (and no crash on a row that lacks the field).
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`
}

function compactOfTree(
  n: OfficeNode,
  opts: {
    source: 'place' | 'direct' | 'lone'
    label: string
    town: string
    cardWhere: string
    groupName: string
    place: PlaceNode | null
    joined: Office | null
    agesRepeat?: (joined: Office) => boolean
  },
): CompactOffice {
  const full = n.practice?.name || n.name
  const joined = opts.joined
  return {
    id: n.id,
    source: opts.source,
    label: opts.label,
    fullName: full.trim(),
    town: opts.town,
    rowTown: opts.town,
    cardWhere: opts.cardWhere,
    specialties: rowSpecialties(n),
    rowPlace: opts.town,
    verifiedAt: n.verified_at ?? joined?.verified_at ?? null,
    verifiedBy: joined?.verified_by ?? null,
    insurance: joined?.insurance ?? null,
    spanishAnswer: joined?.spanish ?? null,
    tagNames: tagNamesOf(joined?.subspecialty),
    phone: n.phone ? phoneText(n.phone) : '',
    phoneHref: phoneHrefFor(n.phone),
    fax: n.fax ? phoneText(n.fax) : '',
    np: newPatientsWord(n.new_patients || opts.joined?.new_patients || '', n.is_closed),
    ages: opts.joined && !(opts.agesRepeat?.(opts.joined)) ? agesChip(opts.joined) : null,
    spanish: opts.joined?.spanish === 'accepted',
    peopleCount: n.people_count,
    faces: n.people.slice(0, 3).map((p) => ({ id: p.id, initials: initials(splitDisplay(p).name) })),
    groupName: opts.groupName,
    node: n,
    place: opts.place,
    row: null,
    facts: opts.joined,
    closingOn: n.is_closed ? null : joined?.closing_on ?? null,
  }
}

/** A result's specialties, never none while the office says one: the
 *  server list when it has names, else the specialty text (or the derived
 *  one a seeded office reads as) as the single main name. */
function rowSpecialties(x: { specialties?: SpecialtyName[] | null; specialty?: string | null; derived?: { specialty?: string } | null }): SpecialtyName[] {
  if (x.specialties?.length) return x.specialties
  return specialtyList({ specialty: x.specialty?.trim() || x.derived?.specialty || '' })
}

/** "Electrophysiology, Echocardiogram" as its names, each once, in order. */
export function tagNamesOf(text: string | null | undefined): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const raw of (text ?? '').split(',')) {
    const name = raw.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

function specialtyWords(n: OfficeNode): string[] {
  return [n.specialty ?? '', ...(n.specialties ?? []).map((s) => s.name ?? '')]
}

/** An office with no place prints its own street after the town, as a place's office prints its building
 *  ("Muskego · 2140 Mirrowdale Road"): a card never lacks its street. */
export function townAndStreet(town: string, street: string | null | undefined): string {
  // The street prints as cited, with only its spacing tidied: no space before a comma, no doubled spaces
  // ("255 Pemberlow Ave , Suite 509", as a practice's own page may write it).
  const s = (street ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/,(?=\S)/g, ', ')
    .trim()
  return town ? (s ? `${town} · ${s}` : town) : s
}

export function officeRowsOf(entry: DirectoryEntry, opts?: OfficeRowsOptions): CompactOffice[] {
  const rows: CompactOffice[] = []
  const facts = opts?.facts ?? null
  const groupName = entry.group?.name ?? ''
  for (const p of entry.places) {
    for (const n of matchedOffices(p.offices)) {
      const joined = facts?.get(n.id) ?? null
      const full = n.practice?.name || n.name
      // The card prints the office's own street, as every other card does ("Menomonee Falls · 950 Wardlow Avenue");
      // the building's name only when no street is on file. So the building's words stay in the office's name
      // (otherwise a card can read only the group's name over a bare "Cardiovascular Institute").
      const label = shortOfficeLabel(full, entry.group?.name, [p.town], specialtyWords(n))
      const town = p.town.trim()
      const building = placeBuilding(p)
      const street = (n.address_line ?? '').trim()
      const cardWhere = street
        ? townAndStreet(town, street)
        : town ? (building && building !== label ? `${town} · ${building}` : town) : building || ''
      rows.push(
        compactOfTree(n, {
          source: 'place',
          label,
          town,
          cardWhere,
          groupName,
          place: p,
          joined,
          agesRepeat: opts?.agesRepeat,
        }),
      )
    }
  }
  for (const n of directOffices(entry)) {
    const joined = facts?.get(n.id) ?? null
    const full = n.practice?.name || n.name
    const town = n.location.trim()
    rows.push(
      compactOfTree(n, {
        source: 'direct',
        label: shortOfficeLabel(full, entry.group?.name, [n.location], specialtyWords(n)),
        town,
        cardWhere: townAndStreet(town, n.address_line),
        groupName,
        place: null,
        joined,
        agesRepeat: opts?.agesRepeat,
      }),
    )
  }
  if (entryDrawnAs(entry) === 'office' && entry.office) {
    const n = entry.office
    const joined = facts?.get(n.id) ?? null
    const full = n.practice?.name || n.name
    const town = n.location.trim()
    rows.push(
      compactOfTree(n, {
        source: 'lone',
        label: shortOfficeLabel(full, null),
        town,
        cardWhere: townAndStreet(town, n.address_line),
        groupName,
        place: null,
        joined,
        agesRepeat: opts?.agesRepeat,
      }),
    )
  }
  return rows
}
export function officeOfRow(o: Office, opts?: { agesRepeat?: boolean }): CompactOffice {
  const town = (o.location || o.derived?.town || '').trim()
  const groupName = (o.group_name ?? '').trim()
  const both = [town, groupName].filter(Boolean).join(', ')
  const region = regionUnlessTown(town, o.derived?.region || o.region)
  return {
    id: o.id,
    source: 'row',
    label: everyOfficeLabel(o),
    fullName: o.provider_name.trim(),
    town,
    rowTown: both,
    cardWhere: both,
    specialties: rowSpecialties(o),
    rowPlace: [[town, region].filter(Boolean).join(', '), groupName].filter(Boolean).join(' · '),
    verifiedAt: o.verified_at ?? null,
    verifiedBy: o.verified_by ?? null,
    insurance: o.insurance ?? null,
    spanishAnswer: o.spanish ?? null,
    tagNames: tagNamesOf(o.subspecialty),
    phone: o.phone ? phoneText(o.phone) : '',
    phoneHref: phoneHrefFor(o.phone),
    fax: o.fax ? phoneText(o.fax) : '',
    np: newPatientsWord(o.new_patients, o.is_closed),
    ages: opts?.agesRepeat ? null : agesChip(o),
    spanish: o.spanish === 'accepted',
    peopleCount: null,
    faces: [],
    groupName,
    node: null,
    place: null,
    row: o,
    facts: o,
    closingOn: o.is_closed ? null : o.closing_on ?? null,
  }
}
export function everyOfficeLabel(
  o: Pick<Office, 'provider_name' | 'group_name' | 'location' | 'derived'> & { specialty?: string },
): string {
  const town = (o.location || o.derived?.town || '').trim()
  return shortOfficeLabel(o.provider_name, o.group_name, [town], [o.specialty ?? '', o.derived?.specialty ?? ''])
}

export interface BandCounts { offices: number; taking: number }
export function groupBandCounts(entry: DirectoryEntry): BandCounts {
  const offices = [...entry.places.flatMap((p) => matchedOffices(p.offices)), ...directOffices(entry)]
  return { offices: offices.length, taking: offices.filter((o) => o.new_patients === 'accepted').length }
}
export function pageRunCount(entries: readonly DirectoryEntry[]): BandCounts {
  let offices = 0
  let taking = 0
  for (const e of entries) {
    if (entryDrawnAs(e) === 'office' && e.office) {
      offices += 1
      if (e.office.new_patients === 'accepted') taking += 1
    }
  }
  return { offices, taking }
}

export type ResultBlock =
  | { kind: 'group'; key: string; entry: DirectoryEntry }
  | { kind: 'run'; key: string; entries: DirectoryEntry[] }
export function groupLessRuns(entries: readonly DirectoryEntry[]): ResultBlock[] {
  const blocks: ResultBlock[] = []
  for (const e of entries) {
    const drawn = entryDrawnAs(e)
    if (drawn === 'group' && e.group) {
      blocks.push({ kind: 'group', key: `g${e.group.id}`, entry: e })
    } else if (drawn === 'office' && e.office) {
      const prev = blocks[blocks.length - 1]
      if (prev && prev.kind === 'run') prev.entries.push(e)
      else blocks.push({ kind: 'run', key: `r${e.office.id}`, entries: [e] })
    }
  }
  return blocks
}
