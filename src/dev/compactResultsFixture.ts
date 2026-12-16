import type {
  DirectoryEntry, NodeRef, OfficeDirectoryData, OfficeNode, PersonRecordData, PersonRef,
  PlaceRecordData, PlaceRef,
} from '../lib/directory'
import type { InsuranceStatus, Office, OfficeFilters, OfficePage } from '../lib/types'
import { formatAgeRange, formatRanges } from '../lib/ages'
import { INSURANCE_PLAN_NAMES } from './fixtureData'
import { applyOfficeFilters, compareOffices } from './fixtureApi'
import {
  clinicEntriesWithPeople, clinicLoneOfficeExtraPeople, clinicLoneOfficeId, clinicLoneOfficeWithPeople,
} from '../pages/directory/clinicFixture'

/**
 * The compact-results `?fixture=` states. `directoryFixture.ts` only holds a
 * small hook onto this module; every row for these states lives here. All names, sites (`.example`), NPI
 * values (`9199999xxx`, invented) and phones (`262-555-01xx`) are
 * fictional. New ids are disjoint per kind across all four states: groups
 * 91xxx, places 92xxx, practices 93xxx, offices 94xxx, people 95xxx
 * (sample groups 91001+, places 92001+, practices 93001+, offices
 * 94001+/94301+, people 95001+, big
 * 91101+/92101+/93101+/93201/94101+/94311+/95101+). The clinic's own
 * 1-23 node ids, its 9401-9408 lone-office ids and the paged 9501-9530
 * predate the scheme and stay pinned; their values still collide with no
 * other kind. All ranges clear the plain fixture's ids (people 1-5, offices
 * 100-111/200-201, places 30-35, groups 10-14, and `fixtureData`
 * offices from 1 up).
 *
 * States, each answering a Cardiology search (and a name search over its
 * own entries; any other specialty reads empty):
 * - `cr-sample`: a sample of 3 groups / 12 offices, pinned value-for-value.
 * - `cr-big`: 30 group entries (25 on page 1, 5 on page 2), one 40-office
 *   group, one shared building, a label-matched place, practice matches,
 *   long names, a 7-people office, missing phone/fax/ages, every ages chip
 *   row, and 100+ every-office rows.
 * - `clinic`: `clinicEntriesWithPeople()` (23 + the 7-people lone office).
 * - `clinic-paged`: 30 group-less offices, 25 a page.
 */

export type CompactFixtureState = 'cr-sample' | 'cr-big' | 'clinic' | 'clinic-paged'

export const COMPACT_FIXTURE_STATES: readonly CompactFixtureState[] = ['cr-sample', 'cr-big', 'clinic', 'clinic-paged']

/** The plan the sample's plan column answers (the sample names no plan). */
export const COMPACT_SAMPLE_PLAN = 'Bramblecote Health Plan'

let active: CompactFixtureState | null = null

export function setCompactFixtureState(state: CompactFixtureState | null): void {
  active = state
}

export function compactActiveState(): CompactFixtureState | null {
  return active
}

const LATENCY_MS = 60
const delay = <T>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))

type MockAnswer = 'ok' | 'no' | 'unk'

const answerOf = (answer: MockAnswer): InsuranceStatus =>
  answer === 'ok' ? 'accepted' : answer === 'no' ? 'declined' : 'unknown'

const checkedAt = (checked: string): string | null => {
  if (!checked) return null
  const months: Record<string, string> = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
    Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
  }
  const [day, mon, year] = checked.split(' ')
  return `${year}-${months[mon]}-${day.padStart(2, '0')}T00:00:00Z`
}

/** The sample's ages word to stored ranges: `18+` is 216 months and up. */
type MockAges = 'adult' | 'all' | 'kids' | null

const rangesOf = (ages: MockAges): [number, number | null][] | null => {
  if (ages === 'adult') return [[216, null]]
  if (ages === 'all') return [[0, null]]
  if (ages === 'kids') return [[0, 228]]
  return null
}

const fullNameOf = (display: string): { first: string; last: string } => {
  const name = display.split(',')[0].trim()
  const parts = name.split(/\s+/)
  return { first: parts.slice(0, -1).join(' ') || name, last: parts[parts.length - 1] || name }
}

const personRecord = (
  id: number,
  display: string,
  credentials: string,
  specialty: string,
  work: { officeId: number; officeName: string; place: PlaceRef | null; group: NodeRef | null },
): PersonRecordData => {
  const { first, last } = fullNameOf(display)
  return {
    id,
    full_name: display.split(',')[0].trim(),
    first_name: first,
    last_name: last,
    credentials,
    display: credentials ? `${display.split(',')[0].trim()}, ${credentials}` : display,
    specialty,
    bio_url: '',
    npi: `9199999${String(1000 + (id % 9000)).slice(1)}`,
    npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
    verified_at: null,
    licenses: [],
    affiliations: [],
    works_at: [{
      office_id: work.officeId,
      office_name: work.officeName,
      is_closed: false,
      place: work.place,
      group: work.group,
    }],
    tags: [],
  }
}

const personRefOf = (person: PersonRecordData): PersonRef => ({
  id: person.id,
  display: person.display,
  credentials: person.credentials,
  specialty: person.specialty,
  carries_match: false,
})

function ageCells(ranges: [number, number | null][] | null): { age_ranges: Office['age_ranges']; ages_text: string } {
  if (!ranges || ranges.length === 0) return { age_ranges: [], ages_text: 'Ages not recorded' }
  return {
    age_ranges: ranges.map(([m, u]) => ({
      min_age_months: m,
      under_age_months: u,
      program: null,
      tag_id: null,
      tag_type: null,
      origin: '',
      text: formatAgeRange(m, u),
    })),
    ages_text: formatRanges(ranges.map(([m, u]) => [m, u] as const)),
  }
}

const REGION_OF: Record<string, string> = {
  Waukesha: 'Waukesha', 'New Berlin': 'Waukesha', Brookfield: 'Waukesha', 'Menomonee Falls': 'Waukesha',
  Oconomowoc: 'Waukesha', Caledonia: 'Racine', 'Union Grove': 'Racine', 'Wind Point': 'Racine', Sheboygan: 'Sheboygan',
  'Cedar Grove': 'Sheboygan', Jefferson: 'Jefferson', 'Fort Atkinson': 'Jefferson', 'Twin Lakes': 'Kenosha',
  'Paddock Lake': 'Kenosha', 'Salem Lakes': 'Kenosha',
}

interface CrOfficeSeed {
  id: number
  fullName: string
  practice: NodeRef
  groupName: string | null
  specialty: string
  subspecialty: string
  town: string
  phone: string
  fax: string
  newPatients: InsuranceStatus
  pedi: InsuranceStatus
  spanish: InsuranceStatus
  plan: InsuranceStatus
  ages: [number, number | null][] | null
  verifiedAt: string | null
}

