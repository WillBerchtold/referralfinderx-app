import { describe, it, expect } from 'vitest'
import {
  agesFact, directOffices, formerNameText, initials, isHttpUrl, joinAnd, kindText, newPatientsFact,
  npiLine, originText, originsText, othersInBuilding, phoneText, placeAddress, placeBuilding, placeName,
  placePeople, placeRefLine,
  placeRefName, placeTitle, regionUnlessTown, resultCounts, shownValue, showsChip, splitDisplay,
  websiteDomain, whyListed,
} from './directory'
import type { DirectoryEntry, OfficeNode, PlaceRecordData } from './directory'
import type { SpecialtyMatch, TagOrigin } from './directory'

describe('joinAnd', () => {
  it('joins two with "and", no comma', () => {
    expect(joinAnd(['A', 'B'])).toBe('A and B')
  })
  it('joins three or more with a comma and a final "and"', () => {
    expect(joinAnd(['A', 'B', 'C'])).toBe('A, B and C')
  })
  it('returns the one item as-is', () => {
    expect(joinAnd(['A'])).toBe('A')
  })
  it('returns "" for an empty list', () => {
    expect(joinAnd([])).toBe('')
  })
})

describe('npiLine', () => {
  it('reads "No NPI on file yet" with no npi and no mono chip', () => {
    expect(npiLine('', null)).toEqual({ npi: null, detail: 'No NPI on file yet' })
  })
  it('reads a registry citation as the number only, with no detail line', () => {
    const line = npiLine('9639391741', { host: 'npiregistry.cms.hhs.gov', retrieved_at: '2026-09-16T00:00:00Z', registry: true })
    expect(line).toEqual({ npi: '9639391741', detail: '' })
  })
  it('reads any other citation as the number only, with no host', () => {
    const line = npiLine('1234567890', { host: 'example.com', retrieved_at: '2026-01-01T00:00:00Z', registry: false })
    expect(line).toEqual({ npi: '1234567890', detail: '' })
  })
  it('reads an NPI with no citation row as the number only', () => {
    expect(npiLine('1234567890', null)).toEqual({ npi: '1234567890', detail: '' })
  })
  it('reads a citation with no host (a clinic caller) as the number only', () => {
    expect(npiLine('9639391741', { retrieved_at: '2026-09-16T00:00:00Z', registry: true })).toEqual({ npi: '9639391741', detail: '' })
    expect(npiLine('1234567890', { retrieved_at: '2026-01-01T00:00:00Z', registry: false })).toEqual({ npi: '1234567890', detail: '' })
  })
})

describe('originText / originsText', () => {
  it('names one person by name, not by count', () => {
    const origin: TagOrigin = { level: 'person', people: 1, names: ['Jon K. Lambroven'], source_url: '' }
    expect(originText(origin)).toBe('From Jon K. Lambroven')
  })
  it('counts multiple people, with names', () => {
    const origin: TagOrigin = { level: 'person', people: 2, names: ['Charnwell', 'Lambroven'], source_url: '' }
    expect(originText(origin)).toBe('From 2 people here: Charnwell, Lambroven')
  })
  it('names the record an own-level label is listed for: office, place, practice and organization', () => {
    expect(originText({ level: 'office', people: 0, names: [] })).toBe('Listed for this office')
    expect(originText({ level: 'place', people: 0, names: [] })).toBe('Listed for this place')
    expect(originText({ level: 'practice', people: 0, names: [] })).toBe('Listed for the practice')
    expect(originText({ level: 'group', people: 0, names: [] })).toBe('Listed for the organization')
  })
  it('never names, links or hints at the page a label was read from, even when an older API sends it', () => {
    for (const level of ['office', 'place', 'practice', 'group'] as const) {
      const text = originText({ level, people: 0, names: [], source_url: 'https://figmoor.example/services' })
      expect(text).not.toMatch(/figmoor|example|https?:|page|↗/)
    }
  })
  it('joins several origins with a middot', () => {
    const origins: TagOrigin[] = [
      { level: 'office', people: 0, names: [] },
      { level: 'person', people: 1, names: ['Dana Lee'] },
    ]
    expect(originsText(origins)).toBe('Listed for this office · From Dana Lee')
  })
})

