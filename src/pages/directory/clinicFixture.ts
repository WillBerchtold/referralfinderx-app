import type { DirectoryEntry, OfficeNode } from '../../lib/directory'

/**
 * A clinic with NO groups -- every office "on its own" ("23 offices on their
 * own"). All names are
 * fictional; the only website uses a `.example` domain.
 */
export const clinicOffice = (id: number): OfficeNode => ({
  id,
  name: `Sample Clinic ${id}`,
  practice: null,
  specialty: 'Cardiology',
  phone: `262-555-${String(100 + id).slice(1)}`,
  fax: '',
  website: id === 1 ? 'https://www.sample-clinic.example' : '',
  new_patients: 'accepted',
  is_closed: false,
  verified_at: null,
  match: { tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0 },
  context: false,
  location: 'Sampleton',
  address_line: `${id} Sample Street`,
  own_address: false,
  people: [],
  people_count: 0,
})

export const clinicEntries = (count = 23): DirectoryEntry[] =>
  Array.from({ length: count }, (_, i) => ({
    kind: 'office' as const,
    best_tier: 0,
    office_matches: 1,
    group: null,
    practice_matches: [],
    places: [],
    offices: [],
    office: clinicOffice(i + 1),
  }))

/**
 * `?fixture=clinic`: the 23 offices above plus one
 * more group-less office whose node carries 5 people with `people_count: 7`
 * (a `GET /directory/offices/{id}` read returns all 7 with `place:
 * null`). A separate export, so `clinicEntries` and `clinicOffice` above
 * stay unchanged (pinned by `Search.clinicCount.test.tsx` and
 * `ClinicUnchanged.test.tsx`). The record itself lives in the dev fixture
 * (`dev/compactResultsFixture.ts`), which serves the loaders; the id below only has to
 * agree with it.
 */
export const clinicLoneOfficeId = 9401

const clinicLonePerson = (id: number, fullName: string, credentials: string) => ({
  id,
  display: `${fullName}, ${credentials}`,
  credentials,
  specialty: 'Cardiology',
  carries_match: false,
})

export const clinicLoneOfficeWithPeople: OfficeNode = {
  ...clinicOffice(24),
  id: clinicLoneOfficeId,
  people: [
    clinicLonePerson(9402, 'Maya Lindqvist', 'MD, FACC'),
    clinicLonePerson(9403, 'Jonah Petrakis', 'MD'),
    clinicLonePerson(9404, 'Sofia Almeida', 'DO'),
    clinicLonePerson(9405, 'Grace Okafor', 'NP'),
    clinicLonePerson(9406, 'Leo Marchetti', 'PA-C'),
  ],
  people_count: 7,
}

/** The two people the node leaves out: only the office record names them. */
export const clinicLoneOfficeExtraPeople = [
  clinicLonePerson(9407, 'Nina Vasquez', 'MD'),
  clinicLonePerson(9408, 'Owen Delacroix', 'RN'),
]

export const clinicEntriesWithPeople = (): DirectoryEntry[] => [
  ...clinicEntries(23),
  {
    kind: 'office' as const,
    best_tier: 0,
    office_matches: 1,
    group: null,
    practice_matches: [],
    places: [],
    offices: [],
    office: clinicLoneOfficeWithPeople,
  },
]
