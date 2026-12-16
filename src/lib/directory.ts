import { serverDate } from './serverTime'
import { formatMonthYear } from './dates'
import type { SpecialtyName } from './types'

/**
 * Types and pure helpers for the directory screens, built against the
 * directory routes' response shapes.
 *
 * Nothing here calls the network. The six `directory*` methods live on `api`
 * (`lib/api.ts`); these components take the data, or a small loader function
 * shaped like this file's `DirectoryLoaders`, as props, so this module
 * compiles and tests on its own.
 */

// ─── Response shapes ────────────────────────────────────────────────────────

export type TagType = 'subspecialty' | 'service' | 'procedure' | 'test' | 'condition'

export interface TagChip {
  id: number
  type: TagType
  name: string
  abbreviation: string
  /** "Electrocardiogram (EKG)" -- the name, with the abbreviation folded in
   *  when the clinic has one. Already composed server-side; never re-derived. */
  display: string
}

export type TagOriginLevel = 'person' | 'office' | 'place' | 'practice' | 'group'

export interface TagOrigin {
  level: TagOriginLevel
  /** Person level only: how many people carry it. Zero at every other level. */
  people: number
  /** Person level only: up to 3 display names. */
  names: string[]
  /** The page the label was read from. Back end only for a clinic caller:
   *  the API leaves it out, an older one may still send
   *  it, and the app never reads or prints it either way. */
  source_url?: string
}

export interface InheritedTag {
  tag: TagChip
  origins: TagOrigin[]
}

export interface PersonRef {
  id: number
  /** Full name plus credentials: "Anne B. Lee, MD, FACC". */
  display: string
  credentials: string
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  /** The stored NPI string ("" when none) for an organization on the current model; absent for a held clinic. */
  npi?: string
  carries_match: boolean
}

export type MatchReason =
  | 'main' | 'office_label' | 'listed' | 'person_label'
  | 'place_label' | 'practice_label' | 'group_label'

export interface SpecialtyMatch {
  tier: number
  reason: MatchReason
  label: string
  /** At most 3 display names. */
  people: string[]
  people_count: number
}

export interface DerivedValues {
  specialty: string
  town: string
  region: string
}

export interface NodeRef {
  id: number
  name: string
}

export interface OfficeNode {
  id: number
  name: string
  practice: NodeRef | null
  /** The office's main specialty name, already resolved server-side. */
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  phone: string
  fax: string
  website: string
  new_patients: string
  is_closed: boolean
  verified_at: string | null
  match: SpecialtyMatch | null
  /** True for an office shown beneath a layer result for its phone only --
   *  never itself a match. */
  context: boolean
  /** The alias the search matched (office alias kind `clinic_name`): shown
   *  as "Formerly X" on the office card, the group's wording. Optional, so
   *  the app works against an API without the field; the API omits it when
   *  empty, so absent means the card shows no alias. */
  matched_alias?: string | null
  location: string
  address_line: string
  /** True when the clinic's own address differs from its place's. */
  own_address: boolean
  /** At most 5. */
  people: PersonRef[]
  people_count: number
}

export interface PlaceNode {
  id: number
  name: string
  kind: string
  address_line: string
  town: string
  state: string
  postal_code: string
  website: string
  match: SpecialtyMatch | null
  context_total: number
  offices: OfficeNode[]
}

export interface DirectoryGroupSummary {
  id: number
  name: string
  kind: string
  website: string
  matched_alias: string | null
  match: SpecialtyMatch | null
  context_total: number
}

export interface PracticeMatch {
  id: number
  name: string
  match: SpecialtyMatch | null
  context_total: number
}

export interface DirectoryEntry {
  kind: 'group' | 'office'
  best_tier: number
  office_matches: number
  group: DirectoryGroupSummary | null
  practice_matches: PracticeMatch[]
  /** Present when kind is "group". */
  places: PlaceNode[]
  /**
   * Kind "group": the group's matched offices that have no place, as direct
   * children of the group, so every office counted
   * in `office_matches` is a node of the tree. Empty for kind "office".
   * Optional only so an entry built by hand need not spell it out; the
   * server always sends the key.
   */
  offices?: OfficeNode[]
  /** Present when kind is "office" (an office with no group). */
  office: OfficeNode | null
}

