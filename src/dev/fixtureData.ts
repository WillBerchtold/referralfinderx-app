import type { Team, TeamMember, TicketRouteRow } from '../lib/teamsApi'
import type { TicketFull } from '../lib/ticketsApi'
import type {
  AgeRangeOut, AppNotification, ChangeRequest, CurrentUser, HistoryEvent, HistoryOfficeRef,
  InsuranceStatus, InsurancePlan, LocationMapping, LogRow, MyTeam, Office, PlaceOption, Role, SavedFilter, SpecialtyName,
  SpecialistReferred, TicketCategory, ValueCount,
} from '../lib/types'
import { formatAgeRange, formatRanges } from '../lib/ages'
import { ENGINE_NAME } from '../lib/systemActor'
import { addDaysISO, easternTodayISO } from '../lib/dates'
import { TICKET_CATEGORIES, TICKET_CATEGORY_LABEL } from '../lib/tickets'
import { STATE_FIPS, placeById, plain } from '../map/placeIndex'
import sampleData from './sampleData/offices.json'
import samplePlaces from './sampleData/places.json'
import moreTowns from './sampleData/more-towns.json'
import moreOfficesUrl from './sampleData/more-offices.json?url'

/**
 * Static data behind `/ui-shell` (see ShellFixture.tsx). Everything here is
 * plain data -- the behavior that serves it lives in fixtureApi.ts, which
 * reads and mutates these same arrays so an approve, a reject, or a saved
 * filter change sticks for the rest of the session.
 *
 * Every office, group, person, phone number, NPI, email and web address
 * here is invented: names are coined, numbers sit in the fictional
 * 555-0100..0199 range, NPIs start with 9 (no real NPI does) and hosts are
 * reserved `.example` names. The towns, states, counties, ZIP codes and the
 * street names of the sample offices are real; every sample office's house
 * number is outside every address range of its street, so no sample address
 * is a real one (`sampleData/places.json`, see scripts/sample-data.mjs). It is still a full-size dataset, not a token one: the point is to
 * click through the shell the way a reviewer would, and a grid of "Office 1",
 * "Office 2" makes every screen look the same.
 */

// ─── Signed-in profile ──────────────────────────────────────────────────────
//
// Ahead of the offices/requests/tickets sections below: the code those
// sections run at module-eval time reads `fixtureProfile`, and a `const`
// used before its own declaration throws (`ReferenceError: Cannot access
// 'fixtureProfile' before initialization`), not just reads `undefined`.

export const fixtureProfile: CurrentUser = {
  id: 'fixture-owner-morgan',
  username: 'morgan.ellery',
  email: null,
  display_name: 'Morgan Ellery',
  role: 'owner',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z',
  disabled_at: null,
  mfa_required: true,
  ui_prefs: {},
  created_at: '2025-06-01T09:00:00Z',
  // The fixture is a Release 1 clinic, so the Release 1 screens show; `/ui-shell?release1=0` answers `/me` without this key
  // (the held view), and `?release1=0&tags=1` answers without it but with
  // `tag_types: true` (the held clinic with typed tags) — see
  // `shellProfile` in fixtureApi.ts.
  release1: true,
  // The fixture clinic is one whose leads are read, so the group block draws.
  leads_on: true,
}

// ─── Insurance plans ───────────────────────────────────────────────────────

export const INSURANCE_PLAN_NAMES = [
  'Ashcombe Health',
  'Bramblecote Health Plan',
  'Northfield Health Plan',
  'Tarnwell Health',
  'Upland Crest Health',
  'Medicare',
  'Medicaid',
] as const

export const insurancePlans: InsurancePlan[] = INSURANCE_PLAN_NAMES.map((name, i) => ({
  id: i + 1,
  name,
  sort_order: i + 1,
}))

// ─── Locations (town -> county) ────────────────────────────────────────────

export const locationMappings: LocationMapping[] = [
  { id: 1, town: 'Caledonia', region: 'Racine' },
  { id: 2, town: 'Union Grove', region: 'Racine' },
  { id: 3, town: 'Wind Point', region: 'Racine' },
  { id: 4, town: 'Waukesha', region: 'Waukesha' },
  { id: 5, town: 'New Berlin', region: 'Waukesha' },
  { id: 6, town: 'Brookfield', region: 'Waukesha' },
  { id: 7, town: 'Menomonee Falls', region: 'Waukesha' },
  { id: 8, town: 'Oconomowoc', region: 'Waukesha' },
  { id: 9, town: 'Twin Lakes', region: 'Kenosha' },
  { id: 10, town: 'Paddock Lake', region: 'Kenosha' },
  { id: 11, town: 'Salem Lakes', region: 'Kenosha' },
  { id: 12, town: 'Sheboygan', region: 'Sheboygan' },
  { id: 13, town: 'Cedar Grove', region: 'Sheboygan' },
  { id: 14, town: 'Jefferson', region: 'Jefferson' },
  { id: 15, town: 'Fort Atkinson', region: 'Jefferson' },
]

/** One town in another state, as a clinic's own table holds it: the
 *  region is the whole state, not a county, so the Town or county picker and
 *  the cards read "Oregon". Kept apart from `locationMappings`, which
 *  seeds the bulk offices and the demand story, so those stay as they were. */
export const outOfStateMappings: LocationMapping[] = [
  { id: 16, town: 'Madras, OR', region: 'Oregon' },
]

const REGION_OF: Record<string, string> = Object.fromEntries([
  ...[...locationMappings, ...outOfStateMappings].map((l) => [l.town, l.region]),
  // The generated sample directory's cities (see `sampleCityMappings`).
  ...sampleData.towns.map((t) => [`${t.town}, ${t.state}`, t.county]),
])

// ─── Offices ────────────────────────────────────────────────────────────────

/** A=accepted, D=declined, U=unknown, one letter per INSURANCE_PLAN_NAMES
 *  entry in order -- keeps 36 x 7 statuses to one short string per office
 *  instead of spelling the enum out 252 times. */
const STATUS_OF: Record<string, InsuranceStatus> = { A: 'accepted', D: 'declined', U: 'unknown' }

function ins(codes: string): Record<string, InsuranceStatus> {
  const row: Record<string, InsuranceStatus> = {}
  INSURANCE_PLAN_NAMES.forEach((name, i) => {
    row[name] = STATUS_OF[codes[i]] ?? 'unknown'
  })
  return row
}

const CREATED_AT = '2025-01-10T09:00:00Z'
const UPDATED_AT = '2026-09-01T10:00:00Z'
/** When the data hygiene engine's fill landed -- shared with the harvest_apply
 *  history event below, since both describe the same run. */
const ENGINE_VERIFIED_AT = '2026-09-16T13:07:53Z'
const DANA_VERIFIED_AT = '2026-08-12T15:20:00Z'

interface OfficeSeed {
  provider_name: string
  specialty: string
  subspecialty: string
  /** Looked up against locationMappings for the region -- one source of truth
   *  for the town/county pairing, the same as the real catalog. */
  town: string
  phone: string
  fax: string
  new_patients: InsuranceStatus
  pedi: InsuranceStatus
  spanish: InsuranceStatus
  booking_delay: string
  /** 7-character ins() code string, see above. */
  insurance: string
  notes?: string
  /** Several specialties, the main one first. */
  specialties?: SpecialtyName[]
  /** Who last verified this record, if anyone. 'engine' also sets `website`,
   *  matching an enrichment run that only ever finds a site to link. */
  verify?: 'engine' | 'dana'
  website?: string
  closed?: {
    reason: string
    closed_on: string
    notes: string
    successor_office_id: number | null
    recorded_by: string
    recorded_at: string
  }
}

let nextOfficeId = 1

function makeOffice(seed: OfficeSeed): Office {
  const id = nextOfficeId++
  const verified_at =
    seed.verify === 'engine' ? ENGINE_VERIFIED_AT : seed.verify === 'dana' ? DANA_VERIFIED_AT : null
  // The API names the data hygiene engine as verifier when a fill set the
  // badge with no person recorded (the API's office routes; never
  // an older name); the fixture says the same.
  const verified_by = seed.verify === 'dana' ? 'Dana Whitmore' : seed.verify === 'engine' ? ENGINE_NAME : null
  return {
    id,
    provider_name: seed.provider_name,
    specialty: seed.specialty,
    // Kept off every other office, so their rows read exactly as before.
    ...(seed.specialties ? { specialties: seed.specialties } : null),
    subspecialty: seed.subspecialty,
    location: seed.town,
    region: REGION_OF[seed.town] ?? '',
    phone: seed.phone,
    fax: seed.fax,
    new_patients: seed.new_patients,
    pedi: seed.pedi,
    spanish: seed.spanish,
    booking_delay: seed.booking_delay,
    notes: seed.notes ?? '',
    website: seed.verify === 'engine' ? (seed.website ?? '') : '',
    is_closed: Boolean(seed.closed),
    closure: seed.closed ? { ...seed.closed } : null,
    updated_at: UPDATED_AT,
    verified_at,
    verified_by,
    insurance: ins(seed.insurance),
    // Insurance attribution (seed-007): the engine's run checked these
    // answers the same day it checked the record; any other seed reads
    // null, the way an office with no dated plans does.
    insurance_verified: seed.verify === 'engine'
      ? { method: 'ReferralFinderX data hygiene engine', verified_at: '2026-09-16' }
      : null,
    custom: {},
    created_at: CREATED_AT,
    // Ages seen: no rows until `setAges` below gives some, so
    // the cell reads the office's Pedi mark as the server's legacy term does.
    age_ranges: [],
    clinician_age_ranges: [],
    ages_text: agesText([], seed.pedi),
    age_match: null,
    age_match_text: null,
    // No note on where the ages came from until a seeded row does.
    ages_note: null,
    ages_confirmed_by: null,
  }
}

// ─── Bulk offices: the invented sample directory ───────────────────────────
//
// Everything above is hand-authored and small -- tests read those offices by
// name and by id. The bulk of the directory comes from
// `sampleData/offices.json`, written by `scripts/sample-data.mjs` (a seeded
// generator; `scripts/sample-data.test.mjs` checks it regenerates byte for
// byte): 40 invented offices in each of 12 cities, so the review-queue paging,
// the long lists and every table's card-under-760px behavior have a list of
// a realistic size. The rest of the bulk rows below (change requests,
// tickets, users, logs) are seeded (mulberry32) too, so every load, every
// screenshot run and every layout check see the same rows -- never
// `Math.random()`.

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return function next() {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One RNG for every generator below, so the whole fixture is reproducible
 *  from this one seed rather than from per-call `Date.now()` noise. */
const bulkRng = mulberry32(20260927)

function rngInt(min: number, max: number): number {
  return min + Math.floor(bulkRng() * (max - min + 1))
}

function rngPick<T>(items: readonly T[]): T {
  return items[Math.floor(bulkRng() * items.length)]
}

/** `weights` need not sum to 1; picked in proportion to their share. */
function rngWeighted<T>(items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = bulkRng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r <= 0) return items[i]
  }
  return items[items.length - 1]
}

function rngBool(pTrue: number): boolean {
  return bulkRng() < pTrue
}

const BULK_SURNAMES = [
  'Whitfield', 'Alcantara', 'Beaumont', 'Kowalski', 'Delgado', 'Farrow', 'Okafor', 'Lindqvist',
  'Marchetti', 'Osei', 'Pruitt', 'Quintero', 'Rasheed', 'Sorensen', 'Tavares', 'Ubaldi', 'Vance',
  'Winslow', 'Yamamoto', 'Zielinski', 'Abernathy', 'Brennan', 'Castellano', 'Doyle', 'Ekwueme',
  'Faulkner', 'Gagnon', 'Harrington', 'Ibarra', 'Joseph', 'Kimura', 'Lachance', 'Monteiro',
  'Nakamura', 'Ortega', 'Paquette', 'Reyes', 'Stavros', 'Tomlinson', 'Underhill', 'Vasquez',
]
const BULK_BOOKING_DELAYS = ['Same week', '1-2 weeks', '2-4 weeks', '1-2 months', '3+ months']

/** A changed phone or fax for a generated change request: always inside the
 *  fictional 555-0100..0199 range. */
let bulkPhoneSeq = 0
function bulkPhone(): string {
  return `(262) 555-01${String(bulkPhoneSeq++ % 100).padStart(2, '0')}`
}

/** The generated offices' cities, as a clinic's own table holds them: the
 *  town text carries its state ("Columbus, OH"), the region is its county. */
export const sampleCityMappings: LocationMapping[] = sampleData.towns.map((t, i) => ({
  id: 17 + i, town: `${t.town}, ${t.state}`, region: t.county,
}))

const SAMPLE_VERIFY: Record<string, 'engine' | 'dana' | undefined> = { engine: 'engine', person: 'dana' }

/** Each generated office's street, by office id: the API sends
 *  `address_line` on the record read only, so fixtureApi.ts adds it there. */
export const sampleStreets = new Map<number, string>()

/** One row of `sampleData/places.json`: a sample office's house number and
 *  street (no unit), its ZIP and its map point in degrees. */
export interface SamplePlace {
  ref: string
  street: string
  zip: string
  lat: number
  lon: number
}

const placeByRef = new Map<string, SamplePlace>((samplePlaces as SamplePlace[]).map((p) => [p.ref, p]))

/** The generated offices' place refs (`<city>-NN`), by office id. The
 *  hand-written offices' refs are `story-<office id>`. */
const sampleRefs = new Map<number, string>()

/** The street and map point of a sample office, generated or hand-written;
 *  undefined for an office the sample does not place (one added in the
 *  session, or one of the other fixtures' ids). */
export function samplePlaceOf(officeId: number): SamplePlace | undefined {
  return placeByRef.get(sampleRefs.get(officeId) ?? `story-${officeId}`)
}

/** The generated offices as Office rows. The extra languages go into the
 *  notes and the ages into the age rows; the clinicians are not part of an
 *  Office row. */
function sampleOffices(): Office[] {
  return (sampleData.offices as SampleRow[]).map(sampleOffice)
}

/** The fields of a generated office (`sampleData/offices.json`, `more-offices.json`) an Office row reads. */
interface SampleRow {
  ref: string; name: string; specialty: string; also_specialty?: string; subspecialty: string
  town: string; state: string; county: string; zip: string; street: string; phone: string; fax: string; website: string
  new_patients: string; pedi: string; spanish: string; languages: string[]; booking_delay: string
  insurance: Record<string, string>; ages: unknown[] | null; notes: string; verify: string | null
}

/** One generated office (either part of the sample) as an Office row, with its street and ref. */
function sampleOffice(s: SampleRow): Office {
  const languages = s.languages.filter((l) => l !== 'Spanish')
  const notes = [s.notes, languages.length ? `Staff also speak ${languages.join(' and ')}.` : '']
    .filter(Boolean).join(' ')
  const o = makeOffice({
    provider_name: s.name,
    specialty: s.specialty,
    subspecialty: s.subspecialty,
    town: `${s.town}, ${s.state}`,
    phone: s.phone,
    fax: s.fax,
    new_patients: s.new_patients as InsuranceStatus,
    pedi: s.pedi as InsuranceStatus,
    spanish: s.spanish as InsuranceStatus,
    booking_delay: s.booking_delay,
    insurance: INSURANCE_PLAN_NAMES.map((n) => ({ accepted: 'A', declined: 'D', unknown: 'U' } as Record<string, string>)[s.insurance[n]] ?? 'U').join(''),
    notes,
    verify: s.verify ? SAMPLE_VERIFY[s.verify] : undefined,
    website: s.website || undefined,
    ...(s.also_specialty
      ? { specialties: [{ name: s.specialty, main: true }, { name: s.also_specialty, main: false }] }
      : {}),
  })
  // A borough's office reads its own county (Brooklyn: Kings County).
  if (s.county && o.region && s.county !== o.region) o.region = s.county
  sampleStreets.set(o.id, `${s.street}, ${s.town}, ${s.state} ${s.zip}`)
  sampleRefs.set(o.id, s.ref)
  if (s.website) o.website = s.website
  if (s.ages) setAges(o, s.ages as [number, number | null, string?][])
  return o
}

