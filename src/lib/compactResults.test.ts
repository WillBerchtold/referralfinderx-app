import { describe, expect, it } from 'vitest'
import {
  agesChip,
  everyOfficeLabel,
  groupBandCounts,
  groupLessRuns,
  newPatientsWord,
  officeOfRow,
  officeRowsOf,
  pageRunCount,
  shortOfficeLabel,
  townAndStreet,
} from './compactResults'
import { formatAgeRange, formatRanges } from './ages'
import type { DirectoryEntry, DirectoryGroupSummary, OfficeNode, PersonRef, PlaceNode } from './directory'
import type { AgeRangeOut, Office } from './types'

function person(id: number, display: string): PersonRef {
  return { id, display, credentials: '', specialty: '', carries_match: false }
}

function node(partial: Partial<OfficeNode> & { id: number }): OfficeNode {
  return {
    name: `Office ${partial.id}`,
    practice: null,
    specialty: '',
    phone: '',
    fax: '',
    website: '',
    new_patients: '',
    is_closed: false,
    verified_at: null,
    match: null,
    context: false,
    location: '',
    address_line: '',
    own_address: false,
    people: [],
    people_count: 0,
    ...partial,
  }
}

function place(partial: Partial<PlaceNode> & { id: number }): PlaceNode {
  return {
    name: '',
    kind: '',
    address_line: '',
    town: '',
    state: '',
    postal_code: '',
    website: '',
    match: null,
    context_total: 0,
    offices: [],
    ...partial,
  }
}

function group(id: number, name: string): DirectoryGroupSummary {
  return { id, name, kind: '', website: '', matched_alias: null, match: null, context_total: 0 }
}

function entry(partial: Partial<DirectoryEntry>): DirectoryEntry {
  return {
    kind: 'group',
    best_tier: 1,
    office_matches: 0,
    group: null,
    practice_matches: [],
    places: [],
    office: null,
    ...partial,
  }
}

function range(m: number, u: number | null): AgeRangeOut {
  return { min_age_months: m, under_age_months: u, program: null, origin: 'office', text: '' }
}

function officeRow(partial: Partial<Office> & { id: number }): Office {
  return {
    provider_name: `Provider ${partial.id}`,
    specialty: '',
    subspecialty: '',
    location: '',
    region: '',
    phone: '',
    fax: '',
    new_patients: 'unknown',
    pedi: 'unknown',
    spanish: 'unknown',
    booking_delay: '',
    notes: '',
    website: '',
    is_closed: false,
    closure: null,
    updated_at: null,
    verified_at: null,
    verified_by: null,
    insurance: {},
    insurance_verified: null,
    custom: {},
    created_at: '',
    ...partial,
  }
}

describe('shortOfficeLabel', () => {
  it.each([
    {
      full: 'Nantlemere Health Cardiovascular Institute',
      groupName: 'Nantlemere Health',
      fallbacks: [] as string[],
      want: 'Cardiovascular Institute',
    },
    {
      full: 'Nantlemere Health - Heart Failure Clinic',
      groupName: 'Nantlemere Health',
      fallbacks: [] as string[],
      want: 'Heart Failure Clinic',
    },
    {
      full: 'Nantlemere Healthcare Partners',
      groupName: 'Nantlemere Health',
      fallbacks: [] as string[],
      want: 'Nantlemere Healthcare Partners',
    },
    {
      full: 'nantlemere health: Cardiology',
      groupName: 'Nantlemere Health',
      fallbacks: [] as string[],
      want: 'nantlemere health: Cardiology', // a bare service keeps the full name
    },
    // Nothing left after the group's name -> the full name, never the town.
    {
      full: 'Nantlemere Health',
      groupName: 'Nantlemere Health',
      fallbacks: ['Harbor Tower', 'Waukesha'],
      want: 'Nantlemere Health',
    },
    {
      full: 'Nantlemere Health',
      groupName: 'Nantlemere Health',
      fallbacks: ['', 'Waukesha'],
      want: 'Nantlemere Health',
    },
    {
      full: 'Nantlemere Health',
      groupName: 'Nantlemere Health',
      fallbacks: [] as string[],
      want: 'Nantlemere Health',
    },
    { full: 'Cardiology', groupName: null, fallbacks: [] as string[], want: 'Cardiology' },
    { full: '', groupName: null, fallbacks: ['Twin Lakes'], want: 'Twin Lakes' },
  ])('shortOfficeLabel: $full / $groupName -> $want', ({ full, groupName, fallbacks, want }) => {
    expect(shortOfficeLabel(full, groupName, fallbacks)).toBe(want)
  })
})