export interface LayerMatch {
  layer: 'place' | 'practice' | 'group'
  id: number
  name: string
  kind: string
  group: NodeRef | null
  place: { address_line: string; town: string } | null
  /** Always tier 3. */
  match: SpecialtyMatch
  /** At most 10, context only (match is always null on these). */
  offices: OfficeNode[]
  offices_total: number
  offices_in_results: number
}

export interface GroupAlias {
  alias: string
  kind: string
  in_use_until: string | null
}

export interface ContactLine {
  label: string
  phone: string
  fax: string
}

export interface GroupPractice {
  id: number
  name: string
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  website: string
  office_count: number
  contact_lines: ContactLine[]
  tags: InheritedTag[]
}

export interface GroupPlaceSummary {
  id: number
  name: string
  kind: string
  address_line: string
  town: string
  state: string
  postal_code: string
  office_count: number
}

export interface GroupRecordData {
  id: number
  name: string
  kind: string
  website: string
  verified_at: string | null
  /** Never the legal name. */
  aliases: GroupAlias[]
  practices: GroupPractice[]
  places: GroupPlaceSummary[]
  places_total: number
  tags: InheritedTag[]
}

export interface PlaceOffice {
  id: number
  name: string
  practice: NodeRef | null
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  phone: string
  fax: string
  website: string
  new_patients: string
  is_closed: boolean
  verified_at: string | null
  contact_lines: ContactLine[]
  /** At most 100. */
  people: PersonRef[]
  people_count: number
  tags: InheritedTag[]
}

export interface PlaceRecordData {
  id: number
  name: string
  kind: string
  address_line: string
  town: string
  state: string
  postal_code: string
  website: string
  verified_at: string | null
  group: NodeRef
  offices: PlaceOffice[]
  tags: InheritedTag[]
}

export interface NpiCitation {
  /** The site the NPI was read from. Dropped for a clinic caller: absent, or
   *  ignored if an older API still sends it. */
  host?: string
  retrieved_at: string
  registry: boolean
}

export interface License {
  state: string
  number: string
  status: string
  checked_at: string
}

export interface Affiliation {
  kind: string
  name: string
  group_id: number | null
  facility_id: number | null
}

/** The place a works-at line or an office's "Part of" line points at
 *  (`WorksAtPlaceRef` in the API's directory schemas): id, building name and town.
 *  The server never sends the street address here. */
export interface PlaceRef {
  id: number
  name: string
  town: string
}

export interface WorksAtEntry {
  office_id: number
  office_name: string
  is_closed: boolean
  /** Null for an office with no place. No `address_line`: the server never
   *  sends it on this route, so a place is named by `placeRefName`. */
  place: PlaceRef | null
  /** Null for an office with no group. */
  group: NodeRef | null
}

export interface PersonLabel {
  tag: TagChip
  /** Back end only for a clinic caller: absent, or ignored if sent. */
  source_url?: string
}

export interface PersonRecordData {
  id: number
  full_name: string
  first_name: string
  last_name: string
  credentials: string
  /** Full name plus credentials. */
  display: string
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  bio_url: string
  npi: string
  npi_citation: NpiCitation | null
  verified_at: string | null
  licenses: License[]
  affiliations: Affiliation[]
  works_at: WorksAtEntry[]
  tags: PersonLabel[]
}

export interface OfficeDirectoryData {
  office_id: number
  group: NodeRef | null
  practice: NodeRef | null
  /** The building name and town (`WorksAtPlaceRef`); never the street
   *  address, which this route does not send. */
  place: PlaceRef | null
  /** At most 100. */
  people: PersonRef[]
  people_count: number
  contact_lines: ContactLine[]
  tags: InheritedTag[]
}

export type DirectoryKind = 'group' | 'place' | 'person'

/** What `DirectoryRecordPanel` and `DirectoryRecordPage` need to fetch a
 *  record. The app passes `api.getDirectoryGroup` etc; the dev fixture passes
 *  its own; nothing here imports `lib/api.ts`. */
export interface DirectoryLoaders {
  loadGroup: (id: number) => Promise<GroupRecordData>
  loadPlace: (id: number) => Promise<PlaceRecordData>
  loadPerson: (id: number) => Promise<PersonRecordData>
}

// ─── Small formatting helpers ───────────────────────────────────────────────

/** True only for `http(s)://` -- an external link (a website) renders only
 *  when this matches, the same rule the database enforces. A label's
 *  `source_url` and a person's `bio_url` are never linked. */
export const isHttpUrl = (url: string): boolean => /^https?:\/\//.test(url)

