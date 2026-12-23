import type {
  DirectoryEntry, DirectoryLoaders, GroupRecordData, InheritedTag, LayerMatch, NodeRef, OfficeDirectoryData, OfficeNode,
  PersonRecordData, PersonRef, PlaceOffice, PlaceRecordData, PlaceRef,
} from '../lib/directory'
import type { InsuranceStatus, Office, OfficeFilters } from '../lib/types'
import {
  brindlecoveCardiologyMenomoneeFalls, brindlecoveCardiologyWaukesha, corrowmereCardiologyGroup,
  hollowmereCancerCenter,
  nantlemereEndocrinology, pellmoorHeartVascularNewBerlin, pellmoorHeartVascularWaukesha,
  offices as shellOffices, scheduledClosingOffice, stripHeldKeys, worstCaseLongOffice,
} from './fixtureData'
import {
  compactActiveState, compactDirectorySearch, compactLayerMatches, compactOfficeDirectory, compactPersonRecord, compactPlaceRecord, filterTree,
} from './compactResultsFixture'
import { TREE_ROW_IDS, release1Off } from './fixtureApi'

/**
 * The held view (`?release1=0`) answers without the
 * Release 1 keys — `specialties` and people's `npi` are absent, exactly as
 * the API omits them for a held clinic — so held cards, rows and people
 * lines read as a held clinic sees them. The shared consts above are never mutated: the strip
 * clones.
 */
function held<T>(value: T): T {
  return release1Off() ? stripHeldKeys(value) : value
}

/**
 * Fixture data and methods for the app-search directory screens, mirroring
 * the API's own test data so the two sides describe the same
 * synthetic clinic: Briarcombe Health's two Cardiology offices, and a made-up
 * Allergy search that exercises the layer-match block.
 *
 * `/ui-shell` wires this in through `Object.assign(api, fixtureApi,
 * directoryFixtureApi)` (`dev/ShellFixture.tsx`); `directoryLoaders`
 * below is the same data in `DirectoryLoaders` shape, for mounting
 * `DirectoryRecordPanel` or `DirectoryRecordPage` directly.
 */

const LATENCY_MS = 120
const delay = <T>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))

// ─── People ──────────────────────────────────────────────────────────────

const reyes = {
  id: 1,
  full_name: 'Marcus T. Reywald',
  first_name: 'Marcus',
  last_name: 'Reywald',
  credentials: 'MD, FACC',
  display: 'Marcus T. Reywald, MD, FACC',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '9199999991',
  npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
  verified_at: null,
  licenses: [],
  affiliations: [
    { kind: 'Hospital privileges', name: 'Calderwick Hospital', group_id: null, facility_id: null },
    { kind: 'Hospital privileges', name: 'Foxmarrow Hospital', group_id: null, facility_id: null },
    { kind: 'Hospital privileges', name: 'Hartlemere Hospital', group_id: null, facility_id: null },
  ],
  works_at: [
    {
      office_id: TREE_ROW_IDS.sheboygan,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 30, name: 'Hedgecombe Building', town: 'Sheboygan' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
  ],
  tags: [
    {
      tag: { id: 1, type: 'subspecialty' as const, name: 'Consultative Cardiology', abbreviation: '', display: 'Consultative Cardiology' },
    },
  ],
} satisfies PersonRecordData

const kapoor = {
  id: 2,
  full_name: 'Devraj N. Kapperwal',
  first_name: 'Devraj',
  last_name: 'Kapperwal',
  credentials: 'MD, FACC, FAHA',
  display: 'Devraj N. Kapperwal, MD, FACC, FAHA',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '9199999992',
  npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: TREE_ROW_IDS.sheboygan,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 30, name: 'Hedgecombe Building', town: 'Sheboygan' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
    {
      office_id: TREE_ROW_IDS.eastWaukesha,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 31, name: '', town: 'Menomonee Falls' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
  ],
  tags: [],
} satisfies PersonRecordData

const bramwell = {
  id: 3,
  full_name: 'Nolan K. Bramwick',
  first_name: 'Nolan',
  last_name: 'Bramwick',
  credentials: 'MD, FACC',
  display: 'Nolan K. Bramwick, MD, FACC',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '9199999993',
  npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: TREE_ROW_IDS.sheboygan,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 30, name: 'Hedgecombe Building', town: 'Sheboygan' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
  ],
  tags: [
    { tag: { id: 2, type: 'procedure' as const, name: 'Diagnostic Catheterization', abbreviation: '', display: 'Diagnostic Catheterization' } },
    { tag: { id: 3, type: 'test' as const, name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' } },
    { tag: { id: 4, type: 'test' as const, name: 'Noninvasive Diagnostic Cardiac Testing', abbreviation: '', display: 'Noninvasive Diagnostic Cardiac Testing' } },
    { tag: { id: 5, type: 'condition' as const, name: 'Congestive Heart Failure', abbreviation: 'CHF', display: 'Congestive Heart Failure (CHF)' } },
  ],
} satisfies PersonRecordData

const doyle = {
  id: 4,
  full_name: 'Marissa A. Doylemere',
  first_name: 'Marissa',
  last_name: 'Doylemere',
  credentials: 'MD',
  display: 'Marissa A. Doylemere, MD',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '9199999994',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: TREE_ROW_IDS.eastWaukesha,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 31, name: '', town: 'Menomonee Falls' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
  ],
  tags: [],
} satisfies PersonRecordData

const castiglia = {
  id: 5,
  full_name: 'Elena Castrovane',
  first_name: 'Elena',
  last_name: 'Castrovane',
  credentials: 'MD',
  display: 'Elena Castrovane, MD',
  specialty: 'Cardiology',
  // One person in a place record with two specialties, so screenshots can
  // show the "·" / "+1" face line.
  specialties: [
    { name: 'Cardiology', main: true },
    { name: 'Internal Medicine', main: false },
  ],
  bio_url: '',
  npi: '',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: TREE_ROW_IDS.eastWaukesha,
      office_name: 'Briarcombe Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 31, name: '', town: 'Menomonee Falls' },
      group: { id: 10, name: 'Briarcombe Health' },
    },
  ],
  tags: [],
} satisfies PersonRecordData