describe('shortOfficeLabel: never only a town or a service', () => {
  it.each([
    { full: 'Great Lakes Cardiologists, Sussex', group: 'Great Lakes Cardiologists', fb: ['Sussex'], gen: ['Cardiology'], want: 'Great Lakes Cardiologists' },
    { full: 'Orrisvale Cardiovascular and Vein Center, LLC', group: 'Orrisvale Cardiovascular and Vein Center, LLC', fb: ['Oconomowoc'], gen: ['Cardiology'], want: 'Orrisvale Cardiovascular and Vein Center, LLC' },
    { full: 'Mistlecote Regional Cardiology — Oshkosh', group: 'Oshkosh Regional', fb: ['Oshkosh'], gen: ['Cardiology'], want: 'Mistlecote Regional Cardiology — Oshkosh' },
    { full: 'Primrow CARE Cardiology', group: 'Primvale CARE', fb: ['Green Bay'], gen: ['Cardiology'], want: 'Primrow CARE Cardiology' },
    { full: 'nantlemere health: Cardiology', group: 'Nantlemere Health', fb: [], gen: ['Cardiology'], want: 'nantlemere health: Cardiology' },
    { full: 'Nantlemere Health Cardiovascular Institute', group: 'Nantlemere Health', fb: ['Waukesha'], gen: ['Cardiology'], want: 'Cardiovascular Institute' },
    { full: 'Corvane Medical (Bald Hill)', group: 'Corvane Medical', fb: ['Caledonia'], gen: ['Cardiology'], want: 'Bald Hill' },
    { full: 'Ophthalmology', group: 'Bellmarsh University Health', fb: ['Waukesha'], gen: ['Ophthalmology'], want: 'Bellmarsh University Health Ophthalmology' },
    { full: "Women's Care", group: 'Coldmere Health System', fb: ['Waukesha'], gen: ['Midwifery'], want: "Coldmere Health System Women's Care" },
    { full: 'Ashlowe Neurology', group: 'Bellmarsh University Health', fb: ['Ashlowe'], gen: ['Neurology'], want: 'Bellmarsh University Health Ashlowe Neurology' },
    { full: 'Dermatology — 9 Pellwyn Road', group: 'QVDerm', fb: ['Neenah'], gen: ['Dermatology'], want: 'QVDerm Dermatology — 9 Pellwyn Road' },
    { full: 'Cedar Grove Office — 1 Corporate Place', group: 'Ortho Wisconsin', fb: ['Cedar Grove'], gen: ['Orthopedics'], want: 'Ortho Wisconsin Cedar Grove Office — 1 Corporate Place' },
    { full: 'Mossvale Dermatology Associates', group: 'QVDerm', fb: ['Winchester'], gen: ['Dermatology'], want: 'Mossvale Dermatology Associates' },
    { full: 'TAVRO Clinic', group: 'Bellmarsh University Health', fb: ['Waukesha'], gen: ['Behavioral Health'], want: 'TAVRO Clinic' },
    { full: 'Hollinmere Cardiology', group: 'Umberford Memorial Health', fb: ['Upton'], gen: ['Cardiology'], want: 'Hollinmere Cardiology' },
  ])('$full -> $want', ({ full, group, fb, gen, want }) => {
    expect(shortOfficeLabel(full, group, fb, gen)).toBe(want)
  })
})

