import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext, type AuthState } from '../../../auth/authContext'
import type { CompactOffice } from '../../../lib/compactResults'
import type { ColumnDef } from '../../../lib/columns'
import {
  matchedOffices, type OfficeDirectoryData, type OfficeNode, type PersonRecordData, type PersonRef, type PlaceNode,
  type PlaceOffice, type PlaceRecordData,
} from '../../../lib/directory'
import { historyDate } from '../../../lib/history'
import { AskOrReportContext } from '../../../lib/tickets'
import type { CurrentUser, Office } from '../../../lib/types'
import OfficeDetails from './OfficeDetails'
import type { BulkScope } from '../../bulkScope'
import {
  OthersFoldContext, RecordCacheContext, defaultRecordLoaders, useOpenState, useRecordCache, type RecordLoaders,
} from './listState'
import { extraColumnsOf, otherOfficeName } from './officeDetailsData'
import { SuggestOfficeContext } from './suggestOffice'

// A stand-in session, so the real `api` and its headers run with no network.
vi.mock('../../../lib/supabase', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'clinic-token' } } }) } },
}))

// The NPI copy reads like the phone's: a toast, never an icon swap.
const toast = vi.hoisted(() => vi.fn())
vi.mock('../../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

// Suggest a change's drawer, as a stand-in that keeps the scope it was handed:
// the test reads "every office here" through it, as the drawer does.
const drawer = vi.hoisted(() => ({ scopes: [] as BulkScope[] }))
vi.mock('../../BulkEditDrawer', () => ({
  default: ({ scope }: { scope: BulkScope }) => {
    if (!drawer.scopes.includes(scope)) drawer.scopes.push(scope)
    return null
  },
}))

// The open block of one compact office: what it reads, when, and what it
// says. A bare stand-in face here (a Details button and the cr-odet region, built on
// first open and kept) drives the block the way both lists do. Every name,
// number and site is invented.

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
  vi.unstubAllGlobals()
  drawer.scopes.length = 0
  toast.mockClear()
})

// ─── Fixtures ────────────────────────────────────────────────────────────────

const person = (id: number, display: string, specialty = 'Cardiology'): PersonRef => ({
  id, display, credentials: 'MD', specialty, carries_match: false,
})
const ana = person(1, 'Ana Alpha, MD')
const ben = person(2, 'Ben Beta, MD')
const sam = person(3, 'Sam Shared, MD')
const cal = person(4, 'Cal Gamma, MD', 'Cardiac surgery')
const dee = person(5, 'Dee Delta, MD', 'Primary care')
const eve = person(6, 'Eve Epsilon, MD', 'Primary care')
const fay = person(7, 'Fay Phi, MD', 'Physical therapy')

const node = (id: number, name: string, extra: Partial<OfficeNode> = {}): OfficeNode => ({
  id, name, practice: { id: id + 1000, name }, specialty: 'Cardiology', phone: '262-555-0100', fax: '262-555-0101',
  website: 'https://www.sample-health.example/heart', new_patients: 'accepted', is_closed: false,
  verified_at: null, match: null, context: false, location: 'Northtown', address_line: '', own_address: false,
  people: [], people_count: 0, ...extra,
})

const placeOffice = (id: number, name: string, people: PersonRef[], specialty = 'Cardiology'): PlaceOffice => ({
  id, name, practice: { id: id + 1000, name }, specialty, phone: '', fax: '', website: '', new_patients: 'accepted',
  is_closed: false, verified_at: null, contact_lines: [], people, people_count: people.length, tags: [],
})

// Harbor Tower: two matched offices (101, 102) and two that are not matches
// (104, 105). Sam works at 101, 102 and 104; Cal only at the matched 102.
const n101 = node(101, 'Sample Health Cardiology', { people: [ana, ben, sam], people_count: 3 })
const n102 = node(102, 'Sample Health Cardiac Surgery', { people: [cal, sam], people_count: 2 })
const tower: PlaceNode = {
  id: 9, name: 'Harbor Tower', kind: 'building', address_line: '1 Sample Way, Suite 4', town: 'Northtown', state: 'WI',
  postal_code: '53100', website: '', match: null, context_total: 0, offices: [n101, n102],
}
const towerRecord: PlaceRecordData = {
  id: 9, name: 'Harbor Tower', kind: 'building', address_line: '1 Sample Way, Suite 4', town: 'Northtown', state: 'WI',
  postal_code: '53100', website: '', verified_at: null, group: { id: 3, name: 'Sample Health' }, tags: [],
  offices: [
    placeOffice(101, 'Sample Health Cardiology', [ana, ben, sam]),
    placeOffice(102, 'Sample Health Cardiac Surgery', [cal, sam]),
    placeOffice(104, 'Sample Health Primary Care', [dee, eve, sam], 'Primary care'),
    placeOffice(105, 'Sample Health Physical Therapy', [fay], 'Physical therapy'),
  ],
}

const facts = (id: number, extra: Partial<Office> = {}): Office => ({
  id, provider_name: 'Sample Health Cardiology', specialty: 'Cardiology', subspecialty: 'Heart failure', location: 'Northtown',
  region: '', phone: '2625550100', fax: '2625550101', new_patients: 'accepted', pedi: 'unknown', spanish: 'declined',
  booking_delay: 'About 3 weeks', notes: '', website: 'https://www.sample-health.example/heart', is_closed: false,
  closure: null, updated_at: null, verified_at: '2026-09-28T15:27:00', verified_by: null,
  insurance: { 'Sample Plan': 'accepted', 'Other Plan': 'declined' }, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00',
  ages_text: 'Ages 0 through 17', group_name: 'Sample Health', ...extra,
})