describe('placeName', () => {
  it('prefers the building name', () => {
    expect(placeName({ name: 'Brightmoor Building', address_line: '20 Pemberlow Ave' })).toBe('Brightmoor Building')
  })
  it('falls back to the street address when the place has no name', () => {
    expect(placeName({ name: '', address_line: '950 Wardlow Avenue' })).toBe('950 Wardlow Avenue')
  })
})

describe('whyListed / showsChip', () => {
  const match = (over: Partial<SpecialtyMatch>): SpecialtyMatch => ({
    tier: 0, reason: 'main', label: 'Cardiology', people: [], people_count: 0, ...over,
  })

  it('reads a plain main-specialty match as "Main specialty", with no chip', () => {
    const m = match({ reason: 'main', label: 'Cardiology' })
    expect(whyListed(m, 'Cardiology')).toBe('Main specialty')
    expect(showsChip(m)).toBe(false)
  })
  it('names the reviewed-list word for a main match through a listed name', () => {
    const m = match({ reason: 'main', label: 'PT/OT' })
    expect(whyListed(m, 'Physical Therapy')).toBe('Main specialty (PT/OT)')
  })
  it('reads an office label as "Labelled X", with a chip', () => {
    const m = match({ reason: 'office_label' })
    expect(whyListed(m, 'Allergy')).toBe('Labelled Allergy')
    expect(showsChip(m)).toBe(true)
  })
  it('reads a clinic token as "Listed as {token}"', () => {
    const m = match({ reason: 'listed', label: 'PT' })
    expect(whyListed(m, 'Physical Therapy')).toBe('Listed as PT')
  })
  it('names one person for a person-label match', () => {
    const m = match({ reason: 'person_label', people: ['Dr. Quillane'], people_count: 1 })
    expect(whyListed(m, 'Allergy')).toBe('Through Dr. Quillane')
  })
  it('adds the remaining count for more than one person', () => {
    const m = match({ reason: 'person_label', people: ['Dr. Quillane'], people_count: 3 })
    expect(whyListed(m, 'Allergy')).toBe('Through Dr. Quillane (and 2 others)')
  })
  it('reads each layer reason as a no-specific-office sentence', () => {
    expect(whyListed(match({ reason: 'place_label' }), 'Allergy')).toBe('Offered at this place; no specific office listed.')
    expect(whyListed(match({ reason: 'practice_label' }), 'Allergy')).toBe('Offered by this practice; no specific office listed.')
    expect(whyListed(match({ reason: 'group_label' }), 'Allergy')).toBe('Offered by this group; no specific office listed.')
  })
  it('returns "" for no match', () => {
    expect(whyListed(null, 'Allergy')).toBe('')
    expect(showsChip(null)).toBe(false)
  })
})

describe('shownValue', () => {
  it('keeps the record’s own text when it is not blank', () => {
    expect(shownValue('Sheboygan', 'Menomonee Falls')).toBe('Sheboygan')
  })
  it('falls back when the own text is blank or whitespace', () => {
    expect(shownValue('', 'Menomonee Falls')).toBe('Menomonee Falls')
    expect(shownValue('   ', 'Menomonee Falls')).toBe('Menomonee Falls')
    expect(shownValue(null, 'Menomonee Falls')).toBe('Menomonee Falls')
    expect(shownValue(undefined, 'Menomonee Falls')).toBe('Menomonee Falls')
  })
})

describe('isHttpUrl', () => {
  it('accepts http and https', () => {
    expect(isHttpUrl('https://example.com')).toBe(true)
    expect(isHttpUrl('http://example.com')).toBe(true)
  })
  it('rejects everything else, including javascript: and a bare host', () => {
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('example.com')).toBe(false)
    expect(isHttpUrl('')).toBe(false)
  })
})