describe('shortOfficeLabel edge cases', () => {
  it.each([
    {
      full: "Nantlemere Health's Heart Clinic",
      groupName: 'Nantlemere Health',
      want: "Nantlemere Health's Heart Clinic",
    },
    {
      full: 'Nantlemere Health’s Heart Clinic',
      groupName: 'Nantlemere Health',
      want: 'Nantlemere Health’s Heart Clinic',
    },
    {
      full: 'Nantlemere Health, Inc.',
      groupName: 'Nantlemere Health',
      want: 'Nantlemere Health, Inc.',
    },
    {
      full: 'Nantlemere Health LLC',
      groupName: 'Nantlemere Health',
      want: 'Nantlemere Health LLC',
    },
    {
      full: 'Nantlemere Health pc',
      groupName: 'Nantlemere Health',
      want: 'Nantlemere Health pc',
    },
    {
      full: 'Corvane Medical (Bald Hill)',
      groupName: 'Corvane Medical',
      want: 'Bald Hill',
    },
    {
      full: 'Corvane Medicalé',
      groupName: 'Corvane Medical',
      want: 'Corvane Medicalé',
    },
    {
      full: 'Nantlemere Health (Inc.)',
      groupName: 'Nantlemere Health',
      want: 'Nantlemere Health (Inc.)',
    },
  ])('shortOfficeLabel A3: $full / $groupName -> $want', ({ full, groupName, want }) => {
    expect(shortOfficeLabel(full, groupName)).toBe(want)
  })
})

describe('everyOfficeLabel', () => {
  it('everyOfficeLabel strips group_name from provider_name; nothing left keeps the full name', () => {
    expect(
      everyOfficeLabel({
        provider_name: 'Nantlemere Health Cardiology',
        group_name: 'Nantlemere Health',
        location: 'Waukesha',
        derived: null,
      }),
    ).toBe('Nantlemere Health Cardiology')
    expect(
      everyOfficeLabel({
        provider_name: 'Nantlemere Health',
        group_name: 'Nantlemere Health',
        location: 'Twin Lakes',
        derived: null,
      }),
    ).toBe('Nantlemere Health')
    expect(
      everyOfficeLabel({
        provider_name: 'Nantlemere Health',
        group_name: 'Nantlemere Health',
        location: '',
        derived: { specialty: '', town: 'Sheboygan', region: '' },
      }),
    ).toBe('Nantlemere Health')
  })
})

describe('newPatientsWord', () => {
  it.each([
    ['accepted', undefined, 'ok', 'Taking'],
    ['declined', undefined, 'no', 'Not taking'],
    ['unknown', undefined, 'unk', 'Not sure'],
    ['', undefined, 'unk', 'Not sure'],
    [null, undefined, 'unk', 'Not sure'],
    ['accepted', true, 'no', 'Closed'],
  ] as const)('newPatientsWord: accepted, declined, unknown, empty, closed', (value, closed, tone, word) => {
    expect(newPatientsWord(value, closed)).toEqual({ tone, word })
  })
})