// ─── Ages seen ─────────────────────────────────────────────────────────────

/** The server's legacy hint (the API's `age_filter.LEGACY_TEXT`): the fixture
 *  is a clinic's copy, so an office with no whole-office rows is read
 *  through its Pedi mark. */
export const LEGACY_AGES_TEXT: Partial<Record<InsuranceStatus, string>> = {
  accepted: 'Sees children · ages not confirmed',
  declined: 'Does not see children · ages not confirmed',
}

/** The cell sentence, as the API builds it.
 *  `officeWideTouched` stands in for the server's
 *  `touched_fields["age_ranges_office_wide"]` stamp: once the whole-office set has been explicitly
 *  edited or cleared, the mark reads through no more, even though `rows` now
 *  looks exactly like an office that never recorded one. */
export function agesText(rows: AgeRangeOut[], pedi: InsuranceStatus, officeWideTouched = false): string {
  const office = rows.filter((r) => !r.program)
  if (office.length) return formatRanges(office.map((r) => [r.min_age_months, r.under_age_months] as const))
  const legacy = officeWideTouched ? undefined : LEGACY_AGES_TEXT[pedi]
  const programs = rows.filter((r) => r.program).sort((a, b) => a.min_age_months - b.min_age_months)
  if (programs.length) {
    const text = programs.map((r) => `${r.text} (${r.program})`).join(' · ')
    return legacy ? `${text} · ${legacy}` : `${text}; other programs not recorded`
  }
  return legacy ?? 'Ages not recorded'
}

/** A stable synthetic `tag_id` per program name: the fixture has no real tag catalog, but every row the
 *  fixture hands out for the same program name should still name the same
 *  id, the way two rows of one real program always share the tag's id. */
let nextProgramTagId = 9101
const programTagIds = new Map<string, number>()
function programTagId(name: string): number {
  let id = programTagIds.get(name)
  if (id === undefined) {
    id = nextProgramTagId++
    programTagIds.set(name, id)
  }
  return id
}

/** Gives a fixture office its own rows: `[min, under, program?]`. */
export function setAges(o: Office, rows: [number, number | null, string?][]): void {
  o.age_ranges = rows
    .map(([m, u, program]) => ({
      min_age_months: m, under_age_months: u, program: program ?? null,
      tag_id: program ? programTagId(program) : null,
      tag_type: program ? 'service' : null,
      origin: '', text: formatAgeRange(m, u),
    }))
    .sort((a, b) => a.min_age_months - b.min_age_months)
  o.ages_text = agesText(o.age_ranges, o.pedi)
}

// Orrisvale Physical Therapy -- the 7-site practice the Updates & Data
// queue's approved bulk update (see changeRequests below) runs across. The
// `notes` field already carries what that request applied: this row is what
// the directory looks like *after* approval, not before it.
const BULK_NOTE = 'Fax referrals to the Caledonia office; they route to the right site.'
export const orrisvaleCaledonia = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Caledonia', phone: '(262) 555-0110', fax: '(920) 555-0110', new_patients: 'accepted', pedi: 'accepted', spanish: 'accepted',
  booking_delay: '1-2 weeks', insurance: 'AAAAAAU', notes: BULK_NOTE,
})
export const orrisvaleNewBerlin = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'New Berlin', phone: '(262) 555-0111', fax: '(920) 555-0111', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '1-2 weeks', insurance: 'AAAUAAU', notes: BULK_NOTE,
})
export const orrisvaleUnionGrove = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Union Grove', phone: '(262) 555-0112', fax: '(920) 555-0112', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '2-3 weeks', insurance: 'AAAAAAA', notes: BULK_NOTE,
})
export const orrisvaleWindPoint = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Wind Point', phone: '(262) 555-0113', fax: '(920) 555-0113', new_patients: 'unknown', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2-3 weeks', insurance: 'AAAAUAA', notes: BULK_NOTE,
})
export const orrisvaleWaukesha = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Waukesha', phone: '(262) 555-0114', fax: '(920) 555-0114', new_patients: 'accepted', pedi: 'accepted', spanish: 'accepted',
  booking_delay: 'Same week', insurance: 'AAAAAAA', notes: BULK_NOTE,
})
export const orrisvaleBrookfield = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Brookfield', phone: '(262) 555-0115', fax: '(920) 555-0115', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '1-2 weeks', insurance: 'AADAAAA', notes: BULK_NOTE,
})
export const orrisvaleTwinLakes = makeOffice({
  provider_name: 'Orrisvale Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab',
  town: 'Twin Lakes', phone: '(262) 555-0116', fax: '(920) 555-0116', new_patients: 'declined', pedi: 'unknown', spanish: 'declined',
  booking_delay: '3-4 weeks', insurance: 'AAAAAUA', notes: BULK_NOTE,
})
export const orrisvaleSites = [
  orrisvaleCaledonia, orrisvaleNewBerlin, orrisvaleUnionGrove, orrisvaleWindPoint,
  orrisvaleWaukesha, orrisvaleBrookfield, orrisvaleTwinLakes,
]

// Kestrow Regional Breast Health -- the target of the pending phone-update
// request (b). Phone stays the pre-change value here; the proposed number
// lives only in the change request's payload until someone approves it.
export const kestrowBreastHealth = makeOffice({
  provider_name: 'Kestrow Regional Breast Health', specialty: 'Oncology', subspecialty: 'Breast Health',
  town: 'Caledonia', phone: '(262) 555-0102', fax: '(920) 555-0102', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '1 week', insurance: 'AAAAAAA', verify: 'engine', website: 'https://kestrowregionalhealth.example/breast-health',
})

// Figmoor Acupuncture Wellness: its phone, fax and website match the `after`
// values of the history event below, which filled them in.
export const figmoorAcupunctureWellness = makeOffice({
  provider_name: 'Figmoor Acupuncture Wellness', specialty: 'Acupuncture', subspecialty: 'Pain Management',
  town: 'Caledonia', phone: '(262) 555-0103', fax: '(920) 555-0104', new_patients: 'accepted', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '3-5 days', insurance: 'UAUAAUU', verify: 'engine', website: 'https://figmooracupuncturewellness.example',
})

export const brindlecoveCardiologyWaukesha = makeOffice({
  provider_name: 'Brindlecove Cardiology Associates', specialty: 'Cardiology', subspecialty: 'Interventional Cardiology',
  town: 'Waukesha', phone: '(262) 555-0120', fax: '(920) 555-0133', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '2 weeks', insurance: 'AAAAAAU', verify: 'engine', website: 'https://brindlecovecardiology.example',
})
export const brindlecoveCardiologyMenomoneeFalls = makeOffice({
  provider_name: 'Brindlecove Cardiology Associates', specialty: 'Cardiology', subspecialty: 'Interventional Cardiology',
  town: 'Menomonee Falls', phone: '(262) 555-0121', fax: '(920) 555-0121', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '2-3 weeks', insurance: 'AAUAAAU',
})

export const nantlemereEndocrinology = makeOffice({
  provider_name: 'Nantlemere Endocrinology', specialty: 'Endocrinology', subspecialty: 'Diabetes Care',
  town: 'Paddock Lake', phone: '(262) 555-0122', fax: '(920) 555-0122', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '3 weeks', insurance: 'AAAAAAA', verify: 'engine', website: 'https://nantlemereendo.example',
})

export const bracklewoodValleyNeurology = makeOffice({
  provider_name: 'Bracklewood Valley Neurology', specialty: 'Neurology', subspecialty: 'Headache Medicine',
  town: 'Brookfield', phone: '(262) 555-0123', fax: '(920) 555-0123', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '4 weeks', insurance: 'AAAUAAA', verify: 'engine', website: 'https://bracklewoodvalleyneuro.example',
})

// Corvane Dermatology -- the target of the rejected booking-delay request
// (d). booking_delay here is the value that was checked and kept; the
// rejected '6+ months' only ever lived in the request.
export const corvaneDermatology = makeOffice({
  provider_name: 'Corvane Dermatology', specialty: 'Dermatology', subspecialty: 'Medical Dermatology',
  town: 'Twin Lakes', phone: '(262) 555-0124', fax: '(920) 555-0124', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '2-3 weeks', insurance: 'AAAAUAA', verify: 'engine', website: 'https://corvanederm.example',
})

export const aldermoorOrthopedicsSheboygan = makeOffice({
  provider_name: 'Aldermoor Orthopedics', specialty: 'Orthopedics', subspecialty: 'Sports Medicine',
  town: 'Sheboygan', phone: '(262) 555-0125', fax: '(920) 555-0125', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2 weeks', insurance: 'AAAAAAU', verify: 'engine', website: 'https://aldermoorortho.example',
})
export const aldermoorOrthopedicsCedarGrove = makeOffice({
  provider_name: 'Aldermoor Orthopedics', specialty: 'Orthopedics', subspecialty: 'Sports Medicine',
  town: 'Cedar Grove', phone: '(262) 555-0126', fax: '(920) 555-0126', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2 weeks', insurance: 'AAAAAUU',
})

export const southwynPtSalemLakes = makeOffice({
  provider_name: 'Southwyn Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Sports Rehab',
  town: 'Salem Lakes', phone: '(262) 555-0127', fax: '(920) 555-0127', new_patients: 'accepted', pedi: 'accepted', spanish: 'declined',
  booking_delay: '1 week', insurance: 'AAAAAAA', verify: 'engine', website: 'https://southwynpt.example',
})
export const southwynPtPaddockLake = makeOffice({
  provider_name: 'Southwyn Physical Therapy', specialty: 'Physical Therapy', subspecialty: 'Sports Rehab',
  town: 'Paddock Lake', phone: '(262) 555-0128', fax: '(920) 555-0128', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '1-2 weeks', insurance: 'AAAAAUA',
})

export const pellmoorHeartVascularWaukesha = makeOffice({
  provider_name: 'Pellmoor Heart & Vascular', specialty: 'Cardiology', subspecialty: 'Electrophysiology',
  town: 'Waukesha', phone: '(262) 555-0129', fax: '(920) 555-0129', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '3 weeks', insurance: 'AAAAAAU', verify: 'engine', website: 'https://pellmoorheartvascular.example',
})
export const pellmoorHeartVascularNewBerlin = makeOffice({
  provider_name: 'Pellmoor Heart & Vascular', specialty: 'Cardiology', subspecialty: 'Electrophysiology',
  town: 'New Berlin', phone: '(262) 555-0130', fax: '(920) 555-0130', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '3-4 weeks', insurance: 'AAUAAAU',
})

export const glenmarrowFamilyOrthopedics = makeOffice({
  provider_name: 'Glenmarrow Family Orthopedics', specialty: 'Orthopedics', subspecialty: 'Joint Replacement',
  town: 'Union Grove', phone: '(262) 555-0131', fax: '(920) 555-0131', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '2-3 weeks', insurance: 'AAAAAAA', verify: 'dana',
})

export const wrenmoorNeurologyAssociates = makeOffice({
  provider_name: 'Wrenmoor Neurology Associates', specialty: 'Neurology', subspecialty: 'Sleep Medicine',
  town: 'Oconomowoc', phone: '(262) 555-0132', fax: '(920) 555-0132', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '4-6 weeks', insurance: 'AAAAAAU', verify: 'engine', website: 'https://wrenmoorneuro.example',
})

export const kestrowDermatologyCaledonia = makeOffice({
  provider_name: 'Kestrow Dermatology', specialty: 'Dermatology', subspecialty: 'Cosmetic Dermatology',
  town: 'Caledonia', phone: '(262) 555-0133', fax: '(920) 555-0134', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: '2 weeks', insurance: 'AAAAAAA', verify: 'dana',
})
export const kestrowDermatologyWindPoint = makeOffice({
  provider_name: 'Kestrow Dermatology', specialty: 'Dermatology', subspecialty: 'Cosmetic Dermatology',
  town: 'Wind Point', phone: '(262) 555-0134', fax: '(920) 555-0135', new_patients: 'unknown', pedi: 'unknown', spanish: 'declined',
  booking_delay: '2-3 weeks', insurance: 'AAAUAAU',
})

export const bracklewoodAcupunctureWellness = makeOffice({
  provider_name: 'Bracklewood Acupuncture & Wellness', specialty: 'Acupuncture', subspecialty: 'Wellness Acupuncture',
  town: 'Brookfield', phone: '(262) 555-0135', fax: '(920) 555-0136', new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '1 week', insurance: 'UAUAAUU',
})

export const brackenvaleEndocrineSpecialists = makeOffice({
  provider_name: 'Brackenvale Endocrine Specialists', specialty: 'Endocrinology', subspecialty: 'Thyroid Disorders',
  town: 'Jefferson', phone: '(262) 555-0136', fax: '(920) 555-0137', new_patients: 'accepted', pedi: 'declined', spanish: 'declined',
  booking_delay: '3 weeks', insurance: 'AAAAAAA', verify: 'engine', website: 'https://brackenvaleendocrine.example',
})

export const nantlemereOncologyWaukesha = makeOffice({
  provider_name: 'Nantlemere Oncology Center', specialty: 'Oncology', subspecialty: 'Medical Oncology',
  town: 'Waukesha', phone: '(262) 555-0137', fax: '(920) 555-0138', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '1 week', insurance: 'AAAAAAU', verify: 'engine', website: 'https://nantlemereoncology.example',
})
export const nantlemereOncologyNewBerlin = makeOffice({
  provider_name: 'Nantlemere Oncology Center', specialty: 'Oncology', subspecialty: 'Medical Oncology',
  town: 'New Berlin', phone: '(262) 555-0138', fax: '(920) 555-0139', new_patients: 'declined', pedi: 'declined', spanish: 'unknown',
  booking_delay: '1-2 weeks', insurance: 'AAUAAAA',
})

export const wexmoorPhysicalTherapyCenter = makeOffice({
  provider_name: 'Wexmoor Physical Therapy Center', specialty: 'Physical Therapy', subspecialty: 'Pediatric Rehab',
  town: 'Twin Lakes', phone: '(262) 555-0139', fax: '(920) 555-0140', new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '', insurance: 'UUUUUUU',
})
/** Added from a clinic's list (Load a spreadsheet): new patients, ages,
 *  Spanish, the booking delay and every insurance plan are left unknown/empty,
 *  and no notes are taken,
 *  so its screens agree with that step's line ("new patients is left blank;
 *  notes and insurers are not taken"). It carries no ages and no ages
 *  question: both would have been read from notes it never took.
 *
 *  When the list step added Wexmoor Physical Therapy Center to the clinic's own
 *  directory from the list it sent (history row `hist-list-1`). Its record
 *  says the same day: "Added 17 Oct 2026 · Last changed 17 Oct 2026", never
 *  an older Added than its history's "Added from your list on 17 Oct 2026". */
const LIST_ADDED_AT = '2026-10-17T12:00:00Z'
wexmoorPhysicalTherapyCenter.created_at = LIST_ADDED_AT
wexmoorPhysicalTherapyCenter.updated_at = LIST_ADDED_AT

export const millwynFamilyDermatology = makeOffice({
  provider_name: 'Millwyn Family Dermatology', specialty: 'Dermatology', subspecialty: 'Medical Dermatology',
  town: 'Cedar Grove', phone: '(262) 555-0140', fax: '(920) 555-0141', new_patients: 'unknown', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2 weeks', insurance: 'AAAAAAU',
})

