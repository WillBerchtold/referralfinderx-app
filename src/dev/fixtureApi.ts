import { ApiError, NO_MAP, api, type PointsReadOptions } from '../lib/api'
import { fixtureHome } from './fixtureHome'
import type { CatalogValueCount, StandardAddResult, StandardListEntry, StandardListKind } from '../lib/api'
import {
  lowerRole, ROUTED_CATEGORIES, roleFromLabel, teamLabel,
  type CeilingPreview, type PreviewPerson, type PreviewTicket, type Team, type TeamMember, type teamsApi,
} from '../lib/teamsApi'
import { ROLE_LABEL } from '../lib/roles'
import type { ticketsApi, TicketAction, TicketFull, TicketRow, TicketState } from '../lib/ticketsApi'
import { NUMBER_BOX_HINT, TICKET_NUMBER_RE } from '../lib/ticketsApi'
import { contextRouteFor } from '../lib/ticketContextRoutes'
import { TICKET_CATEGORY_LABEL } from '../lib/tickets'
import type { AdditionRequest, AdditionRequestResult, StandardNameMatch } from '../lib/types'
import type {
  AgeMatch, AgeRangeOut, AgesWorklistItem, AppNotification, ChangeRequest, CurrentUser, CustomColumn,
  FilterCountRow, FilterCounts, FilterCountsQuery, GroupStatus, HistoryEvent, HistoryFilters, HistoryPage, InsuranceStatus, LogRow, LogsPage,
  NoMap, Office, OfficeAgesPatch, OfficeFilters, OfficeGroup, OfficeGroupPage, OfficeHistory, OfficePlace, OfficePoint, OfficePointsPage,
  OfficePage, OfficeSearchField, OfficeSortKey, PersonalNote, PersonalNoteWithOffice,
  PhiReviewPage, QualityWorklists, Role, SavedFilter, SavedFilterPayload, SimilarOffice, Snapshot, TeamCeiling,
  VocabularyLookAlike, VocabularyMatch, VocabularyRef,
  VocabularySuggestKind, WorklistItem, WorklistSectionName,
  TourPerson, TourStates,
} from '../lib/types'
import type { SearchTagOption } from '../lib/directory'
import townCenters from './sampleData/town-centers.json'
import { formatAgeRange, joinRanges } from '../lib/ages'
import {
  FIXTURE_EVENT_TYPES, INSURANCE_PLAN_NAMES, LEGACY_AGES_TEXT, agesText, changeRequests, fixtureLogs,
  fixtureProfile, fixtureUsers, historyEvents, insurancePlans, locationMappings, offices, outOfStateMappings, ref, sampleCityMappings, samplePlaceOf, sampleStreets, savedFilters,
  fixtureAreaRows, fixtureAreaTowns, fixtureLegacy, fixtureLocationMatch, fixturePlaceOptions, fixtureReferencePlaces,
  MORE_FIRST_ID, loadMoreSample, loadMoreSampleSoon, moreSampleNeeded,
  specialtyCounts, subspecialtyCounts, stripHeldKeys, withSpecialistReferred,
  FIXTURE_TEAMS, FIXTURE_TEAM_MEMBERS, FIXTURE_TICKET_ROUTES, fixtureTicketNotifications, fixtureTickets, setFixtureTeamRole,
  brindlecoveCardiologyMenomoneeFalls,
  wexmoorPhysicalTherapyCenter,
} from './fixtureData'
import { approveInFixture } from './fixtureApprove'

/**
 * The directory tree's four hand-drawn
 * Cardiology offices (directoryFixture.ts: Briarcombe Health's Cardiovascular
 * Institute in Sheboygan and in Menomonee Falls, Hearthlow Clinic and
 * Hearthlow Clinic North) are shell rows too, so Every office lists every
 * office By group draws and the two views say one count. Their ids sit clear
 * of every other fixture range (the shell's 1-900s, the rehab pavilion's
 * 96001-96126): ids that are shell rows of other offices would make
 * "Cardiovascular Institute" from By group open another office's record.
 * Built on a Cardiology row's shape; every answer the tree states is kept,
 * the rest reads not recorded. Pushed onto the shell list here, once, so
 * every route of this module (lists, counts, the record) sees them.
 */
export const TREE_ROW_IDS = { sheboygan: 97100, eastWaukesha: 97101, hearthlow: 97110, hearthlowNorth: 97111 } as const

function treeRow(over: Partial<Office> & Pick<Office, 'id' | 'provider_name' | 'location' | 'phone' | 'fax' | 'new_patients'>): Office {
  const base = brindlecoveCardiologyMenomoneeFalls
  return {
    ...base,
    specialty: 'Cardiology',
    subspecialty: '',
    region: '',
    pedi: 'unknown',
    spanish: 'unknown',
    booking_delay: '',
    notes: '',
    website: '',
    verified_at: null,
    verified_by: null,
    insurance: Object.fromEntries(Object.keys(base.insurance).map((k) => [k, 'unknown' as const])),
    insurance_verified: null,
    custom: {},
    age_ranges: [],
    clinician_age_ranges: [],
    ages_text: agesText([], 'unknown'),
    ...over,
  }
}

if (!offices.some((o) => o.id === TREE_ROW_IDS.sheboygan)) {
  offices.push(
    treeRow({ id: TREE_ROW_IDS.sheboygan, provider_name: 'Briarcombe Health Cardiovascular Institute', location: 'Sheboygan', region: 'Sheboygan', phone: '1-855-555-0187', fax: '262-555-0191', new_patients: 'unknown', group_name: 'Briarcombe Health', practice_name: 'Cardiovascular Institute' }),
    treeRow({ id: TREE_ROW_IDS.eastWaukesha, provider_name: 'Briarcombe Health Cardiovascular Institute', location: 'Menomonee Falls', region: 'Waukesha', phone: '1-855-555-0187', fax: '262-555-0192', new_patients: 'unknown', group_name: 'Briarcombe Health', practice_name: 'Cardiovascular Institute' }),
    treeRow({ id: TREE_ROW_IDS.hearthlow, provider_name: 'Hearthlow Clinic', location: 'Oconomowoc', region: 'Waukesha', phone: '262-555-0140', fax: '', new_patients: 'accepted', group_name: 'Hearthlow Health', practice_name: 'Hearthlow Clinic' }),
    treeRow({ id: TREE_ROW_IDS.hearthlowNorth, provider_name: 'Hearthlow Clinic North', location: 'Oconomowoc', region: 'Waukesha', phone: '262-555-0141', fax: '', new_patients: 'declined', group_name: 'Hearthlow Health', practice_name: null }),
  )
}

/**
 * What `/ui-shell` puts behind `api`. Every method here reads and, where the
 * real endpoint writes something, mutates the arrays in fixtureData.ts --
 * approving a request, saving a filter, or verifying an office sticks for the
 * rest of the session, the same as it would against the real backend.
 *
 * The filtering and grouping logic mirrors the API's office routes
 * (how they filter, group and shape an office) --
 * see the comments below for which lines answer to which.
 *
 * Left out on purpose: everything not in this module keeps the real
 * network-calling implementation from the api module. It will fail against
 * the network from this dev route, which is fine -- nothing here calls it.
 */

const LATENCY_MS = 120

// ─── Quality report and saved points ───────────────────────────────────────
// Fixture data for /catalog?tab=quality and ?tab=history, so the report,
// worklists and saved-points list render with no backend. `qualityWorklists` above
// already has its own logic; these two are plain fixture rows, one small
// example per section, the same as the rest of this module.

const FIXTURE_QUALITY_REPORT = {
  near_duplicate_specialties: [
    ['Physical Therapy', 'Physiotherapy', 0.91],
    ['ENT', 'Ear, Nose & Throat', 0.86],
  ] as [string, string, number][],
  near_duplicate_subspecialties: [
    ['Sleep Medicine', 'Sleep Disorders', 0.83],
  ] as [string, string, number][],
  offices_without_town: [
    { office_id: offices[0].id, provider_name: offices[0].provider_name, location: 'Kettle Corners' },
    { office_id: offices[1].id, provider_name: offices[1].provider_name, location: 'Caledonia Twp' },
  ],
}

export const FIXTURE_SNAPSHOTS: Snapshot[] = [
  {
    id: 'snap-5', action: 'insurance_plan_renamed',
    description: 'Renamed “BHP PPO” to “Bramblecote PPO”',
    created_by: fixtureProfile.display_name, created_at: '2026-09-25T14:32:00Z',
  },
  {
    id: 'snap-4', action: 'specialty_merged',
    description: 'Merged “Physiotherapy” into “Physical Therapy”',
    created_by: 'Dana Whitmore', created_at: '2026-09-22T09:05:00Z',
  },
  {
    id: 'snap-3', action: 'rename_specialty',
    description: 'Renamed “Pediatric Cardio” to “Pediatric Cardiology”',
    created_by: fixtureProfile.display_name, created_at: '2026-09-18T16:47:00Z',
  },
  {
    id: 'snap-2', action: 'remove_location_mapping',
    description: 'Removed the town mapping for “Elm Grove”',
    created_by: null, created_at: '2026-09-12T11:20:00Z',
  },
  {
    id: 'snap-1', action: 'subspecialty_renamed',
    description: 'Renamed “Sleep Disorders” to “Sleep Medicine”',
    created_by: fixtureProfile.display_name, created_at: '2026-09-05T08:15:00Z',
  },
]

function delay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, LATENCY_MS))
}

/** The later cities' offices load this long after the first pins are answered (or after the first read
 *  that could use them), so the first draw never waits for them; pins that need them load them at once. */
const MORE_AFTER_FIRST_DRAW_MS = 1500

/** Waits for the later sample cities' offices when this search could find one of them (see moreSampleNeeded):
 *  at once for the pins, else when they load after the first draw. */
async function moreFor(locations?: readonly string[], pins = false): Promise<void> {
  if (!moreSampleNeeded(locations)) return
  await (pins ? loadMoreSample() : loadMoreSampleSoon(MORE_AFTER_FIRST_DRAW_MS))
}

// ─── Office filtering (_apply_filters) ─────────────────────────────────────

const SEARCHABLE_FIELDS: OfficeSearchField[] = ['provider_name', 'phone', 'fax', 'notes']
const NUMERIC_FIELDS = new Set<OfficeSearchField>(['phone', 'fax'])

/** Strips the same separator set _strip_separators does, so a phone typed
 *  with or without punctuation matches a record stored either way. */
const stripSeparators = (s: string) => s.replace(/[()\-.\s+/]/g, '')

function matchesName(o: Office, rawName: string, field: OfficeSearchField | undefined, exact: boolean | undefined): boolean {
  const validField = field && SEARCHABLE_FIELDS.includes(field) ? field : 'provider_name'
  // `person` is never in SEARCHABLE_FIELDS -- the fixture's
  // offices carry no people -- so it falls back to the name, as above.
  const value = o[validField as Exclude<OfficeSearchField, 'person'>]
  if (exact) return value.trim().toLowerCase() === rawName.trim().toLowerCase()
  if (NUMERIC_FIELDS.has(validField)) {
    const probe = stripSeparators(rawName)
    return probe ? stripSeparators(value).toLowerCase().includes(probe.toLowerCase()) : false
  }
  return value.toLowerCase().includes(rawName.toLowerCase())
}

// ─── The age filter (mirrors the API's age filter) ──────────────────────────

interface AgeQuery { from: number; under: number | null; chip: 'child' | 'adult' | null }

/** The query range, as `parse_age_query` reads it: the two age parameters,
 *  or else the old flags as the Child and Adult chips; both flags refuse. */
function ageQueryOf(filters: OfficeFilters): AgeQuery | null {
  if (filters.pedi_only && filters.adult_only) throw new Error('Choose Child or Adult, not both.')
  let from = filters.age_from_months
  let under = filters.age_under_months
  if (from === undefined && under === undefined) {
    if (filters.pedi_only) { from = 0; under = 216 }
    else if (filters.adult_only) { from = 216 }
    else return null
  }
  if (from === undefined || (under !== undefined && under <= from)) throw new Error('That age range is not valid.')
  const u = under ?? null
  const chip = from === 0 && u === 216 ? 'child' : from === 216 && u === null ? 'adult' : null
  return { from, under: u, chip }
}

/** `(Q.under IS NULL OR r.min < Q.under) AND (r.under IS NULL OR r.under > Q.from)`. */
const overlaps = (r: AgeRangeOut, q: AgeQuery) =>
  (q.under === null || r.min_age_months < q.under) && (r.under_age_months === null || r.under_age_months > q.from)

/** True when two office-wide row sets hold the same bands, in any order --
 *  `updateOfficeAges`' own check for whether the whole-office set actually
 *  changed, mirroring the API's `set_age_ranges` set comparison closely
 *  enough for the fixture (sets are compared per program). */
function sameOfficeWide(a: AgeRangeOut[], b: AgeRangeOut[]): boolean {
  const key = (r: { min_age_months: number; under_age_months: number | null }) => `${r.min_age_months}-${r.under_age_months}`
  const as = a.map(key).sort()
  const bs = b.map(key).sort()
  return as.length === bs.length && as.every((v, i) => v === bs[i])
}

const CORE_SPANS = { child: [60, 156], adult: [300, 780] } as const

/** One set's rows joined end to end cover the chip's core span (cover is
 *  tested against one set's rows joined end to end, as the API does). */
function coversCore(rows: AgeRangeOut[], chip: 'child' | 'adult'): boolean {
  const [s, e] = CORE_SPANS[chip]
  const sets = new Map<string, AgeRangeOut[]>()
  for (const r of rows) sets.set(r.program ?? '', [...(sets.get(r.program ?? '') ?? []), r])
  for (const set of sets.values()) {
    const starts = set.some((r) => r.min_age_months <= s && (r.under_age_months === null || r.under_age_months > s))
    const gap = set.some((r) => r.under_age_months !== null && r.under_age_months > s && r.under_age_months < e &&
      !set.some((r2) => r2.min_age_months === r.under_age_months))
    if (starts && !gap) return true
  }
  return false
}

const TIER_ORDER: AgeMatch[] = [
  'match', 'likely', 'partial', 'via_clinician', 'clinician_conflict', 'not_recorded', 'marked_not_pediatric',
]

/** The API's age tiers, in their evaluation order (the fixture holds no
 *  clinicians, so the clinician tiers never fire). Null hides the office. */
function ageTier(o: Office, q: AgeQuery): AgeMatch | null {
  const rows = o.age_ranges ?? []
  const own = rows.filter((r) => overlaps(r, q))
  const officeWide = rows.filter((r) => !r.program)
  // The mark reads only through an untouched office-wide set: once
  // `officeWideStamped` holds this office, an empty `officeWide` (a
  // "Clear all ages", not "never recorded") never brings the mark back.
  const legacy = officeWide.length === 0 && !officeWideStamped.has(o.id) &&
    (o.pedi === 'accepted' || o.pedi === 'declined') ? o.pedi : null
  if (own.length && (!q.chip || coversCore(rows, q.chip))) return 'match'
  // The API's `PEDI_YES_TOP` is 216 -- age 18 is an adult age, so a
  // "sees children" mark is not "likely" for an exact age of 18.
  if (legacy === 'accepted' && q.from < 216 && q.chip !== 'adult') return 'likely'
  if (legacy === 'declined' && q.from >= 216) return 'likely'
  if (q.chip && own.length) return 'partial'
  if (legacy === 'declined' && q.under !== null && q.under <= 216) return 'marked_not_pediatric'
  if (officeWide.length) return null
  return 'not_recorded'
}

/** The search row label (the API's `age_match_text`). */
function ageMatchText(o: Office, tier: AgeMatch | null): string | null {
  if (tier === 'likely') return LEGACY_AGES_TEXT[o.pedi] ?? null
  if (tier === 'partial') return 'Sees part of this age group'
  if (tier === 'marked_not_pediatric') return 'Marked not pediatric · ages not confirmed'
  return null
}

/** Every office with its tier for this query, the hidden and (with Show
 *  unknown off) tiers past 3 left out -- `tier_filter`'s one filter. */
function withAges(rows: Office[], filters: OfficeFilters): Office[] {
  const q = ageQueryOf(filters)
  if (q === null) return rows.map((o) => ({ ...o, age_match: null, age_match_text: null }))
  const showUnknown = filters.show_unknown ?? true
  const out: Office[] = []
  for (const o of rows) {
    const tier = ageTier(o, q)
    if (tier === null) continue
    if (!showUnknown && TIER_ORDER.indexOf(tier) > 3) continue
    out.push({ ...o, age_match: tier, age_match_text: ageMatchText(o, tier) })
  }
  return out
}

const tierRank = (o: Office) => (o.age_match ? TIER_ORDER.indexOf(o.age_match) : 0)

export const FIXTURE_NOTES = [
  { id: 9201, office_id: offices[8]?.id, text: 'Ask for the referral coordinator; the front desk transfers fax questions there.', created_at: '2026-09-28T13:40:00Z', updated_at: null },
  { id: 9202, office_id: offices[20]?.id, text: 'New patients wait about three weeks; mention urgent cases on the cover sheet.', created_at: '2026-09-15T09:05:00Z', updated_at: '2026-10-02T16:20:00Z' },
]

/** The signed-in user's own notes in the fixture: read fresh
 *  from the offices so a renamed office reads its new name. */
function fixtureNotes(): PersonalNoteWithOffice[] {
  return FIXTURE_NOTES.flatMap((n) => {
    const o = offices.find((x) => x.id === n.office_id)
    return o ? [{ ...n, office_id: o.id, provider_name: o.provider_name, specialty: o.specialty, location: o.location, office_is_closed: o.is_closed }] : []
  })
}

/** Advanced settings › Custom fields, in the fixture. */
export const FIXTURE_CUSTOM_COLUMNS: CustomColumn[] = [
  { id: 1, name: 'Parking' },
  { id: 2, name: 'Wheelchair access' },
  // Worst case for containment: a column name as long as a clinic writes one.
  { id: 3, name: 'Interpreter services available for appointments by phone or video' },
]

/** A tag pick's name: `type:name` and `any:name` both read as the name. */
const tagPickName = (pick: string): string => {
  const at = pick.indexOf(':')
  return (at >= 0 ? pick.slice(at + 1) : pick).trim().toLowerCase()
}

// Exported for the compact-results `?fixture=` states (`compactResultsFixture`
// runs its own rows through the same filter/sort as `listOffices` below).
export function applyOfficeFilters(rows: Office[], filters: OfficeFilters): Office[] {
  const {
    name, search_field, name_exact, specialty, insurances, subspecialties, tags, locations,
    spanish, new_patients, include_closed,
  } = filters
  // Matches the API's default for the office query: unset means on.
  const showUnknown = filters.show_unknown ?? true
  const insuranceAllowed: InsuranceStatus[] = showUnknown ? ['accepted', 'unknown'] : ['accepted']

  return withAges(rows, filters).filter((o) => {
    if (!include_closed && o.is_closed) return false
    if (name?.trim() && !matchesName(o, name, search_field, name_exact)) return false
    if (specialty && o.specialty.toLowerCase() !== specialty.toLowerCase()) return false
    // AND across picks, substring per pick -- an office must offer every
    // selected subspecialty, not just one.
    if (subspecialties?.length && !subspecialties.every((s) => o.subspecialty.toLowerCase().includes(s.toLowerCase()))) return false
    // Tag picks (`type:name`, `any:name`), AND like
    // subspecialties: the fixture holds no tag links, so an office carries a
    // tag when one of its subspecialty tokens is that name.
    if (tags?.length) {
      const own = new Set(o.subspecialty.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))
      if (!tags.every((pick) => own.has(tagPickName(pick)))) return false
    }
    // Typed ids by the towns they hold, or legacy text; several values are
    // OR-ed.
    if (locations?.length && !locations.some((v) => fixtureLocationMatch(o, v))) return false
    // OR across selected plans -- accepted, plus unknown while show_unknown is on.
    if (insurances?.length && !insurances.some((plan) => insuranceAllowed.includes(o.insurance[plan] ?? 'unknown'))) return false
    if (spanish && o.spanish !== 'accepted') return false
    // Never declined; unknown rides along only while show_unknown is on.
    if (new_patients && !insuranceAllowed.includes(o.new_patients)) return false
    return true
  })
}

/**
 * The filter-counts stand-in's arithmetic, exported for
 * its parity test: every number is `applyOfficeFilters` over the fixture's
 * offices with one criterion and the page's standing toggles, nothing else
 * (as the API counts them).
 */
export function fixtureFilterCounts(query: FilterCountsQuery = {}, rows: Office[] = offices): FilterCounts {
  const base: OfficeFilters = {
    new_patients: query.new_patients || undefined,
    show_unknown: query.show_unknown ?? true,
    include_closed: query.include_closed || undefined,
  }
  const n = (f: OfficeFilters) => applyOfficeFilters(rows, { ...base, ...f }).length
  const byValue = (values: string[], f: (v: string) => OfficeFilters): FilterCountRow[] =>
    [...new Set(values.map((v) => v.trim()).filter(Boolean))].map((value) => ({ value, count: n(f(value)) }))
  const mappings = [...locationMappings, ...outOfStateMappings, ...sampleCityMappings]
  return {
    insurances: insurancePlans.map((p) => ({ value: p.name, count: n({ insurances: [p.name] }) })),
    towns: byValue(mappings.map((m) => m.town), (town) => ({ locations: [town] })),
    counties: byValue(mappings.map((m) => m.region), (region) => ({ locations: [region] })),
    // GEOGRAPHY: one row per picker option, keyed by its typed id.
    places: fixturePlaceOptions(rows).map((p) => ({ value: p.id, count: n({ locations: [p.id] }) })),
    // Every option the Specialty picker lists (`listSpecialties`: the offices'
    // own, and Allergy), each counted as the one-specialty search.
    specialties: byValue([...rows.map((o) => o.specialty), ...(rows === offices ? ['Allergy', 'Maternal-Fetal Medicine'] : [])], (specialty) => ({ specialty }))
      .map(withSpecialistReferred),
    new_patients: applyOfficeFilters(rows, { new_patients: true, show_unknown: base.show_unknown, include_closed: base.include_closed }).length,
    new_patients_taking: applyOfficeFilters(rows, { new_patients: true, show_unknown: false, include_closed: base.include_closed }).length,
    spanish: n({ spanish: true }),
    include_closed: n({ include_closed: true }) - n({ include_closed: undefined }),
  }
}

