import type { DerivedValues, SpecialtyMatch } from './directory'
import type { TechDetails } from './techDetails'

export type InsuranceStatus = 'accepted' | 'declined' | 'unknown'
export type Role = 'lite' | 'staff' | 'steward' | 'owner'

export interface Closure {
  closed_on: string | null
  reason: string
  notes: string
  successor_office_id: number | null
  recorded_by: string | null
  recorded_at: string | null
}

/**
 * "Usually referred by a specialist". Every specialty object the API sends carries this, or null:
 * `referred_by` names who the referral usually comes from, and `note` is the
 * one sentence the app prints, exactly `Usually referred by a specialist
 * ({referred_by})`, as quiet secondary text wherever a specialty is chosen or
 * read. The API matches the engine's list by key, or by name / also-named
 * ignoring case; the app only shows what it is sent. Absent (an older server)
 * reads the same as null.
 */
export interface SpecialistReferred {
  referred_by: string
  note: string
}

/**
 * One specialty name on a record: the name,
 * and whether it is the record's main. Present only for a Release 1 clinic;
 * a held clinic's rows omit the whole list, so they read byte-identical.
 */
export interface SpecialtyName {
  name: string
  main: boolean
  /** Set when the specialty is usually reached through a specialist. */
  specialist_referred?: SpecialistReferred | null
}

export interface Office {
  id: number
  provider_name: string
  specialty: string
  /** Several specialties, the main one first; absent means the single `specialty` text. */
  specialties?: SpecialtyName[]
  subspecialty: string
  location: string
  region: string
  /** The town the office is filed under, by id; null (or absent from an older API) when it is
   *  not filed yet -- its `location` is then its own text. */
  town?: TownId | null
  /** The other name of that town it goes by, by id, when it has one. */
  place?: PlaceAliasId | null
  phone: string
  fax: string
  new_patients: InsuranceStatus
  pedi: InsuranceStatus
  spanish: InsuranceStatus
  booking_delay: string
  notes: string
  /** The practice's own site. Empty until enrichment captures it. */
  website: string
  is_closed: boolean
  /** Present only on a closed office; null while it is open. */
  closure: Closure | null
  /**
   * The Eastern day (`YYYY-MM-DD`) an approved closing
   * takes effect, while the office is still open; null when none is
   * scheduled. Optional so an API without the field reads as none.
   */
  closing_on?: string | null
  /** Last write of any kind, including a typo fix. Not a trust signal. */
  updated_at: string | null
  /** Last time a human checked this record against the office. Null until one has. */
  verified_at: string | null
  verified_by: string | null
  insurance: Record<string, InsuranceStatus>
  /**
   * Insurance attribution: who verified the insurance answers
   * and when. One object for the whole office, or null when no plan
   * carries a date. The method is a fixed server label, never the
   * citation behind it.
   */
  /** `unconfirmed`: plans the line does not cover (no date). Absent when none. */
  insurance_verified: { method: string, verified_at: string, unconfirmed?: string[] } | null
  custom: Record<string, string>
  created_at: string
  /**
   * Why this office matched a specialty search: the tier, the reason code and the name
   * that matched. Null without a specialty query. Optional only so an Office
   * built by hand (a test, a fixture) need not spell it out; the server always
   * sends the key.
   */
  specialty_match?: SpecialtyMatch | null
  /**
   * The specialty, town and region a seeded office reads as, for display
   * only. Null for an office with no place link,
   * so those rows are unchanged.
   */
  derived?: DerivedValues | null
  /** `GET /offices` only: the office's group and practice
   *  names; null for an office with none (an independent office has no
   *  group). Absent from an older server and from every other route. */
  group_name?: string | null
  practice_name?: string | null
  /**
   * Ages seen: the office's own rows, every string built by the server
   * through the API's age formatter. Optional only so an Office built by hand (a test, a
   * fixture) need not spell them out; the server always sends the keys.
   */
  age_ranges?: AgeRangeOut[]
  /** Counted clinicians' own ranges on this office: a lead, never its answer. */
  clinician_age_ranges?: ClinicianAges[]
  /** The cell sentence: "Ages not recorded" when none. */
  ages_text?: string
  /** The search tier; null without an age query. */
  age_match?: AgeMatch | null
  /** The search row label; null without one. */
  age_match_text?: string | null
  /**
   * Where seeded ages came from: the server's one-line note -- "From this office's notes · not confirmed",
   * "... · confirmed · {date}" -- or null. Detail panel only. The note says
   * "confirmed" without the name when a person confirmed, and the person
   * rides beside it in `ages_confirmed_by`; the Ages line prints
   * "confirmed by <PersonName> · {date}" from the two.
   */
  ages_note?: string | null
  /** Who confirmed the ages `ages_note` describes, on the single-office
   *  routes only; null elsewhere, or when nobody (or a deleted account) did. */
  ages_confirmed_by?: string | null
  /**
   * The office's street: `GET /offices/{office_id}` only
   * (`OfficeRecordOut`), trimmed; null when the
   * office has none. The list and write routes never send it.
   */
  address_line?: string | null
  /**
   * `GET /offices/{office_id}` only. True when the clinic may rename this office: its
   * own, not copied from a shared directory. Absent (or false) everywhere else.
   */
  name_editable?: boolean
}

/** The direct ages write (`PATCH /offices/{id}` with the ages keys only):
 *  Advanced and Master, from a worklist preset. The flag rides only beside `[]`. */
export interface OfficeAgesPatch {
  age_ranges: AgeRangeIn[]
  age_ranges_cleared?: true
}

/** The preset keys the worklist rows carry (the API's
 *  `age_filter.PRESET_RANGES`), in no order: each row carries its own.
 *  `birth_through_18` is no longer offered; a key this client does not know draws no button
 *  (`isAgePresetKey`), so an older server's list loses it too. */
export type AgePresetKey =
  | 'children_under_18' | 'birth_through_21'
  | 'all_ages' | 'adults_18_and_over' | 'adults_65_and_over'

/** `[min_age_months, under_age_months]` for each preset key. */
export const AGE_PRESET_RANGES: Record<AgePresetKey, readonly [number, number | null]> = {
  children_under_18: [0, 216],
  birth_through_21: [0, 264],
  all_ages: [0, null],
  adults_18_and_over: [216, null],
  adults_65_and_over: [780, null],
}

export function isAgePresetKey(key: string): key is AgePresetKey {
  return Object.prototype.hasOwnProperty.call(AGE_PRESET_RANGES, key)
}

/**
 * The payload that sets an office's whole-office ages to `range` and keeps
 * every program row as it is (`set_age_ranges` replaces set by set, so a list that left a program out would delete it). `rows` are the
 * office's current rows as the editor holds them; a program row must carry
 * its `tagId`.
 */
export function wholeOfficeAgesPayload(
  rows: readonly { minAgeMonths: number; underAgeMonths: number | null; tagId?: string | null }[],
  range: readonly [number, number | null],
): AgeRangeIn[] {
  return ageRangesPayload([
    { minAgeMonths: range[0], underAgeMonths: range[1], tagId: null },
    ...rows.filter((r) => r.tagId !== undefined && r.tagId !== null && r.tagId !== ''),
  ])
}

/** One stored range as the API returns it (`AgeRangeOut` in the API's
 *  `schemas` module). `program` is the tag's name on a program row, null on an
 *  office-wide one. `tag_id`/`tag_type` name the exact tag a program row
 *  came from -- both null for an office-wide
 *  row -- so a client can match a range to its tag by id, never by name.
 *  Optional here (the live API always sends both) so an older fixture
 *  without them still type-checks; code that matches on `tag_id` reads
 *  a missing one as unmatched, same as an explicit `null`. */
export interface AgeRangeOut {
  min_age_months: number
  under_age_months: number | null
  program: string | null
  tag_id?: number | null
  tag_type?: string | null
  origin: string
  text: string
}

