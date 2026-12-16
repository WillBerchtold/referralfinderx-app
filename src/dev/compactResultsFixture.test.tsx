import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import { api } from '../lib/api'
import { formatRanges } from '../lib/ages'
import type { DirectoryEntry } from '../lib/directory'
import type { OfficeSortKey } from '../lib/types'
import { clinicEntries, clinicEntriesWithPeople, clinicOffice } from '../pages/directory/clinicFixture'
import { fixtureProfile, offices as shellOffices } from './fixtureData'
import ShellFixture, { applyCrFixtureFromQuery, applySearchLayoutFromQuery } from './ShellFixture'
import { directoryFixtureApi } from './directoryFixture'
import { TREE_ROW_IDS } from './fixtureApi'
import {
  COMPACT_FIXTURE_STATES,
  COMPACT_SAMPLE_PLAN,
  compactActiveState,
  compactDirectorySearch,
  compactGetDirectoryOffice,
  compactGetOffice,
  compactListOffices,
  compactLoadPerson,
  compactLoadPlace,
  setCompactFixtureState,
} from './compactResultsFixture'

/**
 * The `?fixture=` states (`cr-sample`, `cr-big`, `clinic`, `clinic-paged`)
 * and `?layout=`. Names, sites, phones and NPIs below are read from the
 * fixture at run time, never written here -- except the sample table's own
 * fictional values, which this file pins value-for-value.
 */

const OFFICE_IDS = (entry: DirectoryEntry) => [
  ...entry.places.flatMap((p) => p.offices.map((o) => o.id)),
  ...(entry.offices ?? []).map((o) => o.id),
]

function shellAt(search: string) {
  window.history.replaceState({}, '', `/${search}`)
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

/**
 * directoryFixture.ts answers every call after 120 ms, the
 * latency `/ui-shell` shows on screen. The id walks below read every office of
 * every state one call at a time (about 50 s of the suite's waiting, nothing
 * else). In their describe blocks that one delay is 0 ms; the answers, their
 * order and every other timer stay as they are.
 */
const FIXTURE_LATENCY_MS = 120
function withoutFixtureLatency() {
  beforeEach(() => {
    const realSetTimeout = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) =>
      realSetTimeout(fn, ms === FIXTURE_LATENCY_MS ? 0 : ms, ...rest)) as typeof setTimeout)
  })
  afterEach(() => vi.restoreAllMocks())
}

afterEach(() => {
  cleanup()
  window.history.replaceState({}, '', '/')
  window.location.hash = ''
  setCompactFixtureState(null)
  fixtureProfile.ui_prefs = {}
})

describe('cr-sample: 3 groups / 12 offices', () => {
  // Every office sits in its own place, so the tree order is the sample's
  // flat card order: no direct offices anywhere.
  it('has 3 groups and 12 matched offices with the sample towns and phones', () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    expect(entries.map((e) => e.group?.name)).toEqual([
      'Nantlemere Health',
      'Briarcombe Heart Associates',
      'Bracklewood Valley Cardiology',
    ])
    expect(entries.map((e) => e.office_matches)).toEqual([7, 3, 2])
    for (const entry of entries) {
      expect(entry.offices ?? []).toEqual([])
      for (const place of entry.places) expect(place.offices).toHaveLength(1)
    }
    const towns = entries.flatMap((e) => e.places.map((p) => p.offices[0].location))
    expect(towns).toEqual([
      'Waukesha', 'Waukesha', 'Sheboygan', 'Union Grove', 'Brookfield', 'Waukesha', 'Twin Lakes',
      'Caledonia', 'New Berlin', 'Trevor',
      'Oconomowoc', 'Delafield',
    ])
    const phones = entries.flatMap((e) => e.places.map((p) => p.offices[0].phone))
    expect(phones).toEqual([
      '262-555-0100', '262-555-0102', '262-555-0104', '262-555-0106',
      '262-555-0108', '262-555-0110', '262-555-0112',
      '262-555-0120', '262-555-0122', '262-555-0124',
      '262-555-0130', '262-555-0132',
    ])
  })

  it('carries the sample alias, kinds and sites', () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    expect(entries[0].group?.matched_alias).toBe('Brindlecove Medical Partners')
    expect(entries.map((e) => e.group?.kind)).toEqual(['health_system', 'independent_practice', 'independent_practice'])
    expect(entries.map((e) => e.group?.website)).toEqual([
      'https://nantlemerehealth.example/heart',
      'https://briarcombeheart.example/',
      'https://bracklewoodcardio.example/',
    ])
  })

  it('matches the sample practice names, answers and ages', async () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    const practices = entries.flatMap((e) => e.places.map((p) => p.offices[0].practice?.name))
    expect(practices).toEqual([
      'Nantlemere Health Cardiovascular Institute',
      'Nantlemere Health Heart Failure Clinic',
      'Nantlemere Health Cardiovascular Institute',
      'Nantlemere Health Cardiovascular Institute',
      "Nantlemere Health Women's Heart Center",
      'Nantlemere Health Pediatric Cardiology',
      'Nantlemere Health Cardiology',
      'Briarcombe Heart Associates Kittering Medical Pavilion',
      'Briarcombe Heart Associates Gildenrow Center',
      'Briarcombe Heart Associates Saltmere Plaza',
      'Bracklewood Valley Cardiology Mossgrave River Medical',
      'Bracklewood Valley Cardiology Lindenmoor Corporate Park',
    ])
    const page = await compactListOffices({ specialty: 'Cardiology' })
    expect(page.total).toBe(12)
    const byId = new Map(page.rows.map((o) => [o.id, o]))
    const harborOffice = entries[0].places[0].offices[0]
    const harborRow = byId.get(harborOffice.id)
    expect(harborRow?.provider_name).toBe('Nantlemere Health Cardiovascular Institute')
    expect(harborRow?.group_name).toBe('Nantlemere Health')
    expect(harborRow?.practice_name).toBe('Nantlemere Health Cardiovascular Institute')
    expect(harborRow?.new_patients).toBe('accepted')
    expect(harborRow?.spanish).toBe('accepted')
    expect(harborRow?.insurance[COMPACT_SAMPLE_PLAN]).toBe('accepted')
    expect(harborRow?.age_ranges?.map((r) => [r.min_age_months, r.under_age_months])).toEqual([[216, null]])
    expect(harborRow?.ages_text).toBe(formatRanges([[216, null]]))
    expect(harborRow?.verified_at).toBe('2026-09-21T00:00:00Z')
    expect(harborRow?.website).toBe('')
    const heartFailure = byId.get(entries[0].places[1].offices[0].id)
    expect(heartFailure?.new_patients).toBe('declined')
    const gardenCity = byId.get(entries[1].places[1].offices[0].id)
    expect(gardenCity?.new_patients).toBe('declined')
    expect(gardenCity?.insurance[COMPACT_SAMPLE_PLAN]).toBe('unknown')
    const racine = byId.get(entries[1].places[0].offices[0].id)
    expect(racine?.spanish).toBe('declined')
    expect(racine?.age_ranges?.map((r) => [r.min_age_months, r.under_age_months])).toEqual([[0, null]])
    const kids = byId.get(entries[0].places[5].offices[0].id)
    expect(kids?.age_ranges?.map((r) => [r.min_age_months, r.under_age_months])).toEqual([[0, 228]])
    const egRow = byId.get(entries[0].places[3].offices[0].id)
    expect(egRow?.age_ranges).toEqual([])
    expect(egRow?.ages_text).toBe('Ages not recorded')
    expect(egRow?.verified_at).toBeNull()
    const twinLakes = byId.get(entries[0].places[entries[0].places.length - 1].offices[0].id)
    expect(twinLakes?.new_patients).toBe('unknown')
  })

  it('keeps the others practices as non-matched place offices', async () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    const harbor = await compactLoadPlace(entries[0].places[0].id)
    expect(harbor.offices.filter((o) => entries[0].places[0].offices.some((n) => n.id === o.id))).toHaveLength(1)
    const others = harbor.offices.filter((o) => !entries[0].places[0].offices.some((n) => n.id === o.id))
    expect(others.map((o) => o.practice?.name)).toEqual(['Primary Care', 'Endocrinology', 'Imaging Center'])
    expect(others.reduce((n, o) => n + o.people.length, 0)).toBe(11)
    const bellevue = await compactLoadPlace(entries[0].places[2].id)
    expect(bellevue.offices).toHaveLength(2)
    const racine = await compactLoadPlace(entries[1].places[0].id)
    expect(racine.offices).toHaveLength(3)
  })

  it('reads every new office, place and person through the loaders', async () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    for (const entry of entries) {
      for (const id of OFFICE_IDS(entry)) {
        const record = await compactGetDirectoryOffice(id)
        expect(record.office_id).toBe(id)
        for (const person of record.people) {
          const full = await compactLoadPerson(person.id)
          expect(full.display).toBe(person.display)
        }
      }
      for (const place of entry.places) {
        const record = await compactLoadPlace(place.id)
        expect(record.id).toBe(place.id)
      }
    }
  })
})