function officeRow(seed: CrOfficeSeed): Office {
  const insurance: Record<string, InsuranceStatus> = {}
  for (const name of INSURANCE_PLAN_NAMES) insurance[name] = name === COMPACT_SAMPLE_PLAN ? seed.plan : 'unknown'
  return {
    id: seed.id,
    provider_name: seed.fullName,
    specialty: seed.specialty,
    subspecialty: seed.subspecialty,
    location: seed.town,
    region: REGION_OF[seed.town] ?? '',
    phone: seed.phone,
    fax: seed.fax,
    new_patients: seed.newPatients,
    pedi: seed.pedi,
    spanish: seed.spanish,
    booking_delay: '2 weeks',
    notes: '',
    website: '',
    is_closed: false,
    closure: null,
    updated_at: '2026-09-01T10:00:00Z',
    verified_at: seed.verifiedAt,
    verified_by: null,
    insurance,
    insurance_verified: null,
    custom: {},
    created_at: '2025-01-10T09:00:00Z',
    ...ageCells(seed.ages),
    clinician_age_ranges: [],
    age_match: null,
    age_match_text: null,
    ages_note: null,
    ages_confirmed_by: null,
    group_name: seed.groupName,
    practice_name: seed.practice.name,
  }
}

function officeNode(seed: {
  id: number
  fullName: string
  practice: NodeRef
  specialty: string
  phone: string
  fax: string
  newPatients: InsuranceStatus
  verifiedAt: string | null
  town: string
  street: string
  ownAddress: boolean
  people: PersonRef[]
  peopleCount: number
  match?: OfficeNode['match']
  context?: boolean
}): OfficeNode {
  return {
    id: seed.id,
    name: seed.fullName,
    practice: seed.practice,
    specialty: seed.specialty,
    phone: seed.phone,
    fax: seed.fax,
    website: '',
    new_patients: seed.newPatients,
    is_closed: false,
    verified_at: seed.verifiedAt,
    // Explicit null (a context office) must survive: `??` would fall
    // through to the default.
    match: seed.match === undefined
      ? { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 }
      : seed.match,
    context: seed.context ?? false,
    location: seed.town,
    address_line: seed.street,
    own_address: seed.ownAddress,
    people: seed.people,
    people_count: seed.peopleCount,
  }
}

// ─── Registries (every new id resolves through the existing loaders) ───────
// Place and person ids are disjoint across states, so the two global maps
// can never answer a foreign record. Office records sit in per-state maps
// so a state only ever reads its own offices.

const placeRecords = new Map<number, PlaceRecordData>()
const personRecords = new Map<number, PersonRecordData>()
const officeDirectories: Record<CompactFixtureState, Map<number, OfficeDirectoryData>> = {
  'cr-sample': new Map(),
  'cr-big': new Map(),
  clinic: new Map(),
  'clinic-paged': new Map(),
}

export function compactPlaceRecord(id: number): PlaceRecordData | undefined {
  return placeRecords.get(id)
}

export function compactPersonRecord(id: number): PersonRecordData | undefined {
  return personRecords.get(id)
}

export function compactOfficeDirectory(id: number): OfficeDirectoryData | undefined {
  return active ? officeDirectories[active].get(id) : undefined
}

export function compactLoadPlace(id: number): Promise<PlaceRecordData> {
  const record = compactPlaceRecord(id)
  return record ? delay(record) : Promise.reject(new Error(`No fixture place ${id}`))
}

export function compactLoadPerson(id: number): Promise<PersonRecordData> {
  const record = compactPersonRecord(id)
  return record ? delay(record) : Promise.reject(new Error(`No fixture person ${id}`))
}

export function compactGetDirectoryOffice(id: number): Promise<OfficeDirectoryData> {
  const record = compactOfficeDirectory(id)
  return record ? delay(record) : Promise.reject(new Error(`No fixture office directory ${id}`))
}

// ─── cr-sample: 3 groups / 12 offices ───────────────────────────────────────
// Pinned value-for-value (compactResultsFixture.test.tsx checks them): group names, kinds,
// "Formerly Brindlecove Medical Partners", sites, offices in that order, towns,
// buildings, streets, zips, phones, faxes, new patients, ages, Spanish,
// plan answers, people, last-checked dates, and the "others" practices.

interface SampleOtherSeed {
  practice: string
  specialty: string
  people: [string, string][]
}

interface SampleOfficeSeed {
  short: string
  town: string
  bld: string
  street: string
  zip: string
  ph: string
  fx: string
  np: MockAnswer
  ages: MockAges
  spanish: MockAnswer
  plan: MockAnswer
  people: [string, string][]
  checked: string
  others?: SampleOtherSeed[]
}

interface SampleGroupSeed {
  name: string
  kind: string
  formerly: string
  site: string
  offices: SampleOfficeSeed[]
}