/** A counted clinician's ranges on an office (`ClinicianAges`). */
export interface ClinicianAges {
  provider_id: number
  full_name: string
  ranges: AgeRangeOut[]
}

/** `age_match` (the API's `age_filter.TIER_NAMES`), in the server's sort order. */
export type AgeMatch =
  | 'match' | 'likely' | 'partial' | 'via_clinician'
  | 'clinician_conflict' | 'not_recorded' | 'marked_not_pediatric'

/** The Child and Adult chips: the one age a saved search keeps. */
export type AgeBand = 'child' | 'adult'

/** One item of the `age_ranges` payload: update, add
 *  office, add offices and bulk update all carry this shape. */
export interface AgeRangeIn {
  min_age_months: number
  under_age_months: number | null
  tag_id: number | null
}

/**
 * The `age_ranges` payload for a list of editor rows: the request shape,
 * sorted the way the server's trace sorts it (office-wide first, then by
 * program, then by the lower bound), so two lists holding the same ranges
 * compare equal whatever order they were added in.
 */
export function ageRangesPayload(
  rows: readonly { minAgeMonths: number; underAgeMonths: number | null; tagId?: string | null }[],
): AgeRangeIn[] {
  return rows
    .map((r) => ({
      min_age_months: r.minAgeMonths,
      under_age_months: r.underAgeMonths,
      tag_id: r.tagId === undefined || r.tagId === null || r.tagId === '' ? null : Number(r.tagId),
    }))
    .sort((a, b) =>
      Number(a.tag_id !== null) - Number(b.tag_id !== null) ||
      (a.tag_id ?? 0) - (b.tag_id ?? 0) ||
      a.min_age_months - b.min_age_months ||
      Number(a.under_age_months === null) - Number(b.under_age_months === null) ||
      (a.under_age_months ?? 0) - (b.under_age_months ?? 0))
}

/** True when two `age_ranges` payloads hold the same ranges: "sent only
 *  when changed". */