/** "Formerly Example Health (until Oct 2024)", or "" for an alias with no
 *  retirement date -- a group's still-current alternate name is not shown
 *  this way. */
export function formerNameText(alias: { alias: string; in_use_until: string | null }): string {
  if (!alias.in_use_until) return ''
  const at = serverDate(alias.in_use_until)
  const when = !at
    ? alias.in_use_until
    : formatMonthYear(at)
  return `Formerly ${alias.alias} (until ${when})`
}

/**
 * The region to print after a town, or "" when it only repeats the town
 * ("Waukesha, Waukesha" reads as a stutter). The one place-line helper:
 * compared case-insensitively, trimmed,
 * with runs of spaces read as one and a trailing " County" set aside on
 * both sides, so "Waukesha County" beside Waukesha is empty too. A
 * region that is kept is returned as written ("Racine County"), trimmed. The
 * server's location is printed as given: a filed office's town text is the
 * list's own ("Eugene", "Whiteaker (Eugene)"), and a blank region adds
 * nothing.
 */
export function regionUnlessTown(town: string | null | undefined, region: string | null | undefined): string {
  const r = (region ?? '').trim()
  if (!r) return ''
  const bare = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase().replace(/\s*\bcounty$/, '').trim()
  // A town's other name reads with its town ("Whiteaker (Eugene)"); a region that is that
  // town only repeats it too.
  const parent = /\(([^()]+)\)\s*$/.exec(town ?? '')?.[1] ?? ''
  return bare(r) === bare(town ?? '') || (parent !== '' && bare(r) === bare(parent)) ? '' : r
}

/** "A and B", "A, B and C" -- prose lists never use an Oxford comma with only
 *  two items, and never a bare comma before the last with three or more. */
export function joinAnd(items: string[]): string {
  const clean = items.filter(Boolean)
  if (clean.length === 0) return ''
  if (clean.length === 1) return clean[0]
  return `${clean.slice(0, -1).join(', ')} and ${clean[clean.length - 1]}`
}

const plural = (n: number, singular: string, pluralForm = `${singular}s`) =>
  `${n} ${n === 1 ? singular : pluralForm}`

// ─── The NPI line ─────────────────────────────────────────────────────────

export interface NpiLine {
  /** null when no NPI is on file -- the caller renders `detail` alone, with
   *  no mono chip and no copy button. */
  npi: string | null
  /** "No NPI on file yet" when there is no NPI, else ''. The caller does
   *  not render an empty detail line. */
  detail: string
}

/**
 * The NPI line: the number only. A person with no NPI reads "No NPI
 * matched yet"; a person with one carries an empty detail. The citation
 * stays on the data; the screen does not say where it came from.
 */
export function npiLine(npi: string, _citation: NpiCitation | null): NpiLine {
  if (!npi) return { npi: null, detail: 'No NPI on file yet' }
  return { npi, detail: '' }
}

// ─── Where a label comes from ──────────────────────────────────────────────

/** One origin sentence, joined by the caller with " · " for a label with more
 *  than one origin. Person counts print as figures ("From 2 people here:
 *  Lee, Patel"), not the prose
 *  spelling `spellCount` gives running sentences.
 *
 *  An own-level label says which record carries it, never the page it was
 *  read from: no address, and no "↗", which would promise a link that does
 *  not exist. */
export function originText(origin: TagOrigin): string {
  switch (origin.level) {
    case 'person':
      return origin.people === 1
        ? `From ${origin.names[0] ?? 'one person'}`
        : `From ${origin.people} people here: ${origin.names.join(', ')}`
    case 'office':
      return 'Listed for this office'
    case 'place':
      return 'Listed for this place'
    case 'practice':
      return 'Listed for the practice'
    case 'group':
      return 'Listed for the organization'
    default:
      return ''
  }
}

/** Every origin sentence for one tag, joined " · ". */
export const originsText = (origins: TagOrigin[]): string => origins.map(originText).join(' · ')

// ─── Naming a place ─────────────────────────────────────────────────────────

/** The building name, otherwise the street address. */
export function placeName(place: { name: string; address_line: string }): string {
  return place.name && place.name.trim() ? place.name : place.address_line
}

/** A `PlaceRef` (a works-at line, an office's "Part of" line) carries no
 *  street address, so an unnamed place reads as its town. */
export function placeRefName(place: PlaceRef): string {
  return place.name && place.name.trim() ? place.name : place.town
}