export const eastwynOrthopedicsJefferson = makeOffice({
  provider_name: 'Eastwyn Orthopedics', specialty: 'Orthopedics', subspecialty: 'Sports Medicine',
  town: 'Jefferson', phone: '(262) 555-0141', fax: '(920) 555-0142', new_patients: 'accepted', pedi: 'accepted', spanish: 'declined',
  booking_delay: '2-3 weeks', insurance: 'AAAAAAA',
})
export const eastwynOrthopedicsFortAtkinson = makeOffice({
  provider_name: 'Eastwyn Orthopedics', specialty: 'Orthopedics', subspecialty: 'Sports Medicine',
  town: 'Fort Atkinson', phone: '(262) 555-0142', fax: '(920) 555-0143', new_patients: 'unknown', pedi: 'accepted', spanish: 'declined',
  booking_delay: '3 weeks', insurance: 'AAAUAAA',
})

export const corrowmereCardiologyGroup = makeOffice({
  provider_name: 'Corrowmere Cardiology Group', specialty: 'Cardiology', subspecialty: 'Heart Failure',
  town: 'Wind Point', phone: '(262) 555-0143', fax: '(920) 555-0144', new_patients: 'declined', pedi: 'declined', spanish: 'unknown',
  booking_delay: '4 weeks', insurance: 'AAAAAAU', verify: 'dana',
})

// Wardlow Neurology & Sleep -- closed with no successor. One of the two
// closed offices the task calls for.
export const wardlowNeurologySleep = makeOffice({
  provider_name: 'Wardlow Neurology & Sleep', specialty: 'Neurology', subspecialty: 'Sleep Medicine',
  town: 'Fort Atkinson', phone: '(262) 555-0144', fax: '(920) 555-0145', new_patients: 'accepted', pedi: 'declined', spanish: 'declined',
  booking_delay: '—', insurance: 'DDDDDDD',
  closed: {
    reason: 'Provider retired',
    closed_on: '2026-07-01',
    notes: 'No associate took over the practice; patients were referred out individually rather than to one successor.',
    successor_office_id: null,
    recorded_by: 'Dana Whitmore',
    recorded_at: '2026-07-02T09:00:00Z',
  },
})

// Sablemoor Endocrine Care -- stays open. It is the *target* of the
// pending close_office request (e); the office itself only reflects a
// closure once that request is approved.
export const sablemoorEndocrineCare = makeOffice({
  provider_name: 'Sablemoor Endocrine Care', specialty: 'Endocrinology', subspecialty: 'Diabetes Care',
  town: 'Salem Lakes', phone: '(262) 555-0145', fax: '(920) 555-0146', new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '3 weeks', insurance: 'AAUAAUA',
})

// Pellmoor Acupuncture Collective -- closed with a successor: Bracklewood
// Acupuncture & Wellness, above. The second of the two closed offices.
export const pellmoorAcupunctureCollective = makeOffice({
  provider_name: 'Pellmoor Acupuncture Collective', specialty: 'Acupuncture', subspecialty: 'Pain Management',
  town: 'Waukesha', phone: '(262) 555-0146', fax: '(920) 555-0147', new_patients: 'declined', pedi: 'unknown', spanish: 'unknown',
  booking_delay: '—', insurance: 'UUUUUUU',
  closed: {
    reason: 'Practice merged',
    closed_on: '2026-06-15',
    notes: 'Folded into Bracklewood Acupuncture & Wellness; existing patients were transferred with their records.',
    successor_office_id: bracklewoodAcupunctureWellness.id,
    recorded_by: 'Dana Whitmore',
    recorded_at: '2026-06-16T11:00:00Z',
  },
})

export const offices: Office[] = [
  ...orrisvaleSites,
  kestrowBreastHealth,
  figmoorAcupunctureWellness,
  brindlecoveCardiologyWaukesha,
  brindlecoveCardiologyMenomoneeFalls,
  nantlemereEndocrinology,
  bracklewoodValleyNeurology,
  corvaneDermatology,
  aldermoorOrthopedicsSheboygan,
  aldermoorOrthopedicsCedarGrove,
  southwynPtSalemLakes,
  southwynPtPaddockLake,
  pellmoorHeartVascularWaukesha,
  pellmoorHeartVascularNewBerlin,
  glenmarrowFamilyOrthopedics,
  wrenmoorNeurologyAssociates,
  kestrowDermatologyCaledonia,
  kestrowDermatologyWindPoint,
  bracklewoodAcupunctureWellness,
  brackenvaleEndocrineSpecialists,
  nantlemereOncologyWaukesha,
  nantlemereOncologyNewBerlin,
  wexmoorPhysicalTherapyCenter,
  millwynFamilyDermatology,
  eastwynOrthopedicsJefferson,
  eastwynOrthopedicsFortAtkinson,
  corrowmereCardiologyGroup,
  wardlowNeurologySleep,
  sablemoorEndocrineCare,
  pellmoorAcupunctureCollective,
  // The invented sample directory (see "Bulk offices" above): 480 offices
  // in 12 cities, ids 37 to 516.
  ...sampleOffices(),
]

/** The records below keep the ids the screen routes and tests open (the
 *  out-of-state office is 812, the worst-case long office 815), whatever the size of
 *  the generated directory above. */
const PINNED_TAIL_FIRST_ID = 812
if (nextOfficeId > PINNED_TAIL_FIRST_ID) throw new Error('the sample directory grew into the pinned ids; raise PINNED_TAIL_FIRST_ID')
nextOfficeId = PINNED_TAIL_FIRST_ID

// The out-of-state town's one office.
offices.push(makeOffice({
  provider_name: 'Ashlowe Family Pediatrics', specialty: 'Pediatrics', subspecialty: 'General Pediatrics',
  town: 'Madras, OR', phone: '(541) 555-0150', fax: '(541) 555-0151', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2 weeks', insurance: 'AAUAAUU',
}))

// Hollowmere Cancer Center -- the two-specialty office:
// Hematology (main) + Oncology, so the results, records and CSV read two
// names here. Built and pushed after `offices` (not inside the literal),
// so every earlier office keeps its pinned id.
export const hollowmereCancerCenter = makeOffice({
  provider_name: 'Hollowmere Cancer Center', specialty: 'Hematology', subspecialty: 'Medical Oncology',
  town: 'Waukesha', phone: '(262) 555-0151', fax: '(920) 555-0151', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '2 weeks', insurance: 'AAAAAAA', verify: 'engine', website: 'https://hollowmerecancercenter.example',
  specialties: [{ name: 'Hematology', main: true }, { name: 'Oncology', main: false }],
})
offices.push(hollowmereCancerCenter)

// Mossgrove Rehabilitation -- a long first specialty name plus a second, so
// the compact results' cut specialty line and its full-list title show in
// `/ui-shell`. Pushed last, so every earlier id stays pinned.
export const mossgroveRehab = makeOffice({
  provider_name: 'Mossgrove Rehabilitation', specialty: 'Physical Medicine and Rehabilitation', subspecialty: '',
  town: 'Brookfield', phone: '(262) 555-0152', fax: '(920) 555-0152', new_patients: 'accepted', pedi: 'declined', spanish: 'declined',
  booking_delay: '1 week', insurance: 'AAAAAAA', verify: 'engine', website: 'https://mossgroverehab.example',
  specialties: [{ name: 'Physical Medicine and Rehabilitation', main: true }, { name: 'Pain Medicine', main: false }],
})
offices.push(mossgroveRehab)

// ─── Worst-case lengths (containment) ──────────────────────────────────────
// Real names and addresses run long; short fixture names would hide a row
// that overflows its panel on a phone. Fictional, `.example` only. Pushed last, so every
// earlier id stays pinned; the bulk change requests below draw from the pool
// as it stood before these, so none of their picks move either.
const changeRequestPool: Office[] = [...offices]

/** 60+ characters, a 13-letter word, and a website with no break in it. */
export const worstCaseLongOffice = makeOffice({
  provider_name: 'Comprehensive Pediatric Rehabilitation and Developmental Therapy Center',
  specialty: 'Physical Therapy', subspecialty: 'Pediatric Rehabilitation',
  town: 'Oconomowoc', phone: '(262) 555-0153', fax: '(920) 555-0153', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '3+ months', insurance: 'AAUAAUA', verify: 'engine',
  website: 'https://www.comprehensivepediatricrehabilitationanddevelopmentaltherapycenter.example/newpatientreferralintakeandscheduling',
})
offices.push(worstCaseLongOffice)

/** A closed office whose name, reason and note all run long. */
export const worstCaseClosedOffice = makeOffice({
  provider_name: 'Northwyn Valley Neurodevelopmental and Behavioral Pediatrics Associates',
  specialty: 'Neurology', subspecialty: 'Developmental Neurology',
  town: 'Oconomowoc', phone: '(262) 555-0154', fax: '(920) 555-0154', new_patients: 'declined', pedi: 'accepted', spanish: 'declined',
  booking_delay: '—', insurance: 'UUUUUUU',
  closed: {
    reason: 'Practice closed after the lead neurologist retired and the remaining clinicians joined other groups',
    closed_on: '2026-08-29',
    notes: 'The building lease ended that week. Patients in active developmental evaluations were offered '
      + 'transfers to Comprehensive Pediatric Rehabilitation and Developmental Therapy Center; everyone else received a '
      + 'letter listing three nearby practices. Records requests go to the custodian named in the closing notice.',
    successor_office_id: null,
    recorded_by: 'Dana Whitmore',
    recorded_at: '2026-08-30T10:15:00Z',
  },
})
offices.push(worstCaseClosedOffice)

// ─── "Usually referred by a specialist" ────────────────────────────────────
// The API puts `specialist_referred` on every specialty object it sends: the
// engine's list (the API's list of specialist-referred services, matched by name or also-named,
// ignoring case) gives `referred_by`, and the note is always the same sentence.
// The fixture carries the entries it can show, copied from that list; any other
// specialty is null (here: the key left off, as every other fixture row reads).
const SPECIALIST_REFERRED_FIXTURE: { names: string[]; referred_by: string }[] = [
  { names: ['Neuro Ophthalmology', 'Neuro-ophthalmology'], referred_by: 'ophthalmology or neurology' },
  { names: ['Radiation Oncology'], referred_by: 'oncology or a cancer surgeon' },
  { names: ['Maternal-Fetal Medicine'], referred_by: 'the obstetric provider' },
  { names: ['Electrophysiology'], referred_by: 'cardiology' },
  { names: ['Interventional Cardiology'], referred_by: 'cardiology' },
]

/** The note for a specialty name, or null: byte-for-byte the sentence the API sends. */
export function specialistReferredOf(name: string | null | undefined): SpecialistReferred | null {
  const key = (name ?? '').trim().toLowerCase()
  if (!key) return null
  const hit = SPECIALIST_REFERRED_FIXTURE.find((e) => e.names.some((n) => n.toLowerCase() === key))
  return hit ? { referred_by: hit.referred_by, note: `Usually referred by a specialist (${hit.referred_by})` } : null
}

/** `row` with its `specialist_referred` added when the name has one. */
export function withSpecialistReferred<T extends { value: string }>(row: T): T & { specialist_referred?: SpecialistReferred } {
  const sr = specialistReferredOf(row.value)
  return sr ? { ...row, specialist_referred: sr } : row
}

/** Two offices whose specialty is one the engine lists, so the note shows in the
 *  picker, on a result row and on the record. Pushed after every pinned id and
 *  after the change-request pool, so nothing earlier moves. */
export const neuroEyeInstitute = makeOffice({
  provider_name: 'Nantlemere Neuro-Eye Institute', specialty: 'Neuro-ophthalmology', subspecialty: '',
  town: 'Waukesha', phone: '(262) 555-0155', fax: '(920) 555-0155', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '3 weeks', insurance: 'AAAAUAA', verify: 'engine', website: 'https://nantlemereneuroeye.example',
  specialties: [{ name: 'Neuro-ophthalmology', main: true, specialist_referred: specialistReferredOf('Neuro-ophthalmology') }],
})
offices.push(neuroEyeInstitute)

export const radiationOncologyCenter = makeOffice({
  provider_name: 'Byrnmoor Radiation Oncology Center', specialty: 'Radiation Oncology', subspecialty: '',
  town: 'Caledonia', phone: '(262) 555-0156', fax: '(920) 555-0156', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '1 week', insurance: 'AAAAAAA', verify: 'engine', website: 'https://byrnmoorradonc.example',
  specialties: [{ name: 'Radiation Oncology', main: true, specialist_referred: specialistReferredOf('Radiation Oncology') }],
})
offices.push(radiationOncologyCenter)

/** A scheduled closure: an open office whose closing a reviewer approved for a
 *  later day, so the row's "Closing 15 Nov" note is seen beside a name of 60
 *  characters (the worst case it must never cut). Pushed after the earlier offices, so every
 *  earlier id stays pinned. */
export const SCHEDULED_CLOSING_ON = '2026-11-15'
export const scheduledClosingOffice = makeOffice({
  provider_name: 'Pellmoor River Pediatric Pulmonology and Sleep Medicine Care',
  specialty: 'Pulmonology', subspecialty: 'Sleep Medicine',
  town: 'Caledonia', phone: '(262) 555-0157', fax: '(920) 555-0157', new_patients: 'declined', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '2 weeks', insurance: 'AAAAUAA', verify: 'dana',
})
scheduledClosingOffice.closing_on = SCHEDULED_CLOSING_ON
offices.push(scheduledClosingOffice)

// ─── Geography ─────────────────────────────────────────────────────────────
// The "Town or county" picker's list as `GET /catalog/places` answers it:
// typed ids over the official town and county lists. Four offices
// outside the WI fixture, pushed last so every earlier id stays pinned: Eugene
// and one of its other names (Whiteaker), Trevor (Salem Lakes) and
// Jefferson, OR -- a name the clinic also has in WI. Every count is what
// picking the option returns (the fixture filter below).
export const eugeneCardiology = makeOffice({
  provider_name: 'Barrowby Cardiology', specialty: 'Cardiology', subspecialty: '',
  town: 'Eugene', phone: '(458) 555-0160', fax: '(458) 555-0162', new_patients: 'accepted', pedi: 'declined', spanish: 'accepted',
  booking_delay: '2 weeks', insurance: 'AAUAAUA',
})
export const whiteakerPediatrics = makeOffice({
  provider_name: 'Juniperwick Pediatrics', specialty: 'Pediatrics', subspecialty: 'General Pediatrics',
  town: 'Whiteaker', phone: '(458) 555-0161', fax: '(458) 555-0163', new_patients: 'accepted', pedi: 'accepted', spanish: 'accepted',
  booking_delay: '1 week', insurance: 'AAAAUAA',
})
export const trevorEndocrine = makeOffice({
  provider_name: 'Wexcombe Endocrine Associates', specialty: 'Endocrinology', subspecialty: '',
  town: 'Trevor', phone: '(262) 555-0162', fax: '(920) 555-0162', new_patients: 'accepted', pedi: 'accepted', spanish: 'unknown',
  booking_delay: '3 weeks', insurance: 'AAUAAUU',
})
export const jeffersonOrCardiology = makeOffice({
  provider_name: 'Fallowby Cardiology', specialty: 'Cardiology', subspecialty: '',
  town: 'Jefferson, OR', phone: '(971) 555-0163', fax: '(971) 555-0164', new_patients: 'accepted', pedi: 'declined', spanish: 'unknown',
  booking_delay: '1 month', insurance: 'AAUAAUA',
})
// Their region text as a clinic's own table would hold it.
eugeneCardiology.region = 'Lane County'
whiteakerPediatrics.region = 'Lane County'
trevorEndocrine.region = 'Kenosha'
jeffersonOrCardiology.region = 'Marion County'
offices.push(eugeneCardiology, whiteakerPediatrics, trevorEndocrine, jeffersonOrCardiology)