describe('agesChip', () => {
  it('agesChip: none and "Ages not recorded" read "Ages?" (warn, sr "Ages not recorded")', () => {
    for (const ages_text of ['', 'Ages not recorded']) {
      expect(agesChip({ age_ranges: [], ages_text })).toEqual({
        text: 'Ages?',
        title: 'Ages not recorded, call to check',
        sr: 'Ages not recorded',
        warn: true,
        long: false,
      })
    }
  })

  it('agesChip: [0, null] reads "All ages"', () => {
    expect(agesChip({ age_ranges: [range(0, null)], ages_text: '' })).toEqual({
      text: 'All ages',
      title: 'All ages',
      sr: 'All ages',
      warn: false,
      long: false,
    })
  })

  it('agesChip: [216, null] reads "18+", [192, null] "16+", [252, null] "21+"', () => {
    expect(agesChip({ age_ranges: [range(216, null)], ages_text: '' })).toMatchObject({ text: '18+', warn: false, long: false })
    expect(agesChip({ age_ranges: [range(192, null)], ages_text: '' })).toMatchObject({ text: '16+', warn: false, long: false })
    expect(agesChip({ age_ranges: [range(252, null)], ages_text: '' })).toMatchObject({ text: '21+', warn: false, long: false })
  })

  it('agesChip: [0, 228] reads "0–18" with title "Birth through 18"', () => {
    const chip = agesChip({ age_ranges: [range(0, 228)], ages_text: '' })
    expect(chip?.text).toBe('0–18')
    expect(chip?.title).toBe('Birth through 18')
    expect(chip?.title).toBe(formatAgeRange(0, 228))
    expect(chip?.sr).toBe('Birth through 18')
    expect(chip?.warn).toBe(false)
    expect(chip?.long).toBe(false)
  })

  it('agesChip: months, a one-year span and two ranges read the sentence (long)', () => {
    const months = agesChip({ age_ranges: [range(0, 12)], ages_text: '' })
    expect(months).toEqual({
      text: formatAgeRange(0, 12),
      title: formatAgeRange(0, 12),
      sr: formatAgeRange(0, 12),
      warn: false,
      long: true,
      short: 'Under 1',
    })
    const oneYear = agesChip({ age_ranges: [range(216, 228)], ages_text: '' })
    expect(oneYear?.text).toBe('Age 18 only')
    expect(oneYear?.long).toBe(true)
    expect(oneYear?.short).toBe('18 only')
    const two = agesChip({ age_ranges: [range(0, 12), range(228, null)], ages_text: '' })
    const sentence = formatRanges([
      [0, 12],
      [228, null],
    ])
    expect(two).toEqual({ text: sentence, title: sentence, sr: sentence, warn: false, long: true, short: 'Under 1, 19+' })
  })

  it('agesChip: no ranges but a real ages_text reads that text', () => {
    expect(agesChip({ age_ranges: [], ages_text: 'Ages 5 through 12' })).toEqual({
      text: 'Ages 5 through 12',
      title: 'Ages 5 through 12',
      sr: 'Ages 5 through 12',
      warn: false,
      long: true,
      short: '5–12',
    })
  })

  it('a long chip carries a clean short form for a narrow cell', () => {
    expect(agesChip({ age_ranges: [], ages_text: 'Does not see children · ages not confirmed' })).toMatchObject({ short: 'No children', shortWarn: true })
    expect(agesChip({ age_ranges: [], ages_text: 'Sees children · ages not confirmed' })).toMatchObject({ short: 'Children' })
    expect(agesChip({ age_ranges: [], ages_text: 'Ages 3 and up' })).toMatchObject({ short: '3+' })
    expect(agesChip({ age_ranges: [], ages_text: 'Call the front desk to ask about the age range' })).toMatchObject({ short: 'See details' })
    expect(agesChip({ age_ranges: [range(6, 216)], ages_text: '' })).toMatchObject({ short: '6 mo–17' })
    expect(agesChip({ age_ranges: [range(0, 6)], ages_text: '' })).toMatchObject({ short: 'Under 6 mo' })
    expect(agesChip({ age_ranges: [range(0, 12), range(36, 60), range(780, null)], ages_text: '' })).toMatchObject({ short: 'Under 1 +2' })
    // A short chip needs none.
    expect(agesChip({ age_ranges: [range(216, null)], ages_text: '' })?.short).toBeUndefined()
  })

  it('agesChip: null when the row is not joined', () => {
    expect(agesChip(null)).toBeNull()
    expect(agesChip(undefined)).toBeNull()
  })
})