// Elena Marshvale MD carries Hematology (main) + Oncology and an NPI; Samuel
// Whitmarrow MD carries no NPI. Both work at the Cancer Center, so the people
// lines show one person with an NPI and one without. Fictional, like every other
// row in this file.
const marsh = {
  id: 6,
  full_name: 'Elena Marshvale',
  first_name: 'Elena',
  last_name: 'Marshvale',
  credentials: 'MD',
  display: 'Elena Marshvale, MD',
  specialty: 'Hematology',
  specialties: [
    { name: 'Hematology', main: true },
    { name: 'Oncology', main: false },
  ],
  bio_url: '',
  npi: '9000000004',
  npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: hollowmereCancerCenter.id,
      office_name: 'Hollowmere Cancer Center',
      is_closed: false,
      place: null,
      group: null,
    },
  ],
  tags: [],
} satisfies PersonRecordData

const whitaker = {
  id: 7,
  full_name: 'Samuel R. Whitmarrow',
  first_name: 'Samuel',
  last_name: 'Whitmarrow',
  credentials: 'MD',
  display: 'Samuel R. Whitmarrow, MD',
  specialty: 'Oncology',
  bio_url: '',
  npi: '',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: hollowmereCancerCenter.id,
      office_name: 'Hollowmere Cancer Center',
      is_closed: false,
      place: null,
      group: null,
    },
  ],
  tags: [],
} satisfies PersonRecordData

/**
 * The scheduled-closure fixture offices (the one with a closing day ahead, and the
 * longest-named office its pending close request is on): each gets a person
 * or two, so an opened row's people block reads as any office's does.
 */
const workingAt = (o: Office) => ({
  office_id: o.id, office_name: o.provider_name, is_closed: o.is_closed, place: null, group: null,
})
const okafor = {
  id: 8,
  full_name: 'Adaeze N. Okonvale',
  first_name: 'Adaeze',
  last_name: 'Okonvale',
  credentials: 'MD',
  display: 'Adaeze N. Okonvale, MD',
  specialty: 'Pulmonology',
  bio_url: '',
  npi: '9199999998',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [workingAt(scheduledClosingOffice)],
  tags: [],
} satisfies PersonRecordData
const lindqvist = {
  id: 9,
  full_name: 'Tomas Lindvane',
  first_name: 'Tomas',
  last_name: 'Lindvane',
  credentials: 'RPSGT',
  display: 'Tomas Lindvane, RPSGT',
  specialty: 'Sleep Medicine',
  bio_url: '',
  npi: '',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [workingAt(scheduledClosingOffice)],
  tags: [],
} satisfies PersonRecordData
const abernathy = {
  id: 10,
  full_name: 'Grace E. Abernmoor',
  first_name: 'Grace',
  last_name: 'Abernmoor',
  credentials: 'DPT',
  display: 'Grace E. Abernmoor, DPT',
  specialty: 'Physical Therapy',
  bio_url: '',
  npi: '9199999990',
  npi_citation: null,
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [workingAt(worstCaseLongOffice)],
  tags: [],
} satisfies PersonRecordData

const PEOPLE: Record<number, PersonRecordData> = {
  1: reyes, 2: kapoor, 3: bramwell, 4: doyle, 5: castiglia, 6: marsh, 7: whitaker,
  8: okafor, 9: lindqvist, 10: abernathy,
}

const personRef = (p: PersonRecordData, carriesMatch = false): PersonRef => ({
  id: p.id,
  display: p.display,
  credentials: p.credentials,
  specialty: p.specialty,
  // Kept off the older rows, so they read exactly as before.
  ...(p.specialties ? { specialties: p.specialties } : null),
  ...(p.npi ? { npi: p.npi } : null),
  carries_match: carriesMatch,
})

// ─── Offices, places, group ─────────────────────────────────────────────

const sheboyganOffice: OfficeNode = {
  id: TREE_ROW_IDS.sheboygan,
  name: 'Briarcombe Health Cardiovascular Institute',
  practice: { id: 1, name: 'Cardiovascular Institute' },
  specialty: 'Cardiology',
  phone: '1-855-555-0187',
  fax: '262-555-0191',
  website: '',
  new_patients: '',
  is_closed: false,
  verified_at: null,
  match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
  context: false,
  location: 'Sheboygan',
  address_line: '2480 Stahl Road, Suite 240',
  own_address: false,
  people: [personRef(reyes), personRef(kapoor), personRef(bramwell)],
  people_count: 3,
}

const eastProvOffice: OfficeNode = {
  id: TREE_ROW_IDS.eastWaukesha,
  name: 'Briarcombe Health Cardiovascular Institute',
  practice: { id: 1, name: 'Cardiovascular Institute' },
  specialty: 'Cardiology',
  phone: '1-855-555-0187',
  fax: '262-555-0192',
  website: '',
  new_patients: '',
  is_closed: false,
  verified_at: null,
  match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
  context: false,
  location: 'Menomonee Falls',
  address_line: '9083 Scenic Drive, Second Floor',
  own_address: false,
  people: [personRef(kapoor), personRef(doyle), personRef(castiglia)],
  people_count: 3,
}