describe('cr-big: production-sized', () => {
  it('has 30 entries: 25 on page 1 and 5 on page 2', () => {
    setCompactFixtureState('cr-big')
    expect(compactDirectorySearch('Cardiology')).toHaveLength(30)
  })

  it('has one group with 40 offices', () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const big = entries.filter((e) => e.office_matches === 40)
    expect(big).toHaveLength(1)
    expect(big[0].places.flatMap((p) => p.offices)).toHaveLength(40)
  })

  it('shares one building between 2 matched and 11 other offices in 3 practices', async () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const candidates = entries.flatMap((e) => e.places).filter((p) => p.offices.length === 2)
    expect(candidates.length).toBeGreaterThan(0)
    let shared: { tree: (typeof candidates)[number]; record: Awaited<ReturnType<typeof compactLoadPlace>> } | null = null
    for (const candidate of candidates) {
      const record = await compactLoadPlace(candidate.id)
      if (record.offices.length === 13) shared = { tree: candidate, record }
    }
    expect(shared).not.toBeNull()
    const matchedIds = new Set(shared?.tree.offices.map((o) => o.id))
    const rest = (shared?.record.offices ?? []).filter((o) => !matchedIds.has(o.id))
    expect(rest).toHaveLength(11)
    expect([...new Set(rest.map((o) => o.practice?.name))].sort()).toEqual(
      ['Marrowby Dermatology', 'Marrowby Orthopedics', 'Marrowby Primary Care'],
    )
  })

  it('matches one place by label with context offices only', () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const labelled = entries.flatMap((e) => e.places).filter((p) => p.match?.reason === 'place_label')
    expect(labelled).toHaveLength(1)
    expect(labelled[0].offices.length).toBeGreaterThan(0)
    for (const office of labelled[0].offices) {
      expect(office.context).toBe(true)
      expect(office.match).toBeNull()
    }
  })

  it('has a group with practice matches and long group and office names', () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const withPractices = entries.filter((e) => e.practice_matches.length > 0)
    expect(withPractices.length).toBeGreaterThan(0)
    expect(withPractices[0].practice_matches[0].match).not.toBeNull()
    expect(entries.some((e) => (e.group?.name.length ?? 0) >= 60)).toBe(true)
    const names = entries.flatMap((e) => [
      ...e.places.flatMap((p) => p.offices.map((o) => o.name)),
      ...(e.offices ?? []).map((o) => o.name),
    ])
    expect(names.some((n) => n.length >= 60)).toBe(true)
  })

  it('reads the 7-people office as 7 through the loaders', async () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const nodes = entries.flatMap((e) => [
      ...e.places.flatMap((p) => p.offices.map((o) => ({ node: o, placeId: p.id }))),
      ...(e.offices ?? []).map((o) => ({ node: o, placeId: null as number | null })),
    ])
    const seven = nodes.filter((n) => n.node.people_count === 7)
    expect(seven).toHaveLength(1)
    expect(seven[0].node.people).toHaveLength(5)
    const record = await compactGetDirectoryOffice(seven[0].node.id)
    expect(record.people).toHaveLength(7)
    expect(record.people_count).toBe(7)
    expect(seven[0].placeId).not.toBeNull()
    const place = await compactLoadPlace(seven[0].placeId ?? -1)
    expect(place.offices.find((o) => o.id === seven[0].node.id)?.people).toHaveLength(7)
  })

  it('has an office with no phone, one with no fax and one with no ages', async () => {
    setCompactFixtureState('cr-big')
    const entries = compactDirectorySearch('Cardiology')
    const nodes = entries.flatMap((e) => [
      ...e.places.flatMap((p) => p.offices),
      ...(e.offices ?? []),
    ])
    expect(nodes.some((o) => o.phone === '')).toBe(true)
    expect(nodes.some((o) => o.fax === '')).toBe(true)
    const page = await compactListOffices({ specialty: 'Cardiology' })
    const missing = page.rows.filter((o) => (o.age_ranges ?? []).length === 0)
    expect(missing.length).toBeGreaterThan(0)
    expect(missing[0].ages_text).toBe('Ages not recorded')
  })

  it('covers every chip-row ages case', async () => {
    setCompactFixtureState('cr-big')
    const page = await compactListOffices({ specialty: 'Cardiology' })
    const seen = new Set(
      page.rows.map((o) => JSON.stringify((o.age_ranges ?? []).map((r) => [r.min_age_months, r.under_age_months]))),
    )
    for (const ranges of [[], [[0, null]], [[216, null]], [[192, null]], [[252, null]], [[0, 228]], [[6, null]]]) {
      expect(seen.has(JSON.stringify(ranges))).toBe(true)
    }
    const two = [...seen].filter((s) => (JSON.parse(s) as unknown[]).length === 2)
    expect(two.length).toBeGreaterThan(0)
  })

  it('serves 100+ every-office rows', async () => {
    setCompactFixtureState('cr-big')
    const page = await compactListOffices({ specialty: 'Cardiology', limit: 100 })
    expect(page.total).toBeGreaterThanOrEqual(100)
    expect(page.rows.length).toBe(100)
    expect(page.rows[0].group_name).toBeTruthy()
    expect(page.rows[0].practice_name).toBeTruthy()
  })
})