describe('officeRowsOf', () => {
  it('officeRowsOf keeps tree order: place offices, then direct offices, then the lone office', () => {
    const e = entry({
      kind: 'office',
      group: group(7, 'Nantlemere Health'),
      places: [place({ id: 1, town: 'Waukesha', offices: [node({ id: 11 }), node({ id: 12 })] })],
      offices: [node({ id: 21 })],
      office: node({ id: 31 }),
    })
    const rows = officeRowsOf(e)
    expect(rows.map((r) => r.id)).toEqual([11, 12, 21, 31])
    expect(rows.map((r) => r.source)).toEqual(['place', 'place', 'direct', 'lone'])
  })

  it('officeRowsOf leaves context offices out and gives a layer-only place no row', () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [
        place({ id: 1, offices: [node({ id: 11, context: true })] }),
        place({ id: 2, offices: [node({ id: 12 })] }),
      ],
    })
    expect(officeRowsOf(e).map((r) => r.id)).toEqual([12])
  })

  it('officeRowsOf: cardWhere adds the building only when it differs from the label', () => {
    const withBuilding = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [
        place({
          id: 1,
          name: 'Harbor Tower',
          town: 'Waukesha',
          offices: [node({ id: 11, name: 'Nantlemere Health Cardiology' })],
        }),
      ],
    })
    const [row] = officeRowsOf(withBuilding)
    expect(row.label).toBe('Nantlemere Health Cardiology')
    expect(row.cardWhere).toBe('Waukesha · Harbor Tower')
    expect(row.rowTown).toBe('Waukesha')

    const sameAsLabel = entry({
      kind: 'group',
      group: null,
      places: [
        place({
          id: 2,
          name: 'Harbor Tower',
          town: 'Waukesha',
          offices: [node({ id: 12, name: 'Harbor Tower' })],
        }),
      ],
    })
    expect(officeRowsOf(sameAsLabel)[0].cardWhere).toBe('Waukesha')
  })

  it('officeRowsOf: a building office prints its own street and keeps the building in its name', () => {
    const e = entry({
      kind: 'group',
      group: group(3, 'Bellmarsh University Health'),
      places: [
        place({
          id: 5,
          name: 'Cardiovascular Institute',
          town: 'Mukwonago',
          offices: [
            node({ id: 31, name: 'Bellmarsh University Health Cardiovascular Institute', address_line: '41 Sedgecombe Road, Suite 103' }),
          ],
        }),
        place({
          id: 6,
          name: 'Ambulatory Care Center',
          town: 'Union Grove',
          offices: [node({ id: 32, name: 'Bellmarsh University Health Cardiovascular Institute', address_line: '' })],
        }),
      ],
    })
    const [mukwonago, eg] = officeRowsOf(e)
    expect(mukwonago.label).toBe('Cardiovascular Institute')
    expect(mukwonago.cardWhere).toBe('Mukwonago · 41 Sedgecombe Road, Suite 103')
    // No street on file: the building's name still tells the place.
    expect(eg.cardWhere).toBe('Union Grove · Ambulatory Care Center')
  })

  it('shortOfficeLabel: a rest that starts mid-phrase keeps the whole name', () => {
    expect(shortOfficeLabel('Halvern General Brightwell for Children Neurology Clinic', 'Halvern General Brightwell')).toBe(
      'Halvern General Brightwell for Children Neurology Clinic',
    )
  })

  it('officeRowsOf: an office with no place prints its own street after the town', () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Ridgewyn Foot Care'),
      places: [],
      offices: [node({ id: 21, name: 'Ridgewyn Foot Care', location: 'Muskego', address_line: '2140 Mirrowdale Road' })],
    })
    expect(officeRowsOf(e)[0].cardWhere).toBe('Muskego · 2140 Mirrowdale Road')
    expect(townAndStreet('Muskego', '')).toBe('Muskego')
    expect(townAndStreet('', '2140 Mirrowdale Road')).toBe('2140 Mirrowdale Road')
    // Spacing only: a stray space before a comma or a doubled space never reaches the card.
    expect(townAndStreet('Appleton', '255 Pemberlow Ave , Suite 509')).toBe('Appleton · 255 Pemberlow Ave, Suite 509')
    expect(townAndStreet('Oshkosh', '18  Ashgrave Street,Suite 2')).toBe('Oshkosh · 18 Ashgrave Street, Suite 2')
  })

  it('officeRowsOf: ages null while the join is out and when agesRepeat says so', () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [place({ id: 1, offices: [node({ id: 11 })] })],
    })
    expect(officeRowsOf(e)[0].ages).toBeNull()
    const facts = new Map([[11, officeRow({ id: 11, age_ranges: [range(0, null)], ages_text: 'All ages' })]])
    expect(officeRowsOf(e, { facts })[0].ages?.text).toBe('All ages')
    expect(officeRowsOf(e, { facts, agesRepeat: () => true })[0].ages).toBeNull()
  })

  it("officeRowsOf: faces are the first three people's initials", () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [
        place({
          id: 1,
          offices: [
            node({
              id: 11,
              people: [person(1, 'Amy Pellow'), person(2, 'Brian Corwen'), person(3, 'Cate Brannock'), person(4, 'Denzel Warrow')],
              people_count: 4,
            }),
          ],
        }),
      ],
    })
    const [row] = officeRowsOf(e)
    expect(row.faces).toEqual([
      { id: 1, initials: 'AP' },
      { id: 2, initials: 'BC' },
      { id: 3, initials: 'CB' },
    ])
    expect(row.peopleCount).toBe(4)
  })
})