const cardiologyTags = [
  {
    tag: { id: 1, type: 'subspecialty' as const, name: 'Consultative Cardiology', abbreviation: '', display: 'Consultative Cardiology' },
    origins: [{ level: 'person' as const, people: 2, names: ['Reywald', 'Bramwick'] }],
  },
  {
    tag: { id: 2, type: 'procedure' as const, name: 'Diagnostic Catheterization', abbreviation: '', display: 'Diagnostic Catheterization' },
    origins: [{ level: 'person' as const, people: 1, names: ['Nolan K. Bramwick'] }],
  },
  {
    tag: { id: 3, type: 'test' as const, name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' },
    origins: [{ level: 'person' as const, people: 1, names: ['Nolan K. Bramwick'] }],
  },
  {
    tag: { id: 4, type: 'test' as const, name: 'Noninvasive Diagnostic Cardiac Testing', abbreviation: '', display: 'Noninvasive Diagnostic Cardiac Testing' },
    origins: [{ level: 'person' as const, people: 1, names: ['Nolan K. Bramwick'] }],
  },
  {
    tag: { id: 5, type: 'condition' as const, name: 'Congestive Heart Failure', abbreviation: 'CHF', display: 'Congestive Heart Failure (CHF)' },
    origins: [{ level: 'person' as const, people: 1, names: ['Nolan K. Bramwick'] }],
  },
]

const brightmoorBuilding: PlaceRecordData = {
  id: 30,
  name: 'Hedgecombe Building',
  kind: 'building',
  address_line: '2480 Stahl Road, Suite 240, Sheboygan, WI 53081',
  town: 'Sheboygan',
  state: 'WI',
  postal_code: '53081',
  website: '',
  verified_at: null,
  group: { id: 10, name: 'Briarcombe Health' },
  offices: [
    {
      id: TREE_ROW_IDS.sheboygan,
      name: sheboyganOffice.name,
      practice: sheboyganOffice.practice,
      specialty: sheboyganOffice.specialty,
      phone: sheboyganOffice.phone,
      fax: sheboyganOffice.fax,
      website: '',
      new_patients: '',
      is_closed: false,
      verified_at: null,
      contact_lines: [],
      people: sheboyganOffice.people,
      people_count: sheboyganOffice.people_count,
      tags: cardiologyTags,
    },
  ],
  tags: cardiologyTags,
}

const menomoneeFallsPlace: PlaceRecordData = {
  id: 31,
  name: '',
  kind: 'building',
  address_line: '9083 Scenic Drive, Second Floor, Menomonee Falls, WI 53051',
  town: 'Menomonee Falls',
  state: 'WI',
  postal_code: '53051',
  website: '',
  verified_at: null,
  group: { id: 10, name: 'Briarcombe Health' },
  offices: [
    {
      id: TREE_ROW_IDS.eastWaukesha,
      name: eastProvOffice.name,
      practice: eastProvOffice.practice,
      specialty: eastProvOffice.specialty,
      phone: eastProvOffice.phone,
      fax: eastProvOffice.fax,
      website: '',
      new_patients: '',
      is_closed: false,
      verified_at: null,
      contact_lines: [],
      people: eastProvOffice.people,
      people_count: eastProvOffice.people_count,
      tags: [],
    },
  ],
  tags: [],
}

// ─── More "By group" results ───────────────────────────────────────────────
// Built from the shell fixture's own offices (fixtureData.ts), so the tree's
// one `/offices` join finds them by id: ages, Spanish and plan answers show
// on these cards in /ui-shell. Places 32-35, groups 11-13.

/** The shell fixture office behind each `nodeOf` node, by node id, for
 *  `treeRows` (a hand-drawn node's id may be a bulk office's too, so the
 *  rows are never looked up by id across the whole fixture). */
const NODE_ROWS = new Map<number, Office>()

/** A tree node for one of the shell fixture's offices. */
function nodeOf(o: Office, practice: { id: number; name: string } | null, people: PersonRecordData[]): OfficeNode {
  NODE_ROWS.set(o.id, o)
  return {
    id: o.id,
    name: o.provider_name,
    practice,
    specialty: o.specialty,
    // Kept off every other office, so their nodes read exactly as before.
    ...(o.specialties ? { specialties: o.specialties } : null),
    phone: o.phone,
    fax: o.fax,
    website: o.website,
    new_patients: o.new_patients,
    is_closed: o.is_closed,
    verified_at: o.verified_at,
    match: { tier: 0, reason: 'main', label: o.specialty, people: [], people_count: 0 },
    context: false,
    location: o.location,
    address_line: '',
    own_address: false,
    people: people.map((p) => personRef(p)),
    people_count: people.length,
  }
}

const brindlecovePractice = { id: 2, name: 'Brindlecove Cardiology Associates' }
const phvPractice = { id: 3, name: 'Pellmoor Heart & Vascular' }
const nbePractice = { id: 4, name: 'Nantlemere Endocrinology' }

const brindlecoveProvNode = nodeOf(brindlecoveCardiologyWaukesha, brindlecovePractice, [doyle, castiglia])
const brindlecoveEpNode = { ...nodeOf(brindlecoveCardiologyMenomoneeFalls, brindlecovePractice, [doyle]), own_address: true, address_line: '9083 Scenic Drive, Suite 3' }
const phvProvNode = nodeOf(pellmoorHeartVascularWaukesha, phvPractice, [kapoor])
const phvNewBerlinNode = nodeOf(pellmoorHeartVascularNewBerlin, phvPractice, [])
const nbeNode = nodeOf(nantlemereEndocrinology, nbePractice, [reyes])
const windPointNode = nodeOf(corrowmereCardiologyGroup, null, [])

// The Cancer Center's tree node — Hematology (main) +
// Oncology, Elena Marshvale MD (with NPI) beside Samuel Whitmarrow MD (without).
const cancerPractice = { id: 5, name: 'Hollowmere Cancer Center' }
const cancerNode = nodeOf(hollowmereCancerCenter, cancerPractice, [marsh, whitaker])

const echoTag = cardiologyTags[2]
const ichTag = {
  tag: { id: 6, type: 'service' as const, name: 'Cardiac Rehabilitation', abbreviation: '', display: 'Cardiac Rehabilitation' },
  origins: [{ level: 'place' as const, people: 0, names: [] }],
}

function placeRecord(
  id: number, name: string, street: string, town: string, zip: string,
  group: { id: number; name: string }, nodes: OfficeNode[], tags: PlaceRecordData['tags'],
): PlaceRecordData {
  return {
    id, name, kind: 'building', address_line: `${street}, ${town}, WI ${zip}`, town, state: 'WI', postal_code: zip,
    website: '', verified_at: null, group,
    offices: nodes.map((n) => ({
      id: n.id, name: n.name, practice: n.practice, specialty: n.specialty, phone: n.phone, fax: n.fax,
      website: n.website, new_patients: n.new_patients, is_closed: n.is_closed, verified_at: n.verified_at,
      contact_lines: [], people: n.people, people_count: n.people_count, tags,
    })),
    tags,
  }
}

const brindlecoveGroupRef = { id: 11, name: 'Brindlecove Heart Partners' }
const phvGroupRef = { id: 12, name: 'Pellmoor Heart & Vascular' }
const nbeGroupRef = { id: 13, name: 'Nantlemere Endocrinology' }

/**
 * A tag as found at one place: its "From …" names only people who work
 * there (place 32 must not read "From 2 people here: Reywald, Bramwick" while
 * its people are Doylemere and Castrovane). One person reads by
 * full name, several by surname, as `originText` prints them.
 */
type PlaceTag = PlaceRecordData['tags'][number]
function tagAt(base: PlaceTag, people: PersonRecordData[]): PlaceTag {
  return {
    ...base,
    origins: [people.length === 1
      ? { level: 'person', people: 1, names: [people[0].full_name] }
      : { level: 'person', people: people.length, names: people.map((p) => p.last_name) }],
  }
}

const brindlecoveProvPlace = placeRecord(32, 'Wrenmarrow Medical Building', '400 Example Street, Suite 12', 'Waukesha', '53189', brindlecoveGroupRef, [brindlecoveProvNode], [tagAt(cardiologyTags[0], [doyle, castiglia]), tagAt(echoTag, [doyle]), ichTag])
const brindlecoveEpPlace = placeRecord(33, '', '9 Example Avenue', 'Menomonee Falls', '53051', brindlecoveGroupRef, [brindlecoveEpNode], [tagAt(echoTag, [doyle])])
const phvProvPlace = placeRecord(34, 'Heart Center', '1 Example Plaza', 'Waukesha', '53186', phvGroupRef, [phvProvNode], [tagAt(cardiologyTags[1], [kapoor])])
const nbePlace = placeRecord(35, '', '22 Example Road', 'Paddock Lake', '53168', nbeGroupRef, [nbeNode], [])

const placeNodeOf = (r: PlaceRecordData, nodes: OfficeNode[]) => ({
  id: r.id, name: r.name, kind: r.kind, address_line: r.address_line.split(`, ${r.town}`)[0], town: r.town,
  state: r.state, postal_code: r.postal_code, website: '', match: null, context_total: 0, offices: nodes,
})

function groupRecord(ref: { id: number; name: string }, kind: string, website: string, aliases: GroupRecordData['aliases'], places: PlaceRecordData[]): GroupRecordData {
  return {
    id: ref.id, name: ref.name, kind, website, verified_at: null, aliases, practices: [],
    places: places.map((p) => ({ id: p.id, name: p.name, kind: p.kind, address_line: p.address_line, town: p.town, state: p.state, postal_code: p.postal_code, office_count: p.offices.length })),
    places_total: places.length, tags: [],
  }
}

const brindlecoveGroup = groupRecord(brindlecoveGroupRef, 'independent_practice', 'https://brindlecovecardiology.example',
  [{ alias: 'Brindlecove Heart Group', kind: 'former_name', in_use_until: '2023-06-01' }], [brindlecoveProvPlace, brindlecoveEpPlace])
const phvGroup = groupRecord(phvGroupRef, 'hospital_practice', 'https://pellmoorheartvascular.example', [], [phvProvPlace])
const nbeGroup = groupRecord(nbeGroupRef, 'independent_practice', 'https://nantlemereendo.example', [], [nbePlace])

// ─── A group with direct offices and no places, one of the offices carrying a matched alias. All fictional.
const hearthlowGroupRef = { id: 14, name: 'Hearthlow Health' }

const hearthlowNode: OfficeNode = {
  id: TREE_ROW_IDS.hearthlow,
  name: 'Hearthlow Clinic',
  practice: { id: 20, name: 'Hearthlow Clinic' },
  specialty: 'Cardiology',
  phone: '262-555-0140',
  fax: '',
  website: '',
  new_patients: 'accepted',
  is_closed: false,
  verified_at: null,
  match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
  context: false,
  location: 'Oconomowoc',
  address_line: '214 Larkfield Way',
  own_address: false,
  people: [],
  people_count: 0,
}

const hearthlowNorthNode: OfficeNode = {
  id: TREE_ROW_IDS.hearthlowNorth,
  name: 'Hearthlow Clinic North',
  practice: null,
  specialty: 'Cardiology',
  phone: '262-555-0141',
  fax: '',
  website: '',
  new_patients: 'declined',
  is_closed: false,
  verified_at: null,
  match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
  context: false,
  location: 'Oconomowoc',
  address_line: '1180 Larkfield Way',
  own_address: false,
  people: [],
  people_count: 0,
  matched_alias: 'Hearthlow Walk-In Clinic',
}

const hearthlowGroup = groupRecord(hearthlowGroupRef, 'independent_practice', 'https://hearthlow.example', [], [])

// ─── Physical Therapy By group ───────────────────────────────────────────
// The long-name worst case for "By group" (routes.json search-group-long):
// a group whose name, former name and site run long, holding the fixture's
// longest office name, a second group with direct offices, and every other
// Physical Therapy office "On their own" -- built from the shell fixture's
// own rows, so By group and Every office list the same offices. Fictional.
const pediatricRehabGroupRef = { id: 15, name: 'Bracklewood Valley Pediatric Rehabilitation and Developmental Therapy Network' }
const pediatricRehabPractice = { id: 7, name: 'Comprehensive Pediatric Rehabilitation and Developmental Therapy Center' }
const PEDIATRIC_REHAB_WEBSITE = 'https://www.bracklewoodvalleypediatricrehabilitationnetwork.example'
const pediatricRehabRow = shellOffices.find((o) => o.provider_name === pediatricRehabPractice.name)
const pediatricRehabNodes = pediatricRehabRow ? [nodeOf(pediatricRehabRow, pediatricRehabPractice, [abernathy])] : []
const pediatricRehabPlace = placeRecord(
  37, 'Comprehensive Outpatient Rehabilitation and Developmental Therapy Pavilion', '1250 Example Boulevard, Building C',
  'Oconomowoc', '53066', pediatricRehabGroupRef, pediatricRehabNodes, [],
)
const pediatricRehabGroup = groupRecord(pediatricRehabGroupRef, 'health_system', PEDIATRIC_REHAB_WEBSITE,
  [{ alias: 'Northwyn Valley Children\u2019s Therapy and Rehabilitation Partners', kind: 'former_name', in_use_until: '2025-03-01' }],
  [pediatricRehabPlace])
const orrisvalePtGroupRef = { id: 16, name: 'Orrisvale Physical Therapy' }
const orrisvalePtPractice = { id: 8, name: 'Orrisvale Physical Therapy' }
const orrisvalePtNodes = shellOffices
  .filter((o) => o.provider_name === orrisvalePtPractice.name)
  .map((o) => nodeOf(o, orrisvalePtPractice, []))
const orrisvalePtGroup = groupRecord(orrisvalePtGroupRef, 'independent_practice', 'https://orrisvalept.example', [], [])

/** One shell fixture office as its own "On their own" entry (no group, no place). */
const LONE_NODES = new Map<number, OfficeNode>()
function loneEntry(o: Office): DirectoryEntry {
  let node = LONE_NODES.get(o.id)
  if (!node) {
    node = nodeOf(o, null, [])
    LONE_NODES.set(o.id, node)
  }
  return { kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], offices: [], office: node }
}