const SAMPLE_GROUPS: SampleGroupSeed[] = [
  {
    name: 'Nantlemere Health', kind: 'health_system', formerly: 'Brindlecove Medical Partners',
    site: 'https://nantlemerehealth.example/heart',
    offices: [
      {
        short: 'Cardiovascular Institute', town: 'Waukesha', bld: 'Harbor Tower',
        street: '100 Example Plaza, Suite 400', zip: '53186',
        ph: '262-555-0100', fx: '262-555-0101', np: 'ok', ages: 'adult', spanish: 'ok', plan: 'ok',
        people: [['Elena Marshvale', 'MD, FACC'], ['Rafael Ortiz-Bellwyn', 'MD'], ['Priya Natarvel', 'DO, FACC']],
        checked: '21 Sep 2026',
        others: [
          {
            practice: 'Primary Care', specialty: 'Primary Care',
            people: [['Tomas Reywald', 'MD'], ['Grace Liuvane', 'MD'], ['Owen Prattlewyn', 'NP'], ['Mara Silvarren', 'PA-C'], ['Ben Adlemorn', 'MD'], ['Hana Kimberlow', 'NP']],
          },
          {
            practice: 'Endocrinology', specialty: 'Endocrinology',
            people: [['Sofia Brandmoor', 'MD'], ['Leo Grantmere', 'MD'], ['Ada Okonvale', 'NP']],
          },
          {
            practice: 'Imaging Center', specialty: 'Radiology',
            people: [['Ravi Menovane', 'MD'], ['June Castrevin', 'RT']],
          },
        ],
      },
      {
        short: 'Heart Failure Clinic', town: 'Waukesha', bld: '',
        street: '45 Sample Street, Floor 2', zip: '53188',
        ph: '262-555-0102', fx: '262-555-0103', np: 'no', ages: 'adult', spanish: 'ok', plan: 'ok',
        people: [['Marcus Halvern', 'MD, FACC'], ['Nina Fordemere', 'NP']],
        checked: '18 Sep 2026',
      },
      {
        short: 'Cardiovascular Institute', town: 'Sheboygan', bld: 'Bellwyn Medical Building',
        street: '20 Example Avenue, Suite 210', zip: '53081',
        ph: '262-555-0104', fx: '262-555-0105', np: 'ok', ages: 'adult', spanish: 'unk', plan: 'ok',
        people: [['Julia Barrowsel', 'MD'], ['Simon Achevane', 'MD, FACC']],
        checked: '12 Sep 2026',
        others: [
          {
            practice: 'Physical Therapy', specialty: 'Physical Therapy',
            people: [['Kara Olsvane', 'DPT'], ['Matt Riovane', 'PTA']],
          },
        ],
      },
      {
        short: 'Cardiovascular Institute', town: 'Union Grove', bld: '',
        street: '1 Sample Way', zip: '53182',
        ph: '262-555-0106', fx: '262-555-0107', np: 'ok', ages: null, spanish: 'unk', plan: 'unk',
        people: [['Kevin Doylemere', 'MD']],
        checked: '',
      },
      {
        short: "Women's Heart Center", town: 'Brookfield', bld: '',
        street: '300 Example Boulevard', zip: '53005',
        ph: '262-555-0108', fx: '262-555-0109', np: 'ok', ages: 'adult', spanish: 'ok', plan: 'ok',
        people: [['Amara Osterlin', 'MD, FACC'], ['Lena Fischmoor', 'MD']],
        checked: '25 Sep 2026',
      },
      {
        short: 'Pediatric Cardiology', town: 'Waukesha', bld: "Children's Pavilion",
        street: '12 Sample Court', zip: '53186',
        ph: '262-555-0110', fx: '262-555-0111', np: 'ok', ages: 'kids', spanish: 'ok', plan: 'ok',
        people: [['Carmen Divarro', 'MD'], ['Peter Holmvane', 'MD'], ['Yuki Tanavel', 'MD'], ['Rosa Vidarrow', 'NP']],
        checked: '19 Sep 2026',
      },
      {
        short: 'Cardiology', town: 'Twin Lakes', bld: '',
        street: '8 Example Lane', zip: '53181',
        ph: '262-555-0112', fx: '262-555-0113', np: 'unk', ages: 'adult', spanish: 'unk', plan: 'unk',
        people: [['Daniel Shalecroft', 'MD']],
        checked: '',
      },
    ],
  },
  {
    name: 'Briarcombe Heart Associates', kind: 'independent_practice', formerly: '',
    site: 'https://briarcombeheart.example/',
    offices: [
      {
        short: 'Kittering Medical Pavilion', town: 'Caledonia', bld: 'Kittering Medical Pavilion',
        street: '500 Example Road, Suite 3', zip: '53108',
        ph: '262-555-0120', fx: '262-555-0121', np: 'ok', ages: 'all', spanish: 'no', plan: 'ok',
        people: [['Irene Walsingrove', 'MD, FACC'], ['Omar Haddarel', 'MD'], ['Tess Morganvel', 'NP']],
        checked: '22 Sep 2026',
        others: [
          {
            practice: 'Orthopedics', specialty: 'Orthopedics',
            people: [['Neil Burkeley', 'MD'], ['Alma Ruvandel', 'MD'], ['Chris Dunmarrow', 'PA-C']],
          },
          {
            practice: 'Dermatology', specialty: 'Dermatology',
            people: [['Ivy Chenmoor', 'MD'], ['Paul Novarren', 'MD']],
          },
        ],
      },
      {
        short: 'Gildenrow Center', town: 'New Berlin', bld: 'Gildenrow Center',
        street: '75 Sample Drive', zip: '53151',
        ph: '262-555-0122', fx: '262-555-0123', np: 'no', ages: 'adult', spanish: 'unk', plan: 'unk',
        people: [['Victor Langmere', 'MD'], ['Ellen Parrowind', 'PA-C']],
        checked: '9 Sep 2026',
      },
      {
        short: 'Saltmere Plaza', town: 'Trevor', bld: 'Saltmere Plaza',
        street: '9 Example Street', zip: '53179',
        ph: '262-555-0124', fx: '262-555-0125', np: 'ok', ages: 'adult', spanish: 'no', plan: 'ok',
        people: [['Hugh Barrowind', 'MD']],
        checked: '15 Sep 2026',
      },
    ],
  },
  {
    name: 'Bracklewood Valley Cardiology', kind: 'independent_practice', formerly: '',
    site: 'https://bracklewoodcardio.example/',
    offices: [
      {
        short: 'Mossgrave River Medical', town: 'Oconomowoc', bld: 'Mossgrave River Medical',
        street: '40 Example Mill Road', zip: '53066',
        ph: '262-555-0130', fx: '262-555-0131', np: 'ok', ages: 'adult', spanish: 'ok', plan: 'ok',
        people: [['Ana Corvessa', 'MD'], ['Felix Morvanne', 'MD'], ['Diane Roveline', 'NP'], ['Sam Kowalmere', 'PA-C']],
        checked: '24 Sep 2026',
      },
      {
        short: 'Lindenmoor Corporate Park', town: 'Delafield', bld: 'Lindenmoor Corporate Park',
        street: '2 Sample Park', zip: '53018',
        ph: '262-555-0132', fx: '262-555-0133', np: 'unk', ages: null, spanish: 'unk', plan: 'unk',
        people: [['Joan Averwyn', 'MD']],
        checked: '',
      },
    ],
  },
]

const sampleEntries: DirectoryEntry[] = []
const sampleRows: Office[] = []