export function sameAgeRanges(a: readonly AgeRangeIn[], b: readonly AgeRangeIn[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** A status on a grouped row: the three office values, plus "the sites of this
 *  practice do not agree". */
export type GroupStatus = InsuranceStatus | 'varies'

/**
 * Every office sharing one provider name, as a single row. Returned by
 * GET /offices/groups, never stored.
 *
 * `sites` holds the offices this row was folded from, and always only the ones
 * matching the current filters -- so the count, the drill-down and the CSV
 * export read the same list and cannot disagree with each other.
 *
 * A field left empty where `varies` names it means the sites hold different
 * values, not that nothing was recorded.
 */
export interface OfficeGroup {
  kind: 'group'
  provider_name: string
  /** Matching sites. Not the same as towns.length -- some practices run two
   *  sites in one town. */
  site_count: number
  specialties: string[]
  regions: string[]
  towns: string[]
  subspecialty: string
  phone: string
  fax: string
  booking_delay: string
  website: string
  new_patients: GroupStatus
  pedi: GroupStatus
  spanish: GroupStatus
  insurance: Record<string, GroupStatus>
  /** Field keys whose sites disagree. Insurance plans appear as
   *  `insurance:<plan>`, matching the grid's column keys. */
  varies: string[]
  /** The oldest across the sites, and null the moment one was never verified. */
  verified_at: string | null
  closed_count: number
  sites: Office[]
  /** The sites' shared Ages text, or "Varies by location" (and "age_ranges"
   *  joins `varies`). Optional for the same reason as on Office. */
  ages_text?: string
}

export interface OfficeFilters {
  name?: string
  /** Which column `name` matches. Absent means provider name. */
  search_field?: OfficeSearchField
  /**
   * Match the whole value rather than a substring. For "the other sites of
   * this practice", which is a lookup and not a search.
   */
  name_exact?: boolean
  specialty?: string
  insurances?: string[]
  subspecialties?: string[]
  /**
   * Typed tag picks as repeated `type:name` values
   * (`any:<name>` for an untyped option). AND, like `subspecialties`.
   */
  tags?: string[]
  locations?: string[]
  /** The old strict Pedi and Adults flags. The server maps them to the
   *  Child and Adult chips when no age parameter is given; this page no
   *  longer sends them. */
  adult_only?: boolean
  pedi_only?: boolean
  /**
   * The patient's age, a range in whole months: an exact
   * age sends [a, a+1) in months or [12Y, 12Y+12) in years; 90 or older sends
   * `age_from_months` 1080 alone; Child sends [0, 216) and Adult 216 alone.
   */
  age_from_months?: number
  age_under_months?: number
  spanish?: boolean
  new_patients?: boolean
  show_unknown?: boolean
  include_closed?: boolean
  sort?: OfficeSortKey
  direction?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

/**
 * Which column the free-text search box matches. Mirrors the server's
 * searchable allow-list for offices -- phone and fax are compared
 * with formatting stripped from both sides there, so what the user types does
 * not have to match how the number was entered.
 *
 * 'person' finds offices with a linked
 * person whose full name contains the term, or whose NPI equals it when the
 * term is exactly 10 digits; the server handles it before SEARCHABLE.
 */
export type OfficeSearchField = 'provider_name' | 'phone' | 'fax' | 'notes' | 'person'

/** Mirrors the server's sortable allow-list for offices. `pedi` is not in it: the Ages column keeps the key but a set of
 *  ranges has no single order. */
export type OfficeSortKey =
  | 'provider_name' | 'specialty' | 'subspecialty' | 'location' | 'region'
  | 'new_patients' | 'spanish'

/** A possible duplicate surfaced while typing a new office name. */
export interface SimilarOffice {
  id: number
  provider_name: string
  location: string
  specialty: string
  is_closed: boolean
  /** 0-1; >=0.9 means the probe is contained in the name or vice versa. */
  similarity: number
  /** Why this row matched: the row's right-hand words. */
  reason: 'same_name' | 'same_name_different_suite' | 'same_address' | 'name_contains' | 'similar_name'
  /** Building number and street, and the suite if there is one. */
  address_line: string
}

/** A vocabulary entry a joint or look-alike points at (the live wire shape). */
export interface VocabularyRef {
  key: string
  canonical: string
}

/** A look-alike entry: a ref that also names its own kind. */
export interface VocabularyLookAlike extends VocabularyRef {
  kind: string
}

/** One `GET /vocabulary/suggest` match. */
export interface VocabularyMatch {
  key: string
  canonical: string
  kind: string
  rule: string
  matched: string
  stands_for: VocabularyRef[]
  /** A plain string on the wire (`""` when the entry carries no note). */
  note: string
  look_alikes: VocabularyLookAlike[]
  /** True for the entry the typed text names exactly (joint entries included). */
  exact: boolean
}

/** The live `GET /vocabulary/suggest` envelope. */
export interface VocabularySuggestOut {
  kind: string
  q: string
  matches: VocabularyMatch[]
}

/** The `kind` `GET /vocabulary/suggest` accepts. */
export type VocabularySuggestKind =
  | 'specialty' | 'subspecialty' | 'procedure' | 'condition' | 'test' | 'service' | 'tag'

/** The server reports the unpaginated match count in X-Total-Count. */
export interface OfficePage {
  rows: Office[]
  total: number
}

/** One pin of `GET /offices/points`: the office's id and its map point
 *  (WGS 84 degrees). The office read itself carries no point. */
/** Where the search map opens before any search (`GET /offices/home`): the box around the clinic's own placed
 *  offices, `[[west, south], [east, north]]`, or null when none is placed. A box, never an office's point. */
export interface MapHome {
  bounds: [[number, number], [number, number]] | null
}

export interface OfficePoint {
  /** The office's street line with its unit, when the route sends one. The
   *  map's rows, card and shared-building pins read it; without it they fall
   *  back to the office's own `address_line`, which list rows do not carry. */
  address?: string
  /** The center of the office's town, when the route sends one. The map
   *  measures distances from it until the person moves the starting point;
   *  without it, from the middle of the answered points. */
  townCenter?: { lat: number; lon: number }
  id: number
  lat: number
  lon: number
}

/**
 * The map's answer for one search: the pins for the list's offices that have
 * a point, the list's own total for the same filters (`X-Total-Count`,
 * offices without a point included) and how many of those have no point
 * (`X-Unplaced-Count`).
 */
export interface OfficePointsPage {
  points: OfficePoint[]
  total: number
  unplaced: number
}

/** `GET /offices/points` answered 404: the organization's map switch is off,
 *  so the map does not exist for it. */
export interface NoMap {
  readonly noMap: true
}

/** A map box, `[west, south, east, north]` in degrees, west of east and south
 *  of north (a box across the antimeridian is refused by the API). */
export type MapBox = readonly [number, number, number, number]

/**
 * A page of grouped rows. `total` counts practices and `siteTotal` counts the
 * offices inside them -- the grid shows both, so a user can see that grouping
 * folded the list rather than filtered it.
 */
export interface OfficeGroupPage {
  rows: OfficeGroup[]
  total: number
  siteTotal: number
}

export interface ValueSuggestion {
  value: string
  similarity: number
}

/** A value a pending request would introduce that the directory lacks. */
export interface NewValue {
  field: string
  value: string
  kind: 'specialty' | 'subspecialty' | 'location' | 'region' | 'insurance'
  suggestions: ValueSuggestion[]
  /** Other pending requests proposing this same value. */
  also_pending: number
}

export interface AffectedOfficeChange { field: string; before: string; after: string }

/** One office a request touches, and what would actually change for it. */
export interface AffectedOffice {
  id: number
  provider_name: string
  location: string
  changes: AffectedOfficeChange[]
}

/**
 * One site of a multi-location practice, as carried in an `add_offices`
 * payload. Mirrors how the API normalizes the sites of a change request.
 */
export interface ChangeRequestSite {
  location: string
  region: string
  /** The site's town by id, and the other name it goes by. */
  town?: TownId
  place?: PlaceAliasId | null
}

/**
 * One site as the app sends it in an `add_offices` payload: the town by id,
 * with the street and website only when typed. The API fills in the rest.
 */
export interface ChangeRequestSiteIn {
  location: string
  town: TownId
  place?: PlaceAliasId
  address_line?: string
  website?: string
}

/**
 * Field values, plus the site list an `add_offices` request adds. Everything
 * the server doesn't recognize as an office field is read as an insurance plan
 * name, so `locations` is the one reserved key.
 */
export type ChangeRequestPayload = Record<string, string | number | string[] | ChangeRequestSite[] | ChangeRequestSiteIn[] | AgeRangeIn[] | boolean>

/**
 * One target office's proposed age set (the API's
 * `ProposedAgesOut` response model): `before` and `after` in the server's own formatted
 * words (the API's age formatter), never the change note's
 * "Adds:"/"Removes:" free text, so the review queue needs no payload
 * parsing. `office_id` is null for a site an add-office/add-offices request
 * would create -- there is no office yet to load a `before` from.
 */
export interface ProposedAgesOut {
  office_id: number | null
  provider_name: string
  location: string
  before: string
  after: string
}

/**
 * One checked field, as the clinic sees it. Mirrors
 * the API's `VerificationFieldOut` response model: the field, the check's
 * verdict (`verified`, `differs`, `could_not_verify`), and the value read
 * from the public page. Never a quote, a URL, a reason code, a page title
 * or a source.
 */
export interface VerificationField {
  field: string
  /** `verified | differs | could_not_verify | clinic_reported`. */
  status: string
  /** The checked value. */
  value: string
  /** What the request typed for this field. Empty or absent on an older
   *  result; the panel then reads the payload. */
  typed?: string
  /** `clinic_reported` only: the month another clinic reported it,
   *  `YYYY-MM`, never a day. */
  reported_month?: string | null
}

/** A reviewer's choice for one checked field, sent on approve
 *  as `{ take: { <field>: choice } }`. Never a value: the server copies the
 *  stored checked value itself. */
export type TakeChoice = 'verified' | 'typed'

/**
 * The request's check, when it has a verify job. Mirrors
 * `VerificationOut`: the job state, the check's return (`checked_at`, null
 * until the job returns), and one entry per stored result. The API omits
 * the key entirely when the request has no job.
 */
export interface ChangeRequestVerification {
  state: string
  checked_at: string | null
  /** Past the window with no check back. The panel says "Not
   *  checked yet" and Approve opens again. Absent on an older server. */
  late?: boolean
  /** The credit line's day (`YYYY-MM-DD`, Eastern). The
   *  credit prints this, never `checked_at`; null until the check is back. */
  credit_date?: string | null
  /** The engine had nothing to compare this with (it is
   *  not late, and carries no reason code). The panel says "Not checked";
   *  `unchecked` wins over `late` if a server sends both. */
  unchecked?: boolean
  fields: VerificationField[]
  /** An `add_offices` request only. One entry per
   *  location, in site order, each with that location's own check. Site 0
   *  also stays at the top level. Absent on any other request. */
  sites?: VerificationSite[]
}

/** One location's check on an `add_offices` request (`sites[]` above). */
export interface VerificationSite {
  site_index: number
  town: string
  verification: Omit<ChangeRequestVerification, 'sites'>
}

export interface ChangeRequest {
  id: string
  /** bulk_update, and add_offices once approved: every office it covers. */
  office_ids: number[]
  /** Per-office effect; populated while Pending. */
  affected: AffectedOffice[]
  /** The offices this request covers, named rather than numbered -- present
   *  whether the request is pending or already decided. */
  offices: HistoryOfficeRef[]
  /** The proposed age set for every target office of a request that touches
   *  ages; empty when the request carries no age
   *  fields, or once it is decided (populated only while Pending, like
   *  `affected` above). Optional here (the live API always sends it, `[]`
   *  when there is nothing to show) so an older fixture without it still
   *  type-checks; code reads a missing one as `[]`. */
  proposed_ages?: ProposedAgesOut[]
  /** Populated only while Pending; computed server-side per read. */
  new_values: NewValue[]
  change_type: string
  office_id: number | null
  payload: ChangeRequestPayload
  changes_summary: string
  status: 'Pending' | 'Approved' | 'Rejected'
  submitted_by: string
  processed_by: string | null
  processed_at: string | null
  /** Why a steward rejected it, in their own words. Empty string when they left
   *  it blank -- rejecting never requires one. Meaningless while Pending. */
  rejection_reason: string
  created_at: string
  /** For a pending request, how many stored values would change if it were
   *  approved now; for an approved one, the recorded count; null for legacy
   *  and rejected rows. */
  changed_count?: number | null
  /** The check, present only when the request has a verify
   *  job. Optional so a request built by hand (a test, an older fixture)
   *  need not spell it out; the server omits the key when there is no job. */
  verification?: ChangeRequestVerification
  /** On `/change-requests/mine` only, for a request with a
   *  check: one of four fixed sentences, printed as the API wrote it. */
  state_line?: string | null
}

/* --- Directory history -----------------------------------------------------
 *
 * Mirrors the API's read models. Everything here is
 * server-built from rows that already exist; none of it is ever sent back.
 */

/** 'applied' is a direct edit by a steward+ account -- it never went through
 *  review, so it is neither approved nor rejected, just recorded. */
export type HistoryOutcome = 'approved' | 'rejected' | 'applied'

/** The change types the API accepts for history. */
export type HistoryChangeType =
  | 'update' | 'bulk_update' | 'add_office' | 'add_offices'
  | 'close_office' | 'reopen_office' | 'direct_edit' | 'harvest_apply'
  | 'clinic_seed' | 'clinic_list'

/** An office a history event touches, named rather than numbered. */
export interface HistoryOfficeRef {
  id: number
  provider_name: string
  location: string
}

/**
 * One field a decided request set.
 *
 * There is deliberately no `before`: nothing records the value a field held at
 * the moment a request was approved, and a steward's direct edit leaves no
 * request behind at all — so a reconstructed previous value would be plausible
 * rather than true. `after` against `current` is honest at both ends.
 *
 * `current` and `still_applies` are null on the org-wide changelog, where a
 * single row can span fifty offices and one "current value" would be arbitrary.
 */
export interface HistoryChange {
  field: string
  /** `ages`: an `age_ranges` key, rendered by the server through the API's
   *  `ages` module ("Not recorded" for an empty set), never a plan. */
  kind: 'field' | 'insurance' | 'ages'
  after: string
  current: string | null
  still_applies: boolean | null
}

/** One site of a multi-location practice an `add_offices` request created. */
export interface HistorySite {
  location: string
  region: string
}

/** The closure metadata a close/reopen request carried. */
export interface HistoryClosureDetail {
  closed_on: string | null
  reason: string
  notes: string
  successor_office_id: number | null
  /** An approved closing whose day was ahead carries it
   *  (`YYYY-MM-DD`), and once applied `applied_by` ("Data hygiene engine"). */
  takes_effect_on?: string | null
  applied_by?: string | null
  /** The closing day ended without closing the office:
   *  "cancelled" by a steward, or "dropped" (closed another way first, or the
   *  office left the clinic); null otherwise. `takes_effect_on` stays. */
  schedule_ended?: 'cancelled' | 'dropped' | null
}

/** Where one harvested value came from: the official page, and how it was matched. */
export interface HistoryProvenanceSource {
  field: string
  url: string
  title: string
  method: string
}

/**
 * Who collected, checked and applied a harvest fill, and its sources, as
 * older API versions sent it to every reader.
 * The app reads only its day from it: no name, trial or page in it is ever
 * shown to a clinic user.
 */
export interface HistoryProvenance {
  collector: string[]
  checker: string[]
  applied_by: string
  applied_on: string
  trial: string
  sources: HistoryProvenanceSource[]
}

/**
 * What the API sends a clinic reader about an engine fill: the engine and
 * the day, nothing else. The full provenance
 * stays in the database.
 */
export interface HistoryEngineProvenance {
  method: string
  verified_at: string | null
}

export interface HistoryEvent {
  id: string
  change_type: string
  outcome: HistoryOutcome
  submitted_at: string
  decided_at: string | null
  /** Display names, as the review queue shows them. Never an email address. */
  submitted_by: string
  decided_by: string | null
  /** A direct edit's is the plain "Edited directly": the reader adds
   *  "by <PersonName>" from `submitted_by` and its badge. */
  summary: string
  offices: HistoryOfficeRef[]
  /** What the request covered — can exceed offices.length if one was removed since. */
  office_count: number
  changes: HistoryChange[]
  sites: HistorySite[]
  closure: HistoryClosureDetail | null
  /** Why a steward rejected it. Empty string when they left it blank, and
   *  meaningless on anything that was not rejected. */
  rejection_reason: string
  /** Set on a harvest fill only: the engine and the day, or null. An older
   *  API may send the full provenance shape, or nothing at all, so read it
   *  as optional. */
  provenance?: HistoryEngineProvenance | HistoryProvenance | null
}

export interface HistoryPage {
  total: number
  events: HistoryEvent[]
}

export interface OfficeVerification {
  verified_at: string | null
  verified_by: string | null
}

// ─── Stewardship worklists ────────────────────────────────────────────────

export type WorklistSectionName =
  | 'no_town' | 'town_unmatched' | 'no_insurance' | 'ages_to_confirm'
  // The fifth list: one row per office that still carries a retired specialty name.
  | 'labels_to_decide'

export interface WorklistItem {
  office_id: number
  provider_name: string
  location: string
  specialty: string
  updated_at: string
}

export interface WorklistSection {
  total: number
  items: WorklistItem[]
}

/**
 * A row of "Ages to confirm" (`AgesWorklistItem`): the office, its Ages text and the one-tap preset keys in the
 * editor's specialty-aware order.
 */
export interface AgesWorklistItem extends WorklistItem {
  ages_text: string
  presets: string[]
}

export interface AgesWorklistSection {
  total: number
  items: AgesWorklistItem[]
}

/**
 * "Labels to decide": the offices that
 * still carry a retired specialty name -- as a token of their subspecialty
 * text, an office label, or a linked person's label.
 */
export interface LabelsWorklistSection {
  total: number
  items: WorklistItem[]
}

export interface QualityWorklists {
  no_town: WorklistSection
  town_unmatched: WorklistSection
  no_insurance: WorklistSection
  /** Always sent; in the shared directory it reports 0. */
  ages_to_confirm: AgesWorklistSection
  /**
   * The Data quality section "Labels to decide" lists the open ones. In the
   * master it reports 0, because `specialty_label_left` is never raised
   * there. Optional only so an older caller (a dev fixture, an older mock)
   * need not spell it out; the server always sends the key.
   */
  labels_to_decide?: LabelsWorklistSection
}

/** One office's trail, plus the state that trail produced. */
export interface OfficeHistory extends HistoryPage {
  office: HistoryOfficeRef
  is_closed: boolean
  verification: OfficeVerification
  closure: Closure | null
  /** The approved closing still ahead, or null. */
  scheduled_closure?: ScheduledClosure | null
}

/** An approved closing that takes effect on a later Eastern day. */
export interface ScheduledClosure {
  closing_on: string
  approved_by: string | null
  approved_at: string | null
}

export interface HistoryFilters {
  change_type?: HistoryChangeType | ''
  status?: HistoryOutcome | ''
  office_id?: number
  limit?: number
  offset?: number
}

export interface InsurancePlan {
  id: number
  name: string
  sort_order: number
}

export interface CustomColumn {
  id: number
  name: string
}

export interface LocationMapping {
  id: number
  town: string
  region: string
  /** GET /catalog/locations only: the one active town of that name in the
   *  org, or null when there is none or the name is ambiguous. */
  town_id?: number | null
}

/**
 * A location filter value is a
 * typed id. `town:<geoid>` (a town on the official town list),
 * `county:<fips5>` (a county; a planning region in Connecticut),
 * `place:<geoid>:<key>` (another name of that town, "Whiteaker (Eugene)";
 * `<key>` with spaces as `-`), `area:<id>` (the clinic's own area). Any other
 * value is legacy text, still answered.
 */
export type PlaceKind = 'town' | 'county' | 'place' | 'area'
/** A Census town (`town:<geoid>`), or a town the clinic keeps as typed (`own:<its towns row id>`). */
export type TownId = `town:${string}` | `own:${string}`
export type CountyId = `county:${string}`
export type PlaceAliasId = `place:${string}`
export type AreaId = `area:${string}`
export type PlaceId = TownId | CountyId | PlaceAliasId | AreaId

/** One choice of the "Town or county" picker (`GET /catalog/places`). */
export interface PlaceOption {
  id: string
  kind: PlaceKind
  /** As the clinic reads it: "Eugene", "Berwick, Adams County",
   *  "Whiteaker (Eugene)", "Jefferson, WI" (the state only when the name repeats
   *  across the clinic's states). */
  label: string
  /** Two letters ("WI"); an area spanning states may send ''. */
  state: string
  /** A town's or place's county id ("county:41039" or the bare fips). */
  county_id?: string | null
  /** A place's town id ("town:4103907000"). */
  parent?: string | null
  /** Offices picking this finds (the same function as the filter). */
  count: number
  /** The clinic's own town row id, when the API sends it (demand events). */
  town_id?: number | null
}

/** `GET /catalog/places`: the options, and how each asked-for legacy text
 *  value maps to typed ids (`?legacy=a&legacy=b`). */
export interface PlacesResponse {
  options: PlaceOption[]
  legacy: Record<string, string[]>
}

/** One town inside an area, as `/catalog/areas` reads it. */
export interface PlaceAreaTown {
  /** Typed id ("town:4103907000"). */
  id: string
  /** As the clinic reads it ("Eugene", "Berwick, Adams County"). */
  label: string
  /** Two letters ("WI"). */
  state: string
  county_id: string | null
}

/** An area as `GET /catalog/areas` reads it: the clinic's own named group of towns. */
export interface PlaceArea {
  /** Typed id ("area:7"), the same one the Search filter takes. */
  id: string
  /** The number the write routes take (`PATCH /catalog/areas/{area_id}`). */
  area_id: number
  name: string
  towns: PlaceAreaTown[]
}

/** `POST /catalog/areas`: a name (1 to 60 characters) and typed town ids. */
export interface PlaceAreaCreate {
  name: string
  towns: string[]
}

export type PlaceAreaUpdate = Partial<PlaceAreaCreate>

/**
 * An office write may name its town by id and, optionally, the other name
 * it goes by, beside the location text. The API sets the location text
 * from them.
 */
export interface OfficeTownWrite {
  town?: TownId
  place?: PlaceAliasId | null
}

/** The office create/update body: the office fields plus the town by id. */
export type OfficeWriteBody = Partial<Office> & OfficeTownWrite

export interface ValueCount {
  value: string
  count: number
  /** GET /specialties only: the catalog row's id, or null for a value only
   *  office text carries. */
  id?: number | null
  /** GET /specialties and /subspecialties: the quiet "Usually referred
   *  by a specialist" note's source, or null. */
  specialist_referred?: SpecialistReferred | null
}

/**
 * What the empty directory
 * holds, for Search's start page only (`GET /directory/filter-counts`).
 * Counts only: no office row, no source field. Each count is a search with
 * only that one criterion (through the same office query `/offices` reads),
 * under the page's own Taking modifier, so a count and the list it opens
 * cannot disagree. Specialty is counted here too: the
 * `GET /specialties` route counts every office whatever the toggles, so the
 * start page reads its Specialty counts from this answer. Tags keep the
 * counts their own route returns; they are not repeated here.
 */
export interface FilterCounts {
  /** One row per insurance plan, keyed by the plan name the filter sends:
   *  the offices that accept it. */
  insurances: FilterCountRow[]
  /** One row per town. `value` is the town as the Town or county picker holds it. */
  towns: FilterCountRow[]
  /** One row per county (region). `value` is the raw region the filter is sent. */
  counties: FilterCountRow[]
  /** One row per "Town or county" option, `value` its typed id
   *  ("town:4103907000"), under the same toggles. Absent from an older API. */
  places?: FilterCountRow[]
  /** One row per specialty option, keyed by the value the filter sends: the
   *  offices a search for that specialty alone finds, under the same toggles
   *  and the same closed-office rule as the other counts. */
  specialties: FilterCountRow[]
  /** Offices the Taking new patients chip keeps. */
  new_patients: number
  /** Offices recorded as taking new patients (accepted only, never the unknown
   *  ones the "or not recorded" toggle lets in), under the same closed-office
   *  rule. -1 when an older API leaves it out. */
  new_patients_taking: number
  /** Offices with Spanish spoken. */
  spanish: number
  /** The closed offices Include closed would add (this org, closed, not
   *  ledgered): never the size of the open list with them mixed in. */
  include_closed: number
}

/** One option's count, keyed by the value its filter sends. */
export interface FilterCountRow {
  value: string
  count: number
  id?: number | null
  /** The Specialty rows only: see `SpecialistReferred`. */
  specialist_referred?: SpecialistReferred | null
}

/** The page's standing toggles the counts are taken under (Taking, its
 *  "or not recorded", Include closed): never criteria, so a count is exactly
 *  what picking that one option shows. */
export interface FilterCountsQuery {
  new_patients?: boolean
  show_unknown?: boolean
  include_closed?: boolean
}

export interface Snapshot {
  id: string
  action: string
  description: string
  created_by: string | null
  created_at: string
}

export interface PersonalNote {
  id: number
  text: string
  created_at: string
  /** Null until the note is actually edited — "never touched", not "written then". */
  updated_at: string | null
}

/** A note plus the office it hangs off, for the cross-office management list. */
export interface PersonalNoteWithOffice extends PersonalNote {
  office_id: number
  provider_name: string
  specialty: string
  location: string
  office_is_closed: boolean
}

/**
 * Free-form, feature-namespaced client preferences saved on the account, so
 * they follow a person across devices instead of living in localStorage.
 * Mirrors the `ui_prefs` column of the API's users table — additive and nullable,
 * so a key this client doesn't know about yet just rides along unread.
 */
export interface UiPrefs {
  /**
   * The Search grid's opt-in column picker: which columns, beyond the fixed
   * default set, an account has chosen to show. Absent or empty means "no
   * preference saved" — the grid falls back to the defaults. See
   * src/lib/columns.tsx, which owns the actual column vocabulary.
   */
  search_columns?: string[]
  /**
   * Whether the Search grid collapses each practice to one row. 'practice'
   * groups on the provider name; 'none', or absent, is the ungrouped grid.
   *
   * A named mode rather than a boolean, so a coarser grouping -- by health
   * system, if a curated affiliation ever lands -- is another value here
   * instead of a second preference that could contradict this one.
   *
   * 'organization' is that coarser value: the Organizations view, read
   * through `useSearchViewPref`. The API
   * bounds only the size of `ui_prefs`, never these values.
   */
  search_group_by?: 'practice' | 'none' | 'organization'
  /**
   * Search results layout: 'cards' (the default) or 'list'.
   * Read through useSearchLayoutPref; anything but 'list' reads as cards and is
   * never written back.
   */
  search_layout?: 'cards' | 'list'
  /**
   * dark | light | system -- which theme the app paints, or follow the OS.
   * Mirrored into the browser (SettingsProvider) so the boot script can paint
   * it before a session exists; absent means "no choice", and the browser's
   * own default (dark) stands. See src/lib/uiPrefs.ts.
   */
  appearance?: 'dark' | 'light' | 'system'
  /** side | top -- the shell's chrome. Mirrored the same way as `appearance`. */
  navigation?: 'side' | 'top'
  /** The guided tour's progress (lib/tutorial.ts). */
  tour?: TourPref
}

/**
 * Where a person is in the guided tour. `chapter` is where it resumes;
 * `paused_at` holds a pause until the next sign-in; `finished_at` ends the
 * required first run for good (`skipped` when the skippable mode's Skip
 * ended it). ISO timestamps.
 */
export interface TourPref {
  chapter?: string | null
  paused_at?: string | null
  finished_at?: string | null
  skipped?: boolean
}

export interface CurrentUser {
  id: string
  username: string
  /** Optional real contact email -- not used for login, for future use only. */
  email: string | null
  display_name: string
  role: Role
  /** Null until they dismiss the first-run walkthrough — that's what triggers it. */
  tutorial_dismissed_at: string | null
  /** Set while the account is suspended. Null is active, which is every account
   * until a Master disables one. Distinct from deletion, which is irreversible. */
  disabled_at: string | null
  /**
   * The idle limit the API applies to this session, in minutes (normally the standard 60). Only on /me; absent on
   * an older API, which then keeps the person's own idle choice.
   */
  session_idle_minutes?: number
  /** Whether this deployment requires a second factor. Server configuration, not
   * a property of the person — it arrives on /me so the client never keeps its
   * own copy of the setting and the two cannot disagree. Only present on /me;
   * the user list does not carry it. */
  mfa_required?: boolean
  /**
   * The signed-in organization's own routing label, name and purpose
   * (`MeOrgOut`). `code` is null until the organization is given one.
   * Absent on an older API -- `/me` without `org` still renders, with
   * unprefixed routes. Only present on /me.
   */
  org?: { code: string | null; name: string | null; purpose: string } | null
  /** Saved UI preferences (column picker, etc). Only present on /me — see
   * the API's UserOut/MeOut split; the Master-only user list doesn't carry it. */
  ui_prefs?: UiPrefs | null
  created_at: string
  /**
   * What this person acts as right now:
   * the granted `role`, capped by the highest ceiling among their active
   * teams, Lite on no team, never capped for a Master. Derived by the server
   * on every `/me` and never stored. Only present on `/me`; absent on the
   * user list, where `hasRole` falls back to `role`. The server is the control; the client
   * reads this for what it offers and how it labels a level.
   */
  acting_role?: Role | null
  /** The person's active teams, from `/me` only (`MeTeamOut`). */
  teams?: MyTeam[]
  /**
   * True for a Release 1 clinic, absent otherwise. The app shows the
   * Release 1 screens only when this is exactly true; a held clinic keeps
   * the earlier screens (plus the duplicate reasons + Street box).
   */
  release1?: boolean
  /**
   * True exactly when this clinic's check jobs read the lead
   * keys (clinics with verification on). The "Part of a group"
   * block shows only when this is exactly true.
   */
  leads_on?: boolean
  /**
   * True only for a held clinic with the
   * typed-tags switch on (`/me` omits the key otherwise). Read only through
   * `showsTagTypes` (the Search Tags filter and TagPill type words); the
   * panel, wizard, bulk drawer and results stay on `release1`.
   */
  tag_types?: boolean
  /**
   * The organization's map switch (`map_view` on `/me`). The map shows beside
   * the list only when this is exactly true (`src/map/access.ts`);
   * `GET /offices/points` answers 404 while it is false. Absent on an API
   * without the map, which then shows no map.
   */
  map_view?: boolean
}

/** The three ceilings a team may carry ("Up to Basic"). Master is never a
 *  ceiling, so a clinic can never lock itself out of its own setup. */
export type TeamCeiling = 'lite' | 'staff' | 'steward'

/**
 * One of the signed-in person's teams, as `/me` sends it (the API's
 * `MeTeamOut` response model): `ceiling` and `team_role` are role values
 * (`'staff'`), not labels. `name` is `''` once it was cleared; the
 * screens print "Unnamed team (name removed)" through `teamLabel`.
 */
export interface MyTeam {
  id: string
  name: string
  ceiling: TeamCeiling | null
  /** The level this person works at on this team: the lower of their granted
   *  role and the ceiling. */
  team_role: Role | null
  is_lead: boolean
  /** Whether the team has a ticket queue someone can work. */
  has_queue: boolean
}

/** 'email' provisions exactly like 'link' -- same sign-in identity, same
 * one-time setup link -- and the server emails the link to the (required)
 * contact address instead of leaving delivery to the Master. */
export type Provisioning = 'password' | 'link' | 'email'

/** Response from creating a user -- carries exactly one of the two one-time
 * secrets (null when the account already existed and couldn't be resolved,
 * or when email-invite provisioning is enabled server-side). */
export interface CreatedUser extends CurrentUser {
  temporary_password: string | null
  setup_link: string | null
  /** Email provisioning only: whether the invite actually went out. False
   * means fall back to handing over `setup_link` by hand; null means no email
   * was involved. */
  email_sent: boolean | null
}

export interface UpdatedUser extends CurrentUser {
  /** True only when the change moved the account's sign-in name — a username
   * change on an account that signs in by username. Accounts created under the
   * older email invite sign in with their address, so renaming one leaves this
   * false and there is nothing to tell them about signing in. */
  sign_in_name_changed: boolean
}

export interface LogRow {
  id: number
  event_type: string
  details: Record<string, unknown>
  created_at: string
  user_id: string | null
  user_email: string | null
}

export interface LogsPage {
  total: number
  rows: LogRow[]
}

/** Which free-text field a flagged item came from. Subjects are separate from
 *  messages because they are separate rows to fix. */
export type PhiKind = 'note' | 'ticket_subject' | 'ticket_message'

export interface PhiFlaggedItem {
  kind: PhiKind
  /** Note and message ids are numbers; a ticket id is a uuid string. */
  id: number | string
  author: string
  /** The office a note is attached to, or a ticket's filing date -- never a
   *  ticket subject, which is itself free text this check runs against. */
  reference: string
  reference_id: string
  created_at: string
  /**
   * Rule names and the label for each, index-aligned, in the order the
   * heuristic defines them. What matched -- `samples` and `text` -- is never
   * sent here: this screen says what kind, never what it was.
   * Refuse-at-the-door plus the daily sweep do the work a human reviewer
   * approving a redaction would otherwise do.
   */
  rules: string[]
  labels: string[]
}

/**
 * One thing the API's daily sweep cleared. Never the matched
 * text, same as `PhiFlaggedItem` -- only which field, whose office (when the
 * field has one), and which rules matched.
 */
export interface PhiRemoval {
  when: string
  /** "office_notes", "ticket_message", and so on -- a source key, not a
   *  sentence; the screen renders it through its own label map. */
  source: string
  field_label: string
  /** Absent for a removal with no single office -- a ticket subject or body. */
  office: { id: number; name: string } | null
  rules: string[]
  labels: string[]
}

export interface PhiReviewPage {
  total: number
  items: PhiFlaggedItem[]
  /** Rows read per source. Absent for a source the `kind` filter skipped, which
   *  is how the empty state tells "found nothing" from "did not look". */
  scanned: Partial<Record<PhiKind, number>>
  /** False when a source hit its per-request ceiling, so the report says "clean
   *  as far as we looked" rather than "clean". */
  complete: boolean
  rules: string[]
  /** The organization's most recent sweep clears, newest first, capped at 100
   *  by the server -- `removals_total` carries the true count the same way
   *  `office_count` does for a bulk change-request decision. */
  removals: PhiRemoval[]
  removals_total: number
}

export interface SavedFilterPayload {
  name: string
  specialty: string[]
  subspecialties: string[]
  insurances: string[]
  locations: string[]
  /** Old saved searches only: translated to the Child and Adult chips on
   *  apply, and never written again. */
  adult_only?: boolean
  pedi_only?: boolean
  /** The one age a saved search keeps: the Child or Adult band, never an
   *  exact age (the server refuses one in fixed words). */
  age_band?: AgeBand | null
  spanish: boolean
  new_patients: boolean
  show_unknown: boolean
  /**
   * A real filter, so it is saved with the preset: otherwise applying a
   * preset would leave it at whatever the previous search set, and the same
   * preset would return different counts depending on what came before it.
   * Optional because older rows don't carry the key; absent reads as false,
   * the default.
   */
  include_closed?: boolean
  /**
   * Which field `name` searches. Optional for the same reason include_closed
   * is: filters saved before the selector existed don't carry the key, and
   * absent has to read as the provider name they were saved against.
   */
  search_field?: OfficeSearchField
}

export interface SavedFilter {
  id: number
  name: string
  filters: SavedFilterPayload
  created_at: string
}

/**
 * Mirrors the API's list of notification types. The API refuses
 * anything outside that set, so a value arriving here is one of these -- but
 * NotificationsProvider still skips anything it has no rendering for rather
 * than showing an empty toast.
 */
export type NotificationType =
  | 'change_request_approved'
  | 'change_request_rejected'
  | 'ticket_reply'
  | 'ticket_status_changed'
  /**
   * The daily patient-information sweep cleared a field (the API's
   * `phi_sweep` module). Sent to the field's author where one exists, or to the
   * clinic's Masters for a shared field. The payload never carries the text
   * that matched, only which field, whose office, and which rule labels.
   */
  | 'phi_removed'
  /**
   * Addressed to Master accounts rather than to whoever's work it concerns:
   * an account created, a role changed, a snapshot restored, or a burst of
   * refused requests from one client. Written by the API's security alerts, which
   * also writes the sentence — see `summary` below.
   */
  | 'security_alert'
  /**
   * A request's check came back. Payload
   * `{ request_id, change_type, offices: [name], office_count, author_name:
   * "Data hygiene engine", text }`; the bell prints `text` as written and
   * signs it from `author_name`.
   */
  | 'request_checked'
  | TicketTeamNotificationType

/**
 * The five ticket and team notification types (in the API's
 * `NOTIFY_TYPES` too). Listed once here so every screen spells them one way.
 *
 * `lib/deepLinks.ts` is `satisfies Record<NotificationType, ...>`, so each
 * type in the union needs a link there, or `tsc -b` fails.
 */
export const TICKET_TEAM_NOTIFICATION_TYPES = [
  'ticket_new', 'ticket_moved_in', 'ticket_escalated', 'ticket_assigned', 'team_access_changed',
] as const
export type TicketTeamNotificationType = (typeof TICKET_TEAM_NOTIFICATION_TYPES)[number]

/**
 * Named `AppNotification` rather than `Notification` on purpose: the latter is
 * a DOM global (the Web Notifications API), and shadowing it in a shared types
 * module makes every later `Notification` in the codebase ambiguous to read.
 */
export interface AppNotification {
  id: number
  type: NotificationType
  /**
   * Free-form on the server, so every field is optional here. The shape below
   * is what the API's change-request routes write for a decision: `offices` is
   * capped at five names by the server, with `office_count` carrying the true
   * total so a bulk decision can say how many it really covered.
   */
  payload: {
    request_id?: string
    change_type?: string
    outcome?: string
    offices?: string[]
    office_count?: number
    reason?: string
    // Ticket notifications (the API's ticket routes write these).
    ticket_id?: string
    subject?: string
    author_name?: string
    /** `request_checked`: the sentence, as the API wrote it. */
    text?: string
    reopened?: boolean
    previous?: string
    current?: string
    // Patient-information sweep notices (phi_removed; the API's `phi_sweep`
    // module writes these). Never the matched text -- only which field, whose office,
    // and which rules. `count`/`labels` alone (no `field_label`) is the
    // volume-capped summary notice ("N more items were removed").
    source?: string
    field_label?: string
    office_id?: number
    office_name?: string
    ticket_filed?: string
    rules?: string[]
    labels?: string[]
    removed_at?: string
    count?: number
    // Security alerts (the API writes these). `summary` is the
    // whole readable message: the set of events worth alerting on lives on the
    // server, so keeping the wording there means an event added to that set
    // reaches the screen without a change here.
    event_type?: string
    summary?: string
    actor_name?: string
    // The ticket and team types: ids and codes
    // only, from the per-type allow-list. `team_name` (and `actor_name`
    // above) are resolved by `GET /notifications` when read, never stored;
    // `''` means cleared or deleted, printed "Unnamed team (name removed)"
    // and "Someone".
    number?: number
    category?: string
    team_id?: string
    actor_id?: string
    status?: string
    quiet?: boolean
    team_name?: string
  }
  created_at: string
  /** Null while it is still showing. Set once, on the first dismiss. */
  dismissed_at: string | null
}

/** Mirrors the API's ticket categories. */
export type TicketCategory = 'bug' | 'data_problem' | 'access' | 'question' | 'feature_request'

/** Mirrors the API's ticket statuses. */
export type TicketStatus = 'open' | 'in_progress' | 'resolved'

export interface Ticket {
  id: string
  category: TicketCategory
  subject: string
  status: TicketStatus
  user_id: string
  /** Who filed it. Empty on your own rows — you know who you are. */
  submitted_by: string
  message_count: number
  created_at: string
  updated_at: string | null
  /**
   * When a Basic or Advanced reviewer flagged this for Master review. Null on
   * almost every row; a timestamp rather than a boolean because "when" answers
   * "whether" as well — see SupportTicket.escalated_at.
   */
  escalated_at: string | null
  /** Who raised it. Resolved server-side per read, so a rename is reflected. */
  escalated_by: string
}

// ─── Training ───────────────────────────────────────────────────────────────

/** The five tour states `GET /training/tours` answers, first match wins on
 *  the server (`training.tour_state`): skipped, finished, paused, in
 *  progress at a chapter, not started. */
export type TourStateName = 'skipped' | 'finished' | 'paused' | 'in_progress' | 'not_started'

/** One chapter of the tour, by the server's chapter table (`tour_chapters`). */
export interface TourChapterRef {
  id: string
  title: string
}

/** One person of the clinic (`clinic_people`, the support identity left
 *  out) with where their tour stands. Self-reported: the API
 *  reads `ui_prefs.tour` alone, which each person's own app writes. */
export interface TourPerson {
  user_id: string
  username: string
  display_name: string | null
  role: Role
  state: TourStateName
  /** Paused and in progress: the chapter. */
  chapter: TourChapterRef | null
  /** Finished: the day; paused: when; skipped: the stored finish time, if any. */
  at: string | null
}

/** `GET /training/tours` (Master only). */
export interface TourStates {
  /** Always true: the state is what each person's own app saved. */
  self_reported: boolean
  people: TourPerson[]
}

// ─── Insurance from the standard list ─────────────────────────────────────

/** An insurer's line. A single-line program has none (`line: null`). */
export type InsuranceLine = 'Commercial' | 'Medicaid' | 'Medicare' | 'Duals'

/** The lines in the order they are always shown. */
export const INSURANCE_LINES: readonly InsuranceLine[] = ['Commercial', 'Medicaid', 'Medicare', 'Duals']

/**
 * `GET /catalog/insurance-plans` row with the standard-list fields. The
 * name stays the key offices answer by; `from_list` is false for a plan typed
 * before the standard list (then insurer, line and ref_id are null). `hidden`
 * plans come back only on the steward's `?all=1` read. An older server sends
 * none of these, so a reader takes a missing `from_list` as false.
 */
export interface StandardPlan extends InsurancePlan {
  insurer: string | null
  line: InsuranceLine | null
  ref_id: string | null
  hidden: boolean
  from_list: boolean
}

/** `GET /catalog/insurers` row (steward and above): one insurer and line on
 *  the standard list, in-state insurers first. */
export interface InsurerLine {
  ref_id: string
  insurer: string
  line: InsuranceLine | null
  name: string
  states: string[]
}

/** `POST /requests/addition`: what a steward asks ReferralFinderX to add. */
export type AdditionKind = 'insurer' | 'specialty' | 'town'
export interface AdditionTextRequest {
  kind: AdditionKind
  /** 1-120 characters. */
  text: string
  /** Insurer requests only; left out when none is ticked. */
  lines?: InsuranceLine[]
  /** The technical details note the form showed (lib/techDetails.ts). */
  tech_details?: TechDetails
}

/** Which standard list a requested name is for. */
export type AdditionNameList = 'specialty' | 'subspecialty'
export interface AdditionName {
  /** 1-80 characters after trim. */
  name: string
  list: AdditionNameList
}
/**
 * Several new names in one request, kind specialty and never `text`; 1-10 names. Open
 * to Basic and up. A name the standard list already knows refuses the whole request (400 `on_standard_list`,
 * read into `ApiError.onStandardList`).
 */
export interface AdditionNamesRequest {
  kind: 'specialty'
  names: AdditionName[]
  tech_details?: TechDetails
}
export type AdditionRequest = AdditionTextRequest | AdditionNamesRequest

/** The answer to `POST /requests/addition` (201); `names` is the count stored for a names request. */
export interface AdditionRequestResult {
  ticket_id: string
  ref: string
  kind: AdditionKind
  names?: number
}

/** One item of a 400 `on_standard_list`: the standard data a sent name matched, never the typed words. `index` is
 *  the name's place in the request's `names`. */
export interface StandardNameMatch {
  index: number
  name: string
  key: string
  kind: string
}

/** Why an office could not be placed on the map from its street address (`GET /map/places`). */
export type MapPlaceReason =
  | 'no_street' | 'po_box' | 'no_state' | 'no_town' | 'no_match' | 'tie' | 'disagrees' | 'zip_differs' | 'removed'
  | 'unreadable'

/** One office on the Master settings map list. */
export interface MapPlaceOffice {
  id: number
  name: string
  town: string
  /** The Census Bureau's closest match, as an address in words, when it kept one: never a pin. */
  suggestion?: string | null
}

/** `GET /map/places` and `PUT /map/switch` (Master): the map's switch and how many offices are on it. */
export interface MapPlaces {
  /** The map is on for the clinic (`/me` `map_view`). */
  map_on: boolean
  /** A Master turned the switch on in the app: the offices' street addresses are looked up. */
  lookups_on: boolean
  /** False when the server sends no address anywhere (`ADDRESS_LOOKUPS=0`). */
  lookups_allowed: boolean
  /** The clinic's open offices. */
  offices: number
  /** Open offices with a point. */
  placed: number
  sources: { census: number; directory: number; person: number }
  /** Open offices still to be looked up. */
  waiting: number
  /** Open offices that could not be placed, listed below by reason. */
  cannot_place: number
  reasons: {
    reason: MapPlaceReason
    /** The reason in words. */
    label: string
    count: number
    /** Up to 200 of its offices. */
    offices: MapPlaceOffice[]
  }[]
  /** Offices a person placed whose address changed since: listed once, to check. Absent from an older API. */
  check?: { label: string; count: number; offices: MapPlaceOffice[] }
  /** Whether the caller may place offices by hand (those who change an address directly). */
  can_place?: boolean
  /** Why the last request to the address service did not come back, and when it is tried again. */
  problem: { kind: string; sentence: string; retry_at: string | null } | null
}

/** `GET /offices/:id/place`: one office's place on the map (404 while the clinic's map is off). */
export interface OfficePlace {
  office_id: number
  status: 'placed' | 'waiting' | 'unplaced'
  /** Whose point: '' when it has none. */
  source: '' | 'directory' | 'census' | 'person'
  reason: MapPlaceReason | ''
  reason_label: string
  /** A person's place whose address changed since it was placed. */
  check_place: boolean
  check_label: string
  point: { lat: number; lon: number } | null
  suggestion: { address: string; lat: number; lon: number } | null
  /** Where a map to place it on opens: the pin, the match's street, or the town's center; null for the country. */
  start: { lat: number; lon: number; near: 'street' | 'town' } | null
  can_place: boolean
  can_undo: boolean
}

/** `GET /list-import` (Master): what the spreadsheet screen needs before a file is chosen. */
export interface ListImportState {
  /** The clinic's open offices. */
  offices: number
  /** False for an organization that is not a clinic's own directory. */
  can_load: boolean
  /** Whether the server's town list (the geography) is loaded: without it no town can be found. */
  towns_loaded: boolean
  /** The states of the clinic's towns, two letters each. */
  states: string[]
  /** The standard tag names, so a yes/no column headed by one is read as that tag. Absent from an older API. */
  tags?: string[]
  /** The insurer names the insurance list knows, so a column of them is read as a list of plans. */
  insurers?: string[]
  /** The specialty names and their other spellings, so a column of them is read as the specialty. */
  specialties?: string[]
  /** The columns the server takes in a list, by name. Absent from an older API, which refuses `wait time` and
   *  `ages seen`. */
  columns?: string[]
}

/** What is sent to preview or load a spreadsheet: only the chosen columns, under the list's own names. */
export interface ListLoadBody {
  columns: string[]
  rows: string[][]
  /** The state of rows that give none, when the spreadsheet has no state column. */
  state?: string
  /** One per insurance column: one of the clinic's plans; lines of the insurance list (`ref_ids`, the lines a
   *  heading such as "Aetna" covers); or (the default) as the review read the heading: a line the list knows, else
   *  the clinic's own plan under the heading, one per line when the person said which lines it covers. */
  plans?: { column: string; plan_id?: number; ref_id?: string; ref_ids?: string[]; keep?: boolean;
    lines?: ('commercial' | 'medicaid' | 'medicare' | 'duals')[] }[]
  /** The person's answers in the review: "keep", or one of a value's suggestions, with the entry's own `ref`. One
   *  covers every row. */
  answers?: { kind: ListLoadName['kind']; typed: string; ref?: string; state?: string; choice: string }[]
  /** The rows are the clinic's own download, whose cells and plan names are read as they stand. */
  own_list?: true
}

/** One typed value of the spreadsheet as the review lists it: what it becomes, and on how many offices. */
export interface ListLoadName {
  kind: 'town' | 'specialty' | 'subspecialty' | 'tag' | 'insurance'
  typed: string
  state: string
  offices: number
  /** standard: a known spelling, shown by its standard name; suggest: close or shared, applied only if accepted;
   *  own: kept as typed, the clinic's own. */
  outcome: 'standard' | 'suggest' | 'own'
  standard: string | null
  /** An insurer heading's lines (`ask_lines`) say whether the insurer sells each in the clinic's state. */
  suggestions: { value: string; label: string; in_state?: boolean }[]
  /** The accepted value, "keep", or null (the default). */
  chosen: string | null
  /** The entry's own key, sent back with an answer. */
  ref: string
  /** An insurance heading naming a known insurer alone ("Aetna"): the review asks which of its lines it covers. */
  ask_lines?: boolean
  /** A specialty written as one of its parts ("Peds dentist"): the part, kept as a subspecialty. */
  subspecialty?: string | null
  /** A heading read by its plain words ("Takes Medicaid?" as "Medicaid"). */
  read_as?: string | null
  /** An insurance heading: the states of the rows that use it. */
  states?: string[]
  /** An insurance heading whose standard meaning differs between those states ("Medicaid"): how many states. It is
   *  kept as written unless the person picks one state's plan for all ("state:NY") or each office's own ("each"). */
  ask_state?: number
}

export interface ListLoadRow {
  /** The row's place in what was sent, from 1. */
  row: number
  name?: string
  town?: string
  state?: string
  reason?: string
  field?: string
  /** What was typed in the cell a note is about. Absent from an older API. */
  typed?: string
}

/** `POST /list-import/preview` and `/apply`. */
export interface ListLoadResult {
  rows: number
  to_add: number
  already_there: number
  needs_look: number
  towns_added: number
  plans_added: number
  insurance_answers: number
  /** The doctors the list names, and how many of them are new to the directory. Absent from an older API. */
  doctors?: number
  doctors_added?: number
  /** Rows that joined an office above them and added its doctor (not repeats). Absent from an older API. */
  joined?: number
  added: number
  applied: boolean
  snapshot_id: string | null
  adding: ListLoadRow[]
  already: ListLoadRow[]
  look: ListLoadRow[]
  blanked: ListLoadRow[]
  /** How each different ages cell was read, in the words an office page uses. Absent from an older API. */
  ages_read?: { typed: string; read_as: string; offices: number }[]
  unknown_specialties: string[]
  towns_loaded: boolean
  fingerprint: string
  names: ListLoadName[]
  /** The plans this load adds, by name. */
  new_plans: string[]
  /** Rows (in what was sent) added with no town. */
  no_town: number[]
  /** Rows (in what was sent) given the state chosen for rows without one. Absent from an older API. */
  state_chosen?: number[]
  /** Distinct values past the review's cap, kept as typed without being read one by one. */
  unread?: { kind: ListLoadName['kind']; count: number }[]
  /** Insurance columns that answer one plan, and the rows where they disagree (left unknown). */
  combined?: { plan: string; columns: string[] }[]
  disagree?: { row: number; plan: string }[]
}