interface FixtureGeo {
  id: string
  kind: PlaceOption['kind']
  label: string
  state: string
  county_id?: string
  parent?: string
  /** The office location texts (lower case) this option finds. */
  texts: string[]
}

const HOME_TOWNS: [string, string, string][] = [
  ['Jefferson', '5505509280', '55055'], ['Fort Atkinson', '5505573760', '55055'],
  ['Wind Point', '5510118640', '55101'], ['Union Grove', '5510122240', '55101'], ['Caledonia', '5510174300', '55101'],
  ['Cedar Grove', '5511745460', '55117'], ['Sheboygan', '5511749960', '55117'],
  ['New Berlin', '5513319180', '55133'], ['Menomonee Falls', '5513322960', '55133'], ['Brookfield', '5513354640', '55133'],
  ['Waukesha', '5513359000', '55133'], ['Oconomowoc', '5513380780', '55133'],
  ['Paddock Lake', '5505948340', '55059'], ['Salem Lakes', '5505967460', '55059'], ['Twin Lakes', '5505977000', '55059'],
]

const GEO_TOWNS: FixtureGeo[] = [
  ...HOME_TOWNS.map(([name, geoid, county]): FixtureGeo => ({
    id: `town:${geoid}`, kind: 'town', label: name, state: 'WI', county_id: county,
    // A town finds its other names' offices too (Trevor is Salem Lakes).
    texts: name === 'Salem Lakes' ? ['salem lakes', 'trevor'] : [name.toLowerCase()],
  })),
  { id: 'town:4103102690', kind: 'town', label: 'Madras', state: 'OR', county_id: '41031', texts: ['madras, or'] },
  { id: 'town:4103907000', kind: 'town', label: 'Eugene', state: 'OR', county_id: '41039', texts: ['eugene', 'whiteaker'] },
  { id: 'town:4104708490', kind: 'town', label: 'Jefferson', state: 'OR', county_id: '41047', texts: ['jefferson, or'] },
  // The generated sample directory's cities.
  ...sampleData.towns.map((t): FixtureGeo => ({
    id: `town:${t.geoid}`, kind: 'town', label: t.town, state: t.state, county_id: t.county_fips,
    texts: [`${t.town}, ${t.state}`.toLowerCase()],
  })),
]

const GEO_PLACES: FixtureGeo[] = [
  { id: 'place:4103907000:whiteaker', kind: 'place', label: 'Whiteaker (Eugene)', state: 'OR', county_id: '41039', parent: 'town:4103907000', texts: ['whiteaker'] },
  { id: 'place:5505967460:trevor', kind: 'place', label: 'Trevor (Salem Lakes)', state: 'WI', county_id: '55059', parent: 'town:5505967460', texts: ['trevor'] },
]

const COUNTY_NAMES: [string, string, string][] = [
  ['55055', 'Jefferson County', 'WI'], ['55101', 'Racine County', 'WI'], ['55117', 'Sheboygan County', 'WI'],
  ['55133', 'Waukesha County', 'WI'], ['55059', 'Kenosha County', 'WI'],
  ['41031', 'Jefferson County', 'OR'], ['41039', 'Lane County', 'OR'],
  ['41047', 'Marion County', 'OR'],
  ...sampleData.towns.map((t): [string, string, string] => [t.county_fips, t.county, t.state]),
]

const townsIn = (pick: (t: FixtureGeo) => boolean) => GEO_TOWNS.filter(pick).flatMap((t) => t.texts)

const GEO_COUNTIES: FixtureGeo[] = COUNTY_NAMES.map(([fips, label, state]) => ({
  id: `county:${fips}`, kind: 'county', label, state, texts: townsIn((t) => t.county_id === fips),
}))

/** The clinic's own areas; the second is the worst-case length (65 characters, a 13-letter word). */
export const fixtureAreas: { id: number; name: string; towns: string[] }[] = [
  { id: 1, name: 'Bracklewood Valley', towns: ['town:5513380780', 'town:5513354640'] },
  { id: 2, name: 'Southeastern Northwynshire and Eastwyn Shore Valley Partner Group', towns: ['town:4103102690', 'town:5505509280', 'town:5505573760'] },
]

/** An area's towns as `/catalog/areas` sends them (typed id, label, state, county). */
export function fixtureAreaTowns(ids: readonly string[]) {
  const byId = new Map(GEO_TOWNS.map((t) => [t.id, t]))
  return ids.flatMap((id) => {
    const t = byId.get(id)
    return t ? [{ id: t.id, label: t.label, state: t.state, county_id: t.county_id ?? null }] : []
  })
}

/** The Your areas tab's starting list, in the API's shape. */
export const fixtureAreaRows = () =>
  fixtureAreas.map((a) => ({ id: `area:${a.id}`, area_id: a.id, name: a.name, towns: fixtureAreaTowns(a.towns) }))

const GEO_AREAS: FixtureGeo[] = fixtureAreas.map((a) => ({
  id: `area:${a.id}`, kind: 'area', label: a.name, state: 'WI',
  texts: townsIn((t) => a.towns.includes(t.id)),
}))

const GEO_ALL: FixtureGeo[] = [...GEO_AREAS, ...GEO_COUNTIES, ...GEO_TOWNS, ...GEO_PLACES]
const GEO_BY_ID = new Map(GEO_ALL.map((g) => [g.id, g]))

// The later cities' state (see "The later cities" below), declared here: the picker's first count reads it.
let moreOn = false
let settleMore: ((rows: Office[]) => void) | undefined
let moreLoad: Promise<void> | null = null
let moreDone = false
let standIns: Office[] = []

/** Where an office is, for the search box's places (`state:`, `county:`, `city:`, `zip:`): its town's state,
 *  county and Census place, and its street's ZIP. Undefined for an office in no sample town. */
interface OfficeWhere { state: string; county: string; geoid: string; label: string; zip?: string; borough?: string }

const townByText = (): Map<string, FixtureGeo> =>
  new Map(GEO_TOWNS.flatMap((t) => t.texts.map((text) => [text, t] as [string, FixtureGeo])))
let townsByText = townByText()
/** A later city's office in another county than its town's (New York's Brooklyn), by office id. */
const officeBorough = new Map<number, { county_fips: string; cousub: string }>()

function officeWhere(o: Pick<Office, 'id' | 'location'>): OfficeWhere | undefined {
  const town = townsByText.get(o.location.toLowerCase())
  if (!town?.county_id) return undefined
  const borough = officeBorough.get(o.id)
  return {
    state: STATE_FIPS[town.state] ?? '', county: borough?.county_fips ?? town.county_id, geoid: town.id.slice(5),
    label: town.label, zip: samplePlaceOf(o.id)?.zip, borough: borough?.cousub,
  }
}

/** The location text and county the sample's offices carry for a town or place picked by its id, as the API stores the
 *  list's own words and not the ones sent with the request; null for an id the sample does not hold. */
export function fixtureTownText(id: unknown): { location: string; region: string } | null {
  const geo = typeof id === 'string' ? GEO_BY_ID.get(id) : undefined
  if (!geo || (geo.kind !== 'town' && geo.kind !== 'place')) return null
  const name = geo.label.replace(/ \(.*\)$/, '')
  const full = `${name}, ${geo.state}`
  const location = geo.texts.includes(full.toLowerCase()) ? full : name
  return { location, region: REGION_OF[location] ?? '' }
}

/**
 * Whether office `o` is found by one location filter value: a typed id by
 * the office texts it holds; a place the search box names (a state, county,
 * Census place or town government, or a ZIP) by where the office is; legacy
 * text as today (the office's region or location, case folded).
 */
export function fixtureLocationMatch(o: Office, value: string): boolean {
  const geo = GEO_BY_ID.get(value)
  if (geo && geo.kind !== 'county') return geo.texts.includes(o.location.toLowerCase())
  const kind = value.slice(0, value.indexOf(':'))
  const code = value.slice(value.indexOf(':') + 1)
  const where = /^(state|county|city|zip)$/.test(kind) ? officeWhere(o) : undefined
  if (where) {
    if (kind === 'state') return where.state === code
    if (kind === 'county') return where.county === code
    if (kind === 'zip') return where.zip === code
    // A Census place: state and place code. A town government (10 digits): a borough by its own code, else
    // the town of that name in that state.
    if (code.length === 7) return where.geoid.slice(0, 2) + where.geoid.slice(5) === code
    if (where.borough) return where.borough === code
    const named = placeById(value)
    return Boolean(named) && STATE_FIPS[named!.state] === where.state && plain(named!.name) === plain(where.label)
  }
  if (geo) return geo.texts.includes(o.location.toLowerCase())
  // A whole state (the demo's search box): its offices by their state.
  if (/^state:\d{2}$/.test(value)) {
    const postal = Object.entries(STATE_FIPS).find(([, fips]) => fips === value.slice(6))?.[0]
    return Boolean(postal) && o.location.endsWith(', ' + postal)
  }
  if (/^(town|county|place|area|city|zip):/.test(value)) return false
  const v = value.toLowerCase()
  return o.region.toLowerCase() === v || o.location.toLowerCase() === v
}

/** The picker's options (open offices only), each counted the way picking it finds offices. Until the later
 *  cities' offices arrive, their places rows stand in for them in the counts. */
export function fixturePlaceOptions(rows: Office[] = offices): PlaceOption[] {
  const open = [...rows.filter((o) => !o.is_closed), ...(rows === offices ? moreStandIns() : [])]
  return GEO_ALL
    .map((g): PlaceOption => ({
      id: g.id, kind: g.kind, label: g.label, state: g.state,
      ...(g.county_id ? { county_id: g.county_id } : {}),
      ...(g.parent ? { parent: g.parent } : {}),
      count: open.filter((o) => fixtureLocationMatch(o, g.id)).length,
    }))
    .filter((p) => p.kind === 'area' || p.kind === 'county' || p.count > 0)
}

/** Exported for the picker's own tests and the shots: the list as it loads. */
export const placeOptions: PlaceOption[] = fixturePlaceOptions()

// ─── The later cities (the public demo) ───────────────────────────────────
//
// Forty more cities, one in every other state, DC and Puerto Rico
// (`sampleData/more-towns.json` and `more-offices.json`, from the same
// generator). Their towns join the lists when the demo turns them on; their
// 1,200 offices load as a file of their own after the first map draws, or as
// soon as a search needs them, so the first page loads no more than before.
// Every list above (requests, tickets, people, logs) was drawn before them, so
// none of those moves. Office ids start at 10,000.

export const MORE_FIRST_ID = 10000
type MoreTown = (typeof moreTowns.towns)[number] & { boroughs?: { name: string; county: string; county_fips: string; cousub: string; area: string; first: number }[] }
const MORE_TOWNS = moreTowns.towns as MoreTown[]
const moreKey = (t: MoreTown) => `${t.town.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${t.state.toLowerCase()}`
const boroughOf = (t: MoreTown, n: number) => (t.boroughs ? [...t.boroughs].reverse().find((b) => n >= b.first) : undefined)
const FIRST_STATES = new Set([...sampleData.towns.map((t) => t.state), 'WI', 'OR'].map((st) => STATE_FIPS[st]))


/** The later cities' towns and counties in every list (the demo turns this on once, before its first read).
 *  `settle` is given their offices when they load, before any read sees them. */
export function enableMoreSample(settle?: (rows: Office[]) => void): void {
  if (moreOn) return
  moreOn = true
  settleMore = settle
  const towns = MORE_TOWNS.map((t): FixtureGeo => ({
    id: `town:${t.geoid}`, kind: 'town', label: t.town, state: t.state, county_id: t.county_fips,
    texts: [`${t.town}, ${t.state}`.toLowerCase()],
  }))
  const counties = MORE_TOWNS.flatMap((t) => (t.boroughs ?? [t]).map((c): FixtureGeo => ({
    id: `county:${c.county_fips}`, kind: 'county', label: c.county, state: t.state,
    texts: c.county_fips === t.county_fips ? [`${t.town}, ${t.state}`.toLowerCase()] : [],
  })))
  GEO_TOWNS.push(...towns)
  GEO_COUNTIES.push(...counties)
  GEO_ALL.push(...counties, ...towns)
  for (const g of [...counties, ...towns]) GEO_BY_ID.set(g.id, g)
  townsByText = townByText()
  for (const t of MORE_TOWNS) REGION_OF[`${t.town}, ${t.state}`] = t.county
  sampleCityMappings.push(...MORE_TOWNS.map((t, i) => ({ id: 17 + sampleData.towns.length + i, town: `${t.town}, ${t.state}`, region: t.county })))
  // Until the offices arrive, one stand-in per places row counts them in the place lists.
  const at = new Map<string, number>()
  standIns = (samplePlaces as SamplePlace[]).flatMap((p) => {
    const t = MORE_TOWNS.find((m) => p.ref.startsWith(moreKey(m) + '-'))
    if (!t) return []
    const n = (at.get(moreKey(t)) ?? 0) + 1
    at.set(moreKey(t), n)
    const id = MORE_FIRST_ID + MORE_TOWNS.indexOf(t) * 100 + n
    const b = boroughOf(t, n)
    if (b) officeBorough.set(id, { county_fips: b.county_fips, cousub: b.cousub })
    sampleRefs.set(id, p.ref)
    return [{ id, location: `${t.town}, ${t.state}`, region: b?.county ?? t.county, is_closed: false } as Office]
  })
}

function moreStandIns(): Office[] {
  return moreOn && !moreDone ? standIns : []
}

/**
 * The later cities' offices (about 1 MB). A built app fetches them as a plain
 * JSON file, cached with the other built files, and parsed as data rather than
 * compiled as code; development and tests read the module.
 */
function readMoreOffices(): Promise<{ offices: unknown[] }> {
  if (import.meta.env.PROD) {
    return fetch(moreOfficesUrl).then((r) => {
      if (!r.ok) throw new Error(`the sample offices did not load (${r.status})`)
      return r.json() as Promise<{ offices: unknown[] }>
    })
  }
  return import('./sampleData/more-offices.json').then((m) => m.default)
}

/** Loads the later cities' offices once; they join `offices` (ids from 10,000), with their streets and points. */
export function loadMoreSample(): Promise<void> {
  if (!moreOn) return Promise.resolve()
  moreLoad ??= readMoreOffices().then((more) => {
    const before = nextOfficeId
    const rows = (more.offices as SampleRow[]).map((s) => {
      const t = MORE_TOWNS.find((m) => m.town === s.town && m.state === s.state)!
      const n = Number(s.ref.slice(s.ref.lastIndexOf('-') + 1))
      nextOfficeId = MORE_FIRST_ID + MORE_TOWNS.indexOf(t) * 100 + n
      return sampleOffice(s)
    })
    nextOfficeId = before
    settleMore?.(rows)
    offices.push(...rows)
    moreDone = true
  }, (err: unknown) => {
    // A failed read is tried again by the next search that needs it.
    moreLoad = null
    throw err
  })
  return moreLoad
}

let moreSoon: Promise<void> | null = null

/** The same load, started `ms` from the first call unless something started it sooner: for reads that
 *  are not the pins (counts, lists), so the first map draw never waits for this file. */
export function loadMoreSampleSoon(ms: number): Promise<void> {
  if (!moreOn) return Promise.resolve()
  return moreLoad ?? (moreSoon ??= new Promise<void>((resolve) => { setTimeout(resolve, ms) }).then(loadMoreSample))
}

/** True while a search could find a later city's office that has not loaded yet: no place picked, or a place
 *  outside the first cities' states. */