{
  let groupId = 91001
  let practiceId = 93001
  let placeId = 92001
  let officeId = 94001
  let personId = 95001
  let otherOfficeId = 94301
  for (const group of SAMPLE_GROUPS) {
    const groupRef: NodeRef = { id: groupId++, name: group.name }
    // One practice id per (group, practice name): the three Cardiovascular
    // Institute offices share one, as `practiceSections` keys on the id.
    const practices = new Map<string, NodeRef>()
    const practiceOf = (name: string): NodeRef => {
      const found = practices.get(name)
      if (found) return found
      const ref: NodeRef = { id: practiceId++, name }
      practices.set(name, ref)
      return ref
    }
    const places: DirectoryEntry['places'] = []
    let matched = 0
    for (const seed of group.offices) {
      const fullName = `${group.name} ${seed.short}`
      const practice = practiceOf(fullName)
      const verifiedAt = checkedAt(seed.checked)
      const refs: PersonRef[] = []
      // Every office sits in its own place, named by the sample's building;
      // '' keeps no building line (the town heads the card instead -- the
      // same empty-name place the plain fixture uses for id 31).
      const placeRef: PlaceRef = { id: placeId, name: seed.bld, town: seed.town }
      for (const [display, credentials] of seed.people) {
        const person = personRecord(personId++, display, credentials, 'Cardiology', {
          officeId, officeName: fullName, place: placeRef, group: groupRef,
        })
        personRecords.set(person.id, person)
        refs.push(personRefOf(person))
      }
      const node = officeNode({
        id: officeId,
        fullName,
        practice,
        specialty: 'Cardiology',
        phone: seed.ph,
        fax: seed.fx,
        newPatients: answerOf(seed.np),
        verifiedAt,
        town: seed.town,
        street: seed.street,
        ownAddress: false,
        people: refs,
        peopleCount: refs.length,
      })
      matched += 1
      sampleRows.push(officeRow({
        id: officeId,
        fullName,
        practice,
        groupName: group.name,
        specialty: 'Cardiology',
        subspecialty: seed.short === 'Pediatric Cardiology' ? 'Pediatric Cardiology' : 'General Cardiology',
        town: seed.town,
        phone: seed.ph,
        fax: seed.fx,
        newPatients: answerOf(seed.np),
        pedi: seed.ages === 'kids' ? 'accepted' : seed.ages === 'all' ? 'unknown' : 'declined',
        spanish: answerOf(seed.spanish),
        plan: answerOf(seed.plan),
        ages: rangesOf(seed.ages),
        verifiedAt,
      }))
      const recordOffices: PlaceRecordData['offices'] = [{
        id: node.id,
        name: node.name,
        practice: node.practice,
        specialty: 'Cardiology',
        phone: node.phone,
        fax: node.fax,
        website: '',
        new_patients: node.new_patients,
        is_closed: false,
        verified_at: node.verified_at,
        contact_lines: [],
        people: refs,
        people_count: refs.length,
        tags: [],
      }]
      for (const other of seed.others ?? []) {
        const otherPractice = practiceOf(other.practice)
        const otherRefs: PersonRef[] = []
        const otherId = otherOfficeId++
        for (const [display, credentials] of other.people) {
          const person = personRecord(personId++, display, credentials, other.specialty, {
            officeId: otherId, officeName: `${group.name} ${other.practice}`, place: placeRef, group: groupRef,
          })
          personRecords.set(person.id, person)
          otherRefs.push(personRefOf(person))
        }
        recordOffices.push({
          id: otherId,
          name: `${group.name} ${other.practice}`,
          practice: otherPractice,
          specialty: other.specialty,
          phone: '',
          fax: '',
          website: '',
          new_patients: 'unknown',
          is_closed: false,
          verified_at: null,
          contact_lines: [],
          people: otherRefs,
          people_count: otherRefs.length,
          tags: [],
        })
      }
      const record: PlaceRecordData = {
        id: placeId,
        name: seed.bld,
        kind: 'building',
        address_line: `${seed.street}, ${seed.town}, WI ${seed.zip}`,
        town: seed.town,
        state: 'WI',
        postal_code: seed.zip,
        website: '',
        verified_at: null,
        group: groupRef,
        offices: recordOffices,
        tags: [],
      }
      placeRecords.set(record.id, record)
      places.push({
        id: record.id,
        name: record.name,
        kind: record.kind,
        address_line: seed.street,
        town: seed.town,
        state: 'WI',
        postal_code: seed.zip,
        website: '',
        match: null,
        context_total: 0,
        offices: [node],
      })
      placeId += 1
      officeDirectories['cr-sample'].set(officeId, {
        office_id: officeId,
        group: groupRef,
        practice,
        place: placeRef,
        people: refs,
        people_count: refs.length,
        contact_lines: [],
        tags: [],
      })
      officeId += 1
    }
    sampleEntries.push({
      kind: 'group',
      best_tier: 0,
      office_matches: matched,
      group: {
        id: groupRef.id,
        name: group.name,
        kind: group.kind,
        website: group.site,
        matched_alias: group.formerly || null,
        match: null,
        context_total: 0,
      },
      practice_matches: [],
      places,
      offices: [],
      office: null,
    })
  }
}

// ─── cr-big: production-sized ────────────────────────────────────────────────
// 30 group entries (25 on page 1, 5 on page 2): a 40-office group, a shared
// building (2 matched + 11 others in 3 practices), a label-matched place
// with context offices only, a group with practice matches, long names, a
// 7-people office, missing phone/fax/ages, every ages chip row, and 100+
// every-office rows. Phones cycle the fictional 262-555-01xx pool, so far
// apart offices share numbers; every id below is still unique.

const BIG_FIRST = [
  'Avery', 'Rowan', 'Quinn', 'Reese', 'Skyler', 'Finley', 'Ellis', 'Harper', 'Noor', 'Kai',
  'Lou', 'Maren', 'Devon', 'Theo', 'Wren', 'Ida', 'Cole', 'Sasha', 'Mira', 'Jonas',
]
const BIG_LAST = [
  'Whitfield', 'Alcantara', 'Beaumont', 'Delgado', 'Farrow', 'Lindqvist', 'Pruitt', 'Quintero',
  'Rasheed', 'Sorensen', 'Tavares', 'Ubaldi', 'Vance', 'Winslow', 'Yamamoto', 'Zielinski',
  'Abernathy', 'Brennan', 'Gagnon', 'Harrington', 'Ibarra', 'Joseph', 'Kessler', 'Lachance',
  'Monteiro', 'Nakamura', 'Ortega', 'Paquette', 'Stavros', 'Tomlinson', 'Underhill', 'Vasquez',
]
const BIG_CREDS = ['MD', 'MD, FACC', 'DO', 'NP', 'PA-C']

const bigEntries: DirectoryEntry[] = []
const bigRows: Office[] = []

let bigGroupId = 91101
let bigPracticeId = 93101
let bigPracticeMatchId = 93201
let bigPlaceId = 92101
let bigOfficeId = 94101
let bigPersonId = 95101
let bigOtherOfficeId = 94311
let bigPhoneSeq = 40
let bigFaxSeq = 60
let bigPersonSeq = 0

const bigPhone = (): string => `262-555-01${String(bigPhoneSeq++ % 100).padStart(2, '0')}`
const bigFax = (): string => `262-555-01${String(bigFaxSeq++ % 100).padStart(2, '0')}`

function bigPersonRef(
  officeId: number, officeName: string, specialty: string, place: PlaceRef | null, group: NodeRef,
): PersonRef {
  const k = bigPersonSeq++
  const display = `${BIG_FIRST[k % BIG_FIRST.length]} ${BIG_LAST[(k * 7) % BIG_LAST.length]}`
  const credentials = BIG_CREDS[k % BIG_CREDS.length]
  const person = personRecord(bigPersonId++, display, credentials, specialty, { officeId, officeName, place, group })
  personRecords.set(person.id, person)
  return personRefOf(person)
}

interface BigOfficeCfg {
  name: string
  street: string
  phone?: string
  fax?: string
  ages?: [number, number | null][] | null
  people?: number
  nodePeople?: number
  context?: boolean
  specialty?: string
  newPatients?: InsuranceStatus
  spanish?: InsuranceStatus
  plan?: InsuranceStatus
  verifiedAt?: string | null
}