/** Every office id a tree draws. */
function treeIds(entries: DirectoryEntry[]): Set<number> {
  return new Set(entries.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]).map((o) => o.id))
}

/**
 * The hand-drawn groups for a specialty, then every other shell fixture
 * office of that specialty as its own entry -- what the server's
 * `/directory/search` answers: no office of the search leaves the list when
 * the view changes from Every office to By group.
 * The hand-drawn Briarcombe and Hearthlow nodes have shell rows of their own
 * (fixtureApi.ts `TREE_ROW_IDS`), so Cardiology's
 * By group and Every office list the same offices and say one count.
 */
function withLoneOffices(specialty: string, drawn: DirectoryEntry[]): DirectoryEntry[] {
  const want = specialty.trim().toLowerCase()
  if (!want) return drawn
  const inTree = treeIds(drawn)
  const lone = shellOffices.filter((o) => o.specialty.toLowerCase() === want && !inTree.has(o.id)).map(loneEntry)
  return [...drawn, ...lone]
}

// ─── Worst case (containment) ──────────────────────────────────────────────
// Briarcombe Health's third place: one building with 126 departments under one
// long-named practice, so the group record's "Suggest a change for these N
// offices" reads a three-digit N (128) on `directory-group`, beside a long
// practice name and a website with no break in it. Office ids 96001-96126
// sit clear of every other fixture range (compactResultsFixture.ts header).
const rehabPractice = { id: 6, name: 'Pediatric Rehabilitation and Developmental Therapy Network' }
const REHAB_WEBSITE = 'https://www.briarcombehealthpediatricrehabilitationanddevelopmentaltherapynetwork.example'
const REHAB_DEPARTMENTS = [
  'Pediatric Physical Therapy', 'Pediatric Occupational Therapy', 'Speech and Language Therapy',
  'Feeding and Swallowing Therapy', 'Developmental Evaluation', 'Aquatic Therapy',
  'Neurodevelopmental Therapy', 'Assistive Technology Clinic', 'Orthotics and Seating Clinic',
]
const rehabPavilion: PlaceRecordData = {
  id: 36,
  name: 'Comprehensive Outpatient Rehabilitation Pavilion',
  kind: 'building',
  address_line: '1200 Example Boulevard, Oconomowoc, WI 53066',
  town: 'Oconomowoc',
  state: 'WI',
  postal_code: '53066',
  website: REHAB_WEBSITE,
  verified_at: null,
  group: { id: 10, name: 'Briarcombe Health' },
  offices: Array.from({ length: 126 }, (_, i) => ({
    id: 96001 + i,
    name: `${REHAB_DEPARTMENTS[i % REHAB_DEPARTMENTS.length]}, Suite ${100 + i}`,
    practice: rehabPractice,
    specialty: 'Physical Therapy',
    phone: `262-555-${String(3000 + i).padStart(4, '0')}`,
    fax: `262-555-${String(4000 + i).padStart(4, '0')}`,
    website: '',
    new_patients: '',
    is_closed: false,
    verified_at: null,
    contact_lines: [],
    people: [],
    people_count: 0,
    tags: [],
  })),
  tags: [],
}