export function moreSampleNeeded(locations: readonly string[] | undefined): boolean {
  if (!moreOn || moreDone) return false
  if (!locations?.length) return true
  return locations.some((v) => {
    const m = /^(state|county|city|town|place):(\d{2})/.exec(v)
    if (m) return !FIRST_STATES.has(m[2])
    if (v.startsWith('area:')) return false
    const t = v.trim().toLowerCase()
    return !GEO_ALL.some((g) => g.kind === 'town' && !MORE_TOWNS.some((m) => `town:${m.geoid}` === g.id) && (g.texts.includes(t) || g.label.toLowerCase() === t))
      && !sampleData.towns.some((s) => s.county.toLowerCase() === t)
  })
}

/* The official towns the clinic has no office in yet,
   for the office forms' reference list (`?scope=reference`). */
const REFERENCE_ONLY: FixtureGeo[] = [
  { id: 'town:5511739220', kind: 'town', label: 'Elkhart Lake', state: 'WI', county_id: '55117', texts: [] },
  { id: 'town:5505959000', kind: 'town', label: 'Somers', state: 'WI', county_id: '55059', texts: [] },
  { id: 'town:4100509175', kind: 'town', label: 'Lake Oswego', state: 'OR', county_id: '41005', texts: [] },
  { id: 'place:4103907000:bethel', kind: 'place', label: 'Bethel (Eugene)', state: 'OR', county_id: '41039', parent: 'town:4103907000', texts: [] },
  { id: 'county:41005', kind: 'county', label: 'Clackamas County', state: 'OR', texts: [] },
]

/**
 * `GET /catalog/places?scope=reference`: every official town and other name
 * in the clinic's states, with their counties, whether or not an office is
 * filed there yet (no areas: a form files a town).
 */
export function fixtureReferencePlaces(rows: Office[] = offices): PlaceOption[] {
  const open = rows.filter((o) => !o.is_closed)
  return [...GEO_COUNTIES, ...GEO_TOWNS, ...GEO_PLACES, ...REFERENCE_ONLY].map((g): PlaceOption => ({
    id: g.id, kind: g.kind, label: g.label, state: g.state,
    ...(g.county_id ? { county_id: g.county_id } : {}),
    ...(g.parent ? { parent: g.parent } : {}),
    count: open.filter((o) => g.texts.includes(o.location.toLowerCase())).length,
  }))
}

/**
 * How old text values map to typed ids: a town's name, a
 * county's name with or without its last word ("Racine" -> Racine County), an
 * area's name, a place's card or bare name; every hit, in every state.
 */
export function fixtureLegacy(texts: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const text of texts) {
    const t = text.trim().toLowerCase()
    const hits = GEO_ALL.filter((g) => {
      const l = g.label.toLowerCase()
      if (g.kind === 'town') return l === t || g.texts[0] === t
      if (g.kind === 'county') return l === t || l.replace(/ (county|planning region)$/, '') === t
      if (g.kind === 'place') return l === t || l.replace(/ \(.*\)$/, '') === t
      return l === t
    }).map((g) => g.id)
    out[text] = Array.from(new Set(hits))
  }
  return out
}

// Ages seen on a handful of rows, one per part the age filter plays (section
// 5's tier table), so `/ui-shell` shows the dividers, labels and the Ages
// column the real API would feed. Everything else keeps no rows, which is
// every office's state on day one outside the seeded clinic.
setAges(orrisvaleCaledonia, [[0, null]])
setAges(nantlemereEndocrinology, [[0, 36]])
setAges(corvaneDermatology, [[36, 216, 'Sample Child Program']])
setAges(brindlecoveCardiologyWaukesha, [[216, null]])

/** Seeded rows carry their origin, which the note reads. */
function setSeededAges(o: Office, rows: [number, number | null][], origin: 'clinic_notes' | 'clinic_pedi_mark'): void {
  setAges(o, rows)
  o.age_ranges = (o.age_ranges ?? []).map((r) => ({ ...r, origin }))
  o.ages_note = origin === 'clinic_notes'
    ? "From this office's notes · not confirmed"
    : "From the office's old sees-children mark · not confirmed"
}

setSeededAges(millwynFamilyDermatology, [[60, 216]], 'clinic_notes')

/** The fixture's offices by the part they play in the age filter -- the
 *  fixture test looks them up this way, never by name. */
export const AGE_FIXTURE_IDS = {
  allAges: orrisvaleCaledonia.id,
  markedYes: orrisvaleNewBerlin.id,
  markedNo: kestrowBreastHealth.id,
  unmarked: figmoorAcupunctureWellness.id,
  adultsOnly: brindlecoveCardiologyWaukesha.id,
  underThree: nantlemereEndocrinology.id,
  programOnly: corvaneDermatology.id,
} as const

// ─── Specialty / subspecialty catalog, derived from the rows above ─────────
// Counted rather than hand-kept, so adding or editing an office above can
// never leave these out of step with what the rows actually say.

function valueCounts(values: string[]): ValueCount[] {
  const counts = new Map<string, number>()
  // An office with no subspecialty is not a value.
  for (const v of values) if (v.trim()) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, count]) => withSpecialistReferred({ value, count }))
}

export const specialtyCounts: ValueCount[] = valueCounts(offices.map((o) => o.specialty))
export const subspecialtyCounts: ValueCount[] = valueCounts(offices.map((o) => o.subspecialty))

/**
 * A held clinic's reads carry no Release 1 keys. The API
 * omits `specialties` (the `{name, main}` lists) and people's `npi` for a
 * held clinic — keys absent, never null — so the fixture answers held reads
 * (`?release1=0`) the same way: held cards, rows and people lines read as a
 * held clinic sees them. Group rows keep their `specialties: string[]` (the
 * API sends its existing computation there), and saved-filter `specialties: string[]`
 * payloads are untouched: only object lists with a `name` are dropped, and
 * only string `npi` keys. Deep-clones, so the shared fixture consts below
 * are never mutated by a held read.
 */
export function stripHeldKeys<T>(value: T): T {
  // A clone of an array is the same array type; TypeScript cannot follow that through `map`.
  if (Array.isArray(value)) return value.map(stripHeldKeys) as T
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'npi' && typeof v === 'string') continue
      if (
        k === 'specialties' && Array.isArray(v) &&
        v.every((s) => typeof s === 'object' && s !== null && 'name' in (s as Record<string, unknown>))
      ) continue
      out[k] = stripHeldKeys(v)
    }
    return out as T
  }
  return value
}

/** A HistoryOfficeRef off a live office row, so a change request or history
 *  event can never name an office differently than the office names itself. */
export const ref = (o: Office): HistoryOfficeRef => ({ id: o.id, provider_name: o.provider_name, location: o.location })

// ─── Bulk-generated change requests (Updates & Data queue, at scale) ──────
//
// ~700 change requests, mixed status, dates across 18 months -- enough for
// the queue's own paging and its date-range filters to have something to
// page and filter, not just the 8 hand-written scenarios below (keep those
// exactly as they are; tests read them by id).

const CHANGE_REQUEST_PEOPLE = [
  'Dana Whitmore', 'Priya Ashdown', 'Jordan Castellano', 'Morgan Ibarra', 'Casey Faulkner',
  'Reese Okafor', 'Avery Sorensen', 'Quinn Tavares', 'Rowan Delgado', 'Skyler Marchetti',
]
const CHANGE_TYPE_WEIGHTS: [string, number][] = [
  ['update', 0.65], ['bulk_update', 0.12], ['add_offices', 0.08], ['close_office', 0.08], ['verify', 0.07],
]
const CHANGE_REQUEST_FIELDS: (keyof Pick<Office, 'phone' | 'fax' | 'booking_delay' | 'website' | 'notes'>)[] = [
  'phone', 'fax', 'booking_delay', 'website', 'notes',
]

/** Spreads created_at across the last `days` days, newest bias so a fresh
 *  load still reads as "mostly recent activity" rather than a flat blur. */
const BULK_NOW = Date.parse('2026-09-27T12:00:00Z')

function bulkDateWithinDays(days: number): string {
  const now = BULK_NOW
  const offsetDays = Math.floor(bulkRng() * bulkRng() * days)
  return new Date(now - offsetDays * 86_400_000 - rngInt(0, 86_399) * 1000).toISOString()
}

/** A generated new-practice request names its practice, as the server
 *  requires (and as cr-3 does), so its queue card reads "Harbor View
 *  Cardiology Partners / A new practice" rather than "New practice / A new
 *  practice". Built from the row's index and office, never from the shared
 *  rng, so every other generated value stays exactly where it was. */
const NEW_PRACTICE_PREFIXES = [
  'Hartlemere View', 'Stonewyn', 'Maplewick', 'Cedarholt', 'Rivenbrook', 'Oakmarrow', 'Seawyn', 'Pinecombe',
]
const NEW_PRACTICE_SUFFIXES = ['Partners', 'Group', 'Center', 'Associates']
function newPracticePayload(i: number, office: Office): ChangeRequest['payload'] {
  const prefix = NEW_PRACTICE_PREFIXES[i % NEW_PRACTICE_PREFIXES.length]
  const suffix = NEW_PRACTICE_SUFFIXES[Math.floor(i / NEW_PRACTICE_PREFIXES.length) % NEW_PRACTICE_SUFFIXES.length]
  return {
    provider_name: `${prefix} ${office.specialty} ${suffix}`,
    specialty: office.specialty,
    subspecialty: office.subspecialty,
    locations: [{ location: office.location, region: office.region }],
  }
}

/** The words a generated request carries, picked by its index for the same reason. */
const REQUEST_NOTES = [
  'Send the referral by fax; they call the patient within two days.',
  'Parking is behind the building. The elevator is by the pharmacy.',
  'Ask for the referral coordinator, not the front desk.',
  'New patients need a photo ID and an insurance card at the first visit.',
  'Closed Wednesday afternoons.',
]
const REJECTION_REASONS = [
  'The front desk confirmed the number on file this week.',
  'Two people called and got the old answer. Please check again.',
  'This belongs to their other office. I corrected that record instead.',
  'Already changed by an earlier request.',
]
const websiteOf = (office: Office) =>
  office.website || `https://${office.provider_name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.example`

function generateBulkChangeRequests(pool: Office[], count: number): ChangeRequest[] {
  const out: ChangeRequest[] = []
  for (let i = 1; i <= count; i++) {
    const office = rngPick(pool)
    const status = rngWeighted<ChangeRequest['status']>(['Pending', 'Approved', 'Rejected'], [0.28, 0.55, 0.17])
    const changeType = rngWeighted(CHANGE_TYPE_WEIGHTS.map(([t]) => t), CHANGE_TYPE_WEIGHTS.map(([, w]) => w))
    const submittedBy = rngPick(CHANGE_REQUEST_PEOPLE)
    const createdAt = bulkDateWithinDays(548) // ~18 months
    const decided = status !== 'Pending'
    const processedBy = decided ? rngPick(['Morgan Ellery', 'Dana Whitmore', 'Priya Ashdown']) : null
    // Decided 1-72 hours after it came in, but never after the generator's
    // own "now" (a request from yesterday can't have been decided tomorrow).
    const processedAt = decided
      ? new Date(Math.min(Date.parse(createdAt) + rngInt(1, 72) * 3_600_000, BULK_NOW)).toISOString()
      : null
    const field = rngPick(CHANGE_REQUEST_FIELDS)
    const before = String(office[field] ?? '')
    const after = field === 'phone' || field === 'fax' ? bulkPhone() : field === 'booking_delay' ? rngPick(BULK_BOOKING_DELAYS) : field === 'website' ? websiteOf(office) : REQUEST_NOTES[i % REQUEST_NOTES.length]
    const pending = status === 'Pending'
    const drawnCount = status === 'Rejected' ? null : rngInt(0, 3)
    const newPractice = changeType === 'add_offices' ? newPracticePayload(i, office) : null
    // A new practice creates its one office, so approving it writes (or
    // wrote) exactly one site, never "nothing on file"; Rejected stays null.
    // The draw above still runs for it, so every later row in the seeded
    // sequence stays the same.
    const changedCount = newPractice && status !== 'Rejected' ? 1 : drawnCount
    out.push({
      id: `cr-bulk-${i}`,
      office_ids: changeType === 'bulk_update' ? [office.id] : [],
      affected: pending && !newPractice ? [{ id: office.id, provider_name: office.provider_name, location: office.location, changes: [{ field, before, after }] }] : [],
      offices: [ref(office)],
      new_values: [],
      change_type: changeType,
      office_id: changeType === 'bulk_update' ? null : office.id,
      payload: newPractice ?? { [field]: after },
      changes_summary: newPractice
        ? `New practice: ${String(newPractice.provider_name)} — 1 location`
        : field.charAt(0).toUpperCase() + field.slice(1).replace('_', ' '),
      status,
      submitted_by: submittedBy,
      processed_by: processedBy,
      processed_at: processedAt,
      rejection_reason: status === 'Rejected' ? REJECTION_REASONS[i % REJECTION_REASONS.length] : '',
      created_at: createdAt,
      changed_count: changedCount,
      // A decided request that changed nothing on file (`changed_count === 0`)
      // is the one case that earns a credit note (as in the
      // hand-written cr-6/cr-8 above) -- never true for a Rejected row,
      // which carries no `changed_count` at all.
    })
  }
  return out
}

// ─── Change requests (the Updates & Data queue) ────────────────────────────