/** "Hartlemere Building, Sheboygan", or just "Sheboygan" for an unnamed place. */
export function placeRefLine(place: PlaceRef): string {
  const name = place.name.trim()
  const town = place.town.trim()
  if (!name) return town
  return town && town !== name ? `${name}, ${town}` : name
}

// ─── Why an office (or layer) is listed ─────────────────────────────────────

/**
 * The export's "Why listed" column, and the words a match chip reads from
 * `searched` is the specialty name the search box holds.
 */
export function whyListed(match: SpecialtyMatch | null, searched: string): string {
  if (!match) return ''
  switch (match.reason) {
    case 'main':
      return match.label && match.label.toLowerCase() !== searched.toLowerCase()
        ? `Main specialty (${match.label})`
        : 'Main specialty'
    case 'office_label':
      return `Labelled ${searched}`
    case 'listed':
      return `Listed as ${match.label}`
    case 'person_label': {
      const [first] = match.people
      const others = match.people_count - 1
      return others > 0 ? `Through ${first} (and ${plural(others, 'other')})` : `Through ${first}`
    }
    case 'place_label':
      return 'Offered at this place; no specific office listed.'
    case 'practice_label':
      return 'Offered by this practice; no specific office listed.'
    case 'group_label':
      return 'Offered by this group; no specific office listed.'
    default:
      return ''
  }
}

/** So a caller that has both an office match set and layer results can build
 *  the page's one count line, "{n} offices · {m} practices", without
 *  duplicating the pluralization rule -- "practices" becomes "places" or
 *  "groups" when that is all there is, and "other results" for a mix. */
export function layerKindWord(results: LayerMatch[]): string {
  const layers = new Set(results.map((r) => r.layer))
  if (layers.size > 1) return 'other results'
  const [layer] = layers
  if (layer === 'place') return 'places'
  if (layer === 'group') return 'groups'
  return 'practices'
}

/** Whether a match chip shows at all -- a tier-0 (main specialty) match shows
 *  nothing; the export still reads "Main specialty" for it. */
export const showsChip = (match: SpecialtyMatch | null): boolean =>
  Boolean(match) && match!.reason !== 'main'

// ─── Own text or a derived value ────────────────────────────────────────────

/**
 * The record's own text when it is not blank, otherwise the fallback. A
 * seeded office's Specialty, Location and Region cells read the derived
 * value only while the office's own text is blank; once a
 * clinic writes its own text, that text is shown, seeded or not.
 */
export function shownValue(own: string | null | undefined, fallback: string): string {
  return own && own.trim() ? own : fallback
}

// ─── Tags are grouped for display by type, in this order ───────────────────

export const TAG_TYPE_ORDER: TagType[] = ['subspecialty', 'service', 'procedure', 'test', 'condition']

export const TAG_TYPE_LABEL: Record<TagType, string> = {
  subspecialty: 'Subspecialty',
  service: 'Service',
  procedure: 'Procedure',
  test: 'Test',
  condition: 'Condition',
}

/** One `GET /subspecialties?scope=search` option. */
export interface SearchTagOption {
  value: string
  count: number
  type?: TagType
  /**
   * The short form the API carries when one exists ("PT" for Physical
   * Therapy). The
   * Tags picker matches a typed abbreviation on name OR abbreviation.
   */
  abbreviation?: string
}

/**
 * A chosen tag: URL-free, saved filters only.
 * A pick of an option is `{ type: option.type ?? 'any', name: option.value }`;
 * the wire value is `` `${type}:${name}` ``.
 */
export interface TagPick {
  type: TagType | 'any'
  name: string
}

/** Every OFFERED HERE / OFFERED ACROSS THIS ORGANIZATION list groups its tags
 *  this way: subspecialty, service, procedure, test,
 *  condition, empty groups dropped. */
export function groupTagsByType(tags: InheritedTag[]): { type: TagType; tags: InheritedTag[] }[] {
  return TAG_TYPE_ORDER.map((type) => ({ type, tags: tags.filter((t) => t.tag.type === type) })).filter(
    (g) => g.tags.length > 0,
  )
}

// ─── The catalog screen's same-named paragraph ──────────────────────────────

export interface SameNamedTag {
  id: number
  type: TagType
  name: string
  offices: number
  people: number
  places: number
  practices: number
  groups: number
}

export interface SameNamedSubspecialty {
  id: number
  name: string
  offices: number
}