const PLACES: Record<number, PlaceRecordData> = {
  30: brightmoorBuilding, 31: menomoneeFallsPlace, 32: brindlecoveProvPlace, 33: brindlecoveEpPlace, 34: phvProvPlace, 35: nbePlace,
  36: rehabPavilion, 37: pediatricRehabPlace,
}

const briarcombeHealth: GroupRecordData = {
  id: 10,
  name: 'Briarcombe Health',
  kind: 'health_system',
  website: 'https://www.briarcombehealth.example',
  verified_at: null,
  aliases: [{ alias: 'Ambervane Health', kind: 'former_name', in_use_until: '2024-10-01' }],
  practices: [
    {
      id: 1,
      name: 'Cardiovascular Institute',
      specialty: 'Cardiology',
      // One practice with two specialties, so screenshots can show the
      // two-chip practice card.
      specialties: [
        { name: 'Cardiology', main: true },
        { name: 'Cardiac Surgery', main: false },
      ],
      website: '',
      office_count: 2,
      contact_lines: [],
      tags: [],
    },
    {
      id: rehabPractice.id,
      name: rehabPractice.name,
      specialty: 'Physical Therapy',
      website: REHAB_WEBSITE,
      office_count: rehabPavilion.offices.length,
      contact_lines: [],
      tags: [],
    },
  ],
  places: [
    { id: 30, name: 'Hedgecombe Building', kind: 'building', address_line: brightmoorBuilding.address_line, town: 'Sheboygan', state: 'WI', postal_code: '53081', office_count: 1 },
    { id: 31, name: '', kind: 'building', address_line: menomoneeFallsPlace.address_line, town: 'Menomonee Falls', state: 'WI', postal_code: '53051', office_count: 1 },
    { id: rehabPavilion.id, name: rehabPavilion.name, kind: 'building', address_line: rehabPavilion.address_line, town: 'Oconomowoc', state: 'WI', postal_code: '53066', office_count: rehabPavilion.offices.length },
  ],
  places_total: 3,
  tags: cardiologyTags,
}