export const changeRequests: ChangeRequest[] = [
  // (a) Approved bulk update across the seven Orrisvale PT locations.
  {
    id: 'cr-1',
    office_ids: orrisvaleSites.map((o) => o.id),
    affected: [],
    offices: orrisvaleSites.map(ref),
    new_values: [],
    change_type: 'bulk_update',
    office_id: null,
    payload: { notes: BULK_NOTE },
    changes_summary: 'notes across 7 locations',
    status: 'Approved',
    submitted_by: 'Dana Whitmore',
    processed_by: 'Morgan Ellery',
    processed_at: '2026-09-10T16:00:00Z',
    rejection_reason: '',
    created_at: '2026-09-10T14:32:00Z',
    changed_count: 7,
  },
  // (b) Pending phone update on Kestrow Regional Breast Health.
  {
    id: 'cr-2',
    office_ids: [],
    affected: [
      {
        id: kestrowBreastHealth.id,
        provider_name: kestrowBreastHealth.provider_name,
        location: kestrowBreastHealth.location,
        changes: [{ field: 'phone', before: kestrowBreastHealth.phone, after: '(262) 555-0199' }],
      },
    ],
    offices: [ref(kestrowBreastHealth)],
    new_values: [],
    change_type: 'update',
    office_id: kestrowBreastHealth.id,
    payload: { phone: '(262) 555-0199' },
    changes_summary: 'Phone',
    status: 'Pending',
    submitted_by: 'Dana Whitmore',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-09-14T09:15:00Z',
    changed_count: 1,
  },
  // (c) Pending new practice: Pellmoor Sleep Medicine, two sites, one new
  // subspecialty value for NewValueReview to render.
  {
    id: 'cr-3',
    office_ids: [],
    affected: [],
    offices: [],
    new_values: [
      { field: 'subspecialty', value: 'Pediatric Sleep Medicine', kind: 'subspecialty', suggestions: [], also_pending: 0 },
    ],
    change_type: 'add_offices',
    office_id: null,
    payload: {
      provider_name: 'Pellmoor Sleep Medicine',
      specialty: 'Neurology',
      subspecialty: 'Pediatric Sleep Medicine',
      phone: '(262) 555-0170',
      locations: [
        { location: 'Waukesha', region: 'Waukesha' },
        { location: 'New Berlin', region: 'Waukesha' },
      ],
    },
    changes_summary: 'New practice: Pellmoor Sleep Medicine — 2 locations',
    status: 'Pending',
    submitted_by: 'Dana Whitmore',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-09-15T11:00:00Z',
    changed_count: 5,
  },
  // (d) Rejected booking-delay update on Corvane Dermatology.
  {
    id: 'cr-4',
    office_ids: [],
    affected: [
      {
        id: corvaneDermatology.id,
        provider_name: corvaneDermatology.provider_name,
        location: corvaneDermatology.location,
        changes: [{ field: 'booking_delay', before: corvaneDermatology.booking_delay, after: '6+ months' }],
      },
    ],
    offices: [ref(corvaneDermatology)],
    new_values: [],
    change_type: 'update',
    office_id: corvaneDermatology.id,
    payload: { booking_delay: '6+ months' },
    changes_summary: 'Booking delay',
    status: 'Rejected',
    submitted_by: 'Dana Whitmore',
    processed_by: 'Morgan Ellery',
    processed_at: '2026-09-12T10:00:00Z',
    rejection_reason:
      'Booking delay was checked directly with the front desk this week and is still 2-3 weeks; the submitted value looks like a mismatched note.',
    created_at: '2026-09-11T13:20:00Z',
    changed_count: null,
  },
  // (e) Pending closure of Sablemoor Endocrine Care.
  {
    id: 'cr-5',
    office_ids: [],
    affected: [
      {
        id: sablemoorEndocrineCare.id,
        provider_name: sablemoorEndocrineCare.provider_name,
        location: sablemoorEndocrineCare.location,
        changes: [{ field: 'is_closed', before: 'false', after: 'true' }],
      },
    ],
    offices: [ref(sablemoorEndocrineCare)],
    new_values: [],
    change_type: 'close_office',
    office_id: sablemoorEndocrineCare.id,
    payload: { reason: 'Provider relocated out of state; no longer seeing patients at this location.' },
    changes_summary: 'Close office: Provider relocated out of state; no longer seeing patients at this location.',
    status: 'Pending',
    submitted_by: 'Dana Whitmore',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-09-15T15:45:00Z',
    changed_count: 1,
  },
  // (f) Approved fax update on Brindlecove Cardiology Associates. The fax it
  // carried was the one already on file, so it changed nothing: the card
  // says "Changed nothing on file." (7.1).
  {
    id: 'cr-6',
    office_ids: [],
    affected: [],
    offices: [ref(brindlecoveCardiologyWaukesha)],
    new_values: [],
    change_type: 'update',
    office_id: brindlecoveCardiologyWaukesha.id,
    payload: { fax: brindlecoveCardiologyWaukesha.fax },
    changes_summary: 'Fax',
    status: 'Approved',
    submitted_by: 'Dana Whitmore',
    processed_by: 'Morgan Ellery',
    processed_at: '2026-09-13T09:00:00Z',
    rejection_reason: '',
    created_at: '2026-09-12T08:30:00Z',
    changed_count: 0,
  },
  // (g) Pending bulk ages update across three Orrisvale PT locations, each
  // starting from a different Ages state: `proposed_ages` names every target
  // office's own before and after, not only the first, so /ui-shell shows
  // each one.
  {
    id: 'cr-7',
    office_ids: [orrisvaleCaledonia.id, orrisvaleNewBerlin.id, orrisvaleUnionGrove.id],
    affected: [],
    offices: [orrisvaleCaledonia, orrisvaleNewBerlin, orrisvaleUnionGrove].map(ref),
    new_values: [],
    change_type: 'bulk_update',
    office_id: null,
    payload: { age_ranges: [{ min_age_months: 216, under_age_months: null, tag_id: null }] },
    changes_summary: 'Ages seen across 3 locations',
    status: 'Pending',
    submitted_by: 'Dana Whitmore',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-09-18T10:00:00Z',
    changed_count: 3,
    proposed_ages: [orrisvaleCaledonia, orrisvaleNewBerlin, orrisvaleUnionGrove].map((o) => ({
      office_id: o.id, provider_name: o.provider_name, location: o.location,
      before: o.ages_text ?? 'Ages not recorded', after: 'Adults 18 and over',
    })),
  },
  // (h) Pending phone update that repeats the number already on file: the
  // card says "This request changes nothing on file."
  {
    id: 'cr-8',
    office_ids: [],
    affected: [
      {
        id: corvaneDermatology.id,
        provider_name: corvaneDermatology.provider_name,
        location: corvaneDermatology.location,
        changes: [],
      },
    ],
    offices: [ref(corvaneDermatology)],
    new_values: [],
    change_type: 'update',
    office_id: corvaneDermatology.id,
    payload: { phone: corvaneDermatology.phone },
    changes_summary: 'Phone',
    status: 'Pending',
    submitted_by: 'Priya Ashdown',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-09-19T09:30:00Z',
    changed_count: 0,
  },
  // (i) A scheduled closure: a pending closure whose day is about three weeks
  // ahead (counted from today, Eastern, so it stays ahead), on the office with
  // the longest name: the review reads "Closes <day>" at worst-case length.
  {
    id: 'cr-9',
    office_ids: [],
    affected: [
      {
        id: worstCaseLongOffice.id,
        provider_name: worstCaseLongOffice.provider_name,
        location: worstCaseLongOffice.location,
        changes: [{ field: 'is_closed', before: 'false', after: 'true' }],
      },
    ],
    offices: [ref(worstCaseLongOffice)],
    new_values: [],
    change_type: 'close_office',
    office_id: worstCaseLongOffice.id,
    payload: {
      reason: 'The center moves into the new children’s wing at the hospital.',
      closed_on: addDaysISO(easternTodayISO(), 21),
    },
    changes_summary: 'Close office: The center moves into the new children’s wing at the hospital.',
    status: 'Pending',
    submitted_by: 'Dana Whitmore',
    processed_by: null,
    processed_at: null,
    rejection_reason: '',
    created_at: '2026-10-27T15:10:00Z',
    changed_count: 1,
  },
  // Bulk-generated (see above): 692 more, mixed status, dates across the
  // last 18 months, against the generated offices -- lands the queue near
  // ~700 change requests.
  ...generateBulkChangeRequests(changeRequestPool, 692),
]

// ─── Directory history (org-wide trail + per-office trail) ─────────────────

export const historyEvents: HistoryEvent[] = [
  // A closing approved ahead of its day and applied on
  // that day by the hourly pass: Wardlow Neurology & Sleep, closed 1 Jul 2026
  // (its record's closure, recorded by the approver). The event reads "Closed
  // 1 Jul 2026 by Data hygiene engine"; the approver's line is unchanged.
  {
    id: 'hist-scheduled-close-applied',
    change_type: 'close_office',
    outcome: 'approved',
    submitted_at: '2026-06-08T14:05:00Z',
    decided_at: '2026-06-09T13:40:00Z',
    submitted_by: 'Morgan Ellery',
    decided_by: 'Dana Whitmore',
    summary: 'Close office: Provider retired',
    offices: [ref(wardlowNeurologySleep)],
    office_count: 1,
    changes: [],
    sites: [],
    closure: {
      closed_on: '2026-07-01',
      reason: 'Provider retired',
      notes: '',
      successor_office_id: null,
      takes_effect_on: '2026-07-01',
      applied_by: 'Data hygiene engine',
      schedule_ended: null,
    },
    rejection_reason: '',
  },
  // A closing day a steward cancelled before it came. The
  // office stays open; the event reads "Closing day canceled", never "Closes".
  {
    id: 'hist-scheduled-close-cancelled',
    change_type: 'close_office',
    outcome: 'approved',
    submitted_at: '2026-10-05T14:05:00Z',
    decided_at: '2026-10-06T13:40:00Z',
    submitted_by: 'Dana Whitmore',
    decided_by: 'Morgan Ellery',
    summary: 'Close office: The group planned to merge this site into Caledonia.',
    offices: [ref(corrowmereCardiologyGroup)],
    office_count: 1,
    changes: [],
    sites: [],
    closure: {
      closed_on: '2026-10-31',
      reason: 'The group planned to merge this site into Caledonia.',
      notes: '',
      successor_office_id: null,
      takes_effect_on: '2026-10-31',
      applied_by: null,
      schedule_ended: 'cancelled',
    },
    rejection_reason: '',
  },
  // The approved closing of the office above, whose day is
  // still ahead: the event carries `takes_effect_on`, and no `applied_by` yet.
  {
    id: 'hist-scheduled-close-1',
    change_type: 'close_office',
    outcome: 'approved',
    submitted_at: '2026-10-27T14:05:00Z',
    decided_at: '2026-10-28T13:40:00Z',
    submitted_by: 'Dana Whitmore',
    decided_by: 'Morgan Ellery',
    summary: 'Close office: The practice moves into the hospital clinic.',
    offices: [ref(scheduledClosingOffice)],
    office_count: 1,
    changes: [],
    sites: [],
    closure: {
      closed_on: SCHEDULED_CLOSING_ON,
      reason: 'The practice moves into the hospital clinic.',
      notes: '',
      successor_office_id: null,
      takes_effect_on: SCHEDULED_CLOSING_ON,
      applied_by: null,
      schedule_ended: null,
    },
    rejection_reason: '',
  },
  // The ages seed the engine wrote: `clinic_seed`, no account behind it, so
  // the API names the engine on both ends (a change type only the system
  // writes) and keeps the stored summary.
  ...[corvaneDermatology, bracklewoodValleyNeurology].map((office, i): HistoryEvent => ({
    id: `hist-seed-${i + 1}`,
    change_type: 'clinic_seed',
    outcome: 'applied',
    submitted_at: `2026-10-14T1${i}:12:00Z`,
    decided_at: `2026-10-14T1${i}:12:00Z`,
    submitted_by: ENGINE_NAME,
    decided_by: ENGINE_NAME,
    summary: 'Ages corrected from Birth through 18 to All ages. The Pedi mark meant the office sees children too.',
    offices: [ref(office)],
    office_count: 1,
    changes: [{ field: 'age_ranges', kind: 'ages', after: 'All ages', current: 'All ages', still_applies: true }],
    sites: [],
    closure: null,
    rejection_reason: '',
  })),
  // An office Load a spreadsheet added to the clinic's own directory
  // from the list it sent -- `clinic_list`, no account and not the engine. The app reads it "Added from your list on {day}".
  {
    id: 'hist-list-1',
    change_type: 'clinic_list',
    outcome: 'applied',
    submitted_at: LIST_ADDED_AT,
    decided_at: LIST_ADDED_AT,
    submitted_by: '',
    decided_by: null,
    summary: 'Added from your list',
    offices: [ref(wexmoorPhysicalTherapyCenter)],
    office_count: 1,
    changes: [
      { field: 'provider_name', kind: 'field', after: wexmoorPhysicalTherapyCenter.provider_name, current: wexmoorPhysicalTherapyCenter.provider_name, still_applies: true },
      { field: 'specialty', kind: 'field', after: wexmoorPhysicalTherapyCenter.specialty, current: wexmoorPhysicalTherapyCenter.specialty, still_applies: true },
      { field: 'subspecialty', kind: 'field', after: wexmoorPhysicalTherapyCenter.subspecialty, current: wexmoorPhysicalTherapyCenter.subspecialty, still_applies: true },
      { field: 'location', kind: 'field', after: wexmoorPhysicalTherapyCenter.location, current: wexmoorPhysicalTherapyCenter.location, still_applies: true },
      { field: 'phone', kind: 'field', after: wexmoorPhysicalTherapyCenter.phone, current: wexmoorPhysicalTherapyCenter.phone, still_applies: true },
      { field: 'fax', kind: 'field', after: wexmoorPhysicalTherapyCenter.fax, current: wexmoorPhysicalTherapyCenter.fax, still_applies: true },
    ],
    sites: [],
    closure: null,
    rejection_reason: '',
  },
  // Mirrors change request (a): the approved bulk update, decided.
  {
    id: 'hist-1',
    change_type: 'bulk_update',
    outcome: 'approved',
    submitted_at: '2026-09-10T14:32:00Z',
    decided_at: '2026-09-10T16:00:00Z',
    submitted_by: 'Dana Whitmore',
    decided_by: 'Morgan Ellery',
    summary: 'Bulk update across seven offices of Orrisvale Physical Therapy, approved by Morgan Ellery.',
    offices: orrisvaleSites.map(ref),
    office_count: orrisvaleSites.length,
    changes: [{ field: 'notes', kind: 'field', after: BULK_NOTE, current: BULK_NOTE, still_applies: true }],
    sites: [],
    closure: null,
    rejection_reason: '',
  },
  // The data hygiene engine's run on Figmoor Acupuncture Wellness -- never
  // a request, so submitted_by/decided_by both name the engine rather than an
  // account in the queue.
  {
    id: 'hist-2',
    change_type: 'harvest_apply',
    outcome: 'applied',
    submitted_at: ENGINE_VERIFIED_AT,
    decided_at: ENGINE_VERIFIED_AT,
    submitted_by: ENGINE_NAME,
    decided_by: ENGINE_NAME,
    // The summary the API writes for an engine fill.
    summary: `Applied by the ${ENGINE_NAME}. Not a user-submitted request.`,
    offices: [ref(figmoorAcupunctureWellness)],
    office_count: 1,
    changes: [
      { field: 'phone', kind: 'field', after: figmoorAcupunctureWellness.phone, current: figmoorAcupunctureWellness.phone, still_applies: true },
      { field: 'fax', kind: 'field', after: figmoorAcupunctureWellness.fax, current: figmoorAcupunctureWellness.fax, still_applies: true },
      { field: 'website', kind: 'field', after: figmoorAcupunctureWellness.website, current: figmoorAcupunctureWellness.website, still_applies: true },
      { field: 'address_line', kind: 'field', after: `${samplePlaceOf(figmoorAcupunctureWellness.id)?.street}, Caledonia, WI`, current: `${samplePlaceOf(figmoorAcupunctureWellness.id)?.street}, Caledonia, WI`, still_applies: true },
    ],
    sites: [],
    closure: null,
    rejection_reason: '',
    // What the API sends a clinic reader: the engine and the day. The full
    // provenance stays server-side.
    provenance: { method: ENGINE_NAME, verified_at: ENGINE_VERIFIED_AT },
  },
  // Mirrors change request (f): an ordinary approved field update.
  {
    id: 'hist-3',
    change_type: 'update',
    outcome: 'approved',
    submitted_at: '2026-09-12T08:30:00Z',
    decided_at: '2026-09-13T09:00:00Z',
    submitted_by: 'Dana Whitmore',
    decided_by: 'Morgan Ellery',
    summary: 'Field update, approved by Morgan Ellery.',
    offices: [ref(brindlecoveCardiologyWaukesha)],
    office_count: 1,
    changes: [{ field: 'fax', kind: 'field', after: brindlecoveCardiologyWaukesha.fax, current: brindlecoveCardiologyWaukesha.fax, still_applies: true }],
    sites: [],
    closure: null,
    rejection_reason: '',
  },
  // Mirrors change request (d): an ordinary rejected field update.
  {
    id: 'hist-4',
    change_type: 'update',
    outcome: 'rejected',
    submitted_at: '2026-09-11T13:20:00Z',
    decided_at: '2026-09-12T10:00:00Z',
    submitted_by: 'Dana Whitmore',
    decided_by: 'Morgan Ellery',
    summary: 'Field update, rejected by Morgan Ellery.',
    offices: [ref(corvaneDermatology)],
    office_count: 1,
    changes: [{ field: 'booking_delay', kind: 'field', after: '6+ months', current: null, still_applies: null }],
    sites: [],
    closure: null,
    rejection_reason:
      'Booking delay was checked directly with the front desk this week and is still 2-3 weeks; the submitted value looks like a mismatched note.',
  },
  // A direct edit by the signed-in login: the plain
  // "Edited directly" summary, which the event
  // detail reads as "Edited directly by <PersonName>".
  {
    id: 'hist-5',
    change_type: 'direct_edit',
    outcome: 'applied',
    submitted_at: '2026-09-17T15:20:00Z',
    decided_at: '2026-09-17T15:20:00Z',
    submitted_by: 'Morgan Ellery',
    decided_by: 'Morgan Ellery',
    summary: 'Edited directly',
    offices: [ref(kestrowBreastHealth)],
    office_count: 1,
    changes: [{ field: 'booking_delay', kind: 'field', after: kestrowBreastHealth.booking_delay, current: kestrowBreastHealth.booking_delay, still_applies: true }],
    sites: [],
    closure: null,
    rejection_reason: '',
  },
]