describe('formerNameText', () => {
  it('reads "Formerly {alias} (until {month year})"', () => {
    // The app's own month form (lib/dates), whatever the browser's locale.
    expect(formerNameText({ alias: 'Larkmoor', in_use_until: '2024-10-15' })).toBe('Formerly Larkmoor (until Oct 2024)')
  })
  it('returns "" for an alias still in use', () => {
    expect(formerNameText({ alias: 'Larkmoor', in_use_until: null })).toBe('')
  })
})

// ─── The "By group" tree helpers ───────────────────────────────────────────

const node = (over: Partial<OfficeNode> = {}): OfficeNode => ({
  id: 1, name: 'Office', practice: { id: 1, name: 'P1' }, specialty: 'Cardiology', phone: '', fax: '', website: '',
  new_patients: 'accepted', is_closed: false, verified_at: null, match: null, context: false, location: '',
  address_line: '', own_address: false, people: [], people_count: 0, ...over,
})

describe('directOffices: entry.offices defaulted once', () => {
  const base: DirectoryEntry = {
    kind: 'group', best_tier: 0, office_matches: 0, group: null, practice_matches: [], office: null, places: [],
  }

  it('returns [] when the server omits the key (the API omits it when empty)', () => {
    const { offices, ...without } = { ...base, offices: [node({ id: 1 })] }
    void offices
    expect(directOffices(without)).toEqual([])
  })

  it('returns the entry\u2019s direct offices otherwise', () => {
    expect(directOffices({ ...base, offices: [node({ id: 1 }), node({ id: 2, context: true })] }).map((o) => o.id))
      .toEqual([1])
  })
})

describe('resultCounts: what CompactGroups draws', () => {
  const group = (over: Partial<DirectoryEntry> = {}): DirectoryEntry => ({
    kind: 'group', best_tier: 0, office_matches: 0, group: null, practice_matches: [], office: null, places: [],
    ...over,
  })
  const g = { id: 10, name: 'G', kind: '', website: '', matched_alias: null, match: null, context_total: 0 }

  it('counts a drawn group and a drawn office', () => {
    expect(resultCounts([group({ group: { ...g } }), group({ kind: 'office', office: node() })]))
      .toEqual({ groups: 1, offices: 1 })
  })

  it('counts a kind:group entry with no group as neither (it is not drawn)', () => {
    expect(resultCounts([group(), group({ kind: 'office', office: node() })])).toEqual({ groups: 0, offices: 1 })
  })

  it('counts an entry with neither group nor office as neither', () => {
    expect(resultCounts([group(), group({ kind: 'office', office: null })])).toEqual({ groups: 0, offices: 0 })
  })
})