const GROUPS: Record<number, GroupRecordData> = {
  10: briarcombeHealth, 11: brindlecoveGroup, 12: phvGroup, 13: nbeGroup, 14: hearthlowGroup,
  15: pediatricRehabGroup, 16: orrisvalePtGroup,
}

/** An office's record read, from what the trees above say of it and where it sits. */
const cardOf = (
  o: Pick<PlaceOffice, 'id' | 'practice' | 'people' | 'people_count'>,
  group: NodeRef | null = null, place: PlaceRef | null = null, tags: InheritedTag[] = [],
): OfficeDirectoryData => ({
  office_id: o.id, group, practice: o.practice, place, people: o.people, people_count: o.people_count, contact_lines: [], tags,
})

/** The record read of an office with no group or place, and its people. */
const ownCard = (o: Office, people: PersonRecordData[]): OfficeDirectoryData =>
  cardOf({ id: o.id, practice: null, people: people.map((p) => personRef(p)), people_count: people.length })

/** Every office drawn above, so its people read the same from its own record as from its building's or group's. */
const OFFICE_DIRECTORIES = new Map<number, OfficeDirectoryData>([
  ...Object.values(PLACES).flatMap((p) => p.offices.map((o) => cardOf(o, p.group, { id: p.id, name: p.name, town: p.town }, o.tags))),
  // A group's offices with no building of their own.
  cardOf(phvNewBerlinNode, phvGroupRef),
  ...[hearthlowNode, hearthlowNorthNode].map((o) => cardOf(o, hearthlowGroupRef)),
  ...orrisvalePtNodes.map((o) => cardOf(o, orrisvalePtGroupRef)),
  // The Cancer Center has no group or place: its own card, with the people pair above.
  cardOf(cancerNode),
  // The office with a closing day ahead.
  ownCard(scheduledClosingOffice, [okafor, lindqvist]),
].map((card) => [card.office_id, card]))

/** One office's record read. Every other office of the sample has nobody linked to it, which is an answer and not
 *  a failed read; only an id the sample does not hold has none. */