// ─── Saved filters ──────────────────────────────────────────────────────────

export const savedFilters: SavedFilter[] = [
  {
    id: 1,
    name: 'Cardiology · Ashcombe Health · Waukesha',
    filters: {
      name: '', search_field: 'provider_name',
      specialty: ['Cardiology'], subspecialties: [], insurances: ['Ashcombe Health'], locations: ['Waukesha'],
      age_band: null, spanish: false, new_patients: true, show_unknown: true,
      include_closed: false,
    },
    created_at: '2026-09-05T10:00:00Z',
  },
  {
    id: 2,
    name: 'PT taking new patients',
    filters: {
      name: '', search_field: 'provider_name',
      specialty: ['Physical Therapy'], subspecialties: [], insurances: [], locations: [],
      age_band: null, spanish: false, new_patients: true, show_unknown: true,
      include_closed: false,
    },
    created_at: '2026-09-08T14:30:00Z',
  },
  // Worst case for containment: a name as long as people type them.
  {
    id: 3,
    name: 'Pediatric developmental evaluations · Northfield Health Plan · Oconomowoc and Waukesha',
    filters: {
      name: '', search_field: 'provider_name',
      specialty: ['Physical Therapy'], subspecialties: [], insurances: [], locations: ['Oconomowoc', 'Waukesha'],
      age_band: null, spanish: false, new_patients: true, show_unknown: true,
      include_closed: false,
    },
    created_at: '2026-09-12T09:45:00Z',
  },
]

// ─── Tickets and teams ─────────────────────────────────────────────────────
//
// What `/ui-shell` puts behind `ticketsApi` and `teamsApi` (dev/fixtureApi.ts
// `ticketsFixtureApi`, `teamsFixtureApi`), so the Tickets page, a ticket, the
// Ask or report drawer and the bell can be clicked through with no backend --
// the first-click test's surfaces. Every name here is synthetic; the shapes
// mirror the API's `ticket_schemas` and `team_schemas` modules.

// Members embedded directly on each `FIXTURE_TEAMS` entry too:
// `teamsFixtureApi.listTeams` hands `FIXTURE_TEAMS`
// straight to the Teams page, never merging `FIXTURE_TEAM_MEMBERS` in, so a
// team with no `members`/`ceiling`/`has_lead` of its own would draw "No one
// yet", "No lead" and a blank ceiling select regardless of this map's
// content. The same arrays back both so there is one list of who is on a
// fixture team, not two that can drift.
// The members are the clinic's own people only, each on one team at most
// (`placeFixtureUsers` below), so every team's
// counts add up to the Users totals.
const FX_ALL_STAFF_MEMBERS: TeamMember[] = []
const FX_REFERRALS_MEMBERS: TeamMember[] = []
const FX_SCHEDULING_MEMBERS: TeamMember[] = []
const FX_SITE_A_MEMBERS: TeamMember[] = []
const FX_LONG_NAME_MEMBERS: TeamMember[] = []

export const FIXTURE_TEAMS: Team[] = [
  {
    id: 'fx-triage', name: 'Master triage', kind: 'master_triage', takes_tickets: true,
    receives: ['access', 'bug', 'feature_request'], open_tickets: 0,
  },
  {
    id: 'fx-all-staff', name: 'All staff', kind: 'all_staff', takes_tickets: true, ceiling: 'steward',
    members: FX_ALL_STAFF_MEMBERS, acting_counts: { Lite: 1 }, has_lead: false, open_tickets: 0,
    // No ticket kind routes here: Questions go to Referrals (below), so the
    // Needs attention list on the dashboard and Teams shows three prompts,
    // not a fourth "All staff still receives Questions".
    receives: [],
  },
  {
    id: 'fx-referrals', name: 'Referrals', kind: 'team', takes_tickets: true, ceiling: 'steward',
    members: FX_REFERRALS_MEMBERS, acting_counts: { Advanced: 1, Basic: 1 }, has_lead: true, open_tickets: 2,
    receives: ['data_problem', 'question'],
  },
  {
    id: 'fx-scheduling', name: 'Scheduling', kind: 'team', takes_tickets: true, ceiling: 'steward',
    members: FX_SCHEDULING_MEMBERS, acting_counts: { Advanced: 1 }, has_lead: true, open_tickets: 1,
    receives: [],
  },
  {
    id: 'fx-site-a', name: 'Site A front desk', kind: 'team', takes_tickets: false, ceiling: 'lite',
    members: FX_SITE_A_MEMBERS, acting_counts: { Lite: 1 }, has_lead: false, open_tickets: 0, receives: [],
  },
  // Worst case for containment: a team name as long as a clinic writes
  // one. No ticket queue, so the bulk tickets' team draw is unchanged. The
  // Advanced fixture person sits on it (FX_MY_TEAMS), so My teams shows it.
  {
    id: 'fx-long-name', name: 'Pediatric Developmental Evaluations and Neurodevelopmental Referral Coordination',
    kind: 'team', takes_tickets: false, ceiling: 'staff',
    members: FX_LONG_NAME_MEMBERS, acting_counts: {}, has_lead: false, open_tickets: 0, receives: [],
  },
]

export const FIXTURE_TEAM_MEMBERS: Record<string, TeamMember[]> = {
  'fx-all-staff': FX_ALL_STAFF_MEMBERS,
  'fx-referrals': FX_REFERRALS_MEMBERS,
  'fx-scheduling': FX_SCHEDULING_MEMBERS,
  'fx-site-a': FX_SITE_A_MEMBERS,
  'fx-long-name': FX_LONG_NAME_MEMBERS,
}

/**
 * The signed-in fixture person's own teams at the level being previewed,
 * so Settings > My teams has a list to show:
 * Basic works All staff and Referrals, Advanced also Scheduling and leads
 * Referrals, and sits on the worst-case long-named team (so My teams is
 * seen at full length; its Basic ceiling also shows the "so you work at
 * Basic on it" line). Lite and Master are on no
 * team -- Lite is the empty state ("You're not on a team yet"), a Master
 * needs none. The same person is written into
 * the member lists above, and each touched team's counts are redrawn, so the
 * Master's Teams screen, My teams and the tickets the fixture lets them work
 * all agree. ShellFixture calls it in render, like `setFixtureTicketRole`:
 * a module value, idempotent.
 */
const FX_MY_TEAMS: Record<Role, { id: string; lead: boolean }[]> = {
  lite: [],
  staff: [{ id: 'fx-all-staff', lead: false }, { id: 'fx-referrals', lead: false }],
  steward: [
    { id: 'fx-all-staff', lead: false }, { id: 'fx-referrals', lead: true }, { id: 'fx-scheduling', lead: false },
    { id: 'fx-long-name', lead: false },
  ],
  owner: [],
}
const FX_LEVEL_LABEL: Record<Role, string> = { lite: 'Lite', staff: 'Basic', steward: 'Advanced', owner: 'Master' }
const FX_LEVEL_RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }

export function setFixtureTeamRole(role: Role): MyTeam[] {
  const me = fixtureProfile.id
  const mine = FX_MY_TEAMS[role]
  const out: MyTeam[] = []
  for (const team of FIXTURE_TEAMS) {
    const members = FIXTURE_TEAM_MEMBERS[team.id]
    if (!members) continue
    const at = members.findIndex((m) => m.user_id === me)
    if (at !== -1) members.splice(at, 1)
    const seat = mine.find((t) => t.id === team.id)
    if (seat) {
      const ceiling = team.ceiling ?? 'owner'
      const level: Role = FX_LEVEL_RANK[ceiling] < FX_LEVEL_RANK[role] ? ceiling : role
      members.push({
        user_id: me, name: fixtureProfile.display_name, granted_role: FX_LEVEL_LABEL[role],
        team_role: FX_LEVEL_LABEL[level], is_lead: seat.lead, can_work: level !== 'lite', disabled: false,
      })
      out.push({
        id: team.id, name: team.name, ceiling: team.ceiling ?? null, team_role: level, is_lead: seat.lead,
        has_queue: team.takes_tickets,
      })
    }
    const counts: Record<string, number> = {}
    for (const m of members) if (m.team_role) counts[m.team_role] = (counts[m.team_role] ?? 0) + 1
    team.acting_counts = counts
    team.has_lead = members.some((m) => m.is_lead)
  }
  // The bell's access row fits the person: a Master is on no team, so theirs
  // says they were taken off one; anyone else's says a team's level changed.
  const access = fixtureTicketNotifications.find((n) => n.type === 'team_access_changed')
  const team = FIXTURE_TEAMS.find((t) => t.id === (role === 'owner' ? 'fx-scheduling' : 'fx-site-a'))
  if (access && team) {
    access.payload = {
      ...access.payload, team_id: team.id, team_name: team.name,
      ...(role === 'owner'
        ? { reason: 'removed', previous: 'owner', current: 'owner' }
        : { reason: 'ceiling', previous: 'staff', current: 'lite' }),
    }
  }
  return out
}

export const FIXTURE_TICKET_ROUTES: TicketRouteRow[] = [
  { category: 'data_problem', team_id: 'fx-referrals', team_name: 'Referrals', locked: false, to_masters: false },
  { category: 'question', team_id: 'fx-referrals', team_name: 'Referrals', locked: false, to_masters: false },
  { category: 'access', team_id: 'fx-triage', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'bug', team_id: 'fx-triage', team_name: 'Master triage', locked: true, to_masters: true },
  { category: 'feature_request', team_id: 'fx-triage', team_name: 'Master triage', locked: true, to_masters: true },
]

const FX_TIME = '2026-09-24T14:00:00Z'

function fxTicket(
  over: Partial<TicketFull> & Pick<TicketFull, 'id' | 'number' | 'subject'>, body = '', answer = '',
): TicketFull {
  const raiser = over.submitted_by ?? 'Rosa Kestrin'
  const at = over.created_at ?? FX_TIME
  // The first message and the created event are the raiser's own, at the
  // ticket's own time (the ticket names its raiser once, on this message).
  const messages: TicketFull['messages'] = [{
    id: (over.number ?? 0) * 10, kind: 'reply', author_id: over.user_id ?? 'fx-rosa',
    author_name: raiser,
    from_submitter: true, body: body || 'The number on the record rings through to a fax line.', removed: false,
    created_at: at,
  }]
  if (answer) {
    messages.push({
      id: (over.number ?? 0) * 10 + 1, kind: 'reply', author_id: over.holder_id ?? 'fx-dev',
      author_name: over.holder_name || 'Dev Marlowe',
      from_submitter: false, body: answer, removed: false, created_at: over.resolved_at ?? at,
    })
  }
  return {
    category: 'data_problem', category_label: 'Wrong or missing directory info', status: 'open',
    team_id: 'fx-referrals', team_name: 'Referrals', team_kind: 'team', team_archived: false,
    user_id: 'fx-rosa', submitted_by: 'Rosa Kestrin', raised_by_app: false,
    holder_id: null, holder_name: '', escalated_at: null, escalated_by: '',
    message_count: messages.length, created_at: FX_TIME, updated_at: FX_TIME, resolved_at: null, about: null, context_route: '',
    overdue_reason: null,
    messages,
    events: [{
      id: (over.number ?? 0) * 10, type: 'created', actor_kind: 'person', actor_id: over.user_id ?? 'fx-rosa',
      actor_name: raiser,
      from_team_id: null, from_team_name: null, to_team_id: over.team_id ?? 'fx-referrals',
      to_team_name: over.team_name ?? 'Referrals', subject_user_id: null, subject_user_name: '',
      from_value: null, to_value: null, created_at: at,
    }],
    actions: [], notice: '',
    ...over,
  }
}

/** What a ticket about an office carries, as Ask or report fills it in. */
const aboutOffice = (o: Office): Pick<TicketFull, 'about' | 'context_route'> => ({
  about: { kind: 'office', id: String(o.id), label: `${o.provider_name} (${o.location})`, can_open: true },
  context_route: '/offices/:id',
})

// ─── Bulk-generated tickets (Tickets list, at scale) ───────────────────────

const BULK_TICKET_PEOPLE = [
  'Rosa Kestrin', 'Dev Marlowe', 'Priya Ashdown', 'Maureen Holloway', 'Jordan Castellano', 'Morgan Ibarra',
  'Casey Faulkner', 'Reese Okafor', 'Avery Sorensen', 'Quinn Tavares',
]
const BULK_TICKET_STATUSES: TicketFull['status'][] = ['open', 'in_progress', 'waiting', 'resolved']
/** What is asked, in the raiser's words, and the answer a resolved one got. */
interface TicketWords { subject: string; body: string; answer: string }
const BULK_TICKET_WORDS: Record<TicketCategory, TicketWords[]> = {
  data_problem: [
    { subject: 'Wrong phone or fax', body: 'The fax number on the record is busy all day. The front desk gave me a new one this morning.', answer: 'Thank you. The new fax number is on the record.' },
    { subject: 'Moved or closed', body: 'Their voicemail says they moved. The address here is the old one.', answer: 'I called to confirm. The address is corrected.' },
    { subject: 'Insurance is wrong', body: 'They told me they stopped taking Bramblecote PPO. The record still says accepted.', answer: 'Confirmed with their billing desk. The record now says not accepted.' },
    { subject: 'Not taking referrals', body: 'They sent my referral back. They are full until spring.', answer: 'New patients now reads no on their record.' },
  ],
  question: [
    { subject: 'How do I export a filtered list?', body: 'I need the orthopedic offices in Waukesha as a spreadsheet.', answer: 'Set the filters first, then use Export. It takes the list you see.' },
    { subject: 'How do I save a search?', body: 'I run the same dermatology search every morning.', answer: 'Use Save this search. It stays under Saved.' },
    { subject: 'Where do I see my past requests?', body: 'I suggested a fax change last week and want to know if it went through.', answer: 'It went through on Tuesday. Your requests are under Updates and data.' },
  ],
  access: [
    { subject: 'Need Advanced access to review requests', body: 'I am covering for our coordinator this month.', answer: 'Done. You are Advanced on Referrals.' },
    { subject: 'New phone, no sign-in codes', body: 'My codes still go to my old phone.', answer: 'I reset your second step. Set it up again at your next sign-in.' },
    { subject: 'New hire needs an account', body: 'They start Monday at the front desk.', answer: 'The account is ready. The setup link went to their work email.' },
  ],
  bug: [
    { subject: 'The printout cuts off the last column', body: 'The fax column is missing when I print the list.', answer: 'Turn the page sideways in the print window and it fits.' },
    { subject: 'The app is slow on the old desk computer', body: 'The one by the window takes a long time to open a record.', answer: 'Its browser was out of date. It is updated now.' },
    { subject: 'The page is too wide on my phone', body: 'I have to scroll sideways to read a record.', answer: 'The phone was zoomed in. It reads fine at normal size.' },
  ],
  feature_request: [
    { subject: 'Add a field for parking', body: 'I get asked if there is a lot or only street parking.', answer: 'There is a Parking field on every record now.' },
    { subject: 'Add a field for wheelchair access', body: 'Some offices are up a flight of stairs.', answer: 'Added. Please fill it in when you call an office.' },
    { subject: 'Add a field for interpreters', body: 'We ask every new office if they have one.', answer: 'Added, with room for phone or video.' },
  ],
}