describe('clinic states', () => {
  it('keeps clinicEntries and clinicOffice unchanged and adds the lone office', () => {
    expect(clinicEntries(23)).toHaveLength(23)
    expect(clinicOffice(1).name).toBe('Sample Clinic 1')
    const withPeople = clinicEntriesWithPeople()
    expect(withPeople).toHaveLength(24)
    expect(withPeople.slice(0, 23).map((e) => e.office?.id)).toEqual(clinicEntries(23).map((e) => e.office?.id))
    const lone = withPeople[23].office
    expect(withPeople[23].kind).toBe('office')
    expect(lone?.people).toHaveLength(5)
    expect(lone?.people_count).toBe(7)
    expect(withPeople[23].places).toEqual([])
  })

  it('clinic serves 24 entries and the lone office reads 7 with no place', async () => {
    setCompactFixtureState('clinic')
    const entries = compactDirectorySearch('Cardiology')
    expect(entries).toHaveLength(24)
    const lone = entries[23].office
    expect(lone?.people_count).toBe(7)
    const record = await compactGetDirectoryOffice(lone?.id ?? -1)
    expect(record.people).toHaveLength(7)
    expect(record.people_count).toBe(7)
    expect(record.place).toBeNull()
  })

  it('clinic-paged serves 30 group-less offices', () => {
    setCompactFixtureState('clinic-paged')
    const entries = compactDirectorySearch('Cardiology')
    expect(entries).toHaveLength(30)
    expect(entries.every((e) => e.kind === 'office' && e.group === null && e.places.length === 0)).toBe(true)
    const ids = entries.map((e) => e.office?.id ?? -1)
    expect(new Set(ids).size).toBe(30)
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(9000)
  })
})

describe('default: no ?fixture= keeps the plain fixture', () => {
  it('leaves the state off for a blank or unknown param', () => {
    applyCrFixtureFromQuery('')
    expect(compactActiveState()).toBeNull()
    applyCrFixtureFromQuery('?fixture=bogus')
    expect(compactActiveState()).toBeNull()
    applyCrFixtureFromQuery('?fixture=cr-sample')
    expect(compactActiveState()).toBe('cr-sample')
  })

  it('returns the plain tree, records and people', async () => {
    const entries = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology' })
    expect(entries.slice(0, 5).map((e) => e.group?.name ?? null)).toEqual([
      'Briarcombe Health',
      'Brindlecove Heart Partners',
      'Pellmoor Heart & Vascular',
      'Hearthlow Health',
      null,
    ])
    // Every other Cardiology office
    // of the shell fixture follows on its own, so none leaves the list when
    // the view changes; each is drawn once.
    const lone = entries.slice(5)
    expect(lone.every((e) => e.kind === 'office' && e.group === null && e.office !== null)).toBe(true)
    const drawn = entries.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]).map((o) => o.id)
    expect(new Set(drawn).size).toBe(drawn.length)
    for (const o of shellOffices.filter((x) => x.specialty === 'Cardiology')) expect(drawn).toContain(o.id)
    const endo = await directoryFixtureApi.directorySearch({ specialty: 'Endocrinology' })
    expect(endo[0].group?.name).toBe('Nantlemere Endocrinology')
    expect(endo.slice(1).every((e) => e.kind === 'office' && e.group === null)).toBe(true)
    // The hand-drawn Briarcombe office keeps an id of
    // its own (a shell row too), clear of every shell office.
    await expect(directoryFixtureApi.getDirectoryOffice(TREE_ROW_IDS.sheboygan)).resolves.toMatchObject({ office_id: TREE_ROW_IDS.sheboygan })
    await expect(directoryFixtureApi.getDirectoryPlace(30)).resolves.toMatchObject({ id: 30 })
    await expect(directoryFixtureApi.getDirectoryPerson(1)).resolves.toMatchObject({ id: 1 })
  })
})

describe('?layout= sets and clears search_layout', () => {
  it('writes cards and list, removes the key when absent or unknown', () => {
    applySearchLayoutFromQuery('?layout=list')
    expect((fixtureProfile.ui_prefs as Record<string, unknown>).search_layout).toBe('list')
    applySearchLayoutFromQuery('?layout=cards')
    expect((fixtureProfile.ui_prefs as Record<string, unknown>).search_layout).toBe('cards')
    applySearchLayoutFromQuery('')
    expect('search_layout' in ((fixtureProfile.ui_prefs ?? {}) as Record<string, unknown>)).toBe(false)
    applySearchLayoutFromQuery('?layout=bogus')
    expect('search_layout' in ((fixtureProfile.ui_prefs ?? {}) as Record<string, unknown>)).toBe(false)
  })

  it('keeps the other prefs', () => {
    fixtureProfile.ui_prefs = { ...fixtureProfile.ui_prefs, search_group_by: 'practice' }
    applySearchLayoutFromQuery('?view=group&layout=list')
    expect((fixtureProfile.ui_prefs as Record<string, unknown>).search_layout).toBe('list')
    expect((fixtureProfile.ui_prefs as Record<string, unknown>).search_group_by).toBe('practice')
  })
})