export interface ScopedSubspecialty {
  id: number
  name: string
  /** Carried on the operation's `left_as_is.scoped` entries, not on
   *  `specialty_affected`'s plain `scoped` list. */
  parent?: 'moved' | 'cleared' | 'kept'
}

export interface SameNamed {
  tags: SameNamedTag[]
  subspecialty: SameNamedSubspecialty | null
  listed_names: string[]
  scoped: ScopedSubspecialty[]
}

// ─── The "By group" tree ─────────────────────────────────────────────────────

/** The offices in a place that are matches, not the phone-only context
 *  offices a layer result carries. */
export const matchedOffices = (offices: OfficeNode[]): OfficeNode[] => offices.filter((o) => !o.context)

/** A group's matched offices with no place, as direct children of the
 *  group -- `entry.offices` defaulted once (the server omits the key when
 *  empty), context offices excluded like everywhere else in the tree. */
export const directOffices = (entry: DirectoryEntry): OfficeNode[] => matchedOffices(entry.offices ?? [])

/** What one tree entry draws as: a group card, an office card, or nothing.
 *  The single source `CompactGroups` and the result count read. */
export function entryDrawnAs(entry: DirectoryEntry): 'group' | 'office' | null {
  if (entry.kind === 'group' && entry.group) return 'group'
  if (entry.office) return 'office'
  return null
}

/** How many of each card the tree draws -- what the result line counts, so
 *  a `kind: 'group'` entry with no group is neither drawn nor counted. */
export function resultCounts(entries: DirectoryEntry[]): { groups: number; offices: number } {
  let groups = 0
  let offices = 0
  for (const e of entries) {
    const drawn = entryDrawnAs(e)
    if (drawn === 'group') groups += 1
    else if (drawn === 'office') offices += 1
  }
  return { groups, offices }
}

/** "Health system" from "health_system": a group kind as a plain phrase. */
export function kindText(kind: string): string {
  const words = kind.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : ''
}

/**
 * One display shape for directory numbers (the app's stored rule):
 * 10 digits read 262-555-0123, whatever shape they were stored in.
 * Stored values never change here; anything that is not 10 digits
 * shows as-is.
 */
export function phoneText(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length !== 10) return value
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
}

/** A place card's heading: the town, else the building name, else the
 *  street -- each card is headed with the town. */
export function placeTitle(place: { name: string; address_line: string; town: string }): string {
  return place.town.trim() || placeName(place)
}

/** The building line under the heading, only when it adds something. */
export function placeBuilding(place: { name: string; town: string }): string {
  const name = place.name.trim()
  return name && name !== place.town.trim() ? name : ''
}

/** "20 Pemberlow Avenue, Suite 240, Sheboygan, WI 53081": the street line, then
 *  the town, state and ZIP unless the street line already carries the town. */