/** Fills the Tickets list out to `count` more rows, spread evenly across
 *  every team, category and status so every filter combination the page
 *  offers has at least a few rows behind it. */
function generateBulkTickets(count: number): TicketFull[] {
  const out: TicketFull[] = []
  const teams = FIXTURE_TEAMS.filter((t) => t.takes_tickets)
  let number = 100
  for (let i = 0; i < count; i++) {
    const category = TICKET_CATEGORIES[i % TICKET_CATEGORIES.length]
    const team = rngPick(teams)
    const status = rngPick(BULK_TICKET_STATUSES)
    const submittedBy = rngPick(BULK_TICKET_PEOPLE)
    const createdAt = bulkDateWithinDays(180)
    const n = number++
    const words = rngPick(BULK_TICKET_WORDS[category])
    // Picked by the ticket's index, never from the shared rng.
    const office = category === 'data_problem' ? changeRequestPool[(i * 37) % changeRequestPool.length] : null
    out.push(fxTicket({
      id: `fx-ticket-${n}`,
      number: n,
      subject: office ? `${words.subject}: ${office.provider_name}` : words.subject,
      ...(office ? aboutOffice(office) : null),
      category,
      category_label: TICKET_CATEGORY_LABEL[category],
      status,
      team_id: team.id,
      team_name: team.name,
      team_kind: team.kind,
      user_id: `fx-bulk-${i}`,
      submitted_by: submittedBy,
      created_at: createdAt,
      updated_at: createdAt,
      resolved_at: status === 'resolved' ? createdAt : null,
      holder_id: status === 'in_progress' || status === 'waiting' ? 'fx-dev' : null,
      holder_name: status === 'in_progress' || status === 'waiting' ? 'Dev Marlowe' : '',
    }, words.body, status === 'resolved' ? words.answer : ''))
  }
  return out
}

/** The fixture's tickets: two new in Referrals (one raised from an office),
 *  one held, one waiting on the raiser, one in Master triage sent up with a
 *  suggested team, one resolved. */
export const fixtureTickets: TicketFull[] = [
  fxTicket({
    id: 'fx-ticket-42', number: 42, subject: `Wrong phone or fax: ${brindlecoveCardiologyWaukesha.provider_name}`,
    ...aboutOffice(brindlecoveCardiologyWaukesha),
  }),
  fxTicket({
    id: 'fx-ticket-43', number: 43, subject: `Moved or closed: ${sablemoorEndocrineCare.provider_name}`,
    ...aboutOffice(sablemoorEndocrineCare),
  }, 'There is a moving notice on the door, and nobody answers the phone.'),
  fxTicket({
    id: 'fx-ticket-44', number: 44, subject: 'How do I save a filter?', category: 'question',
    category_label: 'Question', status: 'in_progress', team_id: 'fx-all-staff', team_name: 'All staff',
    team_kind: 'all_staff', holder_id: 'fx-dev', holder_name: 'Dev Marlowe',
  }, 'I pick the same three filters every morning.'),
  fxTicket({
    id: 'fx-ticket-45', number: 45, subject: `Insurance is wrong: ${whiteakerPediatrics.provider_name}`, status: 'waiting',
    ...aboutOffice(whiteakerPediatrics),
    user_id: fixtureProfile.id, submitted_by: fixtureProfile.display_name, holder_id: 'fx-priya', holder_name: 'Priya Ashdown',
    overdue_reason: 'no_reply',
  }, 'They said no to this plan on the phone. The record says they take it.', 'Which plan was it? They take two with nearly the same name.'),
  fxTicket({
    id: 'fx-ticket-46', number: 46, subject: 'Fax number does not match the office', category: 'data_problem',
    category_label: 'Wrong or missing directory info',
    team_id: 'fx-triage', team_name: 'Master triage', team_kind: 'master_triage', escalated_at: FX_TIME, escalated_by: 'Dev Marlowe',
    events: [{
      id: 461, type: 'sent_to_triage', actor_kind: 'person', actor_id: 'fx-dev', actor_name: 'Dev Marlowe',
      from_team_id: 'fx-referrals', from_team_name: 'Referrals', to_team_id: 'fx-scheduling', to_team_name: 'Scheduling',
      subject_user_id: null, subject_user_name: '', from_value: null,
      to_value: 'belongs_to_other_team', created_at: FX_TIME,
    }],
  }, 'The fax we have goes to the practice next door. They keep forwarding our pages.'),
  fxTicket({
    id: 'fx-ticket-47', number: 47, subject: 'The export button does nothing', category: 'bug',
    category_label: 'Something in the app is broken', status: 'resolved', team_id: 'fx-triage', team_name: 'Master triage',
    team_kind: 'master_triage', user_id: fixtureProfile.id, submitted_by: fixtureProfile.display_name,
  }, 'I press Export on the results and no file arrives.', 'The browser was blocking downloads. It is allowed now.'),
  // Bulk-generated (below): 294 more, spread across every team, category and
  // status, so the Tickets list's own paging and filters have something to
  // page and filter -- lands near ~300 tickets.
  ...generateBulkTickets(294),
]

/** The bell's fixture rows: a reply, a folded pair of new tickets, and a
 *  team access change (`setFixtureTeamRole` fits it to who is signed in), in
 *  the API's own sentences. The bell lists them by id, so the newest has the
 *  highest. */
export const fixtureTicketNotifications: AppNotification[] = [
  {
    id: 9004, type: 'ticket_reply', created_at: '2026-09-25T09:00:00Z', dismissed_at: null,
    payload: { ticket_id: 'fx-ticket-45', number: 45, team_id: 'fx-referrals', team_name: 'Referrals', actor_id: 'fx-priya', actor_name: 'Priya Ashdown' },
  },
  {
    id: 9003, type: 'ticket_new', created_at: '2026-09-25T08:30:00Z', dismissed_at: null,
    payload: { ticket_id: 'fx-ticket-43', number: 43, category: 'data_problem', team_id: 'fx-referrals', team_name: 'Referrals', actor_id: 'fx-rosa', actor_name: 'Rosa Kestrin' },
  },
  {
    id: 9002, type: 'ticket_new', created_at: '2026-09-25T08:20:00Z', dismissed_at: null,
    payload: { ticket_id: 'fx-ticket-42', number: 42, category: 'data_problem', team_id: 'fx-referrals', team_name: 'Referrals', actor_id: 'fx-rosa', actor_name: 'Rosa Kestrin' },
  },
  {
    id: 9001, type: 'team_access_changed', created_at: '2026-09-24T12:00:00Z', dismissed_at: '2026-09-24T12:05:00Z',
    payload: { team_id: 'fx-site-a', team_name: 'Site A front desk', reason: 'ceiling', previous: 'staff', current: 'lite', actor_id: 'fx-maureen', actor_name: 'Maureen Holloway' },
  },
]

// ─── Users (Master Settings > Users, Logs, Teams, the Master Dashboard) ────
//
// `GET /users` behind Master Settings' Users tab and the Logs tab's account
// filter. ~60 users. `fixtureProfile` (the Master signed in
// as) is always users[0]; the rest are synthetic, spread across every role
// so the role gates and the disabled-account row have a few real rows to
// show.

const BULK_USER_FIRST_NAMES = [
  'Alex', 'Bianca', 'Carlos', 'Dana', 'Elena', 'Felix', 'Grace', 'Hassan', 'Ines', 'Jamal',
  'Kira', 'Leo', 'Maya', 'Noah', 'Olivia', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara',
  'Umar', 'Vera', 'Wes', 'Xochitl', 'Yara', 'Zane',
]
const BULK_USER_ROLE_WEIGHTS: [Role, number][] = [['lite', 0.35], ['staff', 0.4], ['steward', 0.18], ['owner', 0.07]]

function generateBulkUsers(count: number): CurrentUser[] {
  const out: CurrentUser[] = []
  for (let i = 0; i < count; i++) {
    const first = rngPick(BULK_USER_FIRST_NAMES)
    const last = rngPick(BULK_SURNAMES)
    const displayName = `${first} ${last}`
    const username = `${first.toLowerCase()}.${last.toLowerCase()}${i}`
    const role = rngWeighted(BULK_USER_ROLE_WEIGHTS.map(([r]) => r), BULK_USER_ROLE_WEIGHTS.map(([, w]) => w))
    const disabled = rngBool(0.06)
    const email = rngBool(0.7) ? `${username}@example.com` : null
    // Drawn and not used, so every random value after it (the rest of this
    // person and everyone generated after them) stays fixed.
    rngBool(0.08)
    out.push({
      id: `fx-user-${i}`,
      username,
      email,
      display_name: displayName,
      role,
      tutorial_dismissed_at: rngBool(0.8) ? bulkDateWithinDays(300) : null,
      disabled_at: disabled ? bulkDateWithinDays(90) : null,
      created_at: bulkDateWithinDays(540),
    })
  }
  return out
}

/** `fixtureProfile` first (the signed-in Master), then 59 generated. The
 *  first generated Master who is still switched on is Casey Faulkner, a
 *  plain clinic Master; a rename, so the generator's random sequence is
 *  unchanged. */
function withPlainMaster(users: CurrentUser[]): CurrentUser[] {
  const casey = users.find((u) => u.role === 'owner' && !u.disabled_at)
  if (casey) {
    casey.display_name = 'Casey Faulkner'
    casey.username = 'casey.faulkner'
    if (casey.email) casey.email = 'casey.faulkner@example.com'
  }
  return users
}
export const fixtureUsers: CurrentUser[] = [fixtureProfile, ...withPlainMaster(generateBulkUsers(59))]

/**
 * The generated people on the fixture's teams, so the Master dashboard's
 * setup prompts, its people cards, the Users totals and the Teams page tell
 * one story. Everyone is on one team at most, so the team counts add up to
 * the Users totals:
 *   Advanced 8 = Referrals 5 + Scheduling 3;
 *   Basic 23 = Referrals 13 + Scheduling 6 (lead Ines Vance)
 *     + the long-named team 1 (Alex Nakamura) + Site A 3 (working as Lite);
 *   Lite 26 = All staff 1 + Site A 23 + the two newest, not placed yet, so the
 *     "on no team" prompt has two real people to point at.
 * Site A front desk is 26 Lite (23 Lite accounts and 3 Basic at its Lite
 * ceiling). All staff keeps its one Lite: every Advanced and Basic person is
 * also on Referrals or Scheduling, so the Needs attention list carries the
 * expected three prompts, not a fourth and fifth about people who get their
 * access only from All staff. Masters need no
 * team; switched-off accounts are left off.
 * Runs once, when this module loads.
 */
function placeFixtureUsers(): void {
  const people = fixtureUsers.filter((u) => u.id !== fixtureProfile.id && u.role !== 'owner' && !u.disabled_at)
  const newest = people
    .filter((u) => u.role === 'lite')
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id))
    .slice(0, 2)
  const unplaced = new Set(newest.map((u) => u.id))
  const seat = (u: CurrentUser, teamRole: string, lead = false): TeamMember => ({
    user_id: u.id, name: u.display_name || u.username, granted_role: FX_LEVEL_LABEL[u.role], team_role: teamRole,
    is_lead: lead, can_work: teamRole !== 'Lite', disabled: false,
  })
  const named = (name: string) => people.find((u) => u.display_name === name && u.role === 'staff')
  const ines = named('Ines Vance')
  const alex = named('Alex Nakamura')
  // Advanced: 5 on Referrals (the first leads it), 3 on Scheduling.
  const advanced = people.filter((u) => u.role === 'steward')
  advanced.forEach((u, i) => {
    if (i < 5) FX_REFERRALS_MEMBERS.push(seat(u, 'Advanced', i === 0))
    else FX_SCHEDULING_MEMBERS.push(seat(u, 'Advanced'))
  })
  // Basic: Ines Vance leads Scheduling; Alex Nakamura is the long-named
  // team's one person; then 5 shared between Referrals and Scheduling, 3 more
  // on Scheduling, 3 on Site A (its Lite ceiling: they work as Lite) and the
  // rest on Referrals.
  if (ines) FX_SCHEDULING_MEMBERS.push(seat(ines, 'Basic', true))
  if (alex) FX_LONG_NAME_MEMBERS.push(seat(alex, 'Basic'))
  const basic = people.filter((u) => u.role === 'staff' && u !== ines && u !== alex)
  basic.forEach((u, i) => {
    if (i < 5) (i % 2 === 0 ? FX_REFERRALS_MEMBERS : FX_SCHEDULING_MEMBERS).push(seat(u, 'Basic'))
    else if (i < 8) FX_SCHEDULING_MEMBERS.push(seat(u, 'Basic'))
    else if (i < 11) FX_SITE_A_MEMBERS.push(seat(u, 'Lite'))
    else FX_REFERRALS_MEMBERS.push(seat(u, 'Basic'))
  })
  // Lite: one on All staff, the rest on Site A front desk.
  const lite = people.filter((u) => u.role === 'lite' && !unplaced.has(u.id))
  lite.forEach((u, i) => (i === 0 ? FX_ALL_STAFF_MEMBERS : FX_SITE_A_MEMBERS).push(seat(u, 'Lite')))
  for (const team of FIXTURE_TEAMS) {
    const members = FIXTURE_TEAM_MEMBERS[team.id]
    if (!members) continue
    const counts: Record<string, number> = {}
    for (const m of members) if (m.team_role) counts[m.team_role] = (counts[m.team_role] ?? 0) + 1
    team.acting_counts = counts
    team.has_lead = members.some((m) => m.is_lead)
  }
}
placeFixtureUsers()

// ─── Logs (Master Settings > Logs) ─────────────────────────────────────────
//
// `GET /logs`, `/logs/event-types` -- ~2,000 rows, paged as the
// real API pages them (fixtureApi.ts's `listLogs` slices this the same way
// `listChangeRequests` etc. already page their own arrays). `phi.swept` is
// named explicitly so the PHI review tab's own filter
// has rows to find.

// Keys the server writes (the API keeps the list) or the log still holds under an
// older name (logWords.ts reads every one of them as words). Keep the list's
// length fixed: the generator's random sequence -- and every row -- depends on it.
// Every type the Logs filter offers.
export const FIXTURE_EVENT_TYPES = [
  'auth.sign_in', 'auth.sign_out', 'user.mfa_reset', 'office.created', 'office.updated',
  'office.verified', 'office.closed', 'office.edited', 'change_request.approved', 'change_request.rejected',
  'ticket.created', 'ticket.resolved', 'user.created', 'user.role_changed', 'phi.swept',
] as const

function generateBulkLogs(count: number): LogRow[] {
  const out: LogRow[] = []
  for (let i = 1; i <= count; i++) {
    const eventType = rngPick(FIXTURE_EVENT_TYPES)
    const user = rngPick(fixtureUsers)
    out.push({
      id: i,
      event_type: eventType,
      details: eventType === 'phi.swept'
        ? { rule: rngPick(['ssn_pattern', 'dob_pattern', 'free_text_name']), field: rngPick(['note', 'ticket_message']) }
        : {},
      created_at: bulkDateWithinDays(90),
      user_id: user.id,
      user_email: user.email,
    })
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((row, i) => ({ ...row, id: i + 1 }))
}

/** ~2,000 rows, newest first (the shape `GET /logs` sends them in). */
export const fixtureLogs: LogRow[] = generateBulkLogs(2000)