describe('shell wiring', () => {
  it('serves cr-sample entries and rows through api', async () => {
    shellAt('?fixture=cr-sample')
    const tree = await api.directorySearch({ specialty: 'Cardiology' })
    expect(tree.total).toBe(3)
    expect(tree.siteTotal).toBe(12)
    const rows = await api.listOffices({ specialty: 'Cardiology' })
    expect(rows.total).toBe(12)
    expect(rows.rows[0].group_name).toBeTruthy()
  })

  it('pages cr-big 25 + 5 entries and 100-a-page rows', async () => {
    shellAt('?fixture=cr-big')
    const first = await api.directorySearch({ specialty: 'Cardiology', limit: 25, offset: 0 })
    expect(first.rows).toHaveLength(25)
    expect(first.total).toBe(30)
    const second = await api.directorySearch({ specialty: 'Cardiology', limit: 25, offset: 25 })
    expect(second.rows).toHaveLength(5)
    const offices = await api.listOffices({ specialty: 'Cardiology', limit: 100, offset: 0 })
    expect(offices.rows).toHaveLength(100)
    expect(offices.total).toBeGreaterThanOrEqual(100)
    const rest = await api.listOffices({ specialty: 'Cardiology', limit: 100, offset: 100 })
    expect(rest.rows).toHaveLength(offices.total - 100)
  })

  it('pages clinic-paged 25 + 5', async () => {
    shellAt('?fixture=clinic-paged')
    const first = await api.directorySearch({ specialty: 'Cardiology', limit: 25, offset: 0 })
    expect(first.rows).toHaveLength(25)
    expect(first.total).toBe(30)
    const second = await api.directorySearch({ specialty: 'Cardiology', limit: 25, offset: 25 })
    expect(second.rows).toHaveLength(5)
  })

  it('serves getOffice from the active state rows', async () => {
    shellAt('?fixture=cr-sample')
    const tree = await api.directorySearch({ specialty: 'Cardiology' })
    const node = tree.rows[0].places[0].offices[0]
    const office = await api.getOffice(node.id)
    expect(office.provider_name).toBe(node.name)
    expect(office.phone).toBe(node.phone)
    expect(office.group_name).toBe('Nantlemere Health')
    await expect(api.getOffice(987654321)).rejects.toThrow()
  })

  it('serves clinic ids from the clinic rows, not the plain records', async () => {
    shellAt('?fixture=clinic')
    const office = await api.getOffice(5)
    expect(office.provider_name).toBe('Sample Clinic 5')
    setCompactFixtureState('clinic')
    await expect(compactGetOffice(1)).resolves.toMatchObject({ provider_name: 'Sample Clinic 1' })
    setCompactFixtureState(null)
    await expect(compactGetOffice(1)).rejects.toThrow()
  })

  it('layers nothing while a state is active', async () => {
    shellAt('?fixture=cr-big')
    const layers = await api.directoryLayerMatches({ specialty: 'Allergy' })
    expect(layers.total).toBe(0)
    expect(layers.rows).toEqual([])
  })
})

/**
 * All 12 cr-sample offices against their expected values.
 * `verified` is the sample's `checked` date as UTC ISO ('' means null);
 * `people` are `Name, Credentials` display strings in sample order.
 */