function officeDirectory(id: number): OfficeDirectoryData | undefined {
  const drawn = OFFICE_DIRECTORIES.get(id)
  if (drawn) return drawn
  const office = shellOffices.find((o) => o.id === id)
  return office && ownCard(office, [])
}

// ─── The made-up Allergy layer example ─────────────────────────────────────

const corvaneAllergyLayerMatch: LayerMatch = {
  layer: 'practice',
  id: 200,
  name: 'Corvane Allergy Partners',
  kind: 'practice',
  group: { id: 20, name: 'Corvane Health' },
  place: null,
  match: { tier: 3, reason: 'practice_label', label: 'Allergy', people: [], people_count: 0 },
  offices: [
    {
      id: 200,
      name: 'Corvane Health, 658 Fairway Drive, Twin Lakes',
      practice: null,
      specialty: '',
      phone: '262-555-0100',
      fax: '',
      website: '',
      new_patients: '',
      is_closed: false,
      verified_at: null,
      match: null,
      context: true,
      location: 'Twin Lakes',
      address_line: '658 Fairway Drive',
      own_address: false,
      people: [],
      people_count: 0,
    },
    {
      id: 201,
      name: 'Corvane Health, 26211 110th Street, Trevor',
      practice: null,
      specialty: '',
      phone: '262-555-0101',
      fax: '',
      website: '',
      new_patients: '',
      is_closed: false,
      verified_at: null,
      match: null,
      context: true,
      location: 'Trevor',
      address_line: '26211 110th Street',
      own_address: false,
      people: [],
      people_count: 0,
    },
  ],
  offices_total: 2,
  offices_in_results: 0,
}

// ─── `GET /directory/search`, filtered by specialty (the fixture's one filter) ──

function searchEntries(specialty: string): DirectoryEntry[] {
  return withLoneOffices(specialty, drawnEntries(specialty))
}

/** The fixture's hand-drawn groups (and lone offices) for one specialty. */
function drawnEntries(specialty: string): DirectoryEntry[] {
  if (specialty.toLowerCase() === 'physical therapy') {
    return [
      {
        kind: 'group', best_tier: 0, office_matches: pediatricRehabNodes.length,
        group: { id: 15, name: pediatricRehabGroup.name, kind: pediatricRehabGroup.kind, website: pediatricRehabGroup.website, matched_alias: pediatricRehabGroup.aliases[0].alias, match: null, context_total: 0 },
        practice_matches: [], places: [placeNodeOf(pediatricRehabPlace, pediatricRehabNodes)], offices: [], office: null,
      },
      {
        kind: 'group', best_tier: 0, office_matches: orrisvalePtNodes.length,
        group: { id: 16, name: orrisvalePtGroup.name, kind: orrisvalePtGroup.kind, website: orrisvalePtGroup.website, matched_alias: null, match: null, context_total: 0 },
        practice_matches: [], places: [], offices: orrisvalePtNodes, office: null,
      },
    ]
  }
  if (specialty.toLowerCase() === 'endocrinology') {
    // One group (then its fellow Endocrinology offices on their own).
    return [{
      kind: 'group', best_tier: 0, office_matches: 1,
      group: { id: 13, name: nbeGroup.name, kind: nbeGroup.kind, website: nbeGroup.website, matched_alias: null, match: null, context_total: 0 },
      practice_matches: [], places: [placeNodeOf(nbePlace, [nbeNode])], offices: [], office: null,
    }]
  }
  // A Hematology search reads the Cancer Center's own card. Any other
  // non-Cardiology specialty reads empty.
  if (specialty.toLowerCase() === 'hematology') {
    return [{
      kind: 'office', best_tier: 0, office_matches: 1, group: null,
      practice_matches: [], places: [], offices: [], office: cancerNode,
    }]
  }
  if (specialty.toLowerCase() !== 'cardiology') return []
  return [
    {
      kind: 'group',
      best_tier: 0,
      office_matches: 2,
      group: { id: 10, name: 'Briarcombe Health', kind: 'health_system', website: briarcombeHealth.website, matched_alias: null, match: null, context_total: 0 },
      practice_matches: [],
      places: [
        { id: 30, name: 'Hedgecombe Building', kind: 'building', address_line: brightmoorBuilding.address_line, town: 'Sheboygan', state: 'WI', postal_code: '53081', website: '', match: null, context_total: 0, offices: [sheboyganOffice] },
        { id: 31, name: '', kind: 'building', address_line: menomoneeFallsPlace.address_line, town: 'Menomonee Falls', state: 'WI', postal_code: '53051', website: '', match: null, context_total: 0, offices: [eastProvOffice] },
      ],
      offices: [],
      office: null,
    },
    {
      kind: 'group',
      best_tier: 0,
      office_matches: 2,
      group: { id: 11, name: brindlecoveGroup.name, kind: brindlecoveGroup.kind, website: brindlecoveGroup.website, matched_alias: 'Brindlecove Heart Group', match: null, context_total: 0 },
      practice_matches: [],
      places: [placeNodeOf(brindlecoveProvPlace, [brindlecoveProvNode]), placeNodeOf(brindlecoveEpPlace, [brindlecoveEpNode])],
      offices: [],
      office: null,
    },
    {
      kind: 'group',
      best_tier: 0,
      office_matches: 2,
      group: { id: 12, name: phvGroup.name, kind: phvGroup.kind, website: phvGroup.website, matched_alias: null, match: null, context_total: 0 },
      practice_matches: [],
      places: [placeNodeOf(phvProvPlace, [phvProvNode])],
      // An office of the group with no place: "Also offered by this group".
      offices: [phvNewBerlinNode],
      office: null,
    },
    {
      kind: 'group',
      best_tier: 0,
      office_matches: 2,
      group: { id: 14, name: hearthlowGroup.name, kind: hearthlowGroup.kind, website: hearthlowGroup.website, matched_alias: null, match: null, context_total: 0 },
      practice_matches: [],
      places: [],
      // Direct offices, no places: no "Also offered by this group" heading.
      offices: [hearthlowNode, hearthlowNorthNode],
      office: null,
    },
    // An office with no group: its own card.
    { kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], offices: [], office: windPointNode },
  ]
}