describe('officeOfRow', () => {
  it('officeOfRow: town then group in grey text, no people count, ages from the row', () => {
    const o = officeRow({
      id: 5,
      provider_name: 'Nantlemere Health Cardiology',
      group_name: 'Nantlemere Health',
      location: 'Waukesha',
      phone: '2625550100',
      fax: '2625550101',
      new_patients: 'accepted',
      spanish: 'accepted',
      age_ranges: [range(0, null)],
      ages_text: 'All ages',
    })
    const row = officeOfRow(o)
    expect(row.source).toBe('row')
    expect(row.label).toBe('Nantlemere Health Cardiology')
    expect(row.fullName).toBe('Nantlemere Health Cardiology')
    expect(row.town).toBe('Waukesha')
    expect(row.rowTown).toBe('Waukesha, Nantlemere Health')
    expect(row.cardWhere).toBe('Waukesha, Nantlemere Health')
    expect(row.peopleCount).toBeNull()
    expect(row.faces).toEqual([])
    expect(row.ages?.text).toBe('All ages')
    expect(row.spanish).toBe(true)
    expect(row.np).toEqual({ tone: 'ok', word: 'Taking' })
    expect(row.phone).toBe('262-555-0100')
    expect(row.phoneHref).toBe('tel:+12625550100')
    expect(row.facts).toBe(o)
    expect(row.row).toBe(o)
    expect(officeOfRow(o, { agesRepeat: true }).ages).toBeNull()
  })

  it('a filed office reads the server\u2019s town text as given; a blank region adds nothing', () => {
    const jp = officeOfRow(officeRow({ id: 9, provider_name: 'Plumbrook Street Pediatrics', location: 'Whiteaker (Eugene)', region: '' }))
    expect(jp.town).toBe('Whiteaker (Eugene)')
    expect(jp.rowPlace).toBe('Whiteaker (Eugene)')
    const county = officeOfRow(officeRow({ id: 10, provider_name: 'Plumbrook Street Pediatrics', location: 'Whiteaker (Eugene)', region: 'Lane County' }))
    expect(county.rowPlace).toBe('Whiteaker (Eugene), Lane County')
    const blank = officeOfRow(officeRow({ id: 11, provider_name: 'Plumbrook Street Pediatrics', location: '', region: '' }))
    expect(blank.rowPlace).toBe('')
  })

  it('officeOfRow: an empty or missing phone gives no number and no tel: link, without throwing', () => {
    const empty = officeOfRow(officeRow({ id: 2, provider_name: 'Sample Heart Office', phone: '' }))
    expect(empty.phone).toBe('')
    expect(empty.phoneHref).toBe('')
    const missing = { ...officeRow({ id: 3, provider_name: 'Sample Heart Office' }) } as Partial<Office>
    delete missing.phone
    const row = officeOfRow(missing as Office)
    expect(row.phone).toBe('')
    expect(row.phoneHref).toBe('')
  })
})