/**
 * `/ui-shell?spanish=one` answers a
 * directory where exactly one office says Spanish is spoken -- the first one
 * that the start page's own read counts (open, Taking or not recorded) -- so
 * the empty page can be captured reading "Spanish spoken · 1 office". The
 * data itself changes, not the count: every other "spoken" answer reads as
 * not recorded, so the chip, the Spanish spoken list and every office row
 * say the same thing. Applied once per page load; no other URL changes.
 */
export function applySpanishOne(rows: Office[] = offices, search: string = typeof window === 'undefined' ? '' : window.location.search): number | null {
  if (new URLSearchParams(search).get('spanish') !== 'one') return null
  const keep = applyOfficeFilters(rows, { spanish: true, new_patients: true, show_unknown: true })[0]
  for (const o of rows) if (o.spanish === 'accepted' && o.id !== keep?.id) o.spanish = 'unknown'
  return keep ? keep.id : null
}
applySpanishOne()

// `pedi` is in neither sort list, as it is in neither SORTABLE nor
// GROUP_SORTABLE in the API: a stale sort=pedi falls back to the name.
const OFFICE_SORTABLE: OfficeSortKey[] = ['provider_name', 'specialty', 'subspecialty', 'location', 'region', 'new_patients', 'spanish']

export function compareOffices(a: Office, b: Office, sort: OfficeSortKey | undefined, direction: 'asc' | 'desc' | undefined): number {
  // With an age query the tier leads: ORDER BY age_tier, <chosen sort>, id.
  const tiers = tierRank(a) - tierRank(b)
  if (tiers !== 0) return tiers
  const key = sort && OFFICE_SORTABLE.includes(sort) ? sort : 'provider_name'
  const cmp = String(a[key] ?? '').localeCompare(String(b[key] ?? ''))
  const primary = direction === 'desc' ? -cmp : cmp
  // Office.id tiebreaks, always ascending -- keeps paging total even when the
  // sort column has duplicates, exactly as the real ORDER BY does.
  return primary !== 0 ? primary : a.id - b.id
}

// ─── Grouping (serializers.serialize_office_group) ─────────────────────────

const GROUP_TEXT_FIELDS = ['subspecialty', 'phone', 'fax', 'booking_delay', 'website'] as const
const GROUP_STATUS_FIELDS = ['new_patients', 'pedi', 'spanish'] as const