const SAMPLE_TABLE: {
  group: string
  practice: string
  building: string
  street: string
  town: string
  zip: string
  phone: string
  fax: string
  np: 'accepted' | 'declined' | 'unknown'
  ages: [number, number | null][] | null
  spanish: 'accepted' | 'declined' | 'unknown'
  plan: 'accepted' | 'declined' | 'unknown'
  people: string[]
  verified: string | null
}[] = [
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Cardiovascular Institute',
    building: 'Harbor Tower', street: '100 Example Plaza, Suite 400', town: 'Waukesha', zip: '53186',
    phone: '262-555-0100', fax: '262-555-0101', np: 'accepted', ages: [[216, null]],
    spanish: 'accepted', plan: 'accepted',
    people: ['Elena Marshvale, MD, FACC', 'Rafael Ortiz-Bellwyn, MD', 'Priya Natarvel, DO, FACC'],
    verified: '2026-09-21T00:00:00Z',
  },
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Heart Failure Clinic',
    building: '', street: '45 Sample Street, Floor 2', town: 'Waukesha', zip: '53188',
    phone: '262-555-0102', fax: '262-555-0103', np: 'declined', ages: [[216, null]],
    spanish: 'accepted', plan: 'accepted',
    people: ['Marcus Halvern, MD, FACC', 'Nina Fordemere, NP'],
    verified: '2026-09-18T00:00:00Z',
  },
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Cardiovascular Institute',
    building: 'Bellwyn Medical Building', street: '20 Example Avenue, Suite 210', town: 'Sheboygan', zip: '53081',
    phone: '262-555-0104', fax: '262-555-0105', np: 'accepted', ages: [[216, null]],
    spanish: 'unknown', plan: 'accepted',
    people: ['Julia Barrowsel, MD', 'Simon Achevane, MD, FACC'],
    verified: '2026-09-12T00:00:00Z',
  },
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Cardiovascular Institute',
    building: '', street: '1 Sample Way', town: 'Union Grove', zip: '53182',
    phone: '262-555-0106', fax: '262-555-0107', np: 'accepted', ages: null,
    spanish: 'unknown', plan: 'unknown',
    people: ['Kevin Doylemere, MD'],
    verified: null,
  },
  {
    group: 'Nantlemere Health', practice: "Nantlemere Health Women's Heart Center",
    building: '', street: '300 Example Boulevard', town: 'Brookfield', zip: '53005',
    phone: '262-555-0108', fax: '262-555-0109', np: 'accepted', ages: [[216, null]],
    spanish: 'accepted', plan: 'accepted',
    people: ['Amara Osterlin, MD, FACC', 'Lena Fischmoor, MD'],
    verified: '2026-09-25T00:00:00Z',
  },
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Pediatric Cardiology',
    building: "Children's Pavilion", street: '12 Sample Court', town: 'Waukesha', zip: '53186',
    phone: '262-555-0110', fax: '262-555-0111', np: 'accepted', ages: [[0, 228]],
    spanish: 'accepted', plan: 'accepted',
    people: ['Carmen Divarro, MD', 'Peter Holmvane, MD', 'Yuki Tanavel, MD', 'Rosa Vidarrow, NP'],
    verified: '2026-09-19T00:00:00Z',
  },
  {
    group: 'Nantlemere Health', practice: 'Nantlemere Health Cardiology',
    building: '', street: '8 Example Lane', town: 'Twin Lakes', zip: '53181',
    phone: '262-555-0112', fax: '262-555-0113', np: 'unknown', ages: [[216, null]],
    spanish: 'unknown', plan: 'unknown',
    people: ['Daniel Shalecroft, MD'],
    verified: null,
  },
  {
    group: 'Briarcombe Heart Associates', practice: 'Briarcombe Heart Associates Kittering Medical Pavilion',
    building: 'Kittering Medical Pavilion', street: '500 Example Road, Suite 3', town: 'Caledonia', zip: '53108',
    phone: '262-555-0120', fax: '262-555-0121', np: 'accepted', ages: [[0, null]],
    spanish: 'declined', plan: 'accepted',
    people: ['Irene Walsingrove, MD, FACC', 'Omar Haddarel, MD', 'Tess Morganvel, NP'],
    verified: '2026-09-22T00:00:00Z',
  },
  {
    group: 'Briarcombe Heart Associates', practice: 'Briarcombe Heart Associates Gildenrow Center',
    building: 'Gildenrow Center', street: '75 Sample Drive', town: 'New Berlin', zip: '53151',
    phone: '262-555-0122', fax: '262-555-0123', np: 'declined', ages: [[216, null]],
    spanish: 'unknown', plan: 'unknown',
    people: ['Victor Langmere, MD', 'Ellen Parrowind, PA-C'],
    verified: '2026-09-09T00:00:00Z',
  },
  {
    group: 'Briarcombe Heart Associates', practice: 'Briarcombe Heart Associates Saltmere Plaza',
    building: 'Saltmere Plaza', street: '9 Example Street', town: 'Trevor', zip: '53179',
    phone: '262-555-0124', fax: '262-555-0125', np: 'accepted', ages: [[216, null]],
    spanish: 'declined', plan: 'accepted',
    people: ['Hugh Barrowind, MD'],
    verified: '2026-09-15T00:00:00Z',
  },
  {
    group: 'Bracklewood Valley Cardiology', practice: 'Bracklewood Valley Cardiology Mossgrave River Medical',
    building: 'Mossgrave River Medical', street: '40 Example Mill Road', town: 'Oconomowoc', zip: '53066',
    phone: '262-555-0130', fax: '262-555-0131', np: 'accepted', ages: [[216, null]],
    spanish: 'accepted', plan: 'accepted',
    people: ['Ana Corvessa, MD', 'Felix Morvanne, MD', 'Diane Roveline, NP', 'Sam Kowalmere, PA-C'],
    verified: '2026-09-24T00:00:00Z',
  },
  {
    group: 'Bracklewood Valley Cardiology', practice: 'Bracklewood Valley Cardiology Lindenmoor Corporate Park',
    building: 'Lindenmoor Corporate Park', street: '2 Sample Park', town: 'Delafield', zip: '53018',
    phone: '262-555-0132', fax: '262-555-0133', np: 'unknown', ages: null,
    spanish: 'unknown', plan: 'unknown',
    people: ['Joan Averwyn, MD'],
    verified: null,
  },
]

describe('cr-sample against its reference table', () => {
  it('matches every office value-for-value', async () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    const nodes = entries.flatMap((e) => e.places.map((p) => ({ place: p, node: p.offices[0] })))
    expect(nodes).toHaveLength(12)
    const page = await compactListOffices({ limit: 100 })
    expect(page.total).toBe(12)
    const byId = new Map(page.rows.map((o) => [o.id, o]))
    expect([...nodes.map((n) => n.node.phone)]).toEqual(SAMPLE_TABLE.map((r) => r.phone))
    for (const [i, want] of SAMPLE_TABLE.entries()) {
      const { place, node } = nodes[i]
      // Tree node.
      expect(node.name).toBe(want.practice)
      expect(node.practice?.name).toBe(want.practice)
      expect(node.phone).toBe(want.phone)
      expect(node.fax).toBe(want.fax)
      expect(node.new_patients).toBe(want.np)
      expect(node.location).toBe(want.town)
      expect(node.address_line).toBe(want.street)
      expect(node.own_address).toBe(false)
      expect(node.verified_at).toBe(want.verified)
      expect(node.people.map((p) => p.display)).toEqual(want.people)
      expect(node.people_count).toBe(want.people.length)
      // Its own place, named by the sample's building ('' keeps no line).
      expect(place.name).toBe(want.building)
      expect(place.address_line).toBe(want.street)
      expect(place.town).toBe(want.town)
      expect(place.state).toBe('WI')
      expect(place.postal_code).toBe(want.zip)
      const record = await compactLoadPlace(place.id)
      expect(record.address_line).toBe(`${want.street}, ${want.town}, WI ${want.zip}`)
      expect(record.state).toBe('WI')
      expect(record.postal_code).toBe(want.zip)
      // Every-office row.
      const row = byId.get(node.id)
      expect(row?.provider_name).toBe(want.practice)
      expect(row?.group_name).toBe(want.group)
      expect(row?.practice_name).toBe(want.practice)
      expect(row?.location).toBe(want.town)
      expect(row?.phone).toBe(want.phone)
      expect(row?.fax).toBe(want.fax)
      expect(row?.new_patients).toBe(want.np)
      expect(row?.spanish).toBe(want.spanish)
      expect(row?.insurance[COMPACT_SAMPLE_PLAN]).toBe(want.plan)
      expect(row?.age_ranges?.map((r) => [r.min_age_months, r.under_age_months])).toEqual(want.ages ?? [])
      expect(row?.verified_at).toBe(want.verified)
      expect(row?.website).toBe('')
      // Office record: the node's people, the office's place.
      const directory = await compactGetDirectoryOffice(node.id)
      expect(directory.people.map((p) => p.display)).toEqual(want.people)
      expect(directory.people_count).toBe(want.people.length)
      expect(directory.place?.id).toBe(place.id)
    }
  })

  it('matches every Every-office row to its tree office', async () => {
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const entries = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology' })
      const tree = new Map<number, { name: string; phone: string; fax: string; group: string | null }>()
      for (const entry of entries) {
        const group = entry.group?.name ?? null
        for (const place of entry.places) {
          for (const office of place.offices) {
            tree.set(office.id, { name: office.name, phone: office.phone, fax: office.fax, group })
          }
        }
        for (const office of entry.offices ?? []) {
          tree.set(office.id, { name: office.name, phone: office.phone, fax: office.fax, group })
        }
        if (entry.office) {
          tree.set(entry.office.id, { name: entry.office.name, phone: entry.office.phone, fax: entry.office.fax, group })
        }
      }
      const page = await compactListOffices({ limit: 500 })
      for (const [id, want] of tree) {
        const row = page.rows.find((o) => o.id === id)
        expect(row?.provider_name).toBe(want.name)
        expect(row?.phone).toBe(want.phone)
        expect(row?.fax).toBe(want.fax)
        expect(row?.group_name ?? null).toBe(want.group)
      }
      if (state !== 'cr-big') expect(page.total).toBe(tree.size)
    }
  })
})