describe('counts and runs', () => {
  it('groupBandCounts counts place and direct offices and those taking new patients', () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [
        place({
          id: 1,
          offices: [node({ id: 11, new_patients: 'accepted' }), node({ id: 12, new_patients: 'declined' }), node({ id: 13, context: true, new_patients: 'accepted' })],
        }),
      ],
      offices: [node({ id: 21, new_patients: 'accepted' })],
    })
    expect(groupBandCounts(e)).toEqual({ offices: 3, taking: 2 })
  })

  it('pageRunCount counts the lone offices of the page', () => {
    const entries = [
      entry({ kind: 'group', group: group(7, 'G'), places: [place({ id: 1, offices: [node({ id: 11, new_patients: 'accepted' })] })] }),
      entry({ kind: 'office', office: node({ id: 21, new_patients: 'accepted' }) }),
      entry({ kind: 'office', office: node({ id: 22, new_patients: 'declined' }) }),
      entry({ kind: 'group' }),
    ]
    expect(pageRunCount(entries)).toEqual({ offices: 2, taking: 1 })
  })

  it('groupLessRuns joins consecutive lone offices into one run and skips undrawn entries', () => {
    const g1 = entry({ kind: 'group', group: group(7, 'G7') })
    const g2 = entry({ kind: 'group', group: group(8, 'G8') })
    const lone = (id: number) => entry({ kind: 'office', office: node({ id }) })
    const undrawn = entry({ kind: 'group' })
    const blocks = groupLessRuns([g1, lone(21), lone(22), g2, lone(23), undrawn, lone(24)])
    expect(blocks.map((b) => b.kind)).toEqual(['group', 'run', 'group', 'run'])
    expect(blocks[0]).toMatchObject({ kind: 'group', key: 'g7' })
    expect(blocks[1]).toMatchObject({ kind: 'run', key: 'r21', entries: expect.any(Array) })
    expect(blocks[3]).toMatchObject({ kind: 'run', key: 'r23' })
    if (blocks[1].kind === 'run' && blocks[3].kind === 'run') {
      expect(blocks[1].entries.map((e) => e.office?.id)).toEqual([21, 22])
      expect(blocks[3].entries.map((e) => e.office?.id)).toEqual([23, 24])
    } else {
      throw new Error('expected runs')
    }
  })
})

describe('closingOn (a scheduled closure)', () => {
  it('officeOfRow carries an open office\'s closing day, and none for a closed one or none sent', () => {
    expect(officeOfRow(officeRow({ id: 4, provider_name: 'Sample Heart Office', closing_on: '2026-11-15' })).closingOn).toBe('2026-11-15')
    expect(officeOfRow(officeRow({ id: 5, provider_name: 'Sample Heart Office', closing_on: null })).closingOn).toBeNull()
    expect(officeOfRow(officeRow({ id: 6, provider_name: 'Sample Heart Office' })).closingOn).toBeNull()
    expect(officeOfRow(officeRow({ id: 7, provider_name: 'Sample Heart Office', is_closed: true, closing_on: '2026-11-15' })).closingOn).toBeNull()
  })

  it('officeRowsOf reads it from the joined /offices row, null while the join is out', () => {
    const e = entry({
      kind: 'group',
      group: group(7, 'Nantlemere Health'),
      places: [place({ id: 1, town: 'Waukesha', offices: [node({ id: 11 })] })],
    })
    expect(officeRowsOf(e)[0].closingOn).toBeNull()
    const facts = new Map([[11, officeRow({ id: 11, provider_name: 'Sample Heart Office', closing_on: '2026-11-15' })]])
    expect(officeRowsOf(e, { facts })[0].closingOn).toBe('2026-11-15')
  })
})