describe('tree copy helpers', () => {
  it('turns a stored kind into plain words', () => {
    expect(kindText('health_system')).toBe('Health system')
    expect(kindText('')).toBe('')
  })

  it('heads a place with its town, adds the building only when it says something new', () => {
    const p = { name: 'Brightmoor Building', address_line: '20 Pemberlow Avenue', town: 'Sheboygan' }
    expect(placeTitle(p)).toBe('Sheboygan')
    expect(placeBuilding(p)).toBe('Brightmoor Building')
    expect(placeBuilding({ name: 'Sheboygan', town: 'Sheboygan' })).toBe('')
    expect(placeTitle({ name: '', address_line: '20 Pemberlow Avenue', town: '' })).toBe('20 Pemberlow Avenue')
  })

  it('builds the full address once, never repeating a town the street line already has', () => {
    const base = { address_line: '20 Pemberlow Avenue, Suite 240', town: 'Sheboygan', state: 'WI', postal_code: '53081' }
    expect(placeAddress(base)).toBe('20 Pemberlow Avenue, Suite 240, Sheboygan, WI 53081')
    expect(placeAddress({ ...base, address_line: '20 Pemberlow Avenue, Sheboygan, WI 53081' })).toBe('20 Pemberlow Avenue, Sheboygan, WI 53081')
  })

  it('reads a website domain for http(s) only', () => {
    expect(websiteDomain('https://www.sample-health.example/cvi')).toBe('sample-health.example')
    expect(websiteDomain('javascript:alert(1)')).toBe('')
    expect(websiteDomain('')).toBe('')
  })

  it('reads status facts as a tone and a word', () => {
    expect(newPatientsFact('accepted')).toEqual({ tone: 'ok', text: 'Taking new patients' })
    expect(newPatientsFact('declined')).toEqual({ tone: 'no', text: 'Not taking new patients' })
    expect(newPatientsFact('')).toEqual({ tone: 'unknown', text: 'Not sure about new patients' })
    expect(agesFact(undefined)).toBeNull()
    expect(agesFact('Ages not recorded')).toEqual({ tone: 'warn', text: 'Ages not recorded, call to check' })
    expect(agesFact('Adults 18 and over')).toEqual({ tone: 'plain', text: 'Adults 18 and over' })
  })

  it('splits a display into name and credentials, and makes initials', () => {
    expect(splitDisplay({ display: 'Jon K. Lambroven, MD, FACC', credentials: 'MD, FACC' })).toEqual({ name: 'Jon K. Lambroven', credentials: 'MD, FACC' })
    expect(splitDisplay({ display: 'Dana Lee', credentials: '' })).toEqual({ name: 'Dana Lee', credentials: '' })
    expect(initials('Jon K. Lambroven')).toBe('JL')
    expect(initials('Dr. Athena Pellworth')).toBe('AP')
  })

  it('names a place ref by building, else town; never by a street', () => {
    expect(placeRefName({ id: 1, name: '', town: 'Sheboygan' })).toBe('Sheboygan')
    expect(placeRefLine({ id: 1, name: 'Brightmoor Building', town: 'Sheboygan' })).toBe('Brightmoor Building, Sheboygan')
    expect(placeRefLine({ id: 1, name: '', town: 'Sheboygan' })).toBe('Sheboygan')
  })
})

describe('phoneText', () => {
  it('puts 10 digits in the app format, whatever shape they arrive in', () => {
    expect(phoneText('2625550174')).toBe('262-555-0174')
    expect(phoneText('(262) 555-0174')).toBe('262-555-0174')
    expect(phoneText('262.555.0174')).toBe('262-555-0174')
    expect(phoneText('262-555-0174')).toBe('262-555-0174')
  })

  it('shows anything that is not 10 digits as-is', () => {
    expect(phoneText('')).toBe('')
    expect(phoneText('262-555-01')).toBe('262-555-01')
    expect(phoneText('1-855-555-0179')).toBe('1-855-555-0179')
    expect(phoneText('262-555-0100 x123')).toBe('262-555-0100 x123')
  })

  // In real directory data, every non-blank phone/fax a held clinic stores
  // is either already dashed or a free-text placeholder. Both shapes must
  // come back unchanged, so that clinic's screens cannot change.
  it('returns every held-clinic stored shape unchanged', () => {
    for (const stored of ['262-555-0176', '262-555-0172', 'Needs Update!', '']) {
      expect(phoneText(stored)).toBe(stored)
    }
  })
})