interface BigPlaceCfg {
  name: string
  street: string
  town: string
  zip: string
  offices: BigOfficeCfg[]
  others?: { practice: string; specialty: string; offices: number; peoplePerOffice: number }[]
  match?: DirectoryEntry['places'][number]['match']
}

function buildBigGroup(cfg: {
  name: string
  kind: string
  site: string
  formerly?: string
  places: BigPlaceCfg[]
  practiceMatches?: DirectoryEntry['practice_matches']
}): void {
  const groupRef: NodeRef = { id: bigGroupId++, name: cfg.name }
  // One practice id per (group, practice name), shared by every office
  // under it -- `practiceSections` keys on the id.
  const practices = new Map<string, NodeRef>()
  const practiceOf = (name: string): NodeRef => {
    const found = practices.get(name)
    if (found) return found
    const ref: NodeRef = { id: bigPracticeId++, name }
    practices.set(name, ref)
    return ref
  }
  const places: DirectoryEntry['places'] = []
  let matched = 0
  for (const place of cfg.places) {
    const placeRef: PlaceRef = { id: bigPlaceId, name: place.name, town: place.town }
    const nodes: OfficeNode[] = []
    const recordOffices: PlaceRecordData['offices'] = []
    for (const spec of place.offices) {
      const id = bigOfficeId++
      const practice = practiceOf(`${cfg.name} Cardiology`)
      const specialty = spec.specialty ?? 'Cardiology'
      const isMatch = !spec.context && specialty === 'Cardiology'
      const personTotal = spec.people ?? 1
      const refs: PersonRef[] = []
      for (let i = 0; i < personTotal; i++) refs.push(bigPersonRef(id, spec.name, specialty, placeRef, groupRef))
      const node = officeNode({
        id,
        fullName: spec.name,
        practice,
        specialty,
        phone: spec.phone ?? bigPhone(),
        fax: spec.fax ?? bigFax(),
        newPatients: spec.newPatients ?? (specialty === 'Cardiology' ? 'accepted' : 'unknown'),
        verifiedAt: spec.verifiedAt === undefined ? '2026-09-18T00:00:00Z' : spec.verifiedAt,
        town: place.town,
        street: spec.street,
        ownAddress: false,
        people: refs.slice(0, spec.nodePeople ?? refs.length),
        peopleCount: refs.length,
        match: spec.context
          ? null
          : { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
        context: spec.context ?? false,
      })
      if (isMatch) matched += 1
      nodes.push(node)
      recordOffices.push({
        id: node.id,
        name: node.name,
        practice: node.practice,
        specialty,
        phone: node.phone,
        fax: node.fax,
        website: '',
        new_patients: node.new_patients,
        is_closed: false,
        verified_at: node.verified_at,
        contact_lines: [],
        people: refs,
        people_count: refs.length,
        tags: [],
      })
      bigRows.push(officeRow({
        id,
        fullName: spec.name,
        practice,
        groupName: cfg.name,
        specialty,
        subspecialty: specialty === 'Cardiology' ? 'General Cardiology' : specialty,
        town: place.town,
        phone: node.phone,
        fax: node.fax,
        newPatients: node.new_patients as InsuranceStatus,
        pedi: specialty === 'Cardiology' ? 'declined' : 'unknown',
        spanish: spec.spanish ?? (specialty === 'Cardiology' ? 'accepted' : 'unknown'),
        plan: spec.plan ?? (specialty === 'Cardiology' ? 'accepted' : 'unknown'),
        ages: spec.ages === undefined ? [[216, null]] : spec.ages,
        verifiedAt: node.verified_at,
      }))
      officeDirectories['cr-big'].set(id, {
        office_id: id,
        group: groupRef,
        practice,
        place: placeRef,
        people: refs,
        people_count: refs.length,
        contact_lines: [],
        tags: [],
      })
    }
    for (const other of place.others ?? []) {
      for (let n = 1; n <= other.offices; n += 1) {
        const id = bigOtherOfficeId++
        const practice = practiceOf(other.practice)
        const name = `${other.practice} ${n}`
        const refs: PersonRef[] = []
        for (let i = 0; i < other.peoplePerOffice; i++) refs.push(bigPersonRef(id, name, other.specialty, placeRef, groupRef))
        recordOffices.push({
          id,
          name,
          practice,
          specialty: other.specialty,
          phone: bigPhone(),
          fax: bigFax(),
          website: '',
          new_patients: 'unknown',
          is_closed: false,
          verified_at: null,
          contact_lines: [],
          people: refs,
          people_count: refs.length,
          tags: [],
        })
        officeDirectories['cr-big'].set(id, {
          office_id: id,
          group: groupRef,
          practice,
          place: placeRef,
          people: refs,
          people_count: refs.length,
          contact_lines: [],
          tags: [],
        })
        bigRows.push(officeRow({
          id,
          fullName: name,
          practice,
          groupName: cfg.name,
          specialty: other.specialty,
          subspecialty: other.specialty,
          town: place.town,
          phone: recordOffices[recordOffices.length - 1].phone,
          fax: recordOffices[recordOffices.length - 1].fax,
          newPatients: 'unknown',
          pedi: 'unknown',
          spanish: 'unknown',
          plan: 'unknown',
          ages: null,
          verifiedAt: null,
        }))
      }
    }
    const record: PlaceRecordData = {
      id: bigPlaceId,
      name: place.name,
      kind: 'building',
      address_line: `${place.street}, ${place.town}, WI ${place.zip}`,
      town: place.town,
      state: 'WI',
      postal_code: place.zip,
      website: '',
      verified_at: null,
      group: groupRef,
      offices: recordOffices,
      tags: [],
    }
    placeRecords.set(record.id, record)
    places.push({
      id: record.id,
      name: record.name,
      kind: record.kind,
      address_line: place.street,
      town: place.town,
      state: 'WI',
      postal_code: place.zip,
      website: '',
      match: place.match ?? null,
      context_total: nodes.filter((o) => o.context).length,
      offices: nodes,
    })
    bigPlaceId += 1
  }
  bigEntries.push({
    kind: 'group',
    best_tier: 0,
    office_matches: matched,
    group: {
      id: groupRef.id,
      name: cfg.name,
      kind: cfg.kind,
      website: cfg.site,
      matched_alias: cfg.formerly ?? null,
      match: null,
      context_total: 0,
    },
    practice_matches: cfg.practiceMatches ?? [],
    places,
    offices: [],
    office: null,
  })
}

// One group with 40 offices: 4 places of 10.
{
  const towns: [string, string][] = [
    ['Waukesha', '53186'], ['Caledonia', '53108'], ['New Berlin', '53151'], ['Brookfield', '53045'],
  ]
  buildBigGroup({
    name: 'Quillon Heart Network',
    kind: 'health_system',
    site: 'https://quillonheart.example/',
    places: towns.map(([town, zip], p) => ({
      name: `Quillon Medical Pavilion ${town}`,
      street: `${100 + p} Example Plaza, Suite ${100 + p}`,
      town,
      zip,
      offices: Array.from({ length: 10 }, (_, i) => {
        const idx = p * 10 + i
        return {
          name: `Quillon Heart Network Cardiology ${idx + 1}`,
          street: `${100 + p} Example Plaza, Suite ${100 + p}`,
          people: (idx % 2) + (idx % 3 === 0 ? 1 : 0),
        }
      }),
    })),
  })
}

// One building with two matched Cardiology offices and 11 other offices in
// 3 non-matched practices.
buildBigGroup({
  name: 'Marrowby Medical Group',
  kind: 'independent_practice',
  site: 'https://marrowbymedical.example/',
  places: [{
    name: 'Marrowby Medical Center',
    street: '60 Example Boulevard',
    town: 'New Berlin',
    zip: '53151',
    offices: [
      { name: 'Marrowby Medical Group Cardiology, Suite 1', street: '60 Example Boulevard, Suite 1', people: 2 },
      { name: 'Marrowby Medical Group Cardiology, Suite 2', street: '60 Example Boulevard, Suite 2', people: 2 },
    ],
    others: [
      { practice: 'Marrowby Primary Care', specialty: 'Primary Care', offices: 4, peoplePerOffice: 2 },
      { practice: 'Marrowby Orthopedics', specialty: 'Orthopedics', offices: 4, peoplePerOffice: 2 },
      { practice: 'Marrowby Dermatology', specialty: 'Dermatology', offices: 3, peoplePerOffice: 2 },
    ],
  }],
})

// A place matched by a label with no named office: context offices only.
buildBigGroup({
  name: 'Rivenmoor Health Partners',
  kind: 'independent_practice',
  site: 'https://rivenmoorhealth.example/',
  places: [{
    name: 'Rivenmoor Medical Offices',
    street: '15 Example Way',
    town: 'Menomonee Falls',
    zip: '53051',
    match: { tier: 0, reason: 'place_label', label: 'Cardiology', people: [], people_count: 0 },
    offices: ['Office A', 'Office B', 'Office C'].map((unit) => ({
      name: `Rivenmoor Health Partners, 15 Example Way, ${unit}`,
      street: '15 Example Way',
      specialty: '',
      context: true,
      people: 0,
      verifiedAt: null,
    })),
  }],
})

// A group with practice matches.
buildBigGroup({
  name: 'Eastwyn Heart Partners',
  kind: 'independent_practice',
  site: 'https://eastwynheart.example/',
  practiceMatches: [{
    id: bigPracticeMatchId++,
    name: 'Eastwyn Electrophysiology',
    match: { tier: 1, reason: 'practice_label', label: 'Cardiology', people: [], people_count: 0 },
    context_total: 0,
  }],
  places: [{
    name: 'Eastwyn Pavilion',
    street: '200 Example Street',
    town: 'Jefferson',
    zip: '53549',
    offices: [
      { name: 'Eastwyn Heart Partners Cardiology, Suite 1', street: '200 Example Street, Suite 1', people: 2 },
      { name: 'Eastwyn Heart Partners Cardiology, Suite 2', street: '200 Example Street, Suite 2', people: 2 },
    ],
  }],
})

// Long group and office names (60+ characters).
buildBigGroup({
  name: 'Pellwick Cinder Falls Cardiovascular and Thoracic Surgery Associates',
  kind: 'health_system',
  site: 'https://pellwickcardio.example/',
  places: [{
    name: 'Pellwick Cinder Falls Medical Center',
    street: '400 Example Avenue',
    town: 'Brookfield',
    zip: '53005',
    offices: [
      {
        name: 'Pellwick Cinder Falls Cardiovascular and Thoracic Surgery Associates, Suite 1',
        street: '400 Example Avenue, Suite 1',
        people: 2,
      },
      {
        name: 'Pellwick Cinder Falls Cardiovascular and Thoracic Surgery Associates, Suite 2',
        street: '400 Example Avenue, Suite 2',
        people: 2,
      },
    ],
  }],
})

// An office with 7 people: 5 on the node, `people_count: 7`.
buildBigGroup({
  name: 'Wrenmoor Heart Clinic',
  kind: 'independent_practice',
  site: 'https://wrenmoorheart.example/',
  places: [{
    name: 'Wrenmoor Medical Building',
    street: '100 Example Street',
    town: 'Oconomowoc',
    zip: '53066',
    offices: [{
      name: 'Wrenmoor Heart Clinic Cardiology',
      street: '100 Example Street, Suite 1',
      people: 7,
      nodePeople: 5,
    }],
  }],
})

// 24 small groups of 2 offices (6 of them with a third): the ages cases for
// every ages chip row, an office with no phone, one with no fax.
{
  const small: [string, string, string][] = [
    ['Brackenvale Harbor Cardiology Associates', 'Jefferson', '53549'],
    ['Wardlow River Heart Group', 'Fort Atkinson', '53538'],
    ['Corrowmere Heart Associates', 'Wind Point', '53402'],
    ['Millwyn Island Cardiology', 'Cedar Grove', '53015'],
    ['Cranmoor West Heart Clinic', 'New Berlin', '53151'],
    ['Pellwick Falls Cardiology', 'Brookfield', '53005'],
    ['Wrenmoor North Heart Care', 'Oconomowoc', '53066'],
    ['Nethercove Cliff Cardiology', 'Sheboygan', '53081'],
    ['Wexmoor Shore Heart Group', 'Twin Lakes', '53181'],
    ['Nantlemere Heart Clinic', 'Paddock Lake', '53168'],
    ['Sablemoor Heart Associates', 'Salem Lakes', '53170'],
    ['Eastmarrow Heart Care', 'Menomonee Falls', '53051'],
    ['Pellmoor North Cardiology', 'Waukesha', '53186'],
    ['Warrowby West Heart Group', 'Caledonia', '53108'],
    ['Glenmarrow Harbor Cardiology', 'Union Grove', '53182'],
    ['Brackenvale Ferry Heart Clinic', 'Jefferson', '53549'],
    ['Wardlow Bay Cardiology', 'Fort Atkinson', '53538'],
    ['Corrowmere West Heart Care', 'Wind Point', '53402'],
    ['Cranmoor East Cardiology', 'New Berlin', '53146'],
    ['Pellwick East Heart Group', 'Brookfield', '53045'],
    ['Wrenmoor Falls Cardiology', 'Oconomowoc', '53066'],
    ['Nethercove East Heart Clinic', 'Sheboygan', '53081'],
    ['Wexmoor Mistlecove Cardiology', 'Twin Lakes', '53181'],
    ['Pellmoor Elmscote Heart Care', 'Waukesha', '53189'],
  ]
  // Per-group office overrides: [officeIndex, partial spec]. Ages cover the
  // ages chip rows: none, [0,null], [216,null], [192,null], [252,null],
  // [0,228], [6,null] months, and two ranges.
  const overrides: Record<number, Record<number, Partial<BigOfficeCfg>>> = {
    0: { 0: { ages: null }, 1: { ages: [[0, null]] } },
    1: { 0: { ages: [[216, null]] }, 1: { ages: [[192, null]] } },
    2: { 0: { ages: [[252, null]] }, 1: { ages: [[0, 228]] } },
    3: { 0: { ages: [[6, null]] }, 1: { ages: [[0, 72], [216, null]] } },
    4: { 0: { phone: '' }, 1: { fax: '' } },
  }
  const threeOfficeGroups = new Set([5, 6, 7, 8, 9, 10])
  small.forEach(([name, town, zip], g) => {
    const count = threeOfficeGroups.has(g) ? 3 : 2
    buildBigGroup({
      name,
      kind: 'independent_practice',
      site: `https://${name.toLowerCase().replace(/[^a-z]+/g, '')}.example/`,
      places: [{
        name: `${town} Medical Center`,
        street: `${10 + g} Example Street`,
        town,
        zip,
        offices: Array.from({ length: count }, (_, i) => ({
          name: `${name}, ${town} Medical Center, Suite ${i + 1}`,
          street: `${10 + g} Example Street, Suite ${i + 1}`,
          people: (i % 2) + 1,
          ...(overrides[g]?.[i] ?? {}),
        })),
      }],
    })
  })
}

// ─── clinic + clinic-paged: group-less offices ──────────────────────────────

const clinicStateEntries: DirectoryEntry[] = clinicEntriesWithPeople()

const clinicStateRows: Office[] = clinicStateEntries.map((entry) => {
  const node = entry.office
  if (!node) throw new Error('clinic fixture entries always carry an office')
  return {
    id: node.id,
    provider_name: node.name,
    specialty: 'Cardiology',
    subspecialty: 'General Cardiology',
    location: node.location,
    region: '',
    phone: node.phone,
    fax: node.fax,
    new_patients: node.new_patients as InsuranceStatus,
    pedi: 'unknown',
    spanish: 'unknown',
    booking_delay: '2 weeks',
    notes: '',
    website: '',
    is_closed: false,
    closure: null,
    updated_at: '2026-09-01T10:00:00Z',
    verified_at: node.verified_at,
    verified_by: null,
    insurance: Object.fromEntries(INSURANCE_PLAN_NAMES.map((name) => [name, 'unknown'])) as Record<string, InsuranceStatus>,
    insurance_verified: null,
    custom: {},
    created_at: '2025-01-10T09:00:00Z',
    ...ageCells(null),
    clinician_age_ranges: [],
    age_match: null,
    age_match_text: null,
    ages_note: null,
    ages_confirmed_by: null,
    group_name: null,
    practice_name: null,
  }
})

{
  // The lone office's record: all 7 people, no place. The node carries the
  // first 5; only this record (and the person reads) name all 7.
  const all = [...clinicLoneOfficeWithPeople.people, ...clinicLoneOfficeExtraPeople]
  for (const ref of all) {
    const { first, last } = fullNameOf(ref.display)
    personRecords.set(ref.id, {
      id: ref.id,
      full_name: ref.display.split(',')[0].trim(),
      first_name: first,
      last_name: last,
      credentials: ref.credentials,
      display: ref.display,
      specialty: ref.specialty,
      bio_url: '',
      npi: `9199999${String(1000 + (ref.id % 9000)).slice(1)}`,
      npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
      verified_at: null,
      licenses: [],
      affiliations: [],
      works_at: [{
        office_id: clinicLoneOfficeId,
        office_name: clinicLoneOfficeWithPeople.name,
        is_closed: false,
        place: null,
        group: null,
      }],
      tags: [],
    })
  }
  officeDirectories.clinic.set(clinicLoneOfficeId, {
    office_id: clinicLoneOfficeId,
    group: null,
    practice: null,
    place: null,
    people: all,
    people_count: all.length,
    contact_lines: [],
    tags: [],
  })
  // Every other clinic office draws too (ids 1-23 would fall through to the
  // plain fixture's records without this): the node's people, its count, no place.
  for (const entry of clinicStateEntries) {
    const node = entry.office
    if (!node || officeDirectories.clinic.has(node.id)) continue
    officeDirectories.clinic.set(node.id, {
      office_id: node.id,
      group: null,
      practice: null,
      place: null,
      people: [...node.people],
      people_count: node.people_count,
      contact_lines: [],
      tags: [],
    })
  }
}

const pagedEntries: DirectoryEntry[] = []
const pagedRows: Office[] = []

for (let seq = 1; seq <= 30; seq += 1) {
  const id = 9500 + seq
  const node: OfficeNode = {
    id,
    name: `Sample Clinic ${seq}`,
    practice: null,
    specialty: 'Cardiology',
    phone: `262-555-01${String(seq).padStart(2, '0')}`,
    fax: '',
    website: '',
    new_patients: 'accepted',
    is_closed: false,
    verified_at: null,
    match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
    context: false,
    location: 'Sampleton',
    address_line: `${seq} Sample Street`,
    own_address: false,
    people: [],
    people_count: 0,
  }
  pagedEntries.push({
    kind: 'office',
    best_tier: 0,
    office_matches: 1,
    group: null,
    practice_matches: [],
    places: [],
    offices: [],
    office: node,
  })
  pagedRows.push({
    id,
    provider_name: node.name,
    specialty: 'Cardiology',
    subspecialty: 'General Cardiology',
    location: 'Sampleton',
    region: '',
    phone: node.phone,
    fax: '',
    new_patients: 'accepted',
    pedi: 'unknown',
    spanish: 'unknown',
    booking_delay: '2 weeks',
    notes: '',
    website: '',
    is_closed: false,
    closure: null,
    updated_at: '2026-09-01T10:00:00Z',
    verified_at: null,
    verified_by: null,
    insurance: Object.fromEntries(INSURANCE_PLAN_NAMES.map((name) => [name, 'unknown'])) as Record<string, InsuranceStatus>,
    insurance_verified: null,
    custom: {},
    created_at: '2025-01-10T09:00:00Z',
    ...ageCells(null),
    clinician_age_ranges: [],
    age_match: null,
    age_match_text: null,
    ages_note: null,
    ages_confirmed_by: null,
    group_name: null,
    practice_name: null,
  })
  officeDirectories['clinic-paged'].set(id, {
    office_id: id,
    group: null,
    practice: null,
    place: null,
    people: [],
    people_count: 0,
    contact_lines: [],
    tags: [],
  })
}

// ─── Queries ────────────────────────────────────────────────────────────────

function entriesFor(state: CompactFixtureState): DirectoryEntry[] {
  if (state === 'cr-sample') return sampleEntries
  if (state === 'cr-big') return bigEntries
  if (state === 'clinic') return clinicStateEntries
  return pagedEntries
}

function rowsFor(state: CompactFixtureState): Office[] {
  if (state === 'cr-sample') return sampleRows
  if (state === 'cr-big') return bigRows
  if (state === 'clinic') return clinicStateRows
  return pagedRows
}

const holds = (value: string | null | undefined, q: string): boolean =>
  Boolean(value && value.toLowerCase().includes(q))

/**
 * The office filters the server applies to a directory search's offices,
 * matched and context alike (in the API:
 * `directory_search._matched_offices` -> `apply_directory_filters` ->
 * `routers.offices.apply_office_filters`, and `_context_offices_for_places`
 * / `_passing_by_layer` with the same query, specialty blanked). The fixture
 * answers the specialty and the name itself (below), so those are cleared
 * here, with the paging and sort keys the route never filters by.
 */
function officeFiltersOnly(filters: OfficeFilters): OfficeFilters {
  const rest: OfficeFilters = { ...filters }
  for (const key of ['specialty', 'name', 'search_field', 'name_exact', 'sort', 'direction', 'limit', 'offset'] as const) {
    delete rest[key]
  }
  return rest
}

/**
 * `entries` with every office that fails the office filters removed, as the
 * server never returns one: a matched office fails out of the tree and its
 * entry's `office_matches`; a context office out of its place's
 * `context_total` (and the group's, for a group's own context offices). A
 * place left with no office drops (a layer with no passing office is
 * dropped, `_live_layer_rows`), a group entry left with nothing drops, and
 * an office entry whose office fails drops. `best_tier` is the best tier
 * still standing, and entries re-order by it, keeping their order within a
 * tier (the server's order is tier, then name). Each office's answer is
 * read from its every-office row, through the shared `applyOfficeFilters`,
 * so "Taking new patients" drops a Not taking office everywhere and keeps
 * an unknown one while show-unknown is on, exactly as Every office does.
 */
export function filterTree(entries: DirectoryEntry[], rows: Office[], filters: OfficeFilters): DirectoryEntry[] {
  const passing = new Set(applyOfficeFilters(rows, officeFiltersOnly(filters)).map((o) => o.id))
  const keep = (o: OfficeNode) => passing.has(o.id)
  const tierOf = (o: OfficeNode) => (o.match ? o.match.tier : null)
  const out: { entry: DirectoryEntry; index: number }[] = []
  entries.forEach((entry, index) => {
    if (entry.kind === 'office') {
      if (entry.office && keep(entry.office)) out.push({ entry, index })
      return
    }
    let droppedMatched = 0
    const tiers: number[] = []
    const places = entry.places.flatMap((place) => {
      const offices = place.offices.filter(keep)
      const dropped = place.offices.filter((o) => !keep(o))
      droppedMatched += dropped.filter((o) => !o.context).length
      if (offices.length === 0) return []
      if (place.match) tiers.push(place.match.tier)
      for (const o of offices) { const t = tierOf(o); if (t !== null) tiers.push(t) }
      const droppedContext = dropped.filter((o) => o.context).length
      return [{ ...place, offices, context_total: Math.max(0, place.context_total - droppedContext) }]
    })
    const own = entry.offices ?? []
    const offices = own.filter(keep)
    const ownDropped = own.filter((o) => !keep(o))
    droppedMatched += ownDropped.filter((o) => !o.context).length
    for (const o of offices) { const t = tierOf(o); if (t !== null) tiers.push(t) }
    for (const pm of entry.practice_matches) if (pm.match) tiers.push(pm.match.tier)
    if (entry.group?.match) tiers.push(entry.group.match.tier)
    if (places.length === 0 && offices.length === 0 && entry.practice_matches.length === 0 && !entry.group?.match) return
    const group = entry.group && {
      ...entry.group,
      context_total: Math.max(0, entry.group.context_total - ownDropped.filter((o) => o.context).length),
    }
    out.push({
      index,
      entry: {
        ...entry,
        best_tier: tiers.length ? Math.min(...tiers) : entry.best_tier,
        office_matches: Math.max(0, entry.office_matches - droppedMatched),
        group,
        places,
        offices,
      },
    })
  })
  return out
    .sort((a, b) => a.entry.best_tier - b.entry.best_tier || a.index - b.index)
    .map((x) => x.entry)
}

/**
 * The active state's tree. Any Cardiology search (and a name search over its
 * own entries) answers the state's entries; with `filters` (the search's
 * office query, as the route takes it) the office filters then apply to
 * every office in the tree, as the server applies them (`filterTree`).
 * Without `filters`, the whole tree.
 */
export function compactDirectorySearch(specialty?: string, name?: string, filters?: OfficeFilters): DirectoryEntry[] {
  if (!active) return []
  const spec = (specialty ?? '').trim().toLowerCase()
  const entries = entriesFor(active)
  let found: DirectoryEntry[]
  if (name && !spec) {
    const q = name.trim().toLowerCase()
    found = entries.filter((e) =>
      holds(e.group?.name, q)
      || [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]
        .some((o) => holds(o.name, q) || holds(o.practice?.name, q)))
  } else if (spec !== 'cardiology') {
    return []
  } else {
    found = entries
  }
  return filters ? filterTree(found, rowsFor(active), filters) : found
}

/**
 * The active state's every-office rows, filtered, sorted and paged --
 * through the shared `applyOfficeFilters`/`compareOffices`, exactly as
 * `fixtureApi.listOffices` runs its rows, so insurances, ages (with the
 * `withAges` tiers), Spanish, new patients, locations, `search_field` and
 * the unknown-sort-key fallback all answer the same.
 */
export function compactListOffices(filters: OfficeFilters = {}): Promise<OfficePage> {
  if (!active) return delay({ rows: [], total: 0 })
  const filtered = applyOfficeFilters(rowsFor(active), filters)
  const sorted = [...filtered].sort((a, b) => compareOffices(a, b, filters.sort, filters.direction))
  const offset = filters.offset ?? 0
  const limit = filters.limit ?? 100
  return delay({ rows: sorted.slice(offset, offset + limit), total: filtered.length })
}

/** Full details on one of the active state's every-office rows. */
export function compactGetOffice(id: number): Promise<Office> {
  if (!active) return Promise.reject(new Error(`Office #${id} not found in the fixture`))
  const row = rowsFor(active).find((o) => o.id === id)
  if (!row) return Promise.reject(new Error(`Office #${id} not found in the fixture`))
  return delay({ ...row })
}

/** No state defines layer matches: while one is active the layer block is empty. */
export function compactLayerMatches(): [] {
  return []
}