/**
 * A name search with no specialty (bulk edit's "every office under this
 * group/practice"): the entries whose group or practice name holds the
 * words, as `provider_name_predicate` matches server-side. The fixture's
 * offices are the Cardiology and Endocrinology ones.
 */
function entriesByName(name: string): DirectoryEntry[] {
  const q = name.trim().toLowerCase()
  const holds = (s: string | null | undefined) => Boolean(s && s.toLowerCase().includes(q))
  return [...searchEntries('cardiology'), ...searchEntries('endocrinology')].filter((e) =>
    holds(e.group?.name)
    || [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]
      .some((o) => holds(o.name) || holds(o.practice?.name)))
}

function layerMatches(specialty: string): LayerMatch[] {
  return specialty.toLowerCase() === 'allergy' ? [corvaneAllergyLayerMatch] : []
}

/**
 * The office rows behind a tree's nodes, for `filterTree`: a node built from
 * a shell fixture office (`nodeOf`) reads that office's own row; a node drawn
 * by hand (the Briarcombe, Hearthlow ones) gets a row from what the node
 * says, and nothing on file for plans, ages, Spanish or tags -- blank means
 * unknown, so it rides along while unknown answers are shown and drops for
 * a tag or with "show unknown" off, as the server's rule does.
 */
function treeRows(entries: DirectoryEntry[]): Office[] {
  const status = (v: string): InsuranceStatus => (v === 'accepted' || v === 'declined' ? v : 'unknown')
  const nodes = entries.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])])
  return nodes.map((n) => {
    const known = NODE_ROWS.get(n.id)
    if (known) return known
    const row: Partial<Office> = {
      id: n.id, provider_name: n.name, specialty: n.specialty, subspecialty: '', location: n.location, region: '',
      insurance: {}, spanish: 'unknown', new_patients: status(n.new_patients), pedi: 'unknown',
      is_closed: n.is_closed, age_ranges: [],
    }
    // The fields the filters read; the rest of a full row is not needed here.
    return row as Office
  })
}

// ─── `DirectoryLoaders`, for mounting the panel/page directly ──────────────

export const directoryLoaders: DirectoryLoaders = {
  loadGroup: (id) => {
    const record = GROUPS[id]
    if (!record) return Promise.reject(new Error(`No fixture group ${id}`))
    return delay(held(record))
  },
  loadPlace: (id) => {
    // With a `?fixture=` state active, the 9000-range records answer first;
    // other ids fall through to the same maps.
    const record = (compactActiveState() && compactPlaceRecord(id)) || PLACES[id]
    if (!record) return Promise.reject(new Error(`No fixture place ${id}`))
    return delay(held(record))
  },
  loadPerson: (id) => {
    const record = (compactActiveState() && compactPersonRecord(id)) || PEOPLE[id]
    if (!record) return Promise.reject(new Error(`No fixture person ${id}`))
    return delay(held(record))
  },
}

/**
 * The `api`-shaped methods `dev/ShellFixture.tsx` adds alongside
 * `fixtureApi`'s. Names follow `lib/api.ts`'s own convention (`getOffice`,
 * `listOffices`, …); the real `lib/api.ts` methods are the source of truth,
 * and this object's keys should be renamed to match if they ever drift.
 */
export const directoryFixtureApi = {
  directorySearch: (params: OfficeFilters = {}) => {
    // A `?fixture=` state answers from its own entries, with the search's
    // office filters applied as the server applies them.
    if (compactActiveState()) return delay(held(compactDirectorySearch(params.specialty, params.name, params)))
    // The plain fixture's tree honors the same office
    // filters (tags, insurance, age, Spanish, new patients, towns), through
    // the one `filterTree` the states use, so a picked filter narrows the
    // cards instead of being ignored.
    const found = params.name && !params.specialty ? entriesByName(params.name) : searchEntries(params.specialty ?? '')
    return delay(held(filterTree(found, treeRows(found), params)))
  },
  directoryLayerMatches: (params: { specialty?: string } = {}) => {
    // While a `?fixture=` state is active the layer block is
    // empty (no state defines its own matches yet); with no state the
    // line below runs as usual.
    if (compactActiveState()) return delay(compactLayerMatches())
    return delay(layerMatches(params.specialty ?? ''))
  },
  getDirectoryGroup: directoryLoaders.loadGroup,
  getDirectoryPlace: directoryLoaders.loadPlace,
  getDirectoryPerson: directoryLoaders.loadPerson,
  getDirectoryOffice: (officeId: number) => {
    // A `?fixture=` state answers for its own offices alone, as its `getOffice` does.
    const record = compactActiveState() ? compactOfficeDirectory(officeId) : officeDirectory(officeId)
    if (!record) return Promise.reject(new Error(`No fixture office directory ${officeId}`))
    return delay(held(record))
  },
}