export function placeAddress(place: { address_line: string; town: string; state: string; postal_code: string }): string {
  const street = place.address_line.trim()
  const town = place.town.trim()
  const tail = [town, [place.state.trim(), place.postal_code.trim()].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ')
  if (!tail || (town && street.toLowerCase().includes(town.toLowerCase()))) return street
  return street ? `${street}, ${tail}` : tail
}

/** "sample-health.example" from "https://www.sample-health.example/cardio"; "" for
 *  anything that is not an http(s) address. */
export function websiteDomain(url: string): string {
  if (!isHttpUrl(url)) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export type StatusTone = 'ok' | 'no' | 'warn' | 'unknown' | 'plain'

export interface Fact {
  tone: StatusTone
  text: string
  /** What the fact is about, where a rule has to find one by kind rather
   *  than by its words: 'ages' is the office's ages sentence. */
  kind?: 'ages'
}

/** The new-patients answer as a dot, a word and a color (the `.status` style). */
export function newPatientsFact(value: string): Fact {
  if (value === 'accepted') return { tone: 'ok', text: 'Taking new patients' }
  if (value === 'declined') return { tone: 'no', text: 'Not taking new patients' }
  return { tone: 'unknown', text: 'Not sure about new patients' }
}

/** The ages line: the server's own sentence, or a warning to call when the
 *  office has none recorded. Null when the office was not in the join. */
export function agesFact(agesText: string | undefined): Fact | null {
  if (agesText === undefined) return null
  const text = agesText.trim()
  if (!text || text === 'Ages not recorded') return { tone: 'warn', text: 'Ages not recorded, call to check' }
  return { tone: 'plain', text }
}

/** The five tag kinds, each with its own shape (`.k-sub` etc.). */
export const TAG_KIND_CLASS: Record<TagType, string> = {
  subspecialty: 'k-sub',
  service: 'k-serv',
  procedure: 'k-proc',
  test: 'k-test',
  condition: 'k-cond',
}

/** "Anne B. Lee" and "MD, FACC" from "Anne B. Lee, MD, FACC". */
export function splitDisplay(person: { display: string; credentials: string }): { name: string; credentials: string } {
  const creds = person.credentials.trim()
  const display = person.display.trim()
  if (creds && display.endsWith(creds)) {
    return { name: display.slice(0, display.length - creds.length).replace(/[,\s]+$/, ''), credentials: creds }
  }
  return { name: display, credentials: creds }
}

/** Two initials for an avatar: the first and last word of the name. */
export function initials(name: string): string {
  const words = name
    .replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '')
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
  if (words.length === 0) return '?'
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return `${first}${last}`.toUpperCase()
}

/** One unmatched office's people behind the fold, the office named the way
 *  the card names it, so the rest still reads as a building, not a list. */
export interface PlaceOtherOffice {
  id: number
  name: string
  specialty: string
  people: PersonRef[]
}

/** The people at a place, scoped to a search's matched offices: `here`
 *  holds the people linked to those offices, `otherOffices` the rest,
 *  grouped by office. With no matched filter every office matches, so
 *  `here` is everyone and nothing folds. */
export interface ScopedPlacePeople {
  here: PersonRef[]
  otherOffices: PlaceOtherOffice[]
}

/**
 * Everyone at a place from its record, one each, in record order. With a
 * matched set (the tree's matched office ids) only those offices' people
 * land in `here`; anyone else folds into `otherOffices` by office. A
 * person linked to both stays in `here`, never in both.
 */
export function placePeople(record: PlaceRecordData, matchedIds?: Set<number> | null): ScopedPlacePeople {
  const seen = new Set<number>()
  const here: PersonRef[] = []
  for (const o of record.offices) {
    if (matchedIds && !matchedIds.has(o.id)) continue
    for (const p of o.people) if (!seen.has(p.id)) {
      seen.add(p.id)
      here.push(p)
    }
  }
  const otherOffices: PlaceOtherOffice[] = []
  if (matchedIds) {
    for (const o of record.offices) {
      if (matchedIds.has(o.id)) continue
      const people = o.people.filter((p) => !seen.has(p.id))
      for (const p of people) seen.add(p.id)
      if (people.length > 0) otherOffices.push({ id: o.id, name: o.practice?.name || o.name, specialty: o.specialty, people })
    }
  }
  return { here, otherOffices }
}

/** "3 people work here", "1 person works here". */
export function peopleWorkHere(n: number): string {
  return n === 1 ? '1 person works here' : `${n} people work here`
}

/** "11 others in this building", "1 other in this building". */
export function othersInBuilding(n: number): string {
  return n === 1 ? '1 other in this building' : `${n} others in this building`
}

export interface PracticeSection {
  /** Null when the places carry no practice (or several at one place). */
  practice: { id: number; name: string; specialty: string } | null
  places: PlaceNode[]
}

/**
 * The results nest places under their practice (group → practice → place).
 * The tree itself is group → place → office, with each office naming its
 * practice, so places are gathered under a practice when every office at a
 * place belongs to that one practice. Any place that mixes practices (or has
 * none) puts the whole group back to plain places, each office then named on
 * its own -- never the same place twice.
 */
export function practiceSections(places: PlaceNode[]): PracticeSection[] {
  const byPractice = new Map<number, PracticeSection>()
  for (const place of places) {
    const ids = new Set(matchedOffices(place.offices).map((o) => o.practice?.id ?? null))
    if (ids.size !== 1 || ids.has(null)) return [{ practice: null, places }]
    const office = matchedOffices(place.offices)[0]
    const practice = office.practice!
    const section = byPractice.get(practice.id)
    if (section) section.places.push(place)
    else byPractice.set(practice.id, { practice: { ...practice, specialty: office.specialty }, places: [place] })
  }
  return [...byPractice.values()]
}

/** The block's heading: "Also offered by this group", and
 *  "these groups" when the results come from more than one. */
export function layerHeading(results: LayerMatch[]): string {
  const groups = new Set(results.map((r) => (r.layer === 'group' ? r.id : r.group?.id)).filter((id) => id != null))
  return groups.size > 1 ? 'Also offered by these groups' : 'Also offered by this group'
}