const base = (o: Partial<CompactOffice> & Pick<CompactOffice, 'id' | 'source' | 'label'>): CompactOffice => ({
  fullName: o.label, town: 'Northtown', rowTown: 'Northtown', cardWhere: 'Northtown', phone: '262-555-0100',
  phoneHref: 'tel:+12625550100', fax: '262-555-0101', np: { tone: 'ok', word: 'Taking' }, ages: null, spanish: false,
  peopleCount: null, faces: [], groupName: 'Sample Health', specialties: [], rowPlace: 'Northtown', verifiedAt: null,
  verifiedBy: null, insurance: null, spanishAnswer: null, tagNames: [], node: null, place: null, row: null, facts: null, ...o,
})

const atTower = (n: OfficeNode, label: string, joined: Office | null = null): CompactOffice => base({
  id: n.id, source: 'place', label, fullName: n.name, node: n, place: tower, peopleCount: n.people_count, facts: joined,
})
const c101 = atTower(n101, 'Cardiology')
const c102 = atTower(n102, 'Cardiac Surgery')
const towerMatched = new Set(matchedOffices(tower.offices).map((o) => o.id))

const lone = (id: number, people: PersonRef[], count: number): CompactOffice => {
  const n = node(id, `Lone Clinic ${id}`, { people, people_count: count, location: 'Twin Lakes', address_line: '9 Shalemoor Road' })
  return base({ id, source: 'lone', label: n.name, node: n, peopleCount: count, groupName: '', town: 'Twin Lakes' })
}

const officeData = (id: number, people: PersonRef[], place: OfficeDirectoryData['place']): OfficeDirectoryData => ({
  office_id: id, group: { id: 3, name: 'Sample Health' }, practice: null, place, people, people_count: people.length,
  contact_lines: [], tags: [],
})

const row = (id: number, extra: Partial<Office> = {}): CompactOffice => {
  const o = facts(id, extra)
  return base({ id, source: 'row', label: 'Cardiology', fullName: o.provider_name, row: o, facts: o, rowTown: 'Northtown, Sample Health' })
}

function loaders(over: Partial<{ place: (id: number) => Promise<PlaceRecordData>; office: (id: number) => Promise<OfficeDirectoryData> }> = {}) {
  return {
    loadPlace: vi.fn(over.place ?? (() => Promise.resolve(towerRecord))),
    loadOffice: vi.fn(over.office ?? ((id: number) => Promise.resolve(officeData(id, [], null)))),
    loadPerson: vi.fn<(id: number) => Promise<PersonRecordData>>(() => Promise.reject(new Error('not in this test'))),
  } satisfies RecordLoaders
}

/** A fetch stand-in answering every call with `body` (the api's own reads). */
function stubFetch(body: unknown) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    void url
    void init
    return Promise.resolve({ ok: true, status: 200, headers: new Headers(), json: async () => body } as Response)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// ─── The stand-in list ───────────────────────────────────────────────────────

function List({ offices, matched, recordLoaders, plans = [], extra = [], searched = 'Cardiology' }: {
  offices: CompactOffice[]
  matched: ReadonlySet<number>
  recordLoaders: RecordLoaders
  plans?: string[]
  extra?: ColumnDef[]
  searched?: string
}) {
  const cache = useRecordCache(recordLoaders, offices)
  const { open, built, othersOpen, toggle, toggleOthers } = useOpenState(offices)
  return (
    <RecordCacheContext.Provider value={cache}>
      <OthersFoldContext.Provider value={{ othersOpen, toggleOthers }}>
        {offices.map((o) => (
          <div key={o.id} data-office-card={o.id}>
            <h3 id={`cr-o${o.id}-h`}>{o.label}</h3>
            <button type="button" aria-expanded={open.has(o.id)} onClick={() => toggle(o.id)}>
              Details, {o.label}
            </button>
            {built.has(o.id) && (
              <div className="cr-odet" role="region" aria-labelledby={`cr-o${o.id}-h`} hidden={!open.has(o.id)}>
                <OfficeDetails office={o} matchedIds={matched} searched={searched} plans={plans} extraColumns={extra} />
              </div>
            )}
          </div>
        ))}
      </OthersFoldContext.Provider>
    </RecordCacheContext.Provider>
  )
}

function show(ui: React.ReactElement, { role = 'staff', ask, release1 = false }: {
  role?: string
  ask?: { open: (s?: unknown) => void }
  release1?: boolean
} = {}) {
  const profile = { role, ...(release1 ? { release1: true } : {}) } as CurrentUser
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={{ profile } as AuthState}>
        <AskOrReportContext.Provider value={ask ?? null}>{ui}</AskOrReportContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

const settle = () => act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve() })
const details = (label: string) => screen.getByRole('button', { name: `Details, ${label}` })
const region = (label: string) => screen.getByRole('region', { name: label })
const peopleNames = (r: HTMLElement) =>
  [...r.querySelectorAll('ul.cr-ptab > li .cr-p-nm b')].map((b) => b.textContent)

// ─── The tests ───────────────────────────────────────────────────────────────