describe('a record for every state office', () => {
  withoutFixtureLatency()

  it('resolves every drawn office and every row through getDirectoryOffice', { timeout: 120000 }, async () => {
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const entries = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology' })
      const ids = new Set<number>()
      for (const entry of entries) {
        for (const place of entry.places) for (const office of place.offices) ids.add(office.id)
        for (const office of entry.offices ?? []) ids.add(office.id)
        if (entry.office) ids.add(entry.office.id)
      }
      const page = await compactListOffices({ limit: 500 })
      for (const row of page.rows) ids.add(row.id)
      expect(ids.size).toBeGreaterThan(0)
      for (const id of ids) {
        const record = await directoryFixtureApi.getDirectoryOffice(id)
        expect(record.office_id).toBe(id)
      }
    }
  })

  it('never reads another state records', async () => {
    setCompactFixtureState('cr-sample')
    const sampleId = compactDirectorySearch('Cardiology')[0].places[0].offices[0].id
    await expect(directoryFixtureApi.getDirectoryOffice(sampleId)).resolves.toMatchObject({ office_id: sampleId })
    setCompactFixtureState('clinic')
    await expect(directoryFixtureApi.getDirectoryOffice(sampleId)).rejects.toThrow()
    await expect(directoryFixtureApi.getDirectoryOffice(5)).resolves.toMatchObject({ office_id: 5 })
    setCompactFixtureState('cr-big')
    await expect(directoryFixtureApi.getDirectoryOffice(5)).rejects.toThrow()
  })
})

describe('disjoint id ranges per kind', () => {
  withoutFixtureLatency()

  it('keeps groups, places, practices, offices and people disjoint and unique', { timeout: 120000 }, async () => {
    // One id may surface through several reads (tree, row, place record,
    // office record) -- a real duplicate is one id naming two different
    // things, or one id in two kinds.
    const identities = new Map<number, { kind: string; names: Set<string> }>()
    const collisions: string[] = []
    const see = (kind: string, id: number, name: string) => {
      const found = identities.get(id)
      if (!found) {
        identities.set(id, { kind, names: new Set([name]) })
        return
      }
      if (found.kind !== kind) collisions.push(`${id} is both ${found.kind} and ${kind}`)
      else {
        found.names.add(name)
        if (found.names.size > 1) collisions.push(`${kind} ${id} names ${[...found.names].join(' vs ')}`)
      }
    }
    const seeOffice = (id: number, name: string) => see('office', id, name)
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const entries = await directoryFixtureApi.directorySearch({ specialty: 'Cardiology' })
      for (const entry of entries) {
        if (entry.group) see('group', entry.group.id, entry.group.name)
        for (const match of entry.practice_matches) see('practice', match.id, match.name)
        for (const place of entry.places) {
          see('place', place.id, `${place.name} ${place.town}`)
          for (const office of place.offices) {
            seeOffice(office.id, office.name)
            if (office.practice) see('practice', office.practice.id, office.practice.name)
            for (const person of office.people) see('person', person.id, person.display)
          }
          const record = await directoryFixtureApi.getDirectoryPlace(place.id)
          for (const office of record.offices) {
            seeOffice(office.id, office.name)
            if (office.practice) see('practice', office.practice.id, office.practice.name)
            for (const person of office.people) see('person', person.id, person.display)
          }
        }
        for (const office of entry.offices ?? []) {
          seeOffice(office.id, office.name)
          if (office.practice) see('practice', office.practice.id, office.practice.name)
          for (const person of office.people) see('person', person.id, person.display)
        }
        if (entry.office) {
          seeOffice(entry.office.id, entry.office.name)
          for (const person of entry.office.people) see('person', person.id, person.display)
        }
      }
      const page = await compactListOffices({ limit: 500 })
      for (const row of page.rows) seeOffice(row.id, row.provider_name)
      for (const row of page.rows) {
        const record = await directoryFixtureApi.getDirectoryOffice(row.id)
        for (const person of record.people) see('person', person.id, person.display)
      }
    }
    expect(collisions).toEqual([])
  })
})

describe('one practice id per group and practice name', () => {
  it('shares ids by practice name, not by office', async () => {
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    const cvi = entries[0].places.filter(
      (p) => p.offices[0].practice?.name === 'Nantlemere Health Cardiovascular Institute',
    )
    expect(cvi).toHaveLength(3)
    expect(new Set(cvi.map((p) => p.offices[0].practice?.id)).size).toBe(1)
    const names = entries[0].places.map((p) => p.offices[0].practice?.name)
    const ids = entries[0].places.map((p) => p.offices[0].practice?.id)
    expect(new Set(names).size).toBe(5)
    expect(new Set(ids).size).toBe(5)

    setCompactFixtureState('cr-big')
    const big = compactDirectorySearch('Cardiology')
    const forty = big.filter((e) => e.office_matches === 40)
    expect(forty).toHaveLength(1)
    const fortyPractices = forty[0].places.flatMap((p) => p.offices.map((o) => o.practice?.id))
    expect(new Set(fortyPractices).size).toBe(1)
    const marrowby = big.find((e) => e.group?.name === 'Marrowby Medical Group')
    const shared = await compactLoadPlace(marrowby?.places[0].id ?? -1)
    const matchedIds = new Set(marrowby?.places[0].offices.map((o) => o.id))
    const rest = shared.offices.filter((o) => !matchedIds.has(o.id))
    expect(rest).toHaveLength(11)
    expect(new Set(rest.map((o) => o.practice?.name)).size).toBe(3)
    expect(new Set(rest.map((o) => o.practice?.id)).size).toBe(3)
  })
})