const distinctSorted = (values: string[]): string[] =>
  [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort()

/** (value, varies) -- the value is "" when the sites disagree. */
function rollupText(values: string[]): [string, boolean] {
  const set = new Set(values)
  return set.size === 1 ? [values[0], false] : ['', true]
}

/** (status, varies) under the strict rule: one shared value, or "varies". */
function rollupStatus(values: string[]): [string, boolean] {
  const set = new Set(values)
  return set.size === 1 ? [values[0], false] : ['varies', true]
}

/** 0 every site accepted, 2 none did, 1 otherwise -- matches _rollup_rank,
 *  computed from the raw per-site values rather than the already-rolled-up
 *  string so a declined/unknown split (no accepted at all) still ranks 2. */
function rollupRank(values: string[]): number {
  const accepted = values.filter((v) => v === 'accepted').length
  if (accepted === values.length) return 0
  if (accepted === 0) return 2
  return 1
}

function groupOffices(filtered: Office[]): OfficeGroup[] {
  const byName = new Map<string, Office[]>()
  for (const o of filtered) {
    const list = byName.get(o.provider_name)
    if (list) list.push(o)
    else byName.set(o.provider_name, [o])
  }

  const groups: OfficeGroup[] = []
  for (const [provider_name, unsorted] of byName) {
    // Matches the real query's ORDER BY Office.location, Office.id for the
    // offices behind one page of groups.
    const sites = [...unsorted].sort((a, b) => a.location.localeCompare(b.location) || a.id - b.id)
    const varies: string[] = []

    const text: Record<(typeof GROUP_TEXT_FIELDS)[number], string> = {
      subspecialty: '', phone: '', fax: '', booking_delay: '', website: '',
    }
    for (const field of GROUP_TEXT_FIELDS) {
      const [value, differs] = rollupText(sites.map((s) => s[field]))
      text[field] = value
      if (differs) varies.push(field)
    }

    const status: Record<(typeof GROUP_STATUS_FIELDS)[number], string> = {
      new_patients: '', pedi: '', spanish: '',
    }
    for (const field of GROUP_STATUS_FIELDS) {
      const [value, differs] = rollupStatus(sites.map((s) => s[field]))
      status[field] = value
      if (differs) varies.push(field)
    }

    const insurance: Record<string, GroupStatus> = {}
    for (const plan of INSURANCE_PLAN_NAMES) {
      const [value, differs] = rollupStatus(sites.map((s) => s.insurance[plan] ?? 'unknown'))
      insurance[plan] = value as GroupStatus
      if (differs) varies.push(`insurance:${plan}`)
    }

    // Ages seen: the sites' shared text, or "Varies by location".
    const agesTexts = new Set(sites.map((s) => s.ages_text ?? 'Ages not recorded'))
    const ages_text = agesTexts.size === 1 ? [...agesTexts][0] : 'Varies by location'
    if (agesTexts.size > 1) varies.push('age_ranges')

    const verified_at = sites.some((s) => s.verified_at === null)
      ? null
      : [...sites].map((s) => s.verified_at as string).sort()[0]

    groups.push({
      kind: 'group',
      provider_name,
      site_count: sites.length,
      specialties: distinctSorted(sites.map((s) => s.specialty)),
      regions: distinctSorted(sites.map((s) => s.region)),
      towns: distinctSorted(sites.map((s) => s.location)),
      subspecialty: text.subspecialty, phone: text.phone, fax: text.fax,
      booking_delay: text.booking_delay, website: text.website,
      new_patients: status.new_patients as GroupStatus,
      pedi: status.pedi as GroupStatus,
      spanish: status.spanish as GroupStatus,
      insurance,
      varies,
      verified_at,
      closed_count: sites.filter((s) => s.is_closed).length,
      sites,
      ages_text,
    })
  }
  return groups
}

// subspecialty is deliberately absent, same as GROUP_SORTABLE server-side: it
// is a set, not a fact about the practice, so sorting by it falls back.
const GROUP_SORTABLE: OfficeSortKey[] = ['provider_name', 'specialty', 'location', 'region', 'new_patients', 'spanish']

function compareGroups(a: OfficeGroup, b: OfficeGroup, sort: OfficeSortKey | undefined, direction: 'asc' | 'desc' | undefined): number {
  // Groups order by the lowest tier among their matching sites first.
  const lowest = (g: OfficeGroup) => Math.min(...g.sites.map(tierRank))
  const tiers = lowest(a) - lowest(b)
  if (tiers !== 0) return tiers
  const key = sort && GROUP_SORTABLE.includes(sort) ? sort : 'provider_name'
  let cmp: number
  if (key === 'new_patients' || key === 'spanish') {
    cmp = rollupRank(a.sites.map((s) => s[key])) - rollupRank(b.sites.map((s) => s[key]))
  } else if (key === 'specialty') cmp = (a.specialties[0] ?? '').localeCompare(b.specialties[0] ?? '')
  else if (key === 'location') cmp = (a.towns[0] ?? '').localeCompare(b.towns[0] ?? '')
  else if (key === 'region') cmp = (a.regions[0] ?? '').localeCompare(b.regions[0] ?? '')
  else cmp = a.provider_name.localeCompare(b.provider_name)
  const primary = direction === 'desc' ? -cmp : cmp
  // provider_name tiebreaks, unique across groups, so paging stays total.
  return primary !== 0 ? primary : a.provider_name.localeCompare(b.provider_name)
}

// ─── History ordering ───────────────────────────────────────────────────────

/** When the decision landed, falling back to submission -- mirrors decidedOn
 *  in lib/history.ts. ISO strings sort correctly as plain strings. */
const decidedOrder = (e: HistoryEvent) => e.decided_at ?? e.submitted_at

function sortEventsNewestFirst(rows: HistoryEvent[]): HistoryEvent[] {
  return [...rows].sort((a, b) => decidedOrder(b).localeCompare(decidedOrder(a)))
}

// ─── The ages worklist ─────────────────────────────────────────────────────

/** Office ids whose whole-office (untagged) age set has been explicitly
 *  edited -- stands in for the server's `touched_fields["age_ranges_office_wide"]`
 *  stamp. Once an office is in here
 *  its Pedi mark is never read again, even after a "Clear all ages" leaves
 *  it with zero office-wide rows -- a plain "no office-wide rows" count, the
 *  fixture's old test, would read the mark right back. */
const officeWideStamped = new Set<number>()

// No `birth_through_18`, as in the API's `age_filter.PRESETS_*`.
const PRESETS_PEDIATRIC = ['children_under_18', 'birth_through_21', 'all_ages', 'adults_18_and_over', 'adults_65_and_over']
const PRESETS_OTHER = ['all_ages', 'adults_18_and_over', 'adults_65_and_over', 'children_under_18', 'birth_through_21']

/** The API's `age_filter.presets_for`. */
function presetsFor(specialty: string): string[] {
  return /pediatric/i.test(specialty) ? [...PRESETS_PEDIATRIC] : [...PRESETS_OTHER]
}

const worklistItem = (o: Office): WorklistItem => ({
  office_id: o.id, provider_name: o.provider_name, location: o.location, specialty: o.specialty, updated_at: o.updated_at ?? '',
})

function simpleSection(rows: Office[], fetch: boolean, limit: number, offset: number) {
  return { total: rows.length, items: fetch ? rows.slice(offset, offset + limit).map(worklistItem) : [] }
}

// ─── Training ──────────────────────────────────────────────────────────────
//
// The fixture side of `GET /training/tours`.
// Every answer is built from the fixture's own people, the same on
// every load, with the API's own words for every refusal. Master only, as
// the API rules it: any other `?role=` answers the API's 403.

/** A stable small number per id: the same person reads the same on every load. */
function idHash(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

const FIXTURE_TOUR_CHAPTERS: [string, string][] = [
  ['start', 'Getting around'], ['search', 'Searching'], ['record', 'Reading a record'], ['groups', 'Groups and practices'],
  ['results', 'Columns and export'], ['saved', 'Saved searches'], ['help', 'Help and tickets'], ['settings', 'Settings'],
  ['maintain', 'Keeping records right'], ['add', 'Adding offices and many at once'], ['review', 'Reviewing updates'],
  ['lists', 'Advanced settings'], ['history', 'Directory history'],
  ['dashboard', 'The dashboard'], ['master-settings', 'Master settings'],
]

const daysAgoIso = (days: number, hour = 14) => {
  const d = new Date(Date.now() - days * 86_400_000)
  d.setUTCHours(hour, 10, 0, 0)
  return d.toISOString()
}

/** The API's 403 for a reader below Master (`require_role(Role.owner)`). */
function requireFixtureMaster(): void {
  if (ticketRole !== 'owner') throw new ApiError(403, `Needs Master. Your account is ${ROLE_LABEL[ticketRole]}.`)
}

/** Each person's tour, as `training.tour_state` derives it from `ui_prefs.tour`:
 *  the signed-in login finished; the rest spread over the five states. */
function fixtureTourOf(u: CurrentUser): Pick<TourPerson, 'state' | 'chapter' | 'at'> {
  if (u.id === fixtureProfile.id) return { state: 'finished', chapter: null, at: daysAgoIso(31) }
  const h = idHash(u.id)
  const bucket = h % 20
  const chapterOf = () => {
    const [id, title] = FIXTURE_TOUR_CHAPTERS[(h >>> 5) % FIXTURE_TOUR_CHAPTERS.length]
    return { id, title }
  }
  if (bucket < 8) return { state: 'finished', chapter: null, at: daysAgoIso(2 + ((h >>> 3) % 60)) }
  if (bucket < 11) return { state: 'in_progress', chapter: chapterOf(), at: null }
  if (bucket < 13) return { state: 'paused', chapter: chapterOf(), at: daysAgoIso(1 + ((h >>> 4) % 12), 15) }
  if (bucket < 15) return { state: 'skipped', chapter: null, at: null }
  return { state: 'not_started', chapter: null, at: null }
}

/** `training_people`: everyone of the clinic. */
const fixtureTrainingPeople = () => fixtureUsers

/** The hand-written offices' units, by office id modulo 8, so the record
 *  read meets worst-case lengths (the longest falls on the worst-case long
 *  office, 815). `null`: no street on file, as `address_line` is null when
 *  blank; such an office has no map point either. */
const STORY_UNITS: readonly (string | null)[] = [
  '', '', 'Building 2, Suite 310B', '', 'Suite 101', '', null,
  'Second Floor, East Wing, Entrance from the Rear Lot, Suite 240',
]

/** A stable street per office for the record read: a generated office's full
 *  line, a hand-written office's street and unit, and null for an office with
 *  none on file. */
export function fixtureStreetOf(officeId: number): string | null {
  // the office step 5 added from a clinic's list: list rows carry no street
  if (officeId === wexmoorPhysicalTherapyCenter.id) return null
  const sample = sampleStreets.get(officeId)
  if (sample) return sample
  const place = samplePlaceOf(officeId)
  const unit = STORY_UNITS[officeId % STORY_UNITS.length]
  if (!place || unit === null) return null
  return unit ? `${place.street}, ${unit}` : place.street
}

/** Where the sample itself puts an office on the map; null for one it does not place (no street on file, or added
 *  in this visit: an invented street cannot be looked up). */
function samplePointOf(officeId: number): OfficePoint | null {
  if (fixtureStreetOf(officeId) === null) return null
  const place = samplePlaceOf(officeId)
  return place ? { id: officeId, lat: place.lat, lon: place.lon } : null
}

/** The places put on the map by hand in this visit, by office, the newest last; null: taken off again. */
const placedByHand = new Map<number, ({ lat: number; lon: number } | null)[]>()

/** An office's map point, as `GET /offices/points` sends it, or null when the
 *  office has none: the API's unplaced offices. */
export function fixturePointOf(officeId: number): OfficePoint | null {
  const hand = placedByHand.get(officeId)?.at(-1)
  return hand ? { id: officeId, ...hand } : hand === null ? null : samplePointOf(officeId)
}

/** A town's name point on the map (sampleData/town-centers.json), by the town as an office's record writes it. */
const townCenterOf = (town: string) => {
  const center = (townCenters.towns as Record<string, { lat: number; lon: number } | undefined>)[town]
  return center && { lat: center.lat, lon: center.lon }
}

/** Where an office stands on the map, as `GET /offices/{id}/place` answers. The sample's own places are fixed; an
 *  office it does not place can be placed by hand, on a map that opens at its town. */
function fixturePlaceOf(id: number): OfficePlace {
  if (!fixtureMapOn()) throw new ApiError(404, 'Not found')
  const point = fixturePointOf(id)
  const byHand = placedByHand.has(id)
  const mayPlace = samplePointOf(id) === null && RANK[ticketRole] >= RANK.steward
  const town = offices.find((o) => o.id === id)?.location ?? ''
  const near = townCenterOf(town) ?? offices.filter((o) => o.location === town && o.id !== id).map((o) => fixturePointOf(o.id)).find((p) => p !== null)
  return {
    office_id: id, status: point ? 'placed' : 'unplaced', source: !point ? '' : byHand ? 'person' : 'directory', reason: '', reason_label: '',
    check_place: false, check_label: '', point: point && { lat: point.lat, lon: point.lon }, suggestion: null,
    start: mayPlace && near ? { lat: near.lat, lon: near.lon, near: 'town' } : null,
    can_place: mayPlace, can_undo: mayPlace && byHand,
  }
}

/** Puts an office at a place, or takes it off the map (null), and says where it stands then. */
function setPlaceByHand(id: number, spot: { lat: number; lon: number } | null): OfficePlace {
  if (!fixturePlaceOf(id).can_place) throw new ApiError(403, 'The sample’s own offices keep their places.')
  placedByHand.set(id, [...(placedByHand.get(id) ?? []), spot])
  return fixturePlaceOf(id)
}

/** The organization's map switch in the sample: on, unless the page address
 *  says `map=0` (then `/me` carries `map_view: false` and the points route
 *  answers 404, as the API does with the switch off). */
export function fixtureMapOn(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get('map') !== '0'
}

/** The points route's own ceiling, as the API's. */
export const FIXTURE_POINTS_CAP = 1000

// ─── Activity log details (Master Settings > Logs) ──────────────────────────
//
// fixtureData.ts's log rows carry empty details for
// every event but the daily check. The Logs tab's Details column is judged on
// its words, so each row gets details that match its event -- an office by
// name, a ticket by number, a level change -- picked from the fixture's own
// offices, tickets and people by the row's id, so a row reads the same on
// every load. Built once, on the first read.

let logsWithDetails: LogRow[] | null = null

const SIGN_IN_DEVICES = ['Chrome on Windows', 'Edge on Windows', 'Safari on iPad', 'Chrome on a Chromebook'] as const
const SIGN_OUT_REASONS = ['Signed out from the menu', 'Timed out after 30 minutes', 'Signed out from the menu'] as const
const OFFICE_FIELDS = [['Phone'], ['Fax', 'Phone'], ['Hours'], ['Insurance'], ['Ages seen'], ['Address', 'Town']] as const
const CLOSE_REASONS = ['Moved to a new address', 'Practice closed', 'Merged with another office'] as const
const CHANGE_KINDS = ['Phone or fax', 'Insurance', 'Ages seen', 'Hours', 'Moved or closed'] as const
const TICKET_KINDS = ['Data problem', 'Question', 'Access'] as const
const LEVEL_STEPS: readonly [Role, Role][] = [['lite', 'staff'], ['staff', 'steward'], ['steward', 'staff'], ['staff', 'lite']]

/** The daily check's finds as the server writes them (the `source` and
 *  `field`, and the rules that matched), never the text. */
const PHI_SWEPT_FINDS = [
  { source: 'offices.notes', field: 'notes' },
  { source: 'personal_notes.text', field: 'text' },
  { source: 'support_tickets.subject', field: 'subject' },
  { source: 'ticket_messages.body', field: 'body' },
] as const
const PHI_SWEPT_RULES = [['ssn'], ['dob'], ['patient-name'], ['dob', 'patient-name'], ['member-id']] as const

function logDetails(row: LogRow): Record<string, unknown> {
  const i = row.id
  if (row.event_type === 'phi.swept') {
    const find = PHI_SWEPT_FINDS[i % PHI_SWEPT_FINDS.length]
    return { source: find.source, field: find.field, rules: [...PHI_SWEPT_RULES[i % PHI_SWEPT_RULES.length]] }
  }
  const office = offices[(i * 7) % offices.length]
  const officeName = office?.provider_name ?? 'Juniperwick Pediatrics'
  const ticket = fixtureTickets[(i * 3) % Math.max(fixtureTickets.length, 1)]
  const ticketNo = ticket?.number != null ? `T-${ticket.number}` : `T-${40 + (i % 12)}`
  const person = fixtureUsers[(i * 11) % fixtureUsers.length]
  const pick = <T,>(list: readonly T[]) => list[i % list.length]
  switch (row.event_type) {
    case 'auth.sign_in': return { device: pick(SIGN_IN_DEVICES) }
    case 'auth.sign_out': return { reason: pick(SIGN_OUT_REASONS) }
    case 'user.mfa_reset': return { subject_id: person?.id ?? fixtureProfile.id }
    case 'office.created': return { office: officeName }
    case 'office.updated':
    case 'office.edited': return { office: officeName, fields: [...pick(OFFICE_FIELDS)] }
    case 'office.verified': return { office: officeName }
    case 'office.closed': return { office: officeName, reason: pick(CLOSE_REASONS) }
    case 'change_request.approved':
    case 'change_request.rejected': return { office: officeName, change: pick(CHANGE_KINDS) }
    case 'ticket.created': return { ticket: ticketNo, category: pick(TICKET_KINDS) }
    case 'ticket.resolved': return { ticket: ticketNo }
    case 'user.created': return { username: person?.username ?? 'jsmith', role: pick(['lite', 'staff', 'steward'] as const) }
    case 'user.role_changed': {
      const [from, to] = pick(LEVEL_STEPS)
      return { username: person?.username ?? 'jsmith', old_role: from, new_role: to }
    }
    default: return {}
  }
}

/** Every log row, newest first. */
function allLogRows(): LogRow[] {
  return [...logRowsWithDetails()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
}

function logRowsWithDetails(): LogRow[] {
  // The daily check is written with no person (the API's daily check sets no user).
  logsWithDetails ??= fixtureLogs.map((row) => row.event_type === 'phi.swept'
    ? { ...row, user_id: null, user_email: null, details: logDetails(row) }
    : { ...row, details: logDetails(row) })
  return logsWithDetails
}

// ─── The fixture surface ────────────────────────────────────────────────────

let nextSavedFilterId = Math.max(0, ...savedFilters.map((f) => f.id)) + 1
let nextChangeRequestId = 1

/**
 * `/ui-shell?release1=0` opens the fixture as a held clinic sees it — `/me`
 * without the `release1` key, so the Release 1 screens stay off. Every other
 * URL answers the Release 1 view. `&tags=1` with `release1=0` answers the held
 * clinic with typed tags — without `release1`, with `tag_types: true`.
 */
export function release1Off(search: string = window.location.search): boolean {
  return new URLSearchParams(search).get('release1') === '0'
}

/** True when the fixture should answer `/me` with `tag_types: true`. */
export function tagsFixtureOn(search: string = window.location.search): boolean {
  const params = new URLSearchParams(search)
  return params.get('release1') === '0' && params.get('tags') === '1'
}

/** The fixture profile for a URL: without `release1` when it is off. */
export function shellProfile(base: CurrentUser, search: string = window.location.search): CurrentUser {
  base = { ...base, map_view: fixtureMapOn(search) }
  if (!release1Off(search)) return base
  const { release1: _dropped, ...held } = base
  void _dropped
  if (tagsFixtureOn(search)) return { ...held, tag_types: true }
  return held
}

// ─── Search tags, vocabulary suggestions, similar offices ───────────────────
// Fictional names, `.example` sites and 262-555-01xx numbers throughout.

/** One tag of every kind the tag picker narrows by, plus an untyped token. */
const SEARCH_TAG_SEEDS: SearchTagOption[] = [
  // The subspecialty Allergy shares its name with the specialty, so typing "allergy" shows the look-alike note
  // (`VOCABULARY_SEEDS`, "Allergy is the specialty ...") that the Tags picker is built to show.
  { value: 'Allergy', count: 2, type: 'subspecialty' },
  { value: 'Allergy Immunotherapy', count: 3, type: 'procedure' },
  { value: 'Allergy Skin Testing', count: 2, type: 'test' },
  { value: 'Cardiac Rehabilitation', count: 2, type: 'service' },
  { value: 'Consultative Cardiology', count: 4, type: 'subspecialty' },
  { value: 'Eating Disorders', count: 2, type: 'condition' },
  { value: 'Echocardiography', count: 5, type: 'test' },
  // An untyped token: picked as `any:<name>`, so no `type` key.
  { value: 'Heart Failure', count: 3 },
  { value: 'Seasonal Allergies', count: 1, type: 'condition' },
  // A tag people type as "PT" (the API's `abbreviation`
  // key) and enough tags to reach the 20-pick cap and see it.
  { value: 'Physical Therapy', count: 4, type: 'service', abbreviation: 'PT' },
  { value: 'Occupational Therapy', count: 2, type: 'service', abbreviation: 'OT' },
  { value: 'Sports Medicine', count: 1, type: 'service' },
  { value: 'Pelvic Health', count: 2, type: 'procedure' },
  { value: 'Pediatric Rehab', count: 3, type: 'test' },
  { value: 'Orthopedic Rehab', count: 4, type: 'condition' },
  { value: 'Lymphedema Therapy', count: 5, type: 'subspecialty' },
  { value: 'Vestibular Therapy', count: 1, type: 'service' },
  { value: 'Hand Therapy', count: 2, type: 'procedure' },
  { value: 'Concussion Care', count: 3, type: 'test' },
  { value: 'Dry Needling', count: 4, type: 'condition' },
  { value: 'Gait Analysis', count: 5, type: 'subspecialty' },
  { value: 'Balance Testing', count: 1, type: 'service' },
  { value: 'Bone Density Testing', count: 2, type: 'procedure' },
  { value: 'Sleep Study', count: 3, type: 'test' },
  { value: 'Stress Testing', count: 4, type: 'condition' },
  { value: 'Holter Monitoring', count: 5, type: 'subspecialty' },
  { value: 'Pulmonary Function Testing', count: 1, type: 'service' },
  { value: 'Nutrition Counseling', count: 2, type: 'procedure' },
  { value: 'Weight Management', count: 3, type: 'test' },
  { value: 'Diabetes Education', count: 4, type: 'condition' },
  { value: 'Smoking Cessation', count: 5, type: 'subspecialty' },
]

interface SuggestSeed {
  key: string
  canonical: string
  kind: 'specialty' | 'subspecialty' | 'procedure' | 'condition' | 'test' | 'service'
  rule: string
  matched: string
  stands_for: VocabularyRef[]
  note: string
  look_alikes: VocabularyLookAlike[]
}

/** The vocabulary demos: OBGYN, GI, the PT/OT joint, Hematology and Oncology,
 *  the Allergy family and Eating Disorders notes, Neurology/Neurotology.
 *  Wire shape verbatim: `stands_for`/`look_alikes` are object lists, `note`
 *  is `""` when the entry carries none. */
const SUGGEST_SEEDS: SuggestSeed[] = [
  // Dev only: real standard tag names the fixture clinic has not used, for the library group.
  { key: 'condition:peripartum-cardiomyopathy', canonical: 'Peripartum Cardiomyopathy', kind: 'condition', rule: 'canonical', matched: 'PPCM', stands_for: [], note: '', look_alikes: [] },
  { key: 'condition:temporomandibular-joint-disorder', canonical: 'Temporomandibular Joint Disorder', kind: 'condition', rule: 'canonical', matched: 'TMJ', stands_for: [], note: '', look_alikes: [] },
  { key: 'service:physical-therapy', canonical: 'Physical Therapy', kind: 'service', rule: 'canonical', matched: 'PT', stands_for: [], note: '', look_alikes: [] },
  { key: 'subspecialty:consultative-cardiology', canonical: 'Consultative Cardiology', kind: 'subspecialty', rule: 'canonical', matched: 'Consultative Cardiology', stands_for: [], note: '', look_alikes: [] },
  { key: 'subspecialty:interventional-cardiology', canonical: 'Interventional Cardiology', kind: 'subspecialty', rule: 'canonical', matched: 'Interventional Cardiology', stands_for: [], note: '', look_alikes: [] },
  { key: 'subspecialty:nuclear-cardiology', canonical: 'Nuclear Cardiology', kind: 'subspecialty', rule: 'canonical', matched: 'Nuclear Cardiology', stands_for: [], note: '', look_alikes: [] },
  { key: 'subspecialty:pediatric-cardiology', canonical: 'Pediatric Cardiology', kind: 'subspecialty', rule: 'canonical', matched: 'Pediatric Cardiology', stands_for: [], note: '', look_alikes: [] },
  { key: 'test:noninvasive-diagnostic-cardiac-testing', canonical: 'Noninvasive Diagnostic Cardiac Testing', kind: 'test', rule: 'canonical', matched: 'Noninvasive Diagnostic Cardiac Testing', stands_for: [], note: '', look_alikes: [] },
  { key: 'condition:cardiac-diseases-of-pregnancy', canonical: 'Cardiac Diseases of Pregnancy', kind: 'condition', rule: 'canonical', matched: 'Cardiac Diseases of Pregnancy', stands_for: [], note: '', look_alikes: [] },
  // Dev only: real standard specialty names the fixture clinic has not used.
  { key: 'specialty:colorectal-surgery', canonical: 'Colorectal Surgery', kind: 'specialty', rule: 'canonical', matched: 'Colorectal Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:general-surgery', canonical: 'General Surgery', kind: 'specialty', rule: 'canonical', matched: 'General Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:neurosurgery', canonical: 'Neurosurgery', kind: 'specialty', rule: 'canonical', matched: 'Neurosurgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:oral-surgery', canonical: 'Oral Surgery', kind: 'specialty', rule: 'canonical', matched: 'Oral Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:plastic-surgery', canonical: 'Plastic Surgery', kind: 'specialty', rule: 'canonical', matched: 'Plastic Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:thoracic-surgery', canonical: 'Thoracic Surgery', kind: 'specialty', rule: 'canonical', matched: 'Thoracic Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:vascular-surgery', canonical: 'Vascular Surgery', kind: 'specialty', rule: 'canonical', matched: 'Vascular Surgery', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:obstetrics-and-gynecology', canonical: 'Obstetrics and Gynecology', kind: 'specialty', rule: 'canonical', matched: 'OBGYN', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:gastroenterology', canonical: 'Gastroenterology', kind: 'specialty', rule: 'canonical', matched: 'GI', stands_for: [], note: '', look_alikes: [] },
  {
    key: 'joint:pt-ot', canonical: 'PT/OT', kind: 'specialty', rule: 'joint', matched: 'PT/OT',
    stands_for: [
      { key: 'specialty:physical-therapy', canonical: 'Physical Therapy' },
      { key: 'specialty:occupational-therapy', canonical: 'Occupational Therapy' },
    ],
    note: '', look_alikes: [],
  },
  { key: 'specialty:hematology', canonical: 'Hematology', kind: 'specialty', rule: 'canonical', matched: 'Hematology', stands_for: [], note: '', look_alikes: [] },
  { key: 'specialty:oncology', canonical: 'Oncology', kind: 'specialty', rule: 'canonical', matched: 'Oncology', stands_for: [], note: '', look_alikes: [] },
  {
    key: 'joint:hematology-and-oncology', canonical: 'Hematology and Oncology', kind: 'specialty', rule: 'joint', matched: 'Hematology and Oncology',
    stands_for: [
      { key: 'specialty:hematology', canonical: 'Hematology' },
      { key: 'specialty:oncology', canonical: 'Oncology' },
    ],
    note: '', look_alikes: [],
  },
  {
    key: 'specialty:neurology', canonical: 'Neurology', kind: 'specialty', rule: 'canonical', matched: 'Neurology', stands_for: [],
    note: 'Neurology is the specialty for the brain and nerves. '
      + 'Neurotology is a subspecialty of ear doctors, for complex hearing and balance problems.',
    look_alikes: [{ key: 'subspecialty:neurotology', canonical: 'Neurotology', kind: 'subspecialty' }],
  },
  { key: 'subspecialty:neurotology', canonical: 'Neurotology', kind: 'subspecialty', rule: 'canonical', matched: 'Neurotology', stands_for: [], note: '', look_alikes: [] },
  {
    key: 'specialty:allergy', canonical: 'Allergy', kind: 'specialty', rule: 'canonical', matched: 'Allergy', stands_for: [],
    note: 'Allergy is the specialty. Allergy shots are the procedure Allergy Immunotherapy. '
      + 'Hay fever is the condition Seasonal Allergies; ENT offices treat it too.',
    look_alikes: [
      { key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure' },
      { key: 'condition:seasonal-allergies', canonical: 'Seasonal Allergies', kind: 'condition' },
      { key: 'specialty:ent', canonical: 'ENT', kind: 'specialty' },
    ],
  },
  { key: 'specialty:ent', canonical: 'ENT', kind: 'specialty', rule: 'canonical', matched: 'ENT', stands_for: [], note: '', look_alikes: [] },
  { key: 'procedure:allergy-immunotherapy', canonical: 'Allergy Immunotherapy', kind: 'procedure', rule: 'canonical', matched: 'Allergy Immunotherapy', stands_for: [], note: '', look_alikes: [] },
  { key: 'test:allergy-skin-testing', canonical: 'Allergy Skin Testing', kind: 'test', rule: 'canonical', matched: 'Allergy Skin Testing', stands_for: [], note: '', look_alikes: [] },
  { key: 'condition:seasonal-allergies', canonical: 'Seasonal Allergies', kind: 'condition', rule: 'canonical', matched: 'Seasonal Allergies', stands_for: [], note: '', look_alikes: [] },
  {
    key: 'condition:eating-disorders', canonical: 'Eating Disorders', kind: 'condition', rule: 'canonical', matched: 'Eating Disorders', stands_for: [],
    note: 'Name the specific eating disorder in the office\u2019s notes, not as another condition.',
    look_alikes: [],
  },
  { key: 'test:echocardiography', canonical: 'Echocardiography', kind: 'test', rule: 'canonical', matched: 'Echocardiography', stands_for: [], note: '', look_alikes: [] },
]

function suggestMatches(kind: VocabularySuggestKind, q: string, limit: number): VocabularyMatch[] {
  const probe = q.trim().toLowerCase()
  if (!probe) return []
  // `kind=tag` reads across kinds, like the server's TOKEN_KINDS merge.
  const pool = kind === 'tag' ? SUGGEST_SEEDS : SUGGEST_SEEDS.filter((s) => s.kind === kind)
  return pool
    .filter((s) =>
      s.key.toLowerCase().includes(probe)
      || s.canonical.toLowerCase().includes(probe)
      || s.matched.toLowerCase().includes(probe)
      || s.stands_for.some((n) => n.canonical.toLowerCase().includes(probe)),
    )
    .map((s) => ({
      ...s,
      // The server's index hit: the key, the canonical name, or the spelling
      // this entry was matched by (OBGYN, GI) — the API's `exact`.
      exact: probe === s.key.toLowerCase() || probe === s.canonical.toLowerCase() || probe === s.matched.toLowerCase(),
    }))
    .sort((a, b) => Number(b.exact) - Number(a.exact))
    .slice(0, Math.max(0, limit))
}

// ─── The Standard list tab (dev only) ───────────────────────────────────────
/** Every name `GET /vocabulary/library` offers, copied from the API's standard vocabulary: the
 *  non-reserved, non-joint, non-search-only entries, as [key, standard name, short form], in the server's
 *  order (kind, then sort order, then name). Real standard names only; nothing here is clinic text. */
const STANDARD_LIBRARY: [string, string, string][] = [
  ['specialty:allergy', 'Allergy', ''],
  ['specialty:ambulatory-surgery-center', 'Ambulatory Surgery Center', 'ASC'],
  ['specialty:anesthesiology', 'Anesthesiology', ''],
  ['specialty:audiology', 'Audiology', ''],
  ['specialty:behavioral-health', 'Behavioral Health', ''],
  ['specialty:birth-center', 'Birth Center', ''],
  ['specialty:cardiac-surgery', 'Cardiac Surgery', ''],
  ['specialty:cardiology', 'Cardiology', ''],
  ['specialty:chiropractic', 'Chiropractic', ''],
  ['specialty:clinical-trials', 'Clinical Trials', ''],
  ['specialty:colorectal-surgery', 'Colorectal Surgery', ''],
  ['specialty:critical-care-medicine', 'Critical Care Medicine', ''],
  ['specialty:dentistry', 'Dentistry', ''],
  ['specialty:dermatology', 'Dermatology', ''],
  ['specialty:durable-medical-equipment', 'Durable Medical Equipment', 'DME'],
  ['specialty:emergency-medicine', 'Emergency Medicine', ''],
  ['specialty:endocrinology', 'Endocrinology', ''],
  ['specialty:endoscopy-center', 'Endoscopy Center', ''],
  ['specialty:family-medicine', 'Family Medicine', ''],
  ['specialty:gastroenterology', 'Gastroenterology', ''],
  ['specialty:general-surgery', 'General Surgery', ''],
  ['specialty:genetics', 'Genetics', ''],
  ['specialty:geriatric-medicine', 'Geriatric Medicine', ''],
  ['specialty:hematology', 'Hematology', ''],
  ['specialty:home-health', 'Home Health', ''],
  ['specialty:hospice-and-palliative-care', 'Hospice and Palliative Care', ''],
  ['specialty:infectious-disease', 'Infectious Disease', ''],
  ['specialty:internal-medicine', 'Internal Medicine', ''],
  ['specialty:laboratory', 'Laboratory', ''],
  ['specialty:lactation', 'Lactation', ''],
  ['specialty:maternal-fetal-medicine', 'Maternal-Fetal Medicine', ''],
  ['specialty:midwifery', 'Midwifery', ''],
  ['specialty:neonatology', 'Neonatology', ''],
  ['specialty:nephrology', 'Nephrology', ''],
  ['specialty:neurology', 'Neurology', ''],
  ['specialty:neurosurgery', 'Neurosurgery', ''],
  ['specialty:nuclear-medicine', 'Nuclear Medicine', ''],
  ['specialty:nutrition', 'Nutrition', ''],
  ['specialty:obstetrics-and-gynecology', 'Obstetrics and Gynecology', 'OB/GYN'],
  ['specialty:occupational-medicine', 'Occupational Medicine', ''],
  ['specialty:occupational-therapy', 'Occupational Therapy', 'OT'],
  ['specialty:oncology', 'Oncology', ''],
  ['specialty:ophthalmology', 'Ophthalmology', ''],
  ['specialty:optical', 'Optical', ''],
  ['specialty:optometry', 'Optometry', ''],
  ['specialty:oral-surgery', 'Oral Surgery', ''],
  ['specialty:orthopedics', 'Orthopedics', ''],
  ['specialty:otolaryngology-ent', 'Otolaryngology (ENT)', ''],
  ['specialty:pain-management', 'Pain Management', ''],
  ['specialty:pediatrics', 'Pediatrics', ''],
  ['specialty:pharmacy', 'Pharmacy', ''],
  ['specialty:physical-medicine-and-rehabilitation', 'Physical Medicine and Rehabilitation', ''],
  ['specialty:physical-therapy', 'Physical Therapy', 'PT'],
  ['specialty:plastic-surgery', 'Plastic Surgery', ''],
  ['specialty:podiatry', 'Podiatry', ''],
  ['specialty:primary-care', 'Primary Care', ''],
  ['specialty:prosthetics-and-orthotics', 'Prosthetics and Orthotics', 'O&P'],
  ['specialty:pulmonology', 'Pulmonology', ''],
  ['specialty:radiation-oncology', 'Radiation Oncology', ''],
  ['specialty:radiology', 'Radiology', ''],
  ['specialty:reproductive-endocrinology-and-infertility', 'Reproductive Endocrinology and Infertility', ''],
  ['specialty:rheumatology', 'Rheumatology', ''],
  ['specialty:skilled-nursing-facility', 'Skilled Nursing Facility', 'SNF'],
  ['specialty:sleep-medicine', 'Sleep Medicine', ''],
  ['specialty:speech-therapy', 'Speech Therapy', 'ST'],
  ['specialty:sports-medicine', 'Sports Medicine', ''],
  ['specialty:thoracic-surgery', 'Thoracic Surgery', ''],
  ['specialty:urgent-care', 'Urgent Care', ''],
  ['specialty:urogynecology', 'Urogynecology', ''],
  ['specialty:urology', 'Urology', ''],
  ['specialty:vascular-surgery', 'Vascular Surgery', ''],
  ['specialty:wound-care', 'Wound Care', ''],
  ['subspecialty:addiction-and-recovery', 'Addiction and Recovery', ''],
  ['subspecialty:adult-congenital-heart-disease', 'Adult Congenital Heart Disease', ''],
  ['subspecialty:advanced-heart-failure', 'Advanced Heart Failure', ''],
  ['subspecialty:behavioral-medicine', 'Behavioral Medicine', ''],
  ['subspecialty:breast-surgery', 'Breast Surgery', ''],
  ['subspecialty:cerebrovascular-disease', 'Cerebrovascular Disease', ''],
  ['subspecialty:child-family-psychiatry', 'Child & Family Psychiatry', ''],
  ['subspecialty:child-family-psychology', 'Child & Family Psychology', ''],
  ['subspecialty:consultative-cardiology', 'Consultative Cardiology', ''],
  ['subspecialty:cornea', 'Cornea', ''],
  ['subspecialty:dental-sleep-medicine', 'Dental Sleep Medicine', ''],
  ['subspecialty:diabetes', 'Diabetes', ''],
  ['subspecialty:electrophysiology', 'Electrophysiology', ''],
  ['subspecialty:endocrine-surgery', 'Endocrine Surgery', ''],
  ['subspecialty:endodontics', 'Endodontics', ''],
  ['subspecialty:epilepsy', 'Epilepsy', ''],
  ['subspecialty:facial-plastic-surgery', 'Facial Plastic Surgery', ''],
  ['subspecialty:foot-ankle-surgery', 'Foot/Ankle Surgery', ''],
  ['subspecialty:forensic-psychiatry', 'Forensic Psychiatry', ''],
  ['subspecialty:gastrointestinal-cancer', 'Gastrointestinal Cancer', ''],
  ['subspecialty:geriatric-psychiatry', 'Geriatric Psychiatry', ''],
  ['subspecialty:glaucoma', 'Glaucoma', ''],
  ['subspecialty:gyn-surgery', 'GYN Surgery', ''],
  ['subspecialty:gynecology', 'Gynecology', 'GYN'],
  ['subspecialty:gynecology-oncology', 'Gynecology Oncology', ''],
  ['subspecialty:hand-surgery', 'Hand Surgery', ''],
  ['subspecialty:head-and-neck-cancer', 'Head and Neck Cancer', ''],
  ['subspecialty:headache-medicine', 'Headache Medicine', ''],
  ['subspecialty:hepatobiliary-and-pancreatic-surgery', 'Hepatobiliary and Pancreatic Surgery', ''],
  ['subspecialty:hepatology', 'Hepatology', ''],
  ['subspecialty:hip-surgery', 'Hip Surgery', ''],
  ['subspecialty:hyperbaric-medicine', 'Hyperbaric Medicine', ''],
  ['subspecialty:interventional-cardiology', 'Interventional Cardiology', ''],
  ['subspecialty:interventional-neuroradiology', 'Interventional Neuroradiology', ''],
  ['subspecialty:interventional-pain-medicine', 'Interventional Pain Medicine', ''],
  ['subspecialty:interventional-radiology', 'Interventional Radiology', ''],
  ['subspecialty:joint-replacement', 'Joint Replacement', ''],
  ['subspecialty:knee-surgery', 'Knee Surgery', ''],
  ['subspecialty:movement-disorders', 'Movement Disorders', ''],
  ['subspecialty:neuro-oncology', 'Neuro Oncology', ''],
  ['subspecialty:neuro-ophthalmology', 'Neuro Ophthalmology', ''],
  ['subspecialty:neuro-critical-care', 'Neuro-Critical Care', ''],
  ['subspecialty:neurophysiology', 'Neurophysiology', ''],
  ['subspecialty:neuropsychiatry', 'Neuropsychiatry', ''],
  ['subspecialty:neuropsychology', 'Neuropsychology', ''],
  ['subspecialty:neuroradiology', 'Neuroradiology', ''],
  ['subspecialty:neurotology', 'Neurotology', ''],
  ['subspecialty:nuclear-cardiology', 'Nuclear Cardiology', ''],
  ['subspecialty:obstetric-and-consultative-medicine', 'Obstetric and Consultative Medicine', ''],
  ['subspecialty:obstetrics', 'Obstetrics', ''],
  ['subspecialty:ocular-facial-plastic-surgery', 'Ocular Facial Plastic Surgery', ''],
  ['subspecialty:ophthalmic-plastic-and-reconstructive-surgery', 'Ophthalmic Plastic and Reconstructive Surgery', ''],
  ['subspecialty:ophthalmic-plastic-surgery', 'Ophthalmic Plastic Surgery', ''],
  ['subspecialty:orthodontics', 'Orthodontics', ''],
  ['subspecialty:ovarian-cancer', 'Ovarian Cancer', ''],
  ['subspecialty:pediatric-adolescent-medicine', 'Pediatric Adolescent Medicine', ''],
  ['subspecialty:pediatric-allergy', 'Pediatric Allergy', ''],
  ['subspecialty:pediatric-cardiology', 'Pediatric Cardiology', ''],
  ['subspecialty:pediatric-critical-care', 'Pediatric Critical Care', ''],
  ['subspecialty:pediatric-dentistry', 'Pediatric Dentistry', ''],
  ['subspecialty:pediatric-dermatology', 'Pediatric Dermatology', ''],
  ['subspecialty:pediatric-developmental-behavioral-medicine', 'Pediatric Developmental Behavioral Medicine', ''],
  ['subspecialty:pediatric-endocrinology', 'Pediatric Endocrinology', ''],
  ['subspecialty:pediatric-gastroenterology', 'Pediatric Gastroenterology', ''],
  ['subspecialty:pediatric-genetics', 'Pediatric Genetics', ''],
  ['subspecialty:pediatric-gynecology', 'Pediatric Gynecology', ''],
  ['subspecialty:pediatric-infectious-diseases', 'Pediatric Infectious Diseases', ''],
  ['subspecialty:pediatric-nephrology', 'Pediatric Nephrology', ''],
  ['subspecialty:pediatric-neurology', 'Pediatric Neurology', ''],
  ['subspecialty:pediatric-neuropsychology', 'Pediatric Neuropsychology', ''],
  ['subspecialty:pediatric-neurosurgery', 'Pediatric Neurosurgery', ''],
  ['subspecialty:pediatric-oncology-hematology', 'Pediatric Oncology Hematology', ''],
  ['subspecialty:pediatric-ophthalmology', 'Pediatric Ophthalmology', ''],
  ['subspecialty:pediatric-orthopedics', 'Pediatric Orthopedics', ''],
  ['subspecialty:pediatric-otolaryngology', 'Pediatric Otolaryngology', 'ENT'],
  ['subspecialty:pediatric-psychiatry', 'Pediatric Psychiatry', ''],
  ['subspecialty:pediatric-psychology', 'Pediatric Psychology', ''],
  ['subspecialty:pediatric-pulmonary', 'Pediatric Pulmonary', ''],
  ['subspecialty:pediatric-radiology', 'Pediatric Radiology', ''],
  ['subspecialty:pediatric-rheumatology', 'Pediatric Rheumatology', ''],
  ['subspecialty:pediatric-surgery', 'Pediatric Surgery', ''],
  ['subspecialty:pediatric-urology', 'Pediatric Urology', ''],
  ['subspecialty:periodontics', 'Periodontics', ''],
  ['subspecialty:preventive-medicine', 'Preventive Medicine', ''],
  ['subspecialty:primary-care-sports-medicine', 'Primary Care Sports Medicine', ''],
  ['subspecialty:prosthodontics', 'Prosthodontics', ''],
  ['subspecialty:psychiatry', 'Psychiatry', ''],
  ['subspecialty:psychology', 'Psychology', ''],
  ['subspecialty:psychosomatic-disorder', 'Psychosomatic Disorder', ''],
  ['subspecialty:pulmonology', 'Pulmonology', ''],
  ['subspecialty:retina', 'Retina', ''],
  ['subspecialty:shoulder-surgery', 'Shoulder Surgery', ''],
  ['subspecialty:skin-cancer', 'Skin Cancer', ''],
  ['subspecialty:skull-base-surgery', 'Skull Base Surgery', ''],
  ['subspecialty:sleep-disorders', 'Sleep Disorders', ''],
  ['subspecialty:sleep-medicine', 'Sleep Medicine', ''],
  ['subspecialty:spine-surgery', 'Spine Surgery', ''],
  ['subspecialty:sports-medicine', 'Sports Medicine', ''],
  ['subspecialty:surgical-critical-care', 'Surgical Critical Care', ''],
  ['subspecialty:surgical-oncology', 'Surgical Oncology', ''],
  ['subspecialty:thoracic-medicine', 'Thoracic Medicine', ''],
  ['subspecialty:thyroid-cancer', 'Thyroid Cancer', ''],
  ['subspecialty:transplant', 'Transplant', ''],
  ['subspecialty:vascular-interventional-radiology', 'Vascular Interventional Radiology', ''],
  ['subspecialty:vascular-medicine', 'Vascular Medicine', ''],
  ['subspecialty:vascular-neurology', 'Vascular Neurology', ''],
  ['service:adult-counseling-and-therapy', 'Adult Counseling and Therapy', ''],
  ['service:adult-medication-management', 'Adult Medication Management', ''],
  ['service:aerodigestive-program', 'Aerodigestive Program', ''],
  ['service:allergy', 'Allergy', ''],
  ['service:anti-aging-therapy', 'Anti-Aging Therapy', ''],
  ['service:applied-behavior-analysis', 'Applied Behavior Analysis', 'ABA'],
  ['service:aquatic-therapy', 'Aquatic Therapy', ''],
  ['service:audiology', 'Audiology', ''],
  ['service:cardiac-rehabilitation', 'Cardiac Rehabilitation', ''],
  ['service:chiropractic-care', 'Chiropractic Care', ''],
  ['service:cleft-and-craniofacial-team', 'Cleft and Craniofacial Team', ''],
  ['service:cranial-remolding-helmets', 'Cranial Remolding Helmets', ''],
  ['service:detox', 'Detox', ''],
  ['service:diabetes-prevention-program', 'Diabetes Prevention Program', ''],
  ['service:dialysis', 'Dialysis', ''],
  ['service:early-head-start', 'Early Head Start', ''],
  ['service:early-intervention', 'Early Intervention', 'EI'],
  ['service:family-counseling', 'Family Counseling', ''],
  ['service:feeding-therapy', 'Feeding Therapy', ''],
  ['service:financial-wellness-coaching', 'Financial Wellness Coaching', ''],
  ['service:general-dentistry', 'General Dentistry', ''],
  ['service:group-therapy', 'Group Therapy', ''],
  ['service:head-start', 'Head Start', ''],
  ['service:hearing-aids', 'Hearing Aids', ''],
  ['service:home-based-behavioral-health', 'Home-Based Behavioral Health', ''],
  ['service:in-home-services', 'In-Home Services', ''],
  ['service:infusion-therapy', 'Infusion Therapy', ''],
  ['service:intensive-outpatient-program', 'Intensive Outpatient Program', 'IOP'],
  ['service:lipid-clinic', 'Lipid Clinic', ''],
  ['service:marriage-and-couples-counseling', 'Marriage and Couples Counseling', ''],
  ['service:massage-therapy', 'Massage Therapy', ''],
  ['service:medical-weight-loss', 'Medical Weight Loss', ''],
  ['service:nutritional-counseling', 'Nutritional Counseling', ''],
  ['service:occupational-therapy', 'Occupational Therapy', 'OT'],
  ['service:oral-surgery', 'Oral Surgery', ''],
  ['service:orthotics', 'Orthotics', ''],
  ['service:pain-medication-management', 'Pain Medication Management', ''],
  ['service:partial-hospitalization', 'Partial Hospitalization', 'PHP'],
  ['service:pediatric-counseling-and-therapy', 'Pediatric Counseling and Therapy', ''],
  ['service:pediatric-medication-management', 'Pediatric Medication Management', ''],
  ['service:pelvic-floor-therapy', 'Pelvic Floor Therapy', ''],
  ['service:physical-therapy', 'Physical Therapy', 'PT'],
  ['service:podiatry', 'Podiatry', ''],
  ['service:pre-kindergarten', 'Pre-Kindergarten', 'Pre-K'],
  ['service:pulmonary-rehabilitation', 'Pulmonary Rehabilitation', ''],
  ['service:sedation-dentistry', 'Sedation Dentistry', ''],
  ['service:size-inclusive-nutrition', 'Size-Inclusive Nutrition', ''],
  ['service:special-needs-dentistry', 'Special Needs Dentistry', ''],
  ['service:speech-therapy', 'Speech Therapy', 'ST'],
  ['service:traditional-chinese-herbal-medicine', 'Traditional Chinese Herbal Medicine', 'TCM'],
  ['service:vestibular-rehabilitation', 'Vestibular Rehabilitation', ''],
  ['service:wheelchair-evaluation', 'Wheelchair Evaluation', ''],
  ['service:women-s-cardiac-center', 'Women\'s Cardiac Center', ''],
  ['service:wound-care', 'Wound Care', ''],
  ['condition:alzheimer-s-disease-and-memory-disorders', 'Alzheimer\'s Disease and Memory Disorders', ''],
  ['condition:asthma', 'Asthma', ''],
  ['condition:cardiac-diseases-of-pregnancy', 'Cardiac Diseases of Pregnancy', ''],
  ['condition:concussion', 'Concussion', ''],
  ['condition:congestive-heart-failure', 'Congestive Heart Failure', 'CHF'],
  ['condition:eating-disorders', 'Eating Disorders', ''],
  ['condition:ehlers-danlos-syndrome', 'Ehlers-Danlos Syndrome', 'EDS'],
  ['condition:erectile-dysfunction', 'Erectile Dysfunction', 'ED'],
  ['condition:fibromyalgia', 'Fibromyalgia', ''],
  ['condition:ganglion-cyst', 'Ganglion Cyst', ''],
  ['condition:hearing-loss', 'Hearing Loss', ''],
  ['condition:low-testosterone', 'Low Testosterone', ''],
  ['condition:lymphedema', 'Lymphedema', ''],
  ['condition:male-infertility', 'Male Infertility', ''],
  ['condition:mast-cell-activation-syndrome', 'Mast Cell Activation Syndrome', 'MCAS'],
  ['condition:migraine', 'Migraine', ''],
  ['condition:peripartum-cardiomyopathy', 'Peripartum Cardiomyopathy', 'PPCM'],
  ['condition:postural-orthostatic-tachycardia-syndrome', 'Postural Orthostatic Tachycardia Syndrome', 'POTS'],
  ['condition:premature-ejaculation', 'Premature Ejaculation', ''],
  ['condition:seasonal-allergies', 'Seasonal Allergies', ''],
  ['condition:sleep-apnea', 'Sleep Apnea', ''],
  ['condition:temporomandibular-joint-disorder', 'Temporomandibular Joint Disorder', 'TMJ'],
  ['condition:valvular-heart-disease', 'Valvular Heart Disease', ''],
  ['procedure:acupuncture', 'Acupuncture', ''],
  ['procedure:allergy-immunotherapy', 'Allergy Immunotherapy', ''],
  ['procedure:balloon-sinuplasty', 'Balloon Sinuplasty', ''],
  ['procedure:bariatric-surgery', 'Bariatric Surgery', ''],
  ['procedure:botulinum-toxin-injections', 'Botulinum Toxin Injections', 'Botox'],
  ['procedure:cataract-surgery', 'Cataract Surgery', ''],
  ['procedure:cochlear-implant', 'Cochlear Implant', ''],
  ['procedure:colonoscopy', 'Colonoscopy', ''],
  ['procedure:colostomy-reversal', 'Colostomy Reversal', ''],
  ['procedure:craniosacral-therapy', 'Craniosacral Therapy', ''],
  ['procedure:cupping-therapy', 'Cupping Therapy', ''],
  ['procedure:diagnostic-catheterization', 'Diagnostic Catheterization', ''],
  ['procedure:dry-needling', 'Dry Needling', ''],
  ['procedure:electroconvulsive-therapy', 'Electroconvulsive Therapy', 'ECT'],
  ['procedure:facial-reconstructive-surgery', 'Facial Reconstructive Surgery', ''],
  ['procedure:hypoglossal-nerve-stimulation', 'Hypoglossal Nerve Stimulation', 'Inspire'],
  ['procedure:joint-injections', 'Joint Injections', ''],
  ['procedure:mohs-surgery', 'Mohs Surgery', ''],
  ['procedure:nasal-airway-remodeling', 'Nasal Airway Remodeling', 'VivAer'],
  ['procedure:osteopathic-manipulative-medicine', 'Osteopathic Manipulative Medicine', 'OMM'],
  ['procedure:testosterone-pellet-therapy', 'Testosterone Pellet Therapy', 'Testopel'],
  ['procedure:transcranial-magnetic-stimulation', 'Transcranial Magnetic Stimulation', 'TMS'],
  ['procedure:upper-endoscopy', 'Upper Endoscopy', ''],
  ['procedure:vasectomy', 'Vasectomy', ''],
  ['procedure:wisdom-teeth-removal', 'Wisdom Teeth Removal', ''],
  ['test:adhd-evaluation', 'ADHD Evaluation', ''],
  ['test:allergy-skin-testing', 'Allergy Skin Testing', ''],
  ['test:auditory-brainstem-response-testing', 'Auditory Brainstem Response Testing', 'ABR'],
  ['test:autism-evaluation', 'Autism Evaluation', ''],
  ['test:bone-density-scan', 'Bone Density Scan', ''],
  ['test:ct-scan', 'CT Scan', ''],
  ['test:echocardiography', 'Echocardiography', 'Echo'],
  ['test:ekg', 'EKG', ''],
  ['test:electromyography', 'Electromyography', 'EMG'],
  ['test:food-allergy-testing', 'Food Allergy Testing', ''],
  ['test:holter-monitoring', 'Holter Monitoring', ''],
  ['test:learning-disability-evaluation', 'Learning Disability Evaluation', ''],
  ['test:mammography', 'Mammography', ''],
  ['test:mri', 'MRI', ''],
  ['test:neuropsychological-testing', 'Neuropsychological Testing', ''],
  ['test:noninvasive-diagnostic-cardiac-testing', 'Noninvasive Diagnostic Cardiac Testing', ''],
  ['test:otoacoustic-emissions-testing', 'Otoacoustic Emissions Testing', 'OAE'],
  ['test:pet-scan', 'PET Scan', ''],
  ['test:pulmonary-function-testing', 'Pulmonary Function Testing', 'PFT'],
  ['test:sleep-study', 'Sleep Study', 'PSG'],
  ['test:stress-test', 'Stress Test', ''],
  ['test:tilt-table-test', 'Tilt Table Test', ''],
  ['test:ultrasound', 'Ultrasound', ''],
  ['test:x-ray', 'X-Ray', ''],
]

/** Each standard name's other spellings (`also`), copied from the same vocabulary: the entry's `replaces` and the names its short form stands for, standard data only, deduped,
 *  never the name itself. A name absent here has none. */
const STANDARD_ALSO: Record<string, string[]> = {
  'specialty:allergy': ['Allergist', 'Immunology'],
  'specialty:ambulatory-surgery-center': ['ASC', 'Ambulatory Surgical Center', 'Day Surgery', 'Outpatient Surgery Center', 'Surgery Center', 'Surgical Center'],
  'specialty:anesthesiology': ['Anesthesia', 'Anesthesiologist'],
  'specialty:audiology': ['Audiologist'],
  'specialty:behavioral-health': ['BH', 'Community Mental Health Center', 'Counseling', 'Counseling / Behavioral Health', 'Counseling/Behavioral Health', 'Counselor', 'LCSW', 'Licensed Clinical Social Worker', 'Licensed Professional Counselor', 'Marriage and Family Therapist', 'Mental Health', 'Mental Health Counseling', 'Psych', 'Therapy and Counseling'],
  'specialty:birth-center': ['Birthing Center', 'Labor and Delivery'],
  'specialty:cardiac-surgery': ['Cardiac Surgeon', 'Cardiovascular Surgery', 'Heart Surgery'],
  'specialty:cardiology': ['Cardiac', 'Cardio', 'Cardiologist', 'Cardiovascular Disease', 'Cardiovascular Medicine', 'Heart Doctor'],
  'specialty:chiropractic': ['Chiro', 'Chiropractor'],
  'specialty:clinical-trials': ['Clinical Research', 'Clinical Trial', 'Research', 'Research Studies'],
  'specialty:colorectal-surgery': ['Proctology'],
  'specialty:dentistry': ['Special Care Dentistry'],
  'specialty:dermatology': ['Derm', 'Dermatologist', 'Skin Doctor'],
  'specialty:durable-medical-equipment': ['DME', 'Home Medical Equipment', 'Home Oxygen', 'Medical Equipment', 'Medical Supplies', 'Medical Supply Company', 'Oxygen Supplier'],
  'specialty:emergency-medicine': ['ER', 'Emergency', 'Emergency Department', 'Emergency Room'],
  'specialty:endocrinology': ['Endo', 'Endocrinologist'],
  'specialty:endoscopy-center': ['Endoscopy', 'Endoscopy Suite', 'Endoscopy Unit', 'GI Lab'],
  'specialty:family-medicine': ['Family Doctor', 'Family Physician', 'Family Practice'],
  'specialty:gastroenterology': ['GI', 'Gastro', 'Gastroenterologist'],
  'specialty:general-surgery': ['Gen Surg', 'General Surgeon', 'Surgery - General'],
  'specialty:genetics': ['Genetic Counseling', 'Medical Genetics', 'Medical Genetics and Genomics'],
  'specialty:geriatric-medicine': ['Aging and Geriatrics', 'Geriatrician', 'Geriatrics'],
  'specialty:hematology': ['Hem', 'Hematologist'],
  'specialty:home-health': ['Home Health Care', 'Home Healthcare', 'Skilled Home Health'],
  'specialty:hospice-and-palliative-care': ['Hospice', 'Hospice / Palliative', 'Hospice /Palliative', 'Hospice/ Palliative', 'Hospice/Palliative'],
  'specialty:infectious-disease': ['ID', 'Infectious Diseases'],
  'specialty:internal-medicine': ['Adult Medicine', 'Ambulatory Medicine', 'Dept. of Medicine', 'Internist'],
  'specialty:laboratory': ['Blood Draw', 'Clinical Laboratory', 'Lab', 'Lab Services', 'Lab Work', 'Labs', 'Patient Service Center'],
  'specialty:lactation': ['Lactation Consultant'],
  'specialty:maternal-fetal-medicine': ['MFM', 'Maternal - Fetal Medicine', 'Maternal Fetal Medicine', 'Perinatology'],
  'specialty:midwifery': ['CNM', 'Certified Nurse Midwife', 'Midwife'],
  'specialty:nephrology': ['Kidney Doctor', 'Neph', 'Nephro', 'Nephrologist'],
  'specialty:neurology': ['Neuro', 'Neurologist'],
  'specialty:neurosurgery': ['Neurosurg', 'Neurosurgeon'],
  'specialty:nuclear-medicine': ['Nuclear Imaging'],
  'specialty:nutrition': ['Dietician', 'Dietitian', 'Nutritionist', 'Registered Dietitian'],
  'specialty:obstetrics-and-gynecology': ['Gynecology & Obstetrics', 'OB / GYN', 'OB /GYN', 'OB GYN', 'OB-GYN', 'OB/ GYN', 'OB/GYN', 'OBGYN', 'Obstetrician', 'Obstetrics & Gynecology'],
  'specialty:occupational-medicine': ['Employee Health', 'Occupational Health', 'Occupational Medicine Clinic', 'Work Injury Clinic'],
  'specialty:occupational-therapy': ['OT', 'OT / Occupational Therapy', 'OT /Occupational Therapy', 'OT/ Occupational Therapy', 'OT/Occupational Therapy', 'Occupational Therapist'],
  'specialty:oncology': ['Medical Oncology', 'Onc', 'Oncologist'],
  'specialty:ophthalmology': ['Ophthalmologist', 'Ophtho', 'Optho'],
  'specialty:optical': ['Eyeglasses', 'Eyewear', 'Glasses', 'Optical Shop', 'Optician', 'Opticians'],
  'specialty:optometry': ['Optometrist'],
  'specialty:oral-surgery': ['Maxillofacial Surgery', 'OMFS'],
  'specialty:orthopedics': ['Ortho', 'Orthopaedics', 'Orthopedic Surgeon', 'Orthopedist'],
  'specialty:otolaryngology-ent': ['ENT', 'ENT Doctor', 'Ear Nose and Throat', 'Ear, Nose & Throat (ENT)', 'Ear, Nose & Throat (ENT) / Otolaryngology', 'Ear, Nose & Throat (ENT) /Otolaryngology', 'Ear, Nose & Throat (ENT)/ Otolaryngology', 'Ear, Nose & Throat (ENT)/Otolaryngology', 'Otolaryngology'],
  'specialty:pain-management': ['Pain', 'Pain Clinic', 'Pain Medicine', 'Pain Mgmt', 'Pain Mgt'],
  'specialty:pediatrics': ['Pediatric Medicine', 'Pediatric Primary Care', 'Pediatrician', 'Peds'],
  'specialty:pharmacy': ['Drug Store', 'Drugstore', 'Pharmacist', 'Retail Pharmacy', 'Specialty Pharmacy'],
  'specialty:physical-medicine-and-rehabilitation': ['PM&R', 'PMR', 'Physiatrist', 'Physiatry'],
  'specialty:physical-therapy': ['PT', 'Physical Therapist', 'Physiotherapy'],
  'specialty:plastic-surgery': ['Plastic Surgeon', 'Plastic and Reconstructive Surgery', 'Plastics'],
  'specialty:podiatry': ['Foot Doctor', 'Podiatrist'],
  'specialty:primary-care': ['Adult Primary Care', 'General Practice', 'General Practitioner', 'PCP', 'Primary Care Physician', 'Primary Care Provider'],
  'specialty:prosthetics-and-orthotics': ['O&P', 'Ocularist', 'Orthotist', 'Pedorthics', 'Prosthetics', 'Prosthetist'],
  'specialty:pulmonology': ['Lung Doctor', 'Pulm', 'Pulmonary', 'Pulmonary Disease', 'Pulmonologist'],
  'specialty:radiation-oncology': ['Rad Onc', 'Radiation Therapy'],
  'specialty:radiology': ['Diagnostic Imaging', 'General Imaging', 'Imaging', 'Imaging Center', 'Imaging Services', 'Radiologist', 'Radiology / Imaging', 'Radiology/Imaging'],
  'specialty:reproductive-endocrinology-and-infertility': ['Fertility', 'Infertility', 'Infertility and Reproductive Endocrinology', 'REI'],
  'specialty:rheumatology': ['Rheum', 'Rheumatologist'],
  'specialty:skilled-nursing-facility': ['Nursing Facility', 'Nursing Home', 'SNF', 'Skilled Nursing'],
  'specialty:sleep-medicine': ['Sleep', 'Sleep Doctor'],
  'specialty:speech-therapy': ['SLP', 'Speech', 'Speech Language Pathologist', 'Speech Language Pathology', 'Speech Therapist', 'Speech-Language Pathology'],
  'specialty:sports-medicine': ['Sports Med'],
  'specialty:thoracic-surgery': ['Thoracic Surgeon'],
  'specialty:urgent-care': ['Express Care', 'Immediate Care', 'Urgent Care Center', 'Walk-In', 'Walk-In Care', 'Walk-In Clinic'],
  'specialty:urogynecology': ['Female Pelvic Medicine', 'Urogyn'],
  'specialty:urology': ['Uro', 'Urologist'],
  'specialty:vascular-surgery': ['Vascular Surgeon'],
  'specialty:wound-care': ['Wound Clinic'],
  'subspecialty:addiction-and-recovery': ['Addiction Medicine', 'Opioid Treatment Program', 'Substance Use Treatment'],
  'subspecialty:adult-congenital-heart-disease': ['ACHD'],
  'subspecialty:advanced-heart-failure': ['Advanced Heart Failure and Transplant Cardiology', 'Heart Failure Cardiology'],
  'subspecialty:dental-sleep-medicine': ['Dental Sleep Med'],
  'subspecialty:endodontics': ['Endodontist', 'Root Canal'],
  'subspecialty:geriatric-psychiatry': ['Geri Psych'],
  'subspecialty:gynecology': ['GYN'],
  'subspecialty:head-and-neck-cancer': ['Head & Neck Cancer', 'Head & Neck Oncology', 'Head and Neck Oncology'],
  'subspecialty:headache-medicine': ['Headache Clinic'],
  'subspecialty:hepatology': ['Hepatologist', 'Liver Disease'],
  'subspecialty:hyperbaric-medicine': ['Undersea and Hyperbaric Medicine'],
  'subspecialty:interventional-pain-medicine': ['Interventional Pain'],
  'subspecialty:obstetrics': ['Family Medicine - Obstetrics'],
  'subspecialty:orthodontics': ['Braces', 'Orthodontist'],
  'subspecialty:pediatric-cardiology': ['Peds Cardio', 'Peds Cardiology', 'Peds Cards'],
  'subspecialty:pediatric-dentistry': ['Pediatric Dentist', 'Pedodontics', 'Peds Dental'],
  'subspecialty:pediatric-endocrinology': ['Peds Endo', 'Peds Endocrinology'],
  'subspecialty:pediatric-gastroenterology': ['Pediatric GI', 'Peds GI', 'Peds Gastro'],
  'subspecialty:pediatric-neurology': ['Peds Neuro', 'Peds Neurology'],
  'subspecialty:pediatric-ophthalmology': ['Peds Ophthalmology', 'Peds Ophtho'],
  'subspecialty:pediatric-orthopedics': ['Pediatric Orthopaedics', 'Peds Ortho'],
  'subspecialty:pediatric-otolaryngology': ['Pediatric ENT', 'Peds ENT'],
  'subspecialty:pediatric-pulmonary': ['Pediatric Pulmonology', 'Peds Pulm'],
  'subspecialty:pediatric-surgery': ['Peds Surgery'],
  'subspecialty:pediatric-urology': ['Peds Uro', 'Peds Urology'],
  'subspecialty:periodontics': ['Perio', 'Periodontist'],
  'subspecialty:prosthodontics': ['Prosthodontist'],
  'subspecialty:psychiatry': ['Psychiatrist'],
  'subspecialty:psychology': ['Psychologist'],
  'subspecialty:pulmonology': ['Pulm'],
  'subspecialty:sleep-medicine': ['Sleep'],
  'subspecialty:thyroid-cancer': ['Thyroid Oncology'],
  'subspecialty:vascular-medicine': ['Peripheral Vascular Disease'],
  'subspecialty:vascular-neurology': ['Neurovascular'],
  'service:adult-counseling-and-therapy': ['Adult Counseling/Therapy'],
  'service:aerodigestive-program': ['Aerodigestion Program'],
  'service:applied-behavior-analysis': ['ABA', 'ABA Therapy'],
  'service:aquatic-therapy': ['Aqua Therapy'],
  'service:cardiac-rehabilitation': ['Cardiac Rehab'],
  'service:chiropractic-care': ['Chiropractic'],
  'service:detox': ['Detox Center', 'Detoxification', 'Recovery Center', 'Withdrawal Management'],
  'service:diabetes-prevention-program': ['DPP', 'National Diabetes Prevention Program'],
  'service:dialysis': ['Hemodialysis', 'Kidney Dialysis'],
  'service:feeding-therapy': ['Feeding'],
  'service:financial-wellness-coaching': ['Financial Wellness coach'],
  'service:home-based-behavioral-health': ['Home Behavioral Health'],
  'service:in-home-services': ['Home Visits', 'House Calls', 'In-Home Visits'],
  'service:infusion-therapy': ['Home Infusion', 'Infusion'],
  'service:intensive-outpatient-program': ['IOP', 'Intensive Outpatient'],
  'service:marriage-and-couples-counseling': ['Marriage Counseling'],
  'service:medical-weight-loss': ['Weight Loss'],
  'service:occupational-therapy': ['OT/Occupational Therapy'],
  'service:pain-medication-management': ['Pain Med Mgmt'],
  'service:partial-hospitalization': ['Day Hospital', 'PHP', 'Partial Hospital Program', 'Partial Hospitalization Program'],
  'service:pediatric-counseling-and-therapy': ['Pedi Therapy'],
  'service:pediatric-medication-management': ['Pedi Med Mgmt'],
  'service:pelvic-floor-therapy': ['Pelvic floor'],
  'service:physical-therapy': ['PT', 'Physiotherapy'],
  'service:pre-kindergarten': ['Pre K'],
  'service:pulmonary-rehabilitation': ['Pulmonary Rehab'],
  'service:sedation-dentistry': ['Sedation'],
  'service:size-inclusive-nutrition': ['Size-Inclusive'],
  'service:special-needs-dentistry': ['Special Needs'],
  'service:speech-therapy': ['Speech'],
  'service:traditional-chinese-herbal-medicine': ['TCM Herbal Medicine'],
  'service:vestibular-rehabilitation': ['Vestibular'],
  'service:wheelchair-evaluation': ['Wheelchair evaluations'],
  'service:wound-care': ['Wound Care Clinic', 'Wound Center', 'Wound Healing'],
  'condition:alzheimer-s-disease-and-memory-disorders': ['Alzheimers & Memory Care'],
  'condition:ehlers-danlos-syndrome': ['EDS/Ehlers Danlos Syndrome'],
  'condition:erectile-dysfunction': ['ED/Erectile Dysfunction'],
  'condition:male-infertility': ['Infertility'],
  'condition:migraine': ['Migraines'],
  'condition:postural-orthostatic-tachycardia-syndrome': ['POTS'],
  'condition:sleep-apnea': ['OSA', 'Obstructive Sleep Apnea'],
  'condition:temporomandibular-joint-disorder': ['TMJ'],
  'procedure:allergy-immunotherapy': ['Immunotherapy'],
  'procedure:balloon-sinuplasty': ['Balloon Sinus Dilation', 'Sinuplasty', 'Sinus Balloon Dilation'],
  'procedure:botulinum-toxin-injections': ['Botox Injections'],
  'procedure:craniosacral-therapy': ['Cranial sacral'],
  'procedure:cupping-therapy': ['Cuppings Treatment'],
  'procedure:electroconvulsive-therapy': ['ECT'],
  'procedure:hypoglossal-nerve-stimulation': ['Inspire'],
  'procedure:mohs-surgery': ['Micrographic Dermatologic Surgery', 'Mohs'],
  'procedure:nasal-airway-remodeling': ['VivAer Treatment Sleep'],
  'procedure:osteopathic-manipulative-medicine': ['OMM'],
  'procedure:testosterone-pellet-therapy': ['Testopel'],
  'procedure:transcranial-magnetic-stimulation': ['TMS', 'TMS Therapy'],
  'procedure:upper-endoscopy': ['EGD'],
  'procedure:vasectomy': ['Vasectomy Evaluations'],
  'procedure:wisdom-teeth-removal': ['Wisdom Teeth'],
  'test:adhd-evaluation': ['ADHD Assessment', 'ADHD Testing'],
  'test:allergy-skin-testing': ['Skin Testing'],
  'test:auditory-brainstem-response-testing': ['ABR/Auditory Brainstem Response Testing'],
  'test:autism-evaluation': ['Autism Assessment', 'Autism Diagnostic Evaluation', 'Autism Testing'],
  'test:bone-density-scan': ['Bone Density', 'DEXA', 'DEXA Scan', 'DXA'],
  'test:ct-scan': ['CAT Scan', 'CT', 'Computed Tomography'],
  'test:ekg': ['ECG', 'Electrocardiogram'],
  'test:electromyography': ['EMG/Electromyography'],
  'test:holter-monitoring': ['Holter Monitor'],
  'test:learning-disability-evaluation': ['Learning Disabilities Evaluation', 'Learning Disability Testing'],
  'test:mammography': ['Diagnostic Mammogram', 'Mammo', 'Mammogram', 'Screening Mammogram'],
  'test:mri': ['MRI Scan', 'Magnetic Resonance Imaging'],
  'test:neuropsychological-testing': ['Neuropsych Testing'],
  'test:otoacoustic-emissions-testing': ['OAE'],
  'test:pet-scan': ['PET', 'PET CT', 'PET/CT'],
  'test:pulmonary-function-testing': ['PFT'],
  'test:stress-test': ['Cardiac Stress Test', 'Stress Testing'],
  'test:tilt-table-test': ['Tilt Table Testing'],
  'test:ultrasound': ['Diagnostic Ultrasound', 'Sonogram', 'Sonography'],
  'test:x-ray': ['Radiograph', 'X Ray', 'Xray'],
}

/** Names the fixture clinic added from the Standard list tab this session. */
const libraryAdded = new Set<string>()

/** The clinic already has the name: a search tag of the same kind (or, for a specialty, an office's specialty). */
function libraryOnList(key: string, name: string): boolean {
  if (libraryAdded.has(key)) return true
  const kind = key.split(':')[0]
  if (kind === 'specialty') return specialtyCounts.some((v) => v.value === name)
  return SEARCH_TAG_SEEDS.some((t) => t.value === name && t.type === kind)
}

function libraryEntries(kind?: StandardListKind): StandardListEntry[] {
  return STANDARD_LIBRARY
    .map(([key, name, abbreviation]) => ({
      key, name, kind: key.split(':')[0] as StandardListKind, abbreviation, on_list: libraryOnList(key, name),
      also: [...(STANDARD_ALSO[key] ?? [])],
    }))
    .filter((e) => !kind || e.kind === kind)
}

/** The university rows: what "university gi" reads — the two
 *  same-name Gastroenterology rows, then the name-contains one. Fictional. */
const UNIVERSITY_SEEDS: SimilarOffice[] = [
  { id: 911, provider_name: 'Umberton Gastroenterology', location: 'Waukesha', specialty: 'Gastroenterology', is_closed: false, similarity: 0.97, reason: 'same_name', address_line: '100 Example Way, Suite 1' },
  { id: 912, provider_name: 'Umberton Gastroenterology', location: 'Caledonia', specialty: 'Gastroenterology', is_closed: false, similarity: 0.93, reason: 'same_name', address_line: '200 Example Way, Suite 2' },
  { id: 913, provider_name: 'Umberton Gastroenterology and Hepatology', location: 'New Berlin', specialty: 'Gastroenterology', is_closed: false, similarity: 0.78, reason: 'name_contains', address_line: '300 Example Way' },
]

/** Only weaker matches (name contains, similar name): what "rivenmoor cardiology"
 *  reads, so the green alert shows. Fictional. */
const RIVENMOOR_SEEDS: SimilarOffice[] = [
  { id: 931, provider_name: 'Rivenmoor Cardiology Partners', location: 'Sheboygan', specialty: 'Cardiology', is_closed: false, similarity: 0.72, reason: 'name_contains', address_line: '' },
  { id: 932, provider_name: 'Riven Side Cardiac Care', location: 'Jefferson', specialty: 'Cardiology', is_closed: false, similarity: 0.64, reason: 'similar_name', address_line: '' },
]

/** The duplicate rows: one for each of the five reasons. */
const SIMILAR_SEEDS: SimilarOffice[] = [
  { id: 901, provider_name: 'Brindlecove Urology', location: 'Menomonee Falls', specialty: 'Urology', is_closed: false, similarity: 0.97, reason: 'same_name', address_line: '9083 Scenic Drive, Suite 3' },
  { id: 902, provider_name: 'Brindlecove Urology', location: 'Menomonee Falls', specialty: 'Urology', is_closed: false, similarity: 0.95, reason: 'same_name_different_suite', address_line: '9083 Scenic Drive, Suite 5' },
  { id: 903, provider_name: 'Eastwyn Urology Associates', location: 'Menomonee Falls', specialty: 'Urology', is_closed: false, similarity: 0.92, reason: 'same_address', address_line: '9083 Scenic Drive, Suite 3' },
  { id: 904, provider_name: 'Brindlecove Urology and Continence Center', location: 'Waukesha', specialty: 'Urology', is_closed: false, similarity: 0.72, reason: 'name_contains', address_line: '400 Example Street, Suite 12' },
  { id: 905, provider_name: 'Brindlecove Neurology', location: 'Waukesha', specialty: 'Neurology', is_closed: false, similarity: 0.64, reason: 'similar_name', address_line: '400 Example Street, Suite 14' },
]

// ─── The guided tour's checked requests ─────────────────────────────────────
//
// Real-shaped `verification` and the sender's `state_line`, so the tour can
// open a checked request: one value that differs from what was typed (the
// two choices), one still being checked, and the sender's own copies with
// the four sentences. Fixture only: this file is reached through the
// DEV-gated import in App.tsx and never ships.

type TourCheck = {
  state: 'queued' | 'checking' | 'returned'
  checked_at: string | null
  credit_date: string | null
  late: boolean
  fields: { field: string; status: string; value: string; typed: string }[]
}

const TOUR_CHECKS: Record<string, TourCheck> = {
  // the phone request: checked, and the checked number is not the typed one
  'cr-2': {
    state: 'returned', checked_at: '2026-09-14T13:05:00Z', credit_date: '2026-09-14', late: false,
    fields: [{ field: 'phone', status: 'verified', value: '(262) 555-0198', typed: '(262) 555-0199' }],
  },
  // the new practice: the check has not come back
  'cr-3': { state: 'checking', checked_at: null, credit_date: null, late: false, fields: [] },
}

const SENDER_LINE = {
  received: 'Received.',
  checked: 'Checked by the data hygiene engine. Waiting for a reviewer.',
  late: 'Taking longer than usual.',
  approved: 'Your update request was approved.',
  // The engine had nothing to compare the request with (the words the API sends).
  unchecked: 'Checked by the data hygiene engine. Nothing to compare it with yet. Waiting for a reviewer.',
} as const

/** Whether requests carry the checks above. The public demo turns them off: they need a
 *  connected data source, which a clinic's own copy does not have. */
let requestChecks = true
export function setFixtureRequestChecks(on: boolean): void { requestChecks = on }

/** `cr` with the tour's check on it, when it has one (a copy; the stored row stays as it is). */
function withTourCheck(cr: ChangeRequest): ChangeRequest {
  const base = cr.id.startsWith('cr-own-') ? cr.id.replace('cr-own-', 'cr-') : cr.id
  const check = TOUR_CHECKS[base]
  if (!requestChecks || !check || cr.status !== 'Pending') return cr
  return { ...cr, verification: check }
}

/** The sender's one line (the API sends it on their own requests that have a check). */
function withSenderLine(cr: ChangeRequest): ChangeRequest {
  if (!requestChecks) return cr
  const check = cr.verification
  const line = cr.status === 'Approved'
    ? SENDER_LINE.approved
    : cr.status !== 'Pending'
      ? null
      : !check ? SENDER_LINE.received
        : check.unchecked ? SENDER_LINE.unchecked
        : check.late ? SENDER_LINE.late
          : check.state === 'returned' ? SENDER_LINE.checked : SENDER_LINE.received
  return line ? { ...cr, state_line: line } : cr
}

/** Whether the fixture is signed in as its own Master (`/ui-shell`, or `?role=owner`), not a previewed
 *  Basic, Advanced or Lite person. Read at call time, from the address, like the other `?` switches. */
function signedInAsOwner(): boolean {
  if (typeof window === 'undefined') return true
  const role = new URLSearchParams(window.location.search).get('role')
  return !role || role === 'owner'
}

let tourOwnCache: ChangeRequest[] | null = null
/**
 * The signed-in person's own sample requests: the phone one (checked), the new practice (being checked) and one
 * approved. Only in the Master's own view: a previewed Basic person keeps the empty "Nothing suggested yet" the
 * captures show (ShellFixture.test.tsx).
 */
function tourOwnRequests(): ChangeRequest[] {
  if (!requestChecks || !signedInAsOwner()) return []
  if (!tourOwnCache) {
    const pick = (id: string) => changeRequests.find((r) => r.id === id)
    const own = (src: ChangeRequest | undefined, id: string, patch: Partial<ChangeRequest> = {}) =>
      src ? [{ ...src, id, submitted_by: fixtureProfile.display_name, ...patch }] : []
    tourOwnCache = [
      ...own(pick('cr-2'), 'cr-own-2'),
      ...own(pick('cr-3'), 'cr-own-3'),
      ...own(pick('cr-1'), 'cr-own-1'),
    ]
  }
  return tourOwnCache
}

/** The Your areas tab's rows; a create, rename or delete in the fixture changes them for the session. */
export const areaRows = fixtureAreaRows()
let nextAreaId = areaRows.reduce((n, a) => Math.max(n, a.area_id), 0) + 1

/** Writes an ages payload onto a sample office (`set_age_ranges`). */
function setAges(office: Office, body: OfficeAgesPatch): void {
  // The fixture holds no tag ids: program rows it already has are kept as
  // they are, and the whole-office set is replaced from the payload.
  const programs = (office.age_ranges ?? []).filter((r) => r.program)
  const beforeOfficeWide = (office.age_ranges ?? []).filter((r) => !r.program)
  // The server's editor save path (`check_age_payload`) joins
  // touching and overlapping ranges in one set before it stores them.
  const own: AgeRangeOut[] = joinRanges(
    body.age_ranges
      .filter((r) => r.tag_id === null)
      .map((r) => ({ minAgeMonths: r.min_age_months, underAgeMonths: r.under_age_months, tagId: null })),
  ).map(([m, u]) => ({
    min_age_months: m, under_age_months: u, program: null,
    tag_id: null, tag_type: null, origin: '', text: formatAgeRange(m, u),
  }))
  // Stamped when the whole-office set actually changed, or on an explicit
  // "Clear all ages" even if it was already empty -- the same two
  // conditions the API's `set_age_ranges` stamps on (`office_wide_changed`).
  if (body.age_ranges_cleared === true || !sameOfficeWide(beforeOfficeWide, own)) officeWideStamped.add(office.id)
  office.age_ranges = [...own, ...(body.age_ranges_cleared ? [] : programs)].sort((a, b) => a.min_age_months - b.min_age_months)
  office.ages_text = agesText(office.age_ranges, office.pedi, officeWideStamped.has(office.id))
  // A person entered these: no note on where they came from.
  office.ages_note = null
  office.ages_confirmed_by = null
}

/** Puts a request in the queue, waiting. */
async function sendRequest(body: Omit<Parameters<typeof api.submitChangeRequest>[0], 'change_type'> & { change_type: string }): Promise<ChangeRequest> {
  await delay()
  const named = (body.office_ids ?? (body.office_id !== undefined ? [body.office_id] : []))
    .map((oid) => offices.find((o) => o.id === oid))
    .filter((o): o is Office => Boolean(o))
    .map(ref)
  const row: ChangeRequest = {
    id: `cr-fixture-${nextChangeRequestId++}`,
    office_ids: body.office_ids ?? [],
    affected: [],
    offices: named,
    new_values: [],
    change_type: body.change_type,
    office_id: body.office_id ?? null,
    payload: body.payload,
    changes_summary: body.changes_summary ?? '',
    status: 'Pending',
    submitted_by: fixtureProfile.display_name,
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: new Date().toISOString(),
    // The fixture computes no preview; the real server counts the keys.
    changed_count: null,
  }
  changeRequests.unshift(row)
  return { ...row }
}

export const fixtureApi: Partial<typeof api> = {
  // A password change in the fixture (Settings › Account › Password on
  // /ui-shell, SetPassword on /ui-signin) tells this stand-in, never the real API host. `?told=fail` answers as
  // a dropped connection, so the "other devices may stay signed in" path can be seen.
  passwordChanged: async (): Promise<unknown> => {
    await delay()
    if (new URLSearchParams(window.location.search).get('told') === 'fail') throw new TypeError('Failed to fetch (fixture)')
    return undefined
  },
  me: async (): Promise<CurrentUser> => {
    await delay()
    return shellProfile({ ...fixtureProfile })
  },
  // An "Allergy" option in both pickers, so the look-alike note has an
  // option to sit under. (The note attaches
  // to the option whose value names the entry; without an Allergy value the
  // picker shows only "Use …" and "Sinus & Allergy" and no note.) Count 2,
  // the fixture's own small-count scale.
  listSpecialties: async (opts?: { includeReserved?: boolean }) => {
    await delay()
    // Maternal-Fetal Medicine: an option the engine lists as usually referred by
    // a specialist, so the picker shows the note beside an option no row carries.
    // Every row goes through `withSpecialistReferred`, so a specialty the engine
    // lists (Neuro-ophthalmology, Radiation Oncology) carries its note in the
    // picker and in the row lookup built from this list.
    const rows: CatalogValueCount[] = [
      ...specialtyCounts.map((v) => withSpecialistReferred({ ...v })),
      { value: 'Allergy', count: 2 },
      withSpecialistReferred({ value: 'Maternal-Fetal Medicine', count: 2 }),
    ]
    // The catalog screen asks for the hidden names too. The server ships its hidden-categories list empty, so,
    // as here, it never has one unless a deployment names some.
    void opts
    return rows
  },
  listSubspecialties: async () => {
    await delay()
    return [...subspecialtyCounts.map((v) => withSpecialistReferred({ ...v })), { value: 'Allergy', count: 2 }]
  },
  listSearchTags: async (): Promise<SearchTagOption[]> => {
    await delay()
    return SEARCH_TAG_SEEDS.map((t) => ({ ...t }))
  },
  suggestVocabulary: async (kind: VocabularySuggestKind, q: string, limit = 8): Promise<VocabularyMatch[]> => {
    await delay()
    return suggestMatches(kind, q, limit)
  },
  // The Standard list tab. `?stdlist=refuse` answers the add as the server refuses a batch
  // naming something off the list (400 `not_on_standard_list`), so the error toast can be seen; `?release1=0` is
  // held (409), as live.
  listStandardList: async (kind?: StandardListKind): Promise<StandardListEntry[]> => {
    await delay()
    if (release1Off()) throw new ApiError(409, "The standard list isn't available here.", 'standard_list_unavailable')
    return libraryEntries(kind)
  },
  addStandardNames: async (keys: string[]): Promise<StandardAddResult> => {
    await delay()
    if (release1Off()) throw new ApiError(409, "The standard list isn't available here.", 'standard_list_unavailable')
    const byKey = new Map(libraryEntries().map((e) => [e.key, e]))
    if (new URLSearchParams(window.location.search).get('stdlist') === 'refuse' || keys.some((k) => !byKey.has(k))) {
      throw new ApiError(400, 'Request failed (400)', 'not_on_standard_list')
    }
    const added: string[] = []
    const already: string[] = []
    for (const k of keys) {
      const e = byKey.get(k) as StandardListEntry
      if (e.on_list) already.push(e.name)
      else { added.push(e.name); libraryAdded.add(k) }
    }
    if (added.length === 0) return { added, already, change_id: null }
    const id = `snap-std-${FIXTURE_SNAPSHOTS.length + 1}`
    FIXTURE_SNAPSHOTS.unshift({
      id, action: 'add_standard_names', description: added.join(', '),
      created_by: fixtureProfile.display_name, created_at: new Date().toISOString(),
    })
    return { added, already, change_id: id }
  },
  /**
   * `POST /requests/addition`. The `names` form answers the count stored (duplicates by
   * case and spacing dropped), or refuses the whole request with 400 `on_standard_list` when a name is a standard
   * name, short form or other spelling (the same names the Standard list tab shows), carrying standard data only.
   * NB: the shell installs `insuranceListFixtureApi` after this object, and its own `requestAddition` answers `{}`
   * for every request; this answer is the one the names form is built against.
   */
  requestAddition: async (body: AdditionRequest): Promise<AdditionRequestResult> => {
    await delay()
    const answer = { ticket_id: 'fixture-ticket-addition', ref: 'T-0', kind: body.kind }
    if (!('names' in body)) return answer
    const fold = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    const known = new Map<string, StandardNameMatch>()
    for (const e of libraryEntries()) {
      const m = { index: -1, name: e.name, key: e.key, kind: e.kind }
      for (const t of [e.name, e.abbreviation, ...(e.also ?? [])]) if (fold(t) && !known.has(fold(t))) known.set(fold(t), m)
    }
    const items = body.names.flatMap((n, index) => {
      const m = known.get(fold(n.name))
      return m ? [{ ...m, index }] : []
    })
    if (items.length) {
      const err = new ApiError(400, 'We already use some of those names. Nothing was sent.', 'on_standard_list')
      err.onStandardList = items
      throw err
    }
    const seen = new Set(body.names.map((n) => n.name.trim().replace(/\s+/g, ' ').toLowerCase()))
    return { ...answer, names: seen.size }
  },
  /** The Delete preview's "Affects N offices." line (Specialties and Tags): without these two the catalog's Delete
   *  falls through to the real API and shows "Couldn't check how many offices this affects". */
  specialtyAffected: async (value: string) => {
    await delay()
    const count = specialtyCounts.find((v) => v.value === value)?.count ?? 0
    return { count, offices: [] }
  },
  subspecialtyAffected: async (value: string) => {
    await delay()
    const count = subspecialtyCounts.find((v) => v.value === value)?.count ?? 0
    return { count, offices: [] }
  },
  similarOffices: async (name: string, addressLine = ''): Promise<SimilarOffice[]> => {
    await delay()
    if (name.trim().length < 3) return []
    // The typed name is honored — "university gi" reads the University
    // Gastroenterology rows, not the Brindlecove ones. Short forms count as the name they stand
    // for, and a different specialty is never offered as a duplicate, so no
    // Neurology row rides along here.
    if (name.trim().toLowerCase().includes('univers')) return UNIVERSITY_SEEDS.map((r) => ({ ...r }))
    // A name with only weaker matches (no exact or same-address
    // row), so the green "similar name, not necessarily a problem" alert shows.
    if (name.trim().toLowerCase().includes('rivenmoor cardiology')) return RIVENMOOR_SEEDS.map((r) => ({ ...r }))
    // Like the live route, `same_address` arrives only once a street is typed.
    const rows = addressLine.trim()
      ? SIMILAR_SEEDS
      : SIMILAR_SEEDS.filter((r) => r.reason !== 'same_address')
    return rows.map((r) => ({ ...r }))
  },
  listInsurancePlans: async () => { await delay(); return insurancePlans.map((p) => ({ ...p })) },
  // Advanced settings' Custom fields and Closed offices tabs read these;
  // without them the tabs would show the real API's error in /ui-shell. Fictional field names; the closed offices are the fixture's
  // own closed rows (Wardlow Neurology & Sleep, Waukesha Acupuncture
  // Collective), so the tab and "Include closed offices" agree.
  listCustomColumns: async () => { await delay(); return FIXTURE_CUSTOM_COLUMNS.map((c) => ({ ...c })) },
  listClosedOffices: async () => {
    await delay()
    const rows = offices.filter((o) => o.is_closed).map((o) => ({ ...o }))
    return release1Off() ? stripHeldKeys(rows) : rows
  },
  listLocations: async () => { await delay(); return [...locationMappings, ...outOfStateMappings, ...sampleCityMappings].map((l) => ({ ...l })) },
  listPlaces: async (opts?: { legacy?: string[]; scope?: 'reference' }) => {
    await delay()
    if (opts?.scope === 'reference') return { options: fixtureReferencePlaces(), legacy: {} }
    const legacy = (opts?.legacy ?? []).filter((t) => t.trim() !== '')
    return { options: fixturePlaceOptions().map((p) => ({ ...p })), legacy: legacy.length ? fixtureLegacy(legacy) : {} }
  },
  listAreas: async () => { await delay(); return areaRows.map((a) => ({ ...a, towns: a.towns.map((t) => ({ ...t })) })) },
  createArea: async (body: { name: string; towns: string[] }) => {
    await delay()
    const name = body.name.trim()
    if (!name || name.length > 60) throw new ApiError(422, 'Give the area a name of 60 characters or fewer.')
    if (areaRows.some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'Another area in this clinic already has that name.')
    const area = { id: `area:${nextAreaId}`, area_id: nextAreaId, name, towns: fixtureAreaTowns(body.towns) }
    nextAreaId += 1
    areaRows.push(area)
    return { ...area, towns: area.towns.map((t) => ({ ...t })) }
  },
  updateArea: async (areaId: number, body: { name?: string; towns?: string[] }) => {
    await delay()
    const area = areaRows.find((a) => a.area_id === areaId)
    if (!area) throw new ApiError(404, 'Area not found')
    const name = body.name?.trim()
    if (name !== undefined) {
      if (!name || name.length > 60) throw new ApiError(422, 'Give the area a name of 60 characters or fewer.')
      if (areaRows.some((a) => a !== area && a.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'Another area in this clinic already has that name.')
      area.name = name
    }
    if (body.towns) area.towns = fixtureAreaTowns(body.towns)
    return { ...area, towns: area.towns.map((t) => ({ ...t })) }
  },
  deleteArea: async (areaId: number) => {
    await delay()
    const at = areaRows.findIndex((a) => a.area_id === areaId)
    if (at === -1) throw new ApiError(404, 'Area not found')
    areaRows.splice(at, 1)
  },
  listSavedFilters: async () => { await delay(); return savedFilters.map((f) => ({ ...f })) },

  listOffices: async (filters: OfficeFilters = {}): Promise<OfficePage> => {
    await delay()
    await moreFor(filters.locations)
    const filtered = applyOfficeFilters(offices, filters)
    const sorted = [...filtered].sort((a, b) => compareOffices(a, b, filters.sort, filters.direction))
    const offset = filters.offset ?? 0
    const limit = filters.limit ?? 100
    // A held read carries no Release 1 keys (stripHeldKeys: keys absent,
    // never null), exactly as the API omits them for a held clinic.
    const rows = sorted.slice(offset, offset + limit)
    return { rows: release1Off() ? stripHeldKeys(rows) : rows, total: filtered.length }
  },

  /**
   * The pins for the list's search, as `GET /offices/points` answers: the
   * same filters as `listOffices`, in its default order, offices with a point
   * only, up to 1,000 (`limit`/`offset` as the API reads them); `bbox`
   * narrows the pins and leaves both counts alone. With the map switch off
   * (`?map=0`), the 404 answer.
   */
  /** Where the map opens with no search, as `GET /offices/home` answers, for the sample's placed offices. */
  officeHome: async () => {
    await delay()
    if (!fixtureMapOn()) return null
    return fixtureHome(applyOfficeFilters(offices, {}).map((o) => fixturePointOf(o.id)).filter((p): p is OfficePoint => p !== null))
  },

  listOfficePoints: async (filters: OfficeFilters = {}, opts: PointsReadOptions = {}): Promise<OfficePointsPage | NoMap> => {
    await delay()
    if (!fixtureMapOn()) return NO_MAP
    await moreFor(filters.locations, true)
    void loadMoreSampleSoon(MORE_AFTER_FIRST_DRAW_MS)
    const { limit, offset, sort: _sort, direction: _direction, ...rest } = filters
    void _sort
    void _direction
    const filtered = applyOfficeFilters(offices, rest)
    const sorted = [...filtered].sort((a, b) => compareOffices(a, b, undefined, undefined))
    const placed = sorted.map((o) => fixturePointOf(o.id)).filter((p): p is OfficePoint => p !== null)
    const box = opts.bbox
    const inBox = box
      ? placed.filter((p) => p.lon >= box[0] && p.lon <= box[2] && p.lat >= box[1] && p.lat <= box[3])
      : placed
    const from = offset ?? 0
    const cap = Math.min(limit ?? FIXTURE_POINTS_CAP, FIXTURE_POINTS_CAP)
    // A town's starting point is where the map puts its name, downtown in a city
    // (sampleData/town-centers.json), as an API would send it; a town with no
    // such point (a neighborhood) gets none, and the map says it measures
    // from the middle of the results.
    const towns = new Map(offices.map((o) => [o.id, o.location]))
    const points = inBox.slice(from, from + cap).map(p => {
      return { ...p, address: fixtureStreetOf(p.id) ?? undefined, townCenter: townCenterOf(towns.get(p.id) ?? '') }
    })
    return { points, total: filtered.length, unplaced: filtered.length - placed.length }
  },

  listOfficeGroups: async (filters: OfficeFilters = {}): Promise<OfficeGroupPage> => {
    await delay()
    await moreFor(filters.locations)
    const filtered = applyOfficeFilters(offices, filters)
    const groups = groupOffices(filtered)
    const sorted = [...groups].sort((a, b) => compareGroups(a, b, filters.sort, filters.direction))
    const offset = filters.offset ?? 0
    const limit = filters.limit ?? 100
    // The group row keeps its `specialties: string[]` (the API's existing
    // computation); only the sites' Release 1 lists go on a held read.
    const rows = sorted.slice(offset, offset + limit)
    return { rows: release1Off() ? stripHeldKeys(rows) : rows, total: groups.length, siteTotal: filtered.length }
  },

  /**
   * The filter-counts stand-in. Each count is the
   * fixture's own one-criterion search (`applyOfficeFilters`, the filter
   * `listOffices` answers with) under the page's Taking modifier, so a count
   * on the start page is exactly the list its option opens. Include closed
   * counts the closed offices the chip would add, never the open list with
   * them mixed in. Counts only: no row leaves this handler.
   */
  directoryFilterCounts: async (query: FilterCountsQuery = {}): Promise<FilterCounts> => {
    await delay()
    await moreFor()
    return fixtureFilterCounts(query)
  },

  getOffice: async (id: number): Promise<Office> => {
    await delay()
    if (id >= MORE_FIRST_ID) await loadMoreSample()
    const office = offices.find((o) => o.id === id)
    if (!office) throw new Error(`Office #${id} not found in the fixture`)
    // The record read alone carries the street (`OfficeRecordOut`).
    const row = { ...office, address_line: office.address_line ?? fixtureStreetOf(office.id) }
    return release1Off() ? stripHeldKeys(row) : row
  },

  verifyOffice: async (id: number): Promise<Office> => {
    await delay()
    const office = offices.find((o) => o.id === id)
    if (!office) throw new Error(`Office #${id} not found in the fixture`)
    office.verified_at = new Date().toISOString()
    office.verified_by = fixtureProfile.display_name
    return { ...office }
  },

  cancelScheduledClosure: async (officeId: number): Promise<void> => {
    await delay()
    const office = offices.find((o) => o.id === officeId)
    if (!office || !office.closing_on) throw new ApiError(404, 'Not found')
    office.closing_on = null
  },

  officeHistory: async (officeId: number, params: { limit?: number; offset?: number } = {}): Promise<OfficeHistory> => {
    await delay()
    const office = offices.find((o) => o.id === officeId)
    const matching = sortEventsNewestFirst(historyEvents.filter((e) => e.offices.some((o) => o.id === officeId)))
    const offset = params.offset ?? 0
    const limit = params.limit ?? 25
    return {
      total: matching.length,
      events: matching.slice(offset, offset + limit),
      office: office ? ref(office) : { id: officeId, provider_name: `Office ${officeId}`, location: '' },
      is_closed: office?.is_closed ?? false,
      verification: {
        verified_at: office?.verified_at ?? null,
        verified_by: office?.verified_by ?? null,
      },
      closure: office?.closure ?? null,
      // The approved closing still ahead (the fixture's one).
      scheduled_closure: office && !office.is_closed && office.closing_on
        ? { closing_on: office.closing_on, approved_by: 'Morgan Ellery', approved_at: matching.find((e) => e.closure?.takes_effect_on === office.closing_on)?.decided_at ?? '2026-10-28T13:40:00Z' }
        : null,
    }
  },

  directoryHistory: async (filters: HistoryFilters = {}): Promise<HistoryPage> => {
    await delay()
    let rows = historyEvents
    if (filters.change_type) rows = rows.filter((e) => e.change_type === filters.change_type)
    if (filters.status) rows = rows.filter((e) => e.outcome === filters.status)
    if (filters.office_id !== undefined) rows = rows.filter((e) => e.offices.some((o) => o.id === filters.office_id))
    const sorted = sortEventsNewestFirst(rows)
    const offset = filters.offset ?? 0
    const limit = filters.limit ?? 200
    return { total: sorted.length, events: sorted.slice(offset, offset + limit) }
  },

  listChangeRequests: async (status = 'Pending'): Promise<ChangeRequest[]> => {
    await delay()
    const rows = status && status.toLowerCase() !== 'all'
      ? changeRequests.filter((r) => r.status === status)
      : changeRequests
    return [...rows].map(withTourCheck).sort((a, b) => b.created_at.localeCompare(a.created_at))
  },

  myChangeRequests: async (): Promise<ChangeRequest[]> => {
    await delay()
    const rows = [...changeRequests, ...tourOwnRequests()].filter((r) => r.submitted_by === fixtureProfile.display_name)
    return rows.map((r) => withSenderLine(withTourCheck(r))).sort((a, b) => b.created_at.localeCompare(a.created_at))
  },

  // The reviewer's corrections (`remap`) are written; a checked value to take is not: the sample has no checks to take from in the demo.
  approveChangeRequest: async (id: string, remap: Record<string, string> = {}): Promise<ChangeRequest> => {
    await delay()
    const i = changeRequests.findIndex((r) => r.id === id)
    if (i < 0) throw new Error(`Change request ${id} not found in the fixture`)
    // Decided already: a second approval changes nothing.
    if (changeRequests[i].status === 'Pending') changeRequests[i] = approveInFixture(changeRequests[i], remap, setAges)
    return { ...changeRequests[i] }
  },

  rejectChangeRequest: async (id: string, reason = ''): Promise<ChangeRequest> => {
    await delay()
    const i = changeRequests.findIndex((r) => r.id === id)
    if (i < 0) throw new Error(`Change request ${id} not found in the fixture`)
    // A new row, so the card on screen redraws. A rejected request has no count.
    changeRequests[i] = {
      ...changeRequests[i], status: 'Rejected', processed_by: fixtureProfile.display_name, processed_at: new Date().toISOString(),
      changed_count: null, rejection_reason: reason.trim(), affected: [], new_values: [],
    }
    return { ...changeRequests[i] }
  },

  submitChangeRequest: (body) => sendRequest(body),

  // A closing and a reopening are requests too, worded as `api.ts` sends them.
  proposeClosure: (officeId, body) =>
    sendRequest({ change_type: 'close_office', office_id: officeId, payload: { ...body }, changes_summary: `Close office: ${body.reason}` }),
  proposeReopen: (officeId, reason) =>
    sendRequest({ change_type: 'reopen_office', office_id: officeId, payload: { reason }, changes_summary: `Reopen office: ${reason}` }),

  officePlace: async (id: number): Promise<OfficePlace> => {
    await delay()
    return fixturePlaceOf(id)
  },

  placeOffice: async (id, body): Promise<OfficePlace> => {
    await delay()
    if (!('lat' in body)) throw new ApiError(404, 'No closest match for this office.')
    return setPlaceByHand(id, { lat: body.lat, lon: body.lon })
  },

  removeOfficePlace: async (id: number): Promise<OfficePlace> => {
    await delay()
    return setPlaceByHand(id, null)
  },

  undoOfficePlace: async (id: number): Promise<OfficePlace> => {
    await delay()
    const before = placedByHand.get(id)?.slice(0, -1) ?? []
    if (before.length) placedByHand.set(id, before)
    else placedByHand.delete(id)
    return fixturePlaceOf(id)
  },

  updateOfficeAges: async (id: number, body: OfficeAgesPatch): Promise<Office> => {
    await delay()
    const office = offices.find((o) => o.id === id)
    if (!office) throw new Error(`Office #${id} not found in the fixture`)
    setAges(office, body)
    return { ...office }
  },

  qualityWorklists: async (section?: WorklistSectionName, limit = 25, offset = 0): Promise<QualityWorklists> => {
    await delay()
    const open = offices.filter((o) => !o.is_closed)
    // The open offices with no office-wide ages recorded.
    const agesAll = open
      .filter((o) => !(o.age_ranges ?? []).some((r) => !r.program))
      .sort((a, b) => a.provider_name.localeCompare(b.provider_name) || a.id - b.id)
    const fetch = (name: WorklistSectionName) => section === undefined || section === name
    const agesItems: AgesWorklistItem[] = fetch('ages_to_confirm')
      ? agesAll.slice(offset, offset + limit).map((o) => (
        { ...worklistItem(o), ages_text: o.ages_text ?? 'Ages not recorded', presets: presetsFor(o.specialty) }
      ))
      : []
    return {
      no_town: simpleSection(offices.filter((o) => o.location === ''), fetch('no_town'), limit, offset),
      town_unmatched: { total: 0, items: [] },
      no_insurance: simpleSection(open.filter((o) => Object.keys(o.insurance).length === 0), fetch('no_insurance'), limit, offset),
      ages_to_confirm: { total: agesAll.length, items: agesItems },
    }
  },

  qualityReport: async () => {
    await delay()
    return {
      near_duplicate_specialties: FIXTURE_QUALITY_REPORT.near_duplicate_specialties.map((p) => [...p] as [string, string, number]),
      near_duplicate_subspecialties: FIXTURE_QUALITY_REPORT.near_duplicate_subspecialties.map((p) => [...p] as [string, string, number]),
      offices_without_town: FIXTURE_QUALITY_REPORT.offices_without_town.map((u) => ({ ...u })),
    }
  },

  listSnapshots: async (): Promise<Snapshot[]> => {
    await delay()
    return FIXTURE_SNAPSHOTS.map((s) => ({ ...s }))
  },

  // The ticket and team notifications: the toasts and
  // the bell read these, and a dismissal sticks for the session.
  listNotifications: async (): Promise<AppNotification[]> => {
    await delay()
    return fixtureTicketNotifications.filter((n) => n.dismissed_at === null).map((n) => ({ ...n, payload: { ...n.payload } }))
  },

  dismissNotification: async (id: number): Promise<AppNotification> => {
    await delay()
    const row = fixtureTicketNotifications.find((n) => n.id === id)
    if (row && row.dismissed_at === null) row.dismissed_at = new Date().toISOString()
    return row ? { ...row } : { id, type: 'change_request_approved', payload: {}, created_at: new Date().toISOString(), dismissed_at: new Date().toISOString() }
  },

  // Two of the signed-in user's own notes, so My notes and the
  // record's notes show their dates ("Written on 28 Sep", "…, edited on
  // 2 Oct") in /ui-shell. Fictional words, on two of the fixture's offices.
  getNotes: async (officeId?: number): Promise<PersonalNote[]> => {
    await delay()
    return fixtureNotes().filter((n) => n.office_id === officeId)
      .map(({ id, text, created_at, updated_at }) => ({ id, text, created_at, updated_at }))
  },
  listMyNotes: async (): Promise<PersonalNoteWithOffice[]> => { await delay(); return fixtureNotes() },

  updateMe: async (body) => {
    await delay()
    if (body.display_name !== undefined) fixtureProfile.display_name = body.display_name
    if (body.email !== undefined) fixtureProfile.email = body.email
    if (body.tutorial_dismissed !== undefined) {
      fixtureProfile.tutorial_dismissed_at = body.tutorial_dismissed ? new Date().toISOString() : null
    }
    // As the API does (68017c5): ui_prefs merges key by key, an explicit null
    // clears its key, and `ui_prefs: null` clears the object.
    if (body.ui_prefs === null) fixtureProfile.ui_prefs = null
    else if (body.ui_prefs !== undefined) {
      const merged: Record<string, unknown> = { ...(fixtureProfile.ui_prefs ?? {}) }
      for (const [key, value] of Object.entries(body.ui_prefs)) {
        if (value === null) delete merged[key]
        else merged[key] = value
      }
      fixtureProfile.ui_prefs = merged as NonNullable<typeof fixtureProfile.ui_prefs>
    }
    return { ...fixtureProfile }
  },

  saveFilter: async (name: string, filters: SavedFilterPayload): Promise<SavedFilter> => {
    await delay()
    const row: SavedFilter = { id: nextSavedFilterId++, name, filters, created_at: new Date().toISOString() }
    savedFilters.push(row)
    return { ...row }
  },

  updateSavedFilter: async (id: number, body: { name?: string; filters?: SavedFilterPayload }): Promise<SavedFilter> => {
    await delay()
    const row = savedFilters.find((f) => f.id === id)
    if (!row) throw new Error(`Saved filter ${id} not found in the fixture`)
    if (body.name !== undefined) row.name = body.name
    if (body.filters !== undefined) row.filters = body.filters
    return { ...row }
  },

  deleteSavedFilter: async (id: number) => {
    await delay()
    const at = savedFilters.findIndex((f) => f.id === id)
    if (at !== -1) savedFilters.splice(at, 1)
  },

  // ─── Master Settings: Users and Logs ────────────────────────────────────
  // (The dashboards and Master Settings tabs, so they open with no backend.)

  listUsers: async (): Promise<CurrentUser[]> => { await delay(); return fixtureUsers.map((u) => ({ ...u })) },

  listLogs: async (filters: { event_type?: string; user_id?: string; days?: number; limit?: number; offset?: number } = {}): Promise<LogsPage> => {
    await delay()
    const cutoff = filters.days ? Date.now() - filters.days * 86_400_000 : null
    let rows = allLogRows()
    if (filters.event_type) rows = rows.filter((r) => r.event_type === filters.event_type)
    if (filters.user_id) rows = rows.filter((r) => r.user_id === filters.user_id)
    if (cutoff !== null) rows = rows.filter((r) => Date.parse(r.created_at) >= cutoff)
    const offset = filters.offset ?? 0
    const limit = filters.limit ?? 50
    return { total: rows.length, rows: rows.slice(offset, offset + limit).map((r) => ({ ...r })) }
  },

  listEventTypes: async (): Promise<string[]> => { await delay(); return [...FIXTURE_EVENT_TYPES] },

  exportLogsUrl: async (): Promise<Blob> => { await delay(); return new Blob(['event_type,created_at\n'], { type: 'text/csv' }) },

  phiReview: async (_filters: { kind?: string; limit?: number; offset?: number } = {}): Promise<PhiReviewPage> => {
    await delay()
    return {
      total: 0,
      items: [],
      scanned: { note: 412, ticket_subject: fixtureTickets.length, ticket_message: fixtureTickets.length * 2 },
      complete: true,
      rules: ['ssn_pattern', 'dob_pattern', 'free_text_name'],
      removals: [],
      removals_total: 0,
    }
  },

  trainingTours: async (): Promise<TourStates> => {
    await delay()
    requireFixtureMaster()
    return {
      self_reported: true,
      people: fixtureTrainingPeople().map((u) => ({
        user_id: u.id, username: u.username, display_name: u.display_name, role: u.role, ...fixtureTourOf(u),
      })),
    }
  },
}

// ─── Tickets and teams ─────────────────────────────────────────────────────
//
// Behind `ticketsApi` and `teamsApi` on `/ui-shell` (ShellFixture installs
// both), so the Tickets page, a ticket, the Ask or report drawer and the bell
// can be clicked through with no backend. The rules mirror the server's
// where a screen reads them (the ticket routes' actions, "for me" and
// summary rules); the data is fixtureData.ts's.

/** The level the fixture's tickets are read at; ShellFixture's Level
 *  switcher sets it, so the action bar follows the level being checked. */
let ticketRole: Role = fixtureProfile.role
export function setFixtureTicketRole(role: Role) {
  ticketRole = role
  setFixtureTeamRole(role)
}

const ME = () => fixtureProfile.id
const OPEN: TicketState[] = ['open', 'in_progress', 'waiting']
/** The queues the fixture person works: the teams they are on at this level
 *  (fixtureData `setFixtureTeamRole`), so Tickets and My teams agree. A
 *  Master is on no team but sees the two busiest queues, as before. */
const QUEUE_ORDER = ['fx-referrals', 'fx-scheduling', 'fx-all-staff']
const MASTER_QUEUES = ['fx-referrals', 'fx-all-staff']
const worked = (): string[] => isMaster()
  ? MASTER_QUEUES
  : QUEUE_ORDER.filter((id) => (FIXTURE_TEAM_MEMBERS[id] ?? []).some((m) => m.user_id === ME()))
const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }

function isMaster() { return ticketRole === 'owner' }
function works(t: TicketFull) {
  if (isMaster()) return true
  return RANK[ticketRole] >= RANK.staff && t.team_id !== null && worked().includes(t.team_id)
}
function readable(t: TicketFull) { return isMaster() || t.user_id === ME() || works(t) }

function actionsFor(t: TicketFull): TicketAction[] {
  const out: TicketAction[] = ['reply']
  const open = OPEN.includes(t.status)
  const heldByOther = Boolean(t.holder_id) && t.holder_id !== ME()
  const advanced = isMaster() || (works(t) && RANK[ticketRole] >= RANK.steward)
  if (works(t)) {
    out.push('note')
    if ((t.status === 'open' || t.status === 'in_progress') && t.user_id && (!heldByOther || advanced)) out.push('ask_raiser')
    if (t.status === 'open' && !t.holder_id) out.push('take')
    if (open && (!heldByOther || advanced)) out.push('resolve')
  }
  if ((t.status === 'in_progress' || t.status === 'waiting') && t.holder_id && (!heldByOther || advanced)) out.push('release')
  if (advanced && open) out.push('assign', 'move')
  if (open && works(t) && !isMaster() && t.team_kind !== 'master_triage') out.push('send_to_triage')
  if (t.user_id === ME() && open) {
    out.push('withdraw')
    if (!out.includes('resolve')) out.push('resolve')
  }
  if (isMaster()) out.push('change_category')
  return out
}

function full(t: TicketFull): TicketFull {
  const notes = works(t)
  return {
    ...t,
    messages: t.messages.filter((m) => notes || m.kind !== 'note').map((m) => ({ ...m })),
    events: t.events.map((e) => ({ ...e })),
    actions: actionsFor(t),
  }
}

function row(t: TicketFull): TicketRow {
  const { messages: _m, events: _e, actions: _a, notice: _n, ...rest } = full(t)
  return rest
}

function forMe(t: TicketFull) {
  if (!readable(t)) return false
  const open = OPEN.includes(t.status)
  if (open && t.holder_id === ME()) return true
  if (t.user_id === ME() && t.status === 'waiting') return true
  if (t.status === 'open' && !t.holder_id) {
    if (t.team_kind === 'master_triage') return isMaster()
    return works(t) && t.team_id !== null && worked().includes(t.team_id)
  }
  return false
}

function findTicket(id: string): TicketFull {
  const t = fixtureTickets.find((x) => x.id === id)
  if (!t || !readable(t)) throw new ApiError(404, 'Ticket not found')
  return t
}

function teamNamed(id: string) { return FIXTURE_TEAMS.find((t) => t.id === id) }

function touch(t: TicketFull) { t.updated_at = new Date().toISOString() }

function event(t: TicketFull, type: string, extra: Partial<TicketFull['events'][number]> = {}) {
  t.events.push({
    id: Date.now() + t.events.length, type, actor_kind: 'person', actor_id: ME(), actor_name: fixtureProfile.display_name,
    from_team_id: null, from_team_name: null, to_team_id: null, to_team_name: null,
    subject_user_id: null, subject_user_name: '', from_value: null, to_value: null,
    created_at: new Date().toISOString(), ...extra,
  })
  touch(t)
}

function moveTo(t: TicketFull, teamId: string) {
  const team = teamNamed(teamId)
  if (!team || !team.takes_tickets) throw new ApiError(409, 'No one on that team can answer tickets yet')
  event(t, 'moved', { from_team_id: t.team_id, from_team_name: t.team_name, to_team_id: team.id, to_team_name: team.name })
  t.team_id = team.id
  t.team_name = team.name
  t.team_kind = team.kind
  t.status = 'open'
  t.holder_id = null
  t.holder_name = ''
  return team
}

const bellRows = fixtureTicketNotifications

export const ticketsFixtureApi: typeof ticketsApi = {
  summary: async () => {
    await delay()
    return {
      for_me: fixtureTickets.filter(forMe).length,
      queues: isMaster() || RANK[ticketRole] >= RANK.staff
        ? worked().map((id) => ({
          team_id: id, name: teamNamed(id)?.name ?? '',
          new: fixtureTickets.filter((t) => t.team_id === id && t.status === 'open').length,
        }))
        : [],
      triage_new: isMaster() ? fixtureTickets.filter((t) => t.team_kind === 'master_triage' && t.status === 'open').length : null,
      overdue: isMaster() ? fixtureTickets.filter((t) => t.overdue_reason && t.status !== 'resolved').length : null,
    }
  },
  list: async (q) => {
    await delay()
    if (q.number !== undefined && q.number.trim() && !TICKET_NUMBER_RE.test(q.number.trim())) throw new Error(NUMBER_BOX_HINT)
    let rows = fixtureTickets.filter(readable)
    if (q.view === 'for_me') rows = rows.filter(forMe)
    else if (q.view === 'raised') rows = rows.filter((t) => t.user_id === ME())
    else if (q.view === 'team') rows = rows.filter((t) => t.team_id === q.teamId)
    else if (q.view === 'triage') rows = isMaster() ? rows.filter((t) => t.team_kind === 'master_triage') : []
    else if (q.view === 'overdue') rows = isMaster() ? rows.filter((t) => t.overdue_reason && t.status !== 'resolved') : []
    else if (q.view === 'all') rows = isMaster() ? rows : []
    if (q.status) rows = rows.filter((t) => t.status === q.status)
    if (q.category) rows = rows.filter((t) => t.category === q.category)
    const n = q.number?.trim() ? Number(q.number.trim().replace(/^#/, '')) : null
    if (n !== null) rows = rows.filter((t) => t.number === n)
    const sorted = [...rows].sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))
    const limit = q.limit ?? 50
    const start = ((q.page ?? 1) - 1) * limit
    return { rows: sorted.slice(start, start + limit).map(row), total: sorted.length }
  },
  get: async (id) => { await delay(); return full(findTicket(id)) },
  file: async (input) => {
    await delay()
    const number = Math.max(...fixtureTickets.map((t) => t.number ?? 0)) + 1
    const locked = ['access', 'bug', 'feature_request'].includes(input.category)
    const route = FIXTURE_TICKET_ROUTES.find((r) => r.category === input.category)
    const team = teamNamed(locked ? 'fx-triage' : input.teamId ?? route?.team_id ?? 'fx-triage') ?? FIXTURE_TEAMS[0]
    const now = new Date().toISOString()
    const t: TicketFull = {
      id: `fx-ticket-${number}`, number, category: input.category, category_label: TICKET_CATEGORY_LABEL[input.category],
      subject: input.subject?.trim() || TICKET_CATEGORY_LABEL[input.category], status: 'open', team_id: team.id,
      team_name: team.name, team_kind: team.kind, team_archived: false, user_id: ME(), submitted_by: fixtureProfile.display_name,
      raised_by_app: false, holder_id: null, holder_name: '',
      escalated_at: null, escalated_by: '', message_count: 1, created_at: now, updated_at: now,
      resolved_at: null,
      about: input.about ? { kind: input.about.kind, id: input.about.id, label: `Office #${input.about.id}`, can_open: true } : null,
      context_route: input.contextPath ? contextRouteFor(input.contextPath) : '', overdue_reason: null,
      messages: [{
        id: number * 10, kind: 'reply', author_id: ME(), author_name: fixtureProfile.display_name,
        from_submitter: true, body: input.body, removed: false, created_at: now,
      }],
      events: [], actions: [], notice: '',
    }
    event(t, 'created', { to_team_id: team.id, to_team_name: team.name })
    fixtureTickets.push(t)
    return full(t)
  },
  message: async (id, m) => {
    await delay()
    const t = findTicket(id)
    t.messages.push({
      id: Date.now(), kind: m.kind ?? 'reply', author_id: ME(), author_name: fixtureProfile.display_name,
      from_submitter: t.user_id === ME(), body: m.body, removed: false,
      created_at: new Date().toISOString(),
    })
    if (m.kind !== 'note') {
      if (m.askRaiser) { t.status = 'waiting'; t.holder_id = t.holder_id ?? ME(); event(t, 'asked_raiser') }
      else if (t.status === 'open' && works(t)) { t.status = 'in_progress'; t.holder_id = ME(); t.holder_name = fixtureProfile.display_name; event(t, 'taken') }
      else if (t.status === 'resolved') { t.status = works(t) ? 'in_progress' : 'open'; event(t, 'reopened') }
    }
    t.message_count = t.messages.length
    touch(t)
    return full(t)
  },
  take: async (id) => {
    await delay()
    const t = findTicket(id)
    t.status = 'in_progress'; t.holder_id = ME(); t.holder_name = fixtureProfile.display_name
    event(t, 'taken', { subject_user_id: ME(), subject_user_name: fixtureProfile.display_name })
    return full(t)
  },
  release: async (id) => {
    await delay()
    const t = findTicket(id)
    t.status = 'open'; t.holder_id = null; t.holder_name = ''
    event(t, 'released')
    return full(t)
  },
  assign: async (id, userId) => {
    await delay()
    const t = findTicket(id)
    const who = Object.values(FIXTURE_TEAM_MEMBERS).flat().find((m) => m.user_id === userId)
    t.holder_id = userId; t.holder_name = who?.name ?? ''
    if (t.status !== 'waiting') t.status = 'in_progress'
    event(t, 'assigned', { subject_user_id: userId, subject_user_name: who?.name ?? '' })
    return full(t)
  },
  move: async (id, teamId) => {
    await delay()
    const t = findTicket(id)
    const team = moveTo(t, teamId)
    const still = readable(t)
    return {
      id: t.id, number: t.number, team_id: team.id, team_name: team.name, status: t.status, can_still_read: still,
      notice: `Moved to ${team.name}.${still ? '' : ' It leaves your queue.'}`,
    }
  },
  sendToTriage: async (id, s) => {
    await delay()
    const t = findTicket(id)
    const suggested = s.suggestedTeamId ? teamNamed(s.suggestedTeamId) : undefined
    const from = { id: t.team_id, name: t.team_name }
    t.team_id = 'fx-triage'; t.team_name = 'Master triage'; t.team_kind = 'master_triage'
    t.status = 'open'; t.holder_id = null; t.holder_name = ''
    t.escalated_at = new Date().toISOString(); t.escalated_by = fixtureProfile.display_name
    event(t, 'sent_to_triage', {
      from_team_id: from.id, from_team_name: from.name, to_team_id: suggested?.id ?? null,
      to_team_name: suggested?.name ?? null, to_value: s.reason,
    })
    const still = readable(t)
    return {
      id: t.id, number: t.number, team_id: t.team_id, team_name: 'Master triage', status: t.status, can_still_read: still,
      notice: `Sent to Master triage.${still ? '' : ' It leaves your queue.'}`,
    }
  },
  resolve: async (id, reply) => {
    await delay()
    const t = findTicket(id)
    t.messages.push({
      id: Date.now(), kind: 'reply', author_id: ME(), author_name: fixtureProfile.display_name,
      from_submitter: t.user_id === ME(), body: reply, removed: false, created_at: new Date().toISOString(),
    })
    t.status = 'resolved'; t.resolved_at = new Date().toISOString()
    event(t, 'resolved')
    return full(t)
  },
  withdraw: async (id) => {
    await delay()
    const t = findTicket(id)
    t.status = 'resolved'; t.resolved_at = new Date().toISOString()
    event(t, 'withdrawn')
    return full(t)
  },
  setCategory: async (id, category) => {
    await delay()
    const t = findTicket(id)
    event(t, 'category_changed', { from_value: t.category, to_value: category })
    t.category = category; t.category_label = TICKET_CATEGORY_LABEL[category]
    return full(t)
  },
  seen: async () => { await delay() },
  bell: async (beforeId) => {
    await delay()
    return bellRows
      .filter((n) => beforeId === undefined || n.id < beforeId)
      .sort((a, b) => b.id - a.id)
      .map((n) => ({ ...n, payload: { ...n.payload } }))
  },
  dismissMany: async (ids) => {
    await delay()
    const now = new Date().toISOString()
    for (const n of bellRows) if (ids.includes(n.id) && n.dismissed_at === null) n.dismissed_at = now
    return bellRows.filter((n) => ids.includes(n.id)).map((n) => ({ ...n }))
  },
}

// ─── Team setup and management ─────────────────────────────────────────────
//
// The writes TeamSetup.save() and the Teams tab make (create, rename, change
// a ceiling, place or remove a member, set routes, archive). Without them
// each would fall through to the real `teamsApi`'s `fetch` against
// `VITE_API_URL` and fail with "Failed to fetch" on `/ui-shell`, stopping
// the setup wizard at its first save. These mirror the API's team-route refusals (same
// status and message) and mutate FIXTURE_TEAMS, FIXTURE_TEAM_MEMBERS and
// FIXTURE_TICKET_ROUTES (and reassign fixtureTickets off an archived or
// lite-dropped team) in place, so a save's effects are there on the next
// read -- an in-page refetch (TeamsTab reloads with `load()` after every
// write). Nothing here is written to browser storage, so it does not survive
// a hard reload, same as every other write in this module (saved filters,
// change requests, ticket state): a page navigation or `load()` shows it, a
// full reload starts the fixture over from FIXTURE_TEAMS's own seed.

const TEAM_NOT_FOUND = 'That team was not found'
const FIXED_TEAM_NAMES: Record<string, string> = { master_triage: 'Master triage', all_staff: 'All staff' }
const MAX_ACTIVE_TEAMS = 50
const MAX_TEAMS_PER_PERSON = 10
const MAX_MEMBERS_PER_TEAM = 200
// The API's plain words for a level change, from one fixed map.
const LOSES_TEXT: Record<'steward' | 'staff', string> = {
  steward: 'approve updates, edit offices directly, change the catalog or specialties, or '
    + 'open Directory history or restore points',
  staff: 'suggest updates, mark offices verified, keep personal notes, or work ticket queues',
}

let nextFixtureTeamId = 1

const activeFixtureTeams = () => FIXTURE_TEAMS.filter((t) => !t.archived)
const membersOf = (teamId: string): TeamMember[] => FIXTURE_TEAM_MEMBERS[teamId] ?? []
const isActiveQueue = (t: Team) => !t.archived
const canWorkTickets = (t: Team) => t.kind === 'master_triage' || membersOf(t.id).some((m) => !m.disabled && m.can_work)

/** A team from a path segment (`/teams/{id}`): a 404, matching `_team_or_404`. */
function findTeam(teamId: string): Team {
  const team = FIXTURE_TEAMS.find((t) => t.id === teamId)
  if (!team) throw new ApiError(404, 'Team not found')
  return team
}

/** A team from a request body (a destination, a route target): the same
 *  400 `_body_team` gives an id that does not resolve, never a 404. */
function findBodyTeam(teamId: string): Team {
  const team = FIXTURE_TEAMS.find((t) => t.id === teamId)
  if (!team) throw new ApiError(400, TEAM_NOT_FOUND)
  return team
}

/**
 * A person to place: only a brand-new placement needs one (the "Add a
 * person" list TeamsTab builds from `api.listUsers()`, i.e. `fixtureUsers`
 * itself, so this never fails from that flow). An existing member's role and
 * name live on their `TeamMember` row already -- `grantedRoleOf`/`m.name`
 * below -- because several of the fixture's own seeded members (Rosa, Dev,
 * Priya, Maureen: `FX_*_MEMBERS` in fixtureData.ts) carry no matching
 * `fixtureUsers` row of their own. Looking them up here instead of through
 * `fixtureUsers` is what lets the Teams page toggle their lead flag or
 * remove them at all.
 */
function findPerson(userId: string): CurrentUser {
  const person = fixtureUsers.find((u) => u.id === userId)
  if (!person) throw new ApiError(404, 'User not found')
  return person
}

/** A member row's granted role, off its own label -- never `fixtureUsers`
 *  (see `findPerson`'s comment). */
function grantedRoleOf(member: TeamMember): Role {
  return roleFromLabel(member.granted_role) ?? 'lite'
}

function nameTaken(name: string, exceptId?: string): boolean {
  return activeFixtureTeams().some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase())
}

/** A person's other active working teams, `_person_active_teams` (order
 *  does not matter here, only membership and ceiling). */
function personTeams(userId: string, exceptId?: string): Team[] {
  return activeFixtureTeams().filter((t) => t.id !== exceptId && membersOf(t.id).some((m) => m.user_id === userId))
}

/** Non-Masters for whom `teamId` is their only active team, `_last_team_people`. */
function lastTeamPeople(teamId: string): TeamMember[] {
  return membersOf(teamId).filter((m) => grantedRoleOf(m) !== 'owner' && personTeams(m.user_id, teamId).length === 0)
}

/** A member's `team_role`/`can_work` off the team's current ceiling and the
 *  member's own granted role, `teams_access.team_role` + `is_worker`. Clears
 *  a lead who no longer qualifies (a lead needs Basic or above). */
function refreshMemberRole(team: Team, member: TeamMember): void {
  const personRole = grantedRoleOf(member)
  const teamRole: Role = personRole === 'owner' ? 'owner' : lowerRole(personRole, (team.ceiling ?? 'lite') as Role)
  member.team_role = ROLE_LABEL[teamRole]
  member.can_work = teamRole !== 'lite'
  if (member.is_lead && RANK[teamRole] < RANK.staff) member.is_lead = false
}

/** Redraws one team's `acting_counts`, `has_lead`, `takes_tickets` and
 *  `open_tickets` off its own members and fixtureTickets -- `_team_out`'s
 *  arithmetic, kept on the object itself since the fixture has no fresh
 *  read to recompute it from. */
function recomputeTeamStats(teamId: string): void {
  const team = FIXTURE_TEAMS.find((t) => t.id === teamId)
  if (!team || team.kind === 'master_triage') return
  const members = membersOf(teamId)
  const counts: Record<string, number> = {}
  for (const m of members) { if (!m.disabled && m.team_role) counts[m.team_role] = (counts[m.team_role] ?? 0) + 1 }
  team.acting_counts = counts
  team.has_lead = members.some((m) => m.is_lead)
  team.takes_tickets = canWorkTickets(team)
  team.open_tickets = fixtureTickets.filter((t) => t.team_id === teamId && t.status !== 'resolved').length
}

/** Redraws every team's `receives` off `FIXTURE_TICKET_ROUTES`, `_team_out`'s
 *  `receives = sorted(c for c, tid in routes.items() if tid == team.id)`. */
function recomputeReceives(): void {
  for (const team of FIXTURE_TEAMS) {
    team.receives = team.kind === 'master_triage'
      ? ['access', 'bug', 'feature_request']
      : FIXTURE_TICKET_ROUTES.filter((r) => r.team_id === team.id).map((r) => r.category)
  }
}

function recomputeAllTeams(): void {
  for (const t of FIXTURE_TEAMS) recomputeTeamStats(t.id)
  recomputeReceives()
}

/** Moves a team's still-open tickets to `destination` -- the effect of
 *  dropping a team's ceiling to Lite or archiving it with somewhere chosen
 *  ("its open tickets ... go to"). No ticket event is
 *  recorded: this is the server's own reconciliation, not a person's
 *  action on the ticket. */
function reassignOpenTickets(fromTeamId: string, destination: Team): void {
  for (const t of fixtureTickets) {
    if (t.team_id === fromTeamId && t.status !== 'resolved') {
      t.team_id = destination.id
      t.team_name = destination.name
      t.team_kind = destination.kind
    }
  }
  for (const route of FIXTURE_TICKET_ROUTES) {
    if (route.team_id === fromTeamId) {
      route.team_id = destination.id
      route.team_name = destination.name
      route.to_masters = destination.kind === 'master_triage'
    }
  }
}

/** A member's acting role from their granted role and every active working
 *  team they are on (`actingFrom` in TeamSetup.tsx and teamsApi.ts's
 *  `peopleOnTeams`, kept local here rather than imported: it works from a
 *  member's own granted role, not a `fixtureUsers` row, for the same reason
 *  `grantedRoleOf` does). `exceptId`/`swapCeiling` let the preview ask "if
 *  this one team's ceiling were different" without writing it. */
function actingRoleOf(personRole: Role, userId: string, exceptId: string, swapCeiling: TeamCeiling | null): Role {
  if (personRole === 'owner') return 'owner'
  const ceilings: TeamCeiling[] = []
  for (const t of activeFixtureTeams()) {
    if (t.kind !== 'team' && t.kind !== 'all_staff') continue
    if (!membersOf(t.id).some((m) => m.user_id === userId)) continue
    const c = t.id === exceptId ? swapCeiling : t.ceiling
    if (c) ceilings.push(c)
  }
  if (ceilings.length === 0) return 'lite'
  const best = ceilings.reduce<Role>((acc, c) => (RANK[c] > RANK[acc] ? c : acc), 'lite')
  return lowerRole(personRole, best)
}

/** `GET /teams/{id}/ceiling-preview`'s own arithmetic (`_preview`): who on
 *  the team changes level (own team role, and their overall acting role
 *  through `actingRoleOf`, the same reasoning `peopleOnTeams` reads for the
 *  Teams and People screens), what they lose or gain in the API's plain
 *  words, which leads stop qualifying, and -- only dropping to Lite -- the
 *  open tickets and routed categories that need a destination. The token
 *  folds in what changed and how many members there are, so a membership
 *  change between the preview and the save (the 409 "The effect changed.
 *  Review it again." CeilingDialog and TeamSetup both handle) makes a fresh
 *  call disagree with a stale one. */
function computeCeilingPreview(team: Team, ceiling: TeamCeiling): CeilingPreview {
  const members = [...membersOf(team.id)].sort((a, b) => a.user_id.localeCompare(b.user_id))

  const people: PreviewPerson[] = []
  const leadsLost: PreviewPerson[] = []
  for (const m of members) {
    const personRole = grantedRoleOf(m)
    const isMaster = personRole === 'owner'
    const trBefore = roleFromLabel(m.team_role)
    const trAfter: Role | null = isMaster ? trBefore : lowerRole(personRole, ceiling as Role)
    const actingBefore = actingRoleOf(personRole, m.user_id, team.id, team.ceiling ?? null)
    const actingAfter = actingRoleOf(personRole, m.user_id, team.id, ceiling)
    if (trBefore === trAfter && actingBefore === actingAfter) continue
    const loses: string[] = []
    const gains: string[] = []
    for (const level of ['steward', 'staff'] as const) {
      if (RANK[actingBefore] >= RANK[level] && RANK[level] > RANK[actingAfter]) loses.push(LOSES_TEXT[level])
      if (RANK[actingAfter] >= RANK[level] && RANK[level] > RANK[actingBefore]) gains.push(LOSES_TEXT[level])
    }
    const row: PreviewPerson = {
      user_id: m.user_id, name: m.name,
      team_role_before: trBefore ? ROLE_LABEL[trBefore] : null, team_role_after: trAfter ? ROLE_LABEL[trAfter] : null,
      acting_before: ROLE_LABEL[actingBefore], acting_after: ROLE_LABEL[actingAfter], loses, gains,
    }
    people.push(row)
    if (m.is_lead && trAfter !== null && RANK[trAfter] < RANK.staff) leadsLost.push(row)
  }

  const needsDestination = ceiling === 'lite' && team.ceiling !== 'lite'
  let heldTickets: PreviewTicket[] = []
  let openTickets = 0
  let routes: string[] = []
  if (needsDestination) {
    const tickets = fixtureTickets.filter((t) => t.team_id === team.id && t.status !== 'resolved')
    openTickets = tickets.length
    heldTickets = tickets.filter((t) => t.holder_id).map((t) => ({ ticket_id: t.id, number: t.number, holder_name: t.holder_name || '' }))
    routes = FIXTURE_TICKET_ROUTES.filter((r) => r.team_id === team.id).map((r) => r.category).sort()
  }
  const signature = people.map((p) => `${p.user_id}:${p.team_role_after}:${p.acting_after}`).sort().join('|')
  return {
    team_id: team.id, team_name: team.name, from_ceiling: team.ceiling ?? null, to_ceiling: ceiling,
    people, leads_lost: leadsLost, held_tickets: heldTickets, open_tickets: openTickets, routes, needs_destination: needsDestination,
    preview_token: `${team.id}:${ceiling}:${members.length}:${signature}`,
  }
}

/** Applies a reviewed ceiling change: the new ceiling, every member's team
 *  role recomputed off it, and -- dropping to Lite -- the team's open
 *  tickets and routed categories moved to `destination`. */
function applyCeilingChange(team: Team, ceiling: TeamCeiling, destination?: Team): void {
  team.ceiling = ceiling
  team.updated_at = new Date().toISOString()
  for (const m of membersOf(team.id)) refreshMemberRole(team, m)
  if (ceiling === 'lite' && destination) reassignOpenTickets(team.id, destination)
  recomputeAllTeams()
}

function fullTeamOut(team: Team): Team {
  return { ...team, members: membersOf(team.id).map((m) => ({ ...m })) }
}

export const teamsFixtureApi: typeof teamsApi = {
  listTeams: async () => { await delay(); return FIXTURE_TEAMS.map((t) => ({ ...t })) },
  teamMembers: async (teamId) => { await delay(); return membersOf(teamId).map((m) => ({ ...m })) },

  createTeam: async (body) => {
    await delay()
    if (activeFixtureTeams().length >= MAX_ACTIVE_TEAMS) throw new ApiError(409, `A clinic can have at most ${MAX_ACTIVE_TEAMS} active teams.`)
    if (nameTaken(body.name)) throw new ApiError(409, 'A team with that name already exists.')
    const id = `fx-team-${nextFixtureTeamId++}`
    // The same array both places, like every seeded team in fixtureData.ts
    // (`FX_REFERRALS_MEMBERS` etc.): `listTeams`'s `{ ...t }` only shallow-
    // copies the team, so a later `putMember` (which pushes to
    // `FIXTURE_TEAM_MEMBERS[id]`) has to land on the very array `team.members`
    // already points at, not a second one, or a fresh read would show no one
    // on a team that plainly has people.
    const members: TeamMember[] = []
    const team: Team = {
      id, name: body.name, kind: 'team', takes_tickets: false, ceiling: body.ceiling, description: body.description || '',
      archived: false, members, acting_counts: {}, open_tickets: 0, receives: [], has_lead: false,
      updated_at: new Date().toISOString(),
    }
    FIXTURE_TEAMS.push(team)
    FIXTURE_TEAM_MEMBERS[id] = members
    return fullTeamOut(team)
  },

  updateTeam: async (teamId, body) => {
    await delay()
    const team = findTeam(teamId)
    if (team.archived) throw new ApiError(409, 'This team is archived.')
    if (body.name !== undefined && body.name !== team.name) {
      if (FIXED_TEAM_NAMES[team.kind]) throw new ApiError(409, `${FIXED_TEAM_NAMES[team.kind]} keeps its name.`)
      if (nameTaken(body.name, team.id)) throw new ApiError(409, 'A team with that name already exists.')
      team.name = body.name
      team.updated_at = new Date().toISOString()
    }
    if (body.description !== undefined && body.description !== (team.description ?? '')) {
      team.description = body.description
      team.updated_at = new Date().toISOString()
    }
    if (body.ceiling !== undefined && body.ceiling !== team.ceiling) {
      if (team.kind === 'master_triage') throw new ApiError(409, 'Master triage has no ceiling.')
      if (!body.preview_token) throw new ApiError(422, 'Review the change first.')
      if (body.preview_token !== computeCeilingPreview(team, body.ceiling).preview_token) {
        throw new ApiError(409, 'The effect changed. Review it again.')
      }
      let destination: Team | undefined
      if (body.ceiling === 'lite') {
        if (!body.destination_team_id) throw new ApiError(422, "Choose where this team's tickets and ticket kinds go.")
        destination = findBodyTeam(body.destination_team_id)
        if (destination.id === team.id || !isActiveQueue(destination)) throw new ApiError(400, TEAM_NOT_FOUND)
        if (!canWorkTickets(destination)) {
          throw new ApiError(409, `No one on ${teamLabel(destination.name) || 'that team'} can answer tickets yet`)
        }
      }
      applyCeilingChange(team, body.ceiling, destination)
    }
    return fullTeamOut(team)
  },

  ceilingPreview: async (teamId, ceiling) => {
    await delay()
    const team = findTeam(teamId)
    if (team.kind === 'master_triage') throw new ApiError(409, 'Master triage has no ceiling.')
    return computeCeilingPreview(team, ceiling)
  },

  archiveTeam: async (teamId, destinationTeamId) => {
    await delay()
    const team = findTeam(teamId)
    if (team.kind === 'master_triage') throw new ApiError(409, 'Master triage can never be archived.')
    if (team.archived) throw new ApiError(409, 'This team is already archived.')
    const stranded = lastTeamPeople(team.id)
    if (stranded.length > 0) {
      throw new ApiError(409, `This is the only team of: ${stranded.map((m) => m.name).join(', ')}. Place them on another team first.`)
    }
    const openCount = fixtureTickets.filter((t) => t.team_id === team.id && t.status !== 'resolved').length
    const hasRoutes = FIXTURE_TICKET_ROUTES.some((r) => r.team_id === team.id)
    let destination: Team | undefined
    if (destinationTeamId) {
      destination = findBodyTeam(destinationTeamId)
      if (destination.id === team.id || !isActiveQueue(destination)) throw new ApiError(400, TEAM_NOT_FOUND)
      if (!canWorkTickets(destination)) {
        throw new ApiError(409, `No one on ${teamLabel(destination.name) || 'that team'} can answer tickets yet`)
      }
    } else if (openCount > 0 || hasRoutes) {
      throw new ApiError(422, "Choose where this team's open tickets and ticket kinds go.")
    }
    team.archived = true
    team.takes_tickets = false
    team.updated_at = new Date().toISOString()
    if (destination) reassignOpenTickets(team.id, destination)
    recomputeAllTeams()
    return fullTeamOut(team)
  },

  putMember: async (teamId, userId, isLead) => {
    await delay()
    const team = findTeam(teamId)
    if (team.kind === 'master_triage') throw new ApiError(409, "Master triage has no members; its workers are the clinic's Masters.")
    if (team.archived) throw new ApiError(409, 'This team is archived.')
    const members = membersOf(team.id)
    const existing = members.find((m) => m.user_id === userId)
    // An existing member's role for the lead check comes off their own row
    // (`grantedRoleOf`), never `findPerson` -- see its comment. A brand-new
    // placement needs the real person record: the "Add a person" list is
    // built from `fixtureUsers` itself, so this never throws from that flow.
    if (existing) {
      if (isLead) {
        const roleThere = grantedRoleOf(existing)
        if (RANK[roleThere] < RANK.staff) throw new ApiError(409, 'A lead needs Basic or above on this team.')
      }
      existing.is_lead = isLead
      recomputeTeamStats(team.id)
      return { ...existing }
    }
    const person = findPerson(userId)
    if (team.kind === 'all_staff') throw new ApiError(409, 'All staff takes no new members. Place people on a team.')
    if (person.role !== 'owner' && personTeams(userId).length >= MAX_TEAMS_PER_PERSON) {
      throw new ApiError(409, `A person can be on at most ${MAX_TEAMS_PER_PERSON} teams.`)
    }
    if (members.length >= MAX_MEMBERS_PER_TEAM) throw new ApiError(409, `A team can have at most ${MAX_MEMBERS_PER_TEAM} members.`)
    if (isLead) {
      const roleThere: Role = person.role === 'owner' ? 'owner' : lowerRole(person.role, (team.ceiling ?? 'lite') as Role)
      if (RANK[roleThere] < RANK.staff) throw new ApiError(409, 'A lead needs Basic or above on this team.')
    }
    // Placing someone on a `team` kind takes them off All staff (section
    // 3.8); All staff itself takes no new members (refused above), so this
    // never fires for that kind.
    if (team.kind === 'team') {
      for (const t of FIXTURE_TEAMS) {
        if (t.kind !== 'all_staff') continue
        const others = membersOf(t.id)
        const at = others.findIndex((m) => m.user_id === userId)
        if (at !== -1) others.splice(at, 1)
      }
    }
    const created: TeamMember = {
      user_id: person.id, name: person.display_name || person.username, granted_role: ROLE_LABEL[person.role],
      team_role: null, is_lead: isLead, can_work: false, disabled: person.disabled_at !== null,
    }
    members.push(created)
    refreshMemberRole(team, created)
    recomputeAllTeams()
    return { ...created }
  },

  removeMember: async (teamId, userId) => {
    await delay()
    const team = findTeam(teamId)
    const members = membersOf(team.id)
    const at = members.findIndex((m) => m.user_id === userId)
    if (at === -1) throw new ApiError(404, 'Not a member of this team')
    const member = members[at]
    if (!team.archived && grantedRoleOf(member) !== 'owner' && personTeams(userId, team.id).length === 0) {
      throw new ApiError(409, `This is the only team of: ${member.name}. Place them on another team first.`)
    }
    members.splice(at, 1)
    recomputeAllTeams()
  },

  listRoutes: async () => { await delay(); return FIXTURE_TICKET_ROUTES.map((r) => ({ ...r })) },

  putRoutes: async (routes) => {
    await delay()
    const entries = Object.entries(routes).filter((e): e is [string, string] => typeof e[1] === 'string')
    if (entries.length === 0 || entries.length > ROUTED_CATEGORIES.length) throw new ApiError(422, 'Name at least one kind of ticket.')
    for (const [category] of entries) {
      if (!(ROUTED_CATEGORIES as readonly string[]).includes(category)) {
        throw new ApiError(422, 'Only directory and question tickets can be routed.')
      }
    }
    const targets = new Map(entries.map(([category, teamId]) => [category, findBodyTeam(teamId)] as const))
    for (const target of targets.values()) {
      if (target.archived || !canWorkTickets(target)) {
        throw new ApiError(409, `No one on ${teamLabel(target.name) || 'that team'} can answer tickets yet`)
      }
    }
    for (const [category, target] of targets) {
      const row = FIXTURE_TICKET_ROUTES.find((r) => r.category === category)
      if (row) { row.team_id = target.id; row.team_name = target.name; row.to_masters = target.kind === 'master_triage' }
    }
    recomputeReceives()
    return FIXTURE_TICKET_ROUTES.map((r) => ({ ...r }))
  },

  ticketSummary: async () => ticketsFixtureApi.summary(),
}