describe('OfficeDetails: reads', () => {
  it('no read before the office is opened', async () => {
    const l = loaders()
    show(<List offices={[c101, c102, lone(202, [ana], 7), row(301)]} matched={towerMatched} recordLoaders={l} />)
    await settle()
    expect(l.loadPlace).not.toHaveBeenCalled()
    expect(l.loadOffice).not.toHaveBeenCalled()
    expect(document.querySelector('.cr-odet')).toBeNull()
  })

  it('a place office opens with one place read, scoped to that office', async () => {
    const l = loaders()
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    expect(within(region('Cardiology')).getByRole('status')).toHaveTextContent('Loading the people here…')
    await settle()
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).toHaveBeenCalledWith(9)
    expect(l.loadOffice).not.toHaveBeenCalled()
    const r = region('Cardiology')
    expect(peopleNames(r)).toEqual(['Ana Alpha', 'Ben Beta', 'Sam Shared'])
    expect(within(r).getByRole('heading', { level: 4, name: 'People at this office 3' })).toBeInTheDocument()
  })

  it('a matched sibling appears neither under "People at this office" nor in the fold', async () => {
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    fireEvent.click(within(r).getByRole('button', { name: /others in this building/ }))
    // Cal works only at the matched sibling (its own row): nowhere here.
    expect(r).not.toHaveTextContent('Cal Gamma')
    expect(within(r).queryByRole('link', { name: 'Sample Health Cardiac Surgery' })).toBeNull()
    // Sam also works at the sibling and at Primary Care: once, under this office.
    expect(peopleNames(r)).toContain('Sam Shared')
    expect(r.querySelector('.cr-others')).not.toHaveTextContent('Sam Shared')
  })

  it('"{n} others in this building" lists only non-matched offices, each named as a link to its record', async () => {
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    const fold = within(r).getByRole('button', { name: '3 others in this building, other specialties, not in this search' })
    // The comma is screen-reader-only: the eye reads the two phrases as laid out.
    expect(fold.querySelector('.sr-only')).toHaveTextContent(',')
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    const list = document.getElementById(fold.getAttribute('aria-controls')!)!
    expect(list).not.toBeVisible()
    fireEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(r.querySelector('.cr-others')).toHaveAttribute('data-open')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByRole('link', { name: 'Sample Health Primary Care' })).toHaveAttribute('href', '/offices/104')
    expect(items[0].querySelector('.cr-o-n')).toHaveTextContent('2')
    expect(items[0].querySelector('.cr-o-ps')).toHaveTextContent('Dee Delta, MD; Eve Epsilon, MD')
    expect(within(items[1]).getByRole('link', { name: 'Sample Health Physical Therapy' })).toHaveAttribute('href', '/offices/105')
    // People in the fold are text: no person link or button per name.
    expect(within(list).getAllByRole('link')).toHaveLength(2)
  })

  it('a person at a matched sibling AND a non-matched office, not at this office, is listed once, in the fold', async () => {
    const uma = person(8, 'Uma Both, MD', 'Primary care')
    const record: PlaceRecordData = {
      ...towerRecord,
      offices: [
        placeOffice(101, 'Sample Health Cardiology', [ana, ben]),
        placeOffice(102, 'Sample Health Cardiac Surgery', [cal, uma]),
        placeOffice(104, 'Sample Health Primary Care', [dee, uma], 'Primary care'),
      ],
    }
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={loaders({ place: () => Promise.resolve(record) })} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    expect(peopleNames(r)).toEqual(['Ana Alpha', 'Ben Beta'])
    fireEvent.click(within(r).getByRole('button', { name: /others in this building/ }))
    const items = within(r.querySelector<HTMLElement>('.cr-others ul')!).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(within(items[0]).getByRole('link', { name: 'Sample Health Primary Care' })).toBeInTheDocument()
    expect(items[0].querySelector('.cr-o-ps')).toHaveTextContent('Dee Delta, MD; Uma Both, MD')
    expect(r.textContent!.split('Uma Both')).toHaveLength(2)
  })

  it('an other office reads "{name} · {specialty}" when its name lacks the specialty', async () => {
    const gus = person(9, 'Gus Eta, MD', 'Dermatology')
    const hal = person(10, 'Hal Theta, MD', 'Neurology')
    const record: PlaceRecordData = {
      ...towerRecord,
      offices: [
        ...towerRecord.offices.slice(0, 3),
        placeOffice(106, 'Sample Health', [gus], 'Dermatology'),
        placeOffice(107, 'Sample Health', [hal], 'Neurology'),
      ],
    }
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={loaders({ place: () => Promise.resolve(record) })} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    fireEvent.click(within(r).getByRole('button', { name: /others in this building/ }))
    const names = [...r.querySelectorAll('.cr-others li b a')].map((a) => a.textContent)
    // "Primary care" is already in the name (any case): not said twice.
    expect(names).toEqual(['Sample Health Primary Care', 'Sample Health · Dermatology', 'Sample Health · Neurology'])
    expect(within(r).getByRole('link', { name: 'Sample Health · Dermatology' })).toHaveAttribute('href', '/offices/106')
    expect(otherOfficeName({ name: 'Hartlemere Clinic', specialty: '' })).toBe('Hartlemere Clinic')
    expect(otherOfficeName({ name: 'HARBOR CARDIOLOGY', specialty: 'Cardiology' })).toBe('HARBOR CARDIOLOGY')
  })

  it('an office in a building offers its own Suggest a change, never the building\'s, and reads nothing for it', async () => {
    const l = loaders()
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const foot = region('Cardiology').querySelector<HTMLElement>('.cr-d-foot')!
    expect(within(foot).queryByRole('button', { name: /Suggest a change for these/ })).toBeNull()
    const reads = l.loadPlace.mock.calls.length
    fireEvent.click(within(foot).getByRole('button', { name: 'Suggest a change for this office' }))
    expect(drawer.scopes).toHaveLength(1)
    expect(drawer.scopes[0]).toMatchObject({ level: 'office', total: 1, loadAll: null })
    expect(l.loadPlace).toHaveBeenCalledTimes(reads)
  })

  it('with a page that docks records, the foot opens that office\'s own Suggest a change', async () => {
    const open = vi.fn()
    show(
      <SuggestOfficeContext.Provider value={open}>
        <List offices={[c101, c102]} matched={towerMatched} recordLoaders={loaders()} />
      </SuggestOfficeContext.Provider>,
    )
    fireEvent.click(details('Cardiology'))
    await settle()
    const foot = region('Cardiology').querySelector<HTMLElement>('.cr-d-foot')!
    fireEvent.click(within(foot).getByRole('button', { name: 'Suggest a change for this office' }))
    // The office's record opens with the form; no bulk edit, no Offices checklist.
    expect(open).toHaveBeenCalledWith(101)
    expect(drawer.scopes).toHaveLength(0)
  })

  it('opening a second office in the same building, and the same office twice, issues no request', async () => {
    const l = loaders()
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    fireEvent.click(details('Cardiac Surgery'))
    await settle()
    expect(peopleNames(region('Cardiac Surgery'))).toEqual(['Cal Gamma', 'Sam Shared'])
    fireEvent.click(details('Cardiology'))
    fireEvent.click(details('Cardiology'))
    await settle()
    expect(region('Cardiology')).toBeVisible()
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(l.loadOffice).not.toHaveBeenCalled()
  })

  it('a lone office with people_count 5 or fewer issues no request', async () => {
    const l = loaders()
    const five = [ana, ben, sam, dee, eve]
    show(<List offices={[lone(201, five, 5)]} matched={new Set([201])} recordLoaders={l} />)
    fireEvent.click(details('Lone Clinic 201'))
    await settle()
    const r = region('Lone Clinic 201')
    expect(peopleNames(r)).toHaveLength(5)
    expect(r.querySelector('.cr-others')).toBeNull()
    expect(within(r).getByText(/9 Shalemoor Road/)).toHaveTextContent('9 Shalemoor RoadTwin Lakes')
    expect(l.loadOffice).not.toHaveBeenCalled()
    expect(l.loadPlace).not.toHaveBeenCalled()
  })

  it('a lone office with 7 people issues one office read and shows 7', async () => {
    const seven = [ana, ben, sam, dee, eve, fay, cal]
    const l = loaders({ office: (id) => Promise.resolve(officeData(id, seven, null)) })
    show(<List offices={[lone(202, seven.slice(0, 5), 7)]} matched={new Set([202])} recordLoaders={l} />)
    fireEvent.click(details('Lone Clinic 202'))
    // The count is known from the tree before the read lands.
    expect(within(region('Lone Clinic 202')).getByRole('heading', { name: 'People at this office 7' })).toBeInTheDocument()
    await settle()
    const r = region('Lone Clinic 202')
    expect(peopleNames(r)).toHaveLength(7)
    expect(r.querySelector('.cr-others')).toBeNull()
    expect(within(r).queryByText(/in this building/)).toBeNull()
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
    expect(l.loadOffice).toHaveBeenCalledWith(202)
    expect(l.loadPlace).not.toHaveBeenCalled()
  })

  it('Every office: the office read, then the place read only when place is set', async () => {
    const l = loaders({
      office: (id) => Promise.resolve(
        id === 301
          ? officeData(301, [ana, ben, sam], { id: 9, name: 'Harbor Tower', town: 'Northtown' })
          : officeData(id, [dee], null),
      ),
    })
    const r301 = row(301)
    const r302 = { ...row(302), label: 'Primary Care' }
    // Office 301 is the record's 101 in this page's terms: this page's rows
    // are 301 and 302, so every office of the building is folded.
    const record = { ...towerRecord, offices: [placeOffice(301, 'Sample Health Cardiology', [ana, ben, sam]), ...towerRecord.offices.slice(2)] }
    l.loadPlace.mockImplementation(() => Promise.resolve(record))
    show(<List offices={[r301, r302]} matched={new Set([301, 302])} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    // The office read first, alone; the place read only once it says where.
    expect(l.loadOffice).toHaveBeenCalledWith(301)
    expect(l.loadPlace).not.toHaveBeenCalled()
    await settle()
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).toHaveBeenCalledWith(9)
    const r = region('Cardiology')
    expect(peopleNames(r)).toEqual(['Ana Alpha', 'Ben Beta', 'Sam Shared'])
    expect(within(r).getByText(/Harbor Tower/)).toHaveTextContent('Harbor Tower1 Sample Way, Suite 4Northtown, WI 53100')
    expect(within(r).getByRole('button', { name: /3 others in this building/ })).toBeInTheDocument()

    fireEvent.click(details('Primary Care'))
    await settle()
    expect(l.loadOffice).toHaveBeenCalledTimes(2)
    expect(l.loadOffice).toHaveBeenLastCalledWith(302)
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(peopleNames(region('Primary Care'))).toEqual(['Dee Delta'])
  })

  it('the open block\'s directory read is sent through the real api with the clinic bearer', async () => {
    const fetchMock = stubFetch(officeData(301, [ana], null))
    show(<List offices={[row(301)]} matched={new Set([301])} recordLoaders={defaultRecordLoaders} />, { role: 'master' })
    fireEvent.click(details('Cardiology'))
    await waitFor(() => expect(peopleNames(region('Cardiology'))).toEqual(['Ana Alpha']))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/directory\/offices\/301$/)
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer clinic-token')
    expect(within(region('Cardiology')).queryByRole('alert')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('a failed read shows "Couldn\'t load the people here." and Try again, and does not retry by itself or on reopen', async () => {
    const l = loaders({ place: () => Promise.reject(new Error('offline')) })
    show(<List offices={[c101, c102]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const alert = within(region('Cardiology')).getByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load the people here.")
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    await settle()
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    // Close and reopen; open the sibling in the same building: still no read.
    fireEvent.click(details('Cardiology'))
    fireEvent.click(details('Cardiology'))
    fireEvent.click(details('Cardiac Surgery'))
    await settle()
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(within(region('Cardiac Surgery')).getByRole('alert')).toHaveTextContent("Couldn't load the people here.")
    // Only Try again reads, and a good answer fills both.
    l.loadPlace.mockImplementation(() => Promise.resolve(towerRecord))
    fireEvent.click(within(region('Cardiology')).getByRole('button', { name: 'Try again' }))
    expect(l.loadPlace).toHaveBeenCalledTimes(2)
    await settle()
    expect(peopleNames(region('Cardiology'))).toEqual(['Ana Alpha', 'Ben Beta', 'Sam Shared'])
    expect(peopleNames(region('Cardiac Surgery'))).toEqual(['Cal Gamma', 'Sam Shared'])
  })
  it('Every office: a failed building read keeps the people; Try again reads only the building', async () => {
    const l = loaders({
      office: (id) => Promise.resolve(officeData(id, [ana], { id: 9, name: 'Harbor Tower', town: 'Northtown' })),
      place: () => Promise.reject(new Error('offline')),
    })
    show(<List offices={[row(301)]} matched={new Set([301])} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    expect(peopleNames(r)).toEqual(['Ana Alpha'])
    expect(within(r).getByRole('alert')).toHaveTextContent("Couldn't load the rest of this building.")
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    l.loadPlace.mockImplementation(() => Promise.resolve(towerRecord))
    fireEvent.click(within(r).getByRole('button', { name: 'Try again' }))
    await settle()
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).toHaveBeenCalledTimes(2)
    expect(within(r).queryByRole('alert')).toBeNull()
    expect(within(r).getByText(/Harbor Tower/)).toHaveTextContent('Harbor Tower1 Sample Way, Suite 4Northtown, WI 53100')
  })
})

describe('OfficeDetails: what it says', () => {
  const dl = (r: HTMLElement) => {
    const list = r.querySelector('.cr-d-office dl.cr-kv')!
    const terms = [...list.querySelectorAll('dt')].map((d) => d.textContent)
    const values = [...list.querySelectorAll('dd')].map((d) => d.textContent)
    return Object.fromEntries(terms.map((t, i) => [t, values[i]]))
  }

  it('the Office list: Full name only when shortened, plans, Ages, Spanish, Last checked or "Not yet verified"', async () => {
    const joined = facts(101)
    const short = atTower({ ...n101, verified_at: '2026-09-28T15:27:00' }, 'Cardiology', joined)
    const same = atTower(n102, 'Sample Health Cardiac Surgery')
    show(<List offices={[short, same]} matched={towerMatched} recordLoaders={loaders()} plans={['Sample Plan', 'Other Plan', 'Third Plan']} />)
    fireEvent.click(details('Cardiology'))
    fireEvent.click(details('Sample Health Cardiac Surgery'))
    await settle()

    const r = region('Cardiology')
    expect(r.querySelector('h4.cr-d-h')).toHaveTextContent('Office')
    const a = dl(r)
    expect(Object.keys(a)).toEqual([
      'Full name', 'Address', 'Website', 'Sample Plan', 'Other Plan', 'Third Plan', 'Ages', 'Spanish', 'Last checked',
    ])
    expect(a['Full name']).toBe('Sample Health Cardiology')
    expect(a.Address).toBe('Harbor Tower1 Sample Way, Suite 4Northtown, WI 53100')
    expect(r.querySelectorAll('.cr-kv dd br')).toHaveLength(2)
    const site = within(r).getByRole('link', { name: 'sample-health.example (opens in a new tab)' })
    expect(site).toHaveAttribute('href', 'https://www.sample-health.example/heart')
    expect(site).toHaveAttribute('target', '_blank')
    expect(site).toHaveAttribute('rel', 'noopener')
    expect(site).toHaveClass('cr-d-link')
    expect(within(r).getByText('Takes it')).toHaveClass('cr-np', 'cr-ok')
    expect(within(r).getByText('Doesn’t take it')).toHaveClass('cr-np', 'cr-no')
    expect(within(r).getByText('Not sure')).toHaveClass('cr-np', 'cr-unk')
    expect(a.Ages).toBe('Ages 0 through 17')
    expect(within(r).getByText('Not spoken')).toHaveClass('cr-np', 'cr-no')
    // Server times without an offset are UTC (serverDate); day first, in the
    // standard's words. No verifier named: no seal.
    expect(a['Last checked']).toBe(`Checked ${historyDate('2026-09-28T15:27:00')}`)

    // Not shortened, not joined, never checked.
    const b = dl(region('Sample Health Cardiac Surgery'))
    expect(b['Full name']).toBeUndefined()
    expect(b.Ages).toBeUndefined()
    expect(b.Spanish).toBeUndefined()
    expect(b['Sample Plan']).toBeUndefined()
    expect(b['Last checked']).toBe('Not yet verified')
  })

  it('the Office list: the matched alias, why listed and, for a closed office, its answer', async () => {
    const n = node(110, 'Sample Health Heart Clinic', {
      matched_alias: 'Old Heart Clinic', is_closed: true, new_patients: 'declined',
      match: { tier: 1, reason: 'listed', label: 'Heart', people: [], people_count: 0 },
    })
    const o = base({ id: 110, source: 'direct', label: 'Heart Clinic', fullName: n.name, node: n })
    show(<List offices={[o]} matched={new Set([110])} recordLoaders={loaders()} />)
    fireEvent.click(details('Heart Clinic'))
    await settle()
    const a = dl(region('Heart Clinic'))
    expect(a.Formerly).toBe('Old Heart Clinic')
    expect(a['Why listed']).toBe('Listed as Heart')
    expect(a['New patients']).toBe('Not taking')
  })

  it('picked columns appear in the Office list (Every office)', async () => {
    const extra = extraColumnsOf(
      ['provider_name', 'specialty', 'location', 'phone', 'booking_delay', 'subspecialty', 'insurance:Sample Plan', 'verified_at'],
      ['Sample Plan'],
    )
    expect(extra.map((c) => c.key)).toEqual(['specialty', 'subspecialty', 'booking_delay'])
    const l = loaders({ office: (id) => Promise.resolve(officeData(id, [ana], null)) })
    show(<List offices={[row(301)]} matched={new Set([301])} recordLoaders={l} extra={extra} plans={['Sample Plan']} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const a = dl(region('Cardiology'))
    expect(a.Specialty).toBe('Cardiology')
    expect(a.Subspecialty).toBe('Heart failure')
    expect(a['Booking delay']).toBe('About 3 weeks')
    // A plan has its own line once, never again as a column.
    expect(Object.keys(a).filter((k) => k === 'Sample Plan')).toHaveLength(1)
    expect(Object.keys(a).slice(-3)).toEqual(['Specialty', 'Subspecialty', 'Booking delay'])
  })

  it('the foot: Full details links to /offices/{id}; Suggest a change for this office; Report a problem opens the drawer about this office', async () => {
    const ask = { open: vi.fn() }
    show(
      <List offices={[c101, lone(201, [ana], 1)]} matched={towerMatched} recordLoaders={loaders()} />,
      { ask },
    )
    fireEvent.click(details('Cardiology'))
    fireEvent.click(details('Lone Clinic 201'))
    await settle()
    const foot = region('Cardiology').querySelector<HTMLElement>('.cr-d-foot')!
    // The name says which office; the eye still reads "Full details".
    const full = within(foot).getByRole('link', { name: 'Full details for Cardiology (Northtown)' })
    expect(full).toHaveAttribute('href', '/offices/101')
    expect(full).toHaveClass('btn', 'btn-secondary')
    expect((full.textContent ?? '').replace(full.querySelector('.sr-only')?.textContent ?? '', '').trim()).toBe('Full details')
    expect(within(foot).getByRole('button', { name: 'Suggest a change for this office' })).toBeInTheDocument()
    expect(within(foot).queryByRole('button', { name: /Suggest a change for these/ })).toBeNull()
    fireEvent.click(within(foot).getByRole('button', { name: 'Report a problem' }))
    expect(ask.open).toHaveBeenCalledWith({
      category: 'data_problem', about: { kind: 'office', id: '101', label: 'Cardiology (Northtown)' },
    })

    // An office with no place: no place-wide Suggest a change -- but its
    // own "Suggest a change for this office", opening the
    // drawer on just this office with no read.
    const loneFoot = region('Lone Clinic 201').querySelector<HTMLElement>('.cr-d-foot')!
    expect(within(loneFoot).getByRole('link', { name: 'Full details for Lone Clinic 201 (Twin Lakes)' })).toHaveAttribute('href', '/offices/201')
    expect(within(loneFoot).queryByRole('button', { name: 'Suggest a change for these' })).toBeNull()
    const single = within(loneFoot).getByRole('button', { name: 'Suggest a change for this office' })
    expect(single).toHaveClass('btn', 'btn-secondary')
    fireEvent.click(single)
    expect(drawer.scopes).toHaveLength(1)
    expect(drawer.scopes[0]).toMatchObject({ level: 'office', name: 'Lone Clinic 201', total: 1 })
    expect(drawer.scopes[0].matched).toHaveLength(1)
    expect(drawer.scopes[0].loadAll).toBeNull()
    fireEvent.click(within(loneFoot).getByRole('button', { name: 'Report a problem' }))
    expect(ask.open).toHaveBeenLastCalledWith({
      category: 'data_problem', about: { kind: 'office', id: '201', label: 'Lone Clinic 201 (Twin Lakes)' },
    })
  })

  it('the block is three parts, and a person line opens that person\'s sheet', async () => {
    show(<List offices={[c101]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    expect([...r.children].map((c) => c.className)).toEqual(['cr-d-office', 'cr-d-people', 'cr-d-foot'])
    const line = r.querySelector<HTMLElement>('ul.cr-ptab > li')!
    expect(line.querySelector('.avatar')).toHaveTextContent('AA')
    expect(line.querySelector('.cr-p-nm .cr-c')).toHaveTextContent('MD')
    expect(line.querySelector('.cr-p-sp')).toHaveTextContent('Cardiology')
    const name = within(line).getByRole('button', { name: 'Ana Alpha, MD' })
    expect(name).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(line.querySelector('.cr-p-sp')!)
    expect(name).toHaveAttribute('aria-expanded', 'true')
    // Still open: a click inside the block never closes the office.
    expect(r).toBeVisible()
  })
})

// Behaviors the open block owes for the people at an office.
describe('OfficeDetails: kept from the retired cards', () => {
  const dl = (r: HTMLElement) => {
    const list = r.querySelector('.cr-d-office dl.cr-kv')!
    const terms = [...list.querySelectorAll('dt')].map((d) => d.textContent)
    const values = [...list.querySelectorAll('dd')].map((d) => d.textContent)
    return Object.fromEntries(terms.map((t, i) => [t, values[i]]))
  }

  it('an office with its own address shows that street, not the building\'s', async () => {
    const own = atTower({ ...n101, own_address: true, address_line: '9 New St' }, 'Cardiology')
    show(<List offices={[own]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const a = dl(region('Cardiology'))
    expect(a.Address).toContain('9 New St')
    expect(a.Address).not.toContain('1 Sample Way')
  })

  it('links the practice website by domain in a new tab, http(s) only', async () => {
    const bad = atTower({ ...n101, website: 'ftp://example.com' }, 'Cardiology')
    show(<List offices={[bad]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const r = region('Cardiology')
    expect(dl(r).Website).toBeUndefined()
    expect(within(r).queryByRole('link', { name: /example\.com/ })).toBeNull()
  })

  it('offers no Report a problem outside the shell, and Full details stays', async () => {
    show(<List offices={[c101]} matched={towerMatched} recordLoaders={loaders()} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const foot = region('Cardiology').querySelector<HTMLElement>('.cr-d-foot')!
    expect(within(foot).queryByRole('button', { name: 'Report a problem' })).toBeNull()
    expect(within(foot).getByRole('link', { name: /^Full details/ })).toBeInTheDocument()
  })
})

describe('OfficeDetails: Specialties line', () => {
  const dl = (r: HTMLElement) => {
    const list = r.querySelector('.cr-d-office dl.cr-kv')!
    const terms = [...list.querySelectorAll('dt')].map((d) => d.textContent)
    const values = [...list.querySelectorAll('dd')].map((d) => d.textContent)
    return Object.fromEntries(terms.map((t, i) => [t, values[i]]))
  }
  const two = [
    { name: 'Hematology', main: true },
    { name: 'Oncology', main: false },
  ]

  it('release1, two specialties: "Specialties Hematology Main · Oncology" right after Full name', async () => {
    const n = node(111, 'Sample Health Cancer Center', { specialty: 'Hematology', specialties: two })
    const o = base({ id: 111, source: 'direct', label: 'Cancer Center', fullName: n.name, node: n })
    show(<List offices={[o]} matched={new Set([111])} recordLoaders={loaders()} />, { release1: true })
    fireEvent.click(details('Cancer Center'))
    await settle()
    const r = region('Cancer Center')
    const terms = [...r.querySelectorAll('.cr-d-office dl.cr-kv dt')].map((d) => d.textContent)
    expect(terms.slice(0, 2)).toEqual(['Full name', 'Specialties'])
    expect(dl(r).Specialties).toBe('HematologyMain · Oncology')
    expect(r.querySelector('.cr-kv dd .mainw')).toHaveTextContent('Main')
  })

  it('release1, one specialty: "Specialties Oncology", no Main mark', async () => {
    const n = node(112, 'Sample Health Oncology', {
      specialty: 'Oncology', specialties: [{ name: 'Oncology', main: true }],
    })
    const o = base({ id: 112, source: 'direct', label: 'Oncology', fullName: n.name, node: n })
    show(<List offices={[o]} matched={new Set([112])} recordLoaders={loaders()} />, { release1: true })
    fireEvent.click(details('Oncology'))
    await settle()
    const r = region('Oncology')
    expect(dl(r).Specialties).toBe('Oncology')
    expect(r.querySelector('.cr-kv dd .mainw')).toBeNull()
  })

  it('held: no Specialties line, even when the row carries a list', async () => {
    const n = node(113, 'Sample Health Cancer Center', { specialty: 'Hematology', specialties: two })
    const o = base({ id: 113, source: 'direct', label: 'Cancer Center', fullName: n.name, node: n })
    show(<List offices={[o]} matched={new Set([113])} recordLoaders={loaders()} />)
    fireEvent.click(details('Cancer Center'))
    await settle()
    expect(dl(region('Cancer Center')).Specialties).toBeUndefined()
  })

  it('Every office, release1: the picked specialty column is not repeated beside Specialties', async () => {
    const extra = extraColumnsOf(['specialty', 'subspecialty'], [])
    expect(extra.map((c) => c.key)).toContain('specialty')
    const o = row(301, { specialty: 'Hematology', specialties: two, subspecialty: 'Heart failure' })
    show(<List offices={[o]} matched={new Set([301])} recordLoaders={loaders()} extra={extra} />, { release1: true })
    fireEvent.click(details('Cardiology'))
    await settle()
    const a = dl(region('Cardiology'))
    expect(a.Specialties).toBe('HematologyMain · Oncology')
    expect(a.Specialty).toBeUndefined()
    expect(a.Subspecialty).toBe('Heart failure')
  })

  it('Every office, held: the picked specialty column reads as today', async () => {
    const extra = extraColumnsOf(['specialty', 'subspecialty'], [])
    show(<List offices={[row(301)]} matched={new Set([301])} recordLoaders={loaders()} extra={extra} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const a = dl(region('Cardiology'))
    expect(a.Specialty).toBe('Cardiology')
    expect(a.Specialties).toBeUndefined()
  })
})

describe('OfficeDetails: people lines specialties + NPI', () => {
  const marsh: PersonRef = {
    id: 6, display: 'Elena Marshvale, MD', credentials: 'MD', specialty: 'Hematology',
    specialties: [
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ],
    npi: '9000000004', carries_match: false,
  }
  const whitaker: PersonRef = {
    id: 7, display: 'Samuel Whitmarrow, MD', credentials: 'MD', specialty: 'Oncology',
    specialties: [{ name: 'Oncology', main: true }], npi: '', carries_match: false,
  }
  const npiTower: PlaceRecordData = {
    ...towerRecord,
    offices: [placeOffice(101, 'Sample Health Cardiology', [marsh, whitaker])],
  }
  const showNpi = async (release1: boolean) => {
    const n = node(101, 'Sample Health Cardiology', { people: [marsh, whitaker], people_count: 2 })
    const o = base({ id: 101, source: 'place', label: 'Cardiology', fullName: n.name, node: n, place: tower, peopleCount: 2 })
    const l = loaders({ place: () => Promise.resolve(npiTower) })
    show(<List offices={[o]} matched={towerMatched} recordLoaders={l} />, { release1 })
    fireEvent.click(details('Cardiology'))
    await settle()
    return region('Cardiology')
  }

  it('two names read "Hematology · Oncology"; the NPI sits at the line\u2019s end with a copy button', async () => {
    const r = await showNpi(true)
    const line = r.querySelector<HTMLElement>('ul.cr-ptab > li')!
    expect(line.querySelector('.cr-p-sp .full')).toHaveTextContent('Hematology · Oncology')
    expect(r.querySelector('ul.cr-ptab')).toHaveClass('cr-npi')
    expect(line.className).toContain('cr-has-npi')
    const npi = line.querySelector('.cr-p-npi')!
    expect(npi).toHaveTextContent('NPI 9000000004')
    expect(within(line).getByRole('button', { name: 'Copy NPI 9000000004' })).toBeInTheDocument()
  })

  it('the copy button copies without opening the sheet', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    try {
      const r = await showNpi(true)
      const line = r.querySelector<HTMLElement>('ul.cr-ptab > li')!
      const name = within(line).getByRole('button', { name: 'Elena Marshvale, MD' })
      fireEvent.click(within(line).getByRole('button', { name: 'Copy NPI 9000000004' }))
      expect(writeText).toHaveBeenCalledWith('9000000004')
      await settle()
      expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'NPI copied' })
      expect(name).toHaveAttribute('aria-expanded', 'false')
    } finally {
      // jsdom has no clipboard: leave nothing behind for the other files.
      delete (navigator as unknown as Record<string, unknown>).clipboard
    }
  })

  it('a person with no NPI shows nothing extra; a held person reads today\u2019s text', async () => {
    const r = await showNpi(true)
    const lines = [...r.querySelectorAll<HTMLElement>('ul.cr-ptab > li')]
    expect(lines).toHaveLength(2)
    // Whitmarrow carries an empty NPI: no NPI span, no copy button.
    expect(lines[1].querySelector('.cr-p-npi')).toBeNull()
    expect(within(lines[1]).queryByRole('button', { name: /Copy NPI/ })).toBeNull()
    expect(lines[1].className).toContain('cr-no-npi')
    cleanup()
    // Held: no keys at all — today's specialty text, today's list.
    const l = loaders()
    show(<List offices={[c101]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    const held = region('Cardiology')
    expect(held.querySelector('ul.cr-ptab')).not.toHaveClass('cr-npi')
    expect(held.querySelector('ul.cr-ptab > li .cr-p-sp')).toHaveTextContent('Cardiology')
    expect(held.querySelector('.cr-p-npi')).toBeNull()
  })

  it('a person line reads the person on tap: NPI number, labels and "Also at" the other place only', async () => {
    const l = loaders()
    l.loadPerson.mockImplementation((id: number) => Promise.resolve({
      id, full_name: 'Ana Alpha', first_name: 'Ana', last_name: 'Alpha', credentials: 'MD', display: 'Ana Alpha, MD',
      specialty: 'Cardiology', bio_url: '', npi: '9902945058',
      npi_citation: { host: 'npiregistry.cms.hhs.gov', retrieved_at: '2026-09-16T00:00:00Z', registry: true },
      verified_at: null, licenses: [], affiliations: [],
      works_at: [
        { office_id: 101, office_name: 'Cardiology', is_closed: false, place: { id: 9, name: 'Harbor Tower', town: 'Northtown' }, group: { id: 3, name: 'Sample Health' } },
        { office_id: 120, office_name: 'Cardiology East', is_closed: false, place: { id: 31, name: '', town: 'East Sample' }, group: { id: 3, name: 'Sample Health' } },
      ],
      tags: [{ tag: { id: 3, type: 'procedure', name: 'Diagnostic Catheterization', abbreviation: '', display: 'Diagnostic Catheterization' }, source_url: '' }],
    } satisfies PersonRecordData))
    show(<List offices={[c101]} matched={towerMatched} recordLoaders={l} />)
    fireEvent.click(details('Cardiology'))
    await settle()
    expect(l.loadPerson).not.toHaveBeenCalled()
    fireEvent.click(within(region('Cardiology')).getByRole('button', { name: 'Ana Alpha, MD' }))
    await settle()
    expect(l.loadPerson).toHaveBeenCalledWith(1)
    const r = region('Cardiology')
    expect(within(r).getByText('NPI 9902945058')).toBeInTheDocument()
    expect(within(r).queryByText(/Matched to the national NPI registry/)).toBeNull()
    expect(within(r).getByText('Diagnostic Catheterization')).toBeInTheDocument()
    expect(within(r).getByRole('link', { name: 'Also at East Sample' })).toHaveAttribute('href', '/directory/place/31')
    expect(within(r).queryByRole('link', { name: 'Also at Harbor Tower' })).toBeNull()
  })
})