describe('listOffices reuses the plain fixture filters and sort', () => {
  it('filters insurances, ages, Spanish, new patients, locations and name', async () => {
    setCompactFixtureState('cr-sample')
    const spanish = await compactListOffices({ spanish: true })
    expect(spanish.total).toBe(5)
    expect(spanish.rows.every((o) => o.spanish === 'accepted')).toBe(true)
    const taking = await compactListOffices({ new_patients: true })
    expect(taking.total).toBe(10)
    const plan = await compactListOffices({ insurances: [COMPACT_SAMPLE_PLAN] })
    expect(plan.total).toBe(12)
    const planKnown = await compactListOffices({ insurances: [COMPACT_SAMPLE_PLAN], show_unknown: false })
    expect(planKnown.total).toBe(8)
    const town = await compactListOffices({ locations: ['Caledonia'] })
    expect(town.total).toBe(1)
    expect(town.rows[0].provider_name).toBe('Briarcombe Heart Associates Kittering Medical Pavilion')
    const named = await compactListOffices({ name: 'cardiology' })
    expect(named.total).toBe(4)
    const phoned = await compactListOffices({ name: '262-555-0100', search_field: 'phone' })
    expect(phoned.total).toBe(1)
    const adults = await compactListOffices({ adult_only: true })
    expect(adults.rows.every((o) => o.age_match !== null)).toBe(true)
    expect(adults.total).toBe(12)
    // The child chip with unknown hidden: only the kids and all-ages rows
    // survive the `withAges` tiers (the plain `listOffices` reads the same).
    const kids = await compactListOffices({ pedi_only: true, show_unknown: false })
    expect(kids.total).toBe(2)
    expect(kids.rows.map((o) => o.provider_name).sort()).toEqual([
      'Briarcombe Heart Associates Kittering Medical Pavilion',
      'Nantlemere Health Pediatric Cardiology',
    ])
  })

  it('falls back to provider_name on an unknown sort key', async () => {
    setCompactFixtureState('cr-sample')
    const page = await compactListOffices({ sort: 'nope' as unknown as OfficeSortKey })
    const names = page.rows.map((o) => o.provider_name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })
})

describe('real specialties, invented names, quiet layers', () => {
  it('agrees on specialty between tree and rows, people included', async () => {
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const entries = compactDirectorySearch('Cardiology')
      const tree = new Map<number, string>()
      for (const entry of entries) {
        for (const place of entry.places) for (const office of place.offices) tree.set(office.id, office.specialty)
        for (const office of entry.offices ?? []) tree.set(office.id, office.specialty)
        if (entry.office) tree.set(entry.office.id, entry.office.specialty)
      }
      const page = await compactListOffices({ limit: 500 })
      for (const [id, specialty] of tree) {
        expect(page.rows.find((o) => o.id === id)?.specialty).toBe(specialty)
      }
    }
    setCompactFixtureState('cr-sample')
    const entries = compactDirectorySearch('Cardiology')
    const harbor = await compactLoadPlace(entries[0].places[0].id)
    const others = harbor.offices.filter((o) => !entries[0].places[0].offices.some((n) => n.id === o.id))
    const specialties = new Set<string>()
    for (const office of others) {
      for (const person of office.people) {
        specialties.add((await compactLoadPerson(person.id)).specialty)
      }
    }
    expect([...specialties].sort()).toEqual(['Endocrinology', 'Primary Care', 'Radiology'])
  })

  it('names no real hospital or health system', async () => {
    const names: string[] = []
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      for (const entry of compactDirectorySearch('Cardiology')) {
        if (entry.group) names.push(entry.group.name)
        for (const place of entry.places) {
          names.push(place.name)
          for (const office of place.offices) names.push(office.name)
        }
      }
    }
    expect(names.join('|')).not.toMatch(/hollowmere/i)
  })

  it('layers nothing while a state is active, as the plain fixture otherwise', async () => {
    setCompactFixtureState('cr-sample')
    expect(await directoryFixtureApi.directoryLayerMatches({ specialty: 'Allergy' })).toEqual([])
    setCompactFixtureState(null)
    expect((await directoryFixtureApi.directoryLayerMatches({ specialty: 'Allergy' })).length).toBeGreaterThan(0)
  })
})