describe('placePeople', () => {
  const ref = (id: number, name: string) => ({ id, display: name, credentials: '', specialty: '', carries_match: false })
  const office = (id: number, name: string, people: ReturnType<typeof ref>[]) => ({
    id, name, practice: null, specialty: 'Cardiology', phone: '', fax: '', website: '',
    new_patients: 'accepted', is_closed: false, verified_at: null, contact_lines: [],
    people, people_count: people.length, tags: [],
  })
  const record = (): PlaceRecordData => ({
    id: 332, name: '', kind: 'site', address_line: '1 Rendlecombe Square', town: 'Waukesha', state: 'WI',
    postal_code: '53187', website: '', verified_at: null, group: { id: 3, name: 'Sample Health' },
    offices: [
      office(1210, 'Corriveth Cardiology Consultants', [ref(1, 'Ara Sandovelle')]),
      office(1211, 'Caroline Plemwick, MD', [ref(2, 'Caroline Plemwick'), ref(3, 'Helper Person')]),
    ],
    tags: [],
  })

  it('holds everyone in here and nothing folded with no matched filter', () => {
    const scoped = placePeople(record())
    expect(scoped.here.map((p) => p.id)).toEqual([1, 2, 3])
    expect(scoped.otherOffices).toEqual([])
  })

  it('scopes here to the matched offices and folds the rest by office', () => {
    const scoped = placePeople(record(), new Set([1210]))
    expect(scoped.here.map((p) => p.id)).toEqual([1])
    expect(scoped.otherOffices.map((o) => o.name)).toEqual(['Caroline Plemwick, MD'])
    expect(scoped.otherOffices[0].people.map((p) => p.id)).toEqual([2, 3])
  })

  it('keeps a person linked to a matched office in here, never in both', () => {
    const r = record()
    r.offices[1].people = [ref(1, 'Ara Sandovelle'), ref(2, 'Caroline Plemwick')]
    const scoped = placePeople(r, new Set([1210]))
    expect(scoped.here.map((p) => p.id)).toEqual([1])
    expect(scoped.otherOffices[0].people.map((p) => p.id)).toEqual([2])
  })

  it('reads the fold line, one other or several', () => {
    expect(othersInBuilding(1)).toBe('1 other in this building')
    expect(othersInBuilding(11)).toBe('11 others in this building')
  })
})

describe('regionUnlessTown', () => {
  it('is empty when the region only repeats the town, in any case or spacing', () => {
    expect(regionUnlessTown('Waukesha', 'Waukesha')).toBe('')
    expect(regionUnlessTown('Waukesha', ' waukesha ')).toBe('')
    expect(regionUnlessTown(' WAUKESHA', 'Waukesha')).toBe('')
  })
  it('keeps a different region, trimmed', () => {
    expect(regionUnlessTown('Brookfield', 'Waukesha ')).toBe('Waukesha')
  })
  it('is empty for no region', () => {
    expect(regionUnlessTown('Waukesha', '')).toBe('')
    expect(regionUnlessTown('Waukesha', null)).toBe('')
  })
  it('is empty when the region is the town plus " County" (one place line)', () => {
    expect(regionUnlessTown('Waukesha', 'Waukesha County')).toBe('')
    expect(regionUnlessTown('waukesha', '  WAUKESHA   county ')).toBe('')
    expect(regionUnlessTown('Jefferson County', 'Jefferson')).toBe('')
  })
  it('keeps a county that is not the town, as written', () => {
    expect(regionUnlessTown('Caledonia', 'Racine County')).toBe('Racine County')
    expect(regionUnlessTown('Caledonia', ' Racine County ')).toBe('Racine County')
  })
  it('a town\u2019s other name keeps its card; a region that is its town only repeats it', () => {
    expect(regionUnlessTown('Whiteaker (Eugene)', '')).toBe('')
    expect(regionUnlessTown('Whiteaker (Eugene)', 'Eugene')).toBe('')
    expect(regionUnlessTown('Whiteaker (Eugene)', 'Lane County')).toBe('Lane County')
    expect(regionUnlessTown('Trevor (Salem Lakes)', 'Kenosha County')).toBe('Kenosha County')
  })
  it('never empties a town that only contains the word county', () => {
    expect(regionUnlessTown('Countyville', 'Countyville County')).toBe('')
    expect(regionUnlessTown('Waukesha', 'County')).toBe('County')
  })
})