describe('the tree applies the office filters the server applies', () => {
  // Backend (read-only): `_matched_offices` -> `apply_directory_filters` ->
  // `apply_office_filters` for matched offices; `_context_offices_for_places`
  // and `_passing_by_layer` run the same query, specialty blanked, for
  // context offices and layers. Each office's answer is its every-office row.
  type Drawn = { id: number; context: boolean }
  const drawn = (entries: DirectoryEntry[]): Drawn[] => entries.flatMap((e) => [
    ...e.places.flatMap((p) => p.offices),
    ...(e.offices ?? []),
    ...(e.office ? [e.office] : []),
  ]).map((o) => ({ id: o.id, context: o.context }))

  async function rowsById() {
    const page = await compactListOffices({ limit: 1000, show_unknown: true })
    return new Map(page.rows.map((o) => [o.id, o]))
  }

  it('with no office filter the tree is unchanged, in every state', () => {
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const whole = compactDirectorySearch('Cardiology')
      expect(compactDirectorySearch('Cardiology', undefined, {})).toEqual(whole)
      expect(compactDirectorySearch('Cardiology', undefined, { specialty: 'Cardiology', show_unknown: true, limit: 25, offset: 0 }))
        .toEqual(whole)
    }
  })

  it('"Taking new patients" drops Not taking offices everywhere, matched and context, in every state', async () => {
    let declinedSeen = 0
    let contextSeen = 0
    for (const state of COMPACT_FIXTURE_STATES) {
      setCompactFixtureState(state)
      const byId = await rowsById()
      const whole = drawn(compactDirectorySearch('Cardiology'))
      const taking = compactDirectorySearch('Cardiology', undefined, { new_patients: true })
      const kept = drawn(taking)
      const want = whole.filter((o) => byId.get(o.id)?.new_patients !== 'declined')
      declinedSeen += whole.length - want.length
      contextSeen += kept.filter((o) => o.context).length
      expect(kept.map((o) => o.id).sort((a, b) => a - b)).toEqual(want.map((o) => o.id).sort((a, b) => a - b))
      // The counts follow: each entry's office_matches is its drawn matched offices.
      for (const entry of taking) {
        expect(entry.office_matches).toBe(drawn([entry]).filter((o) => !o.context).length)
        for (const place of entry.places) expect(place.offices.length).toBeGreaterThan(0)
      }
      // Unknown stays while show-unknown is on (its default)...
      const unknownKept = kept.filter((o) => byId.get(o.id)?.new_patients === 'unknown')
      expect(unknownKept).toHaveLength(whole.filter((o) => byId.get(o.id)?.new_patients === 'unknown').length)
      // ...and goes when it is off.
      const strict = drawn(compactDirectorySearch('Cardiology', undefined, { new_patients: true, show_unknown: false }))
      expect(strict.every((o) => byId.get(o.id)?.new_patients === 'accepted')).toBe(true)
      expect(strict).toHaveLength(whole.filter((o) => byId.get(o.id)?.new_patients === 'accepted').length)
    }
    // The run proves something: Not taking offices exist and context offices are drawn.
    expect(declinedSeen).toBeGreaterThan(0)
    expect(contextSeen).toBeGreaterThan(0)
  })

  it('cr-sample: the tree and Every office agree under the default "Taking new patients" filter', async () => {
    setCompactFixtureState('cr-sample')
    const filters = { specialty: 'Cardiology', new_patients: true, show_unknown: true }
    const tree = compactDirectorySearch('Cardiology', undefined, filters)
    const rows = await compactListOffices({ ...filters, limit: 100 })
    expect(rows.total).toBe(10)
    expect(tree.reduce((n, e) => n + e.office_matches, 0)).toBe(10)
    expect(drawn(tree).map((o) => o.id).sort((a, b) => a - b)).toEqual(rows.rows.map((o) => o.id).sort((a, b) => a - b))
    expect(drawn(tree).every((o) => rows.rows.some((r) => r.id === o.id && r.new_patients !== 'declined'))).toBe(true)
  })

  it('cr-sample: Spanish, a town, a plan with unknown hidden and an age filter the tree as they filter Every office', async () => {
    setCompactFixtureState('cr-sample')
    const cases = [
      { spanish: true },
      { locations: ['Caledonia'] },
      { insurances: [COMPACT_SAMPLE_PLAN], show_unknown: false },
      { pedi_only: true, show_unknown: false },
      { new_patients: true, spanish: true },
    ]
    for (const filters of cases) {
      const tree = compactDirectorySearch('Cardiology', undefined, filters)
      const rows = await compactListOffices({ ...filters, limit: 100 })
      expect(drawn(tree).map((o) => o.id).sort((a, b) => a - b)).toEqual(rows.rows.map((o) => o.id).sort((a, b) => a - b))
      expect(tree.reduce((n, e) => n + e.office_matches, 0)).toBe(rows.total)
      // A group left with no office is not drawn at all.
      for (const entry of tree) expect(drawn([entry]).length).toBeGreaterThan(0)
    }
  })

  it('cr-big: a context office that fails drops from its place and its place count', async () => {
    setCompactFixtureState('cr-big')
    const byId = await rowsById()
    const whole = compactDirectorySearch('Cardiology')
    const strict = compactDirectorySearch('Cardiology', undefined, { new_patients: true, show_unknown: false })
    const places = new Map(strict.flatMap((e) => e.places).map((p) => [p.id, p]))
    for (const place of whole.flatMap((e) => e.places)) {
      const passing = place.offices.filter((o) => byId.get(o.id)?.new_patients === 'accepted')
      const after = places.get(place.id)
      if (passing.length === 0) {
        expect(after).toBeUndefined()
        continue
      }
      expect(after?.offices.map((o) => o.id)).toEqual(passing.map((o) => o.id))
      const droppedContext = place.offices.filter((o) => o.context && !passing.includes(o)).length
      expect(after?.context_total).toBe(Math.max(0, place.context_total - droppedContext))
    }
  })

  it('reaches the app: api.directorySearch passes the search office query to the state', async () => {
    shellAt('?fixture=cr-sample')
    const taking = await api.directorySearch({ specialty: 'Cardiology', new_patients: true, show_unknown: true })
    expect(taking.siteTotal).toBe(10)
    const all = await api.directorySearch({ specialty: 'Cardiology' })
    expect(all.siteTotal).toBe(12)
  })
})

describe('Physical Therapy By group', () => {
  it('lists the long-named groups, then every other office on its own: the same offices as Every office', async () => {
    const filters = { specialty: 'Physical Therapy', new_patients: true, show_unknown: true }
    const tree = await directoryFixtureApi.directorySearch(filters)
    expect(tree[0].group?.name).toBe('Bracklewood Valley Pediatric Rehabilitation and Developmental Therapy Network')
    expect(tree[0].group?.matched_alias).toBeTruthy()
    expect(tree[1].group?.name).toBe('Orrisvale Physical Therapy')
    expect(tree.slice(2).every((e) => e.kind === 'office' && e.group === null)).toBe(true)
    const drawn = tree.flatMap((e) => [...e.places.flatMap((p) => p.offices), ...(e.offices ?? []), ...(e.office ? [e.office] : [])]).map((o) => o.id).sort((a, b) => a - b)
    const page = await (await import('./fixtureApi')).fixtureApi.listOffices!({ ...filters, limit: 1000 })
    expect(drawn).toEqual(page.rows.map((o) => o.id).sort((a, b) => a - b))
    await expect(directoryFixtureApi.getDirectoryGroup(15)).resolves.toMatchObject({ id: 15 })
    await expect(directoryFixtureApi.getDirectoryPlace(37)).resolves.toMatchObject({ id: 37 })
  })
})
