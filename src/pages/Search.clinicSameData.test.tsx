import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { DirectoryEntry } from '../lib/directory'
import type { Office, OfficeFilters } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import { clearSearchReadCache } from '../lib/searchReadCache'
import { AskOrReportContext } from '../lib/tickets'
import {
  COMPACT_SAMPLE_PLAN, compactDirectorySearch, compactGetDirectoryOffice, compactListOffices, setCompactFixtureState,
} from '../dev/compactResultsFixture'
import { clinicLoneOfficeExtraPeople, clinicLoneOfficeId, clinicLoneOfficeWithPeople } from './directory/clinicFixture'

/**
 * A new look over the SAME data, for a clinic with no groups: the proof that
 * the compact lists show every value the office card shows, read the same
 * way, with no extra request on load. The REAL Search and the REAL compact lists run
 * here; only the network is stood in for, by the dev fixtures `clinic` (23
 * group-less offices plus one with 7 people) and `clinic-paged` (30 offices,
 * 25 a page). Fictional names, sites and numbers throughout.
 *
 * The pins below are the result sentence and the request set that the block
 * of Search.tsx that builds `found` renders for this data, with no added api
 * call.
 *
 * The count text (23 offices on their own) is pinned by
 * Search.clinicCount.test.tsx; the replaced byte-identical markup snapshot is
 * explained in directory/ClinicUnchanged.test.tsx.
 */

const { api, prefs, askOpen, toastFn } = vi.hoisted(() => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 24 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ name: 'Bramblecote Health Plan' }])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'town:4400000001', kind: 'town', label: 'Sampleton', state: 'WI', count: 1 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices: vi.fn(),
    directorySearch: vi.fn(),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    getDirectoryPlace: vi.fn((_id: number) => Promise.reject(new Error('a group-less clinic has no place to read'))),
    getDirectoryOffice: vi.fn(),
    getDirectoryGroup: vi.fn(() => Promise.reject(new Error('the results never read a group'))),
    getDirectoryPerson: vi.fn(() => Promise.reject(new Error('not in this test'))),
  },
  prefs: { view: 'organization' as 'organization' | 'office', layout: 'cards' as 'cards' | 'list' },
  askOpen: vi.fn(),
  toastFn: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  api,
  directoryApiLoaders: {
    loadGroup: vi.fn(() => Promise.reject(new Error('the results never read a group'))),
    loadPlace: (id: number) => api.getDirectoryPlace(id),
    loadPerson: vi.fn(() => Promise.reject(new Error('not in this test'))),
  },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: toastFn }) }))
vi.mock('../auth/AuthProvider', () => ({
  // A stored choice is what opens Every office (an account that never chose opens on By group).
  useAuth: () => ({
    profile: { id: 'acct-1', role: 'owner', ui_prefs: prefs.view === 'office' ? { search_group_by: 'none' } : {} },
  }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }) }
})
vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchViewPref: () => ({ view: prefs.view, setView: vi.fn() }),
  useSearchLayoutPref: () => ({ layout: prefs.layout, setLayout: vi.fn() }),
}))
vi.mock('./OfficeDetailPanel', () => ({
  default: ({ officeId }: { officeId: number }) => <div>OFFICE_PANEL {officeId}</div>,
}))
vi.mock('./directory/DirectoryRecordPanel', () => ({
  default: ({ kind, id }: { kind: string; id: number }) => <div>RECORD_PANEL {kind} {id}</div>,
}))
vi.mock('./directory/LayerResults', () => ({ default: () => null }))
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({ default: () => null, SaveSearchButton: () => null }))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

type Layout = 'cards' | 'list'
const LAYOUTS: Layout[] = ['cards', 'list']

/** The fixture's tree, paged the way the server pages groups (25 a page). */
function servePaged(entries: (f: OfficeFilters) => DirectoryEntry[]) {
  api.directorySearch.mockImplementation((f: OfficeFilters) => {
    const all = entries(f)
    const offset = f.offset ?? 0
    const limit = f.limit ?? 25
    return Promise.resolve({ rows: all.slice(offset, offset + limit), total: all.length, siteTotal: all.length })
  })
}

beforeEach(() => {
  // A first load: the page's in-memory read cache starts empty.
  clearSearchReadCache()
  setCompactFixtureState('clinic')
  servePaged((f) => compactDirectorySearch(f.specialty as string | undefined))
  api.listOffices.mockImplementation((f: OfficeFilters) => compactListOffices(f))
  api.getDirectoryOffice.mockImplementation((id: number) => compactGetDirectoryOffice(id))
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
  setCompactFixtureState(null)
  prefs.view = 'organization'
  prefs.layout = 'cards'
})

function renderSearch(url = '/?specialty=Cardiology') {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <AskOrReportContext.Provider value={{ open: askOpen }}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/" element={<Search />} />
          </Routes>
        </MemoryRouter>
      </AskOrReportContext.Provider>
    </PaletteContext.Provider>,
  )
}

const faces = () => [...document.querySelectorAll<HTMLElement>('[data-tour="office-card"]')]
const face = (id: number) => document.querySelector<HTMLElement>(`[data-office-card="${id}"]`)!
const detailsButton = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>('[aria-controls^="cr-o"][aria-controls$="-d"]')!
const settle = () => new Promise((r) => setTimeout(r, 200))

/** Wait for the list, the facts join (ages chips) and any in-flight read. */
async function loaded(count: number) {
  await waitFor(() => expect(faces().length).toBe(count))
  await settle()
}

/** Every api call the page made, by name (a method never called is left out). */
const calls = () =>
  Object.fromEntries(
    Object.entries(api)
      .map(([name, fn]) => [name, (fn as ReturnType<typeof vi.fn>).mock.calls.length] as const)
      .filter(([, n]) => n > 0),
  )

describe('D-B (2d): the paged clinic keeps today\'s sentence', () => {
  it('30 group-less offices, 25 a page, read "30 offices · showing 1–25 of 30 groups and offices on their own"', async () => {
    setCompactFixtureState('clinic-paged')
    renderSearch()
    await loaded(25)
    // The words Search.tsx builds for a paged mix: one form for the line and
    // the fax header line, the offices first ("9 offices in 4 groups").
    expect(
      await screen.findByText(
        (_, el) => el?.tagName === 'P' && el.textContent === '30 offices · showing 1–25 of 30 groups and offices on their own',
      ),
    ).toBeInTheDocument()
  })

  it('its "On their own" band counts this page: "25 offices on this page, 25 taking new patients"', async () => {
    setCompactFixtureState('clinic-paged')
    renderSearch()
    await loaded(25)
    const bands = [...document.querySelectorAll('.cr-gband')]
    expect(bands).toHaveLength(1)
    expect(bands[0].querySelector('.cr-g-right > span')).toHaveTextContent(/^25 offices on this page, 25 taking new patients$/)
    expect(bands[0].closest('[data-group]')).toBeNull()
    expect(document.querySelectorAll('[data-group]')).toHaveLength(0)
  })
})

/**
 * Nothing lost: every value the older office card showed (the retired
 * `OfficeCard`, a result with no group) is on the new row/card or in its
 * open block. The data is one clinic office made rich
 * enough to show them all: a fax, a website, Spanish spoken, ages 18 and over
 * and an answer for the plan the search names.
 *
 *   old card value                   CARDS face            LIST face             OPEN block (both layouts)
 *   -------------------------------  --------------------  --------------------  --------------------------------------
 *   name (link to the record)        h3 link               h3 link               (Full name only when it differs)
 *   address "1 Sample Street, Town"  town · street (By     town only             Address: street, then town
 *                                    group)
 *   "Taking new patients"            "Taking"              "Taking"              -
 *   ages "Ages 18 and over"          chip "18+" (full      chip "18+" (full      Ages: "Ages 18 and over"
 *                                    sentence in title)    sentence in title)
 *   "Spanish spoken"                 chip "Spanish"        -                     Spanish: "Spoken"
 *   plan "Takes <plan>"              -                     -                     <plan>: "Takes it"
 *   phone, fax (copy buttons)        both                  both                  -
 *   "Practice website <domain>"      -                     -                     Website: <domain> (new tab)
 *   "Full details"                   -                     -                     Full details link
 *   "Report a problem"               -                     -                     Report a problem button
 *
 * Wording moves with the new look ("Taking", "Takes it"); the answers do not.
 * Every office has no street to show (the older Every office card showed the
 * town only), so its Address is the town on the face.
 */
const RICH_FAX = '262-555-0150'
const SITE = 'https://www.sample-clinic.example'

const rich = (o: Office): Office =>
  o.id !== 1
    ? o
    : ({
        ...o,
        fax: RICH_FAX,
        website: SITE,
        spanish: 'accepted',
        insurance: { ...o.insurance, [COMPACT_SAMPLE_PLAN]: 'accepted' },
        age_ranges: [{
          min_age_months: 216, under_age_months: null, program: null, tag_id: null, tag_type: null, origin: '', text: '18 and over',
        }],
        ages_text: 'Ages 18 and over',
      } as Office)

function serveRich() {
  api.listInsurancePlans.mockImplementation(() => Promise.resolve([{ id: 3, name: COMPACT_SAMPLE_PLAN }]) as never)
  api.listOffices.mockImplementation(async (f: OfficeFilters) => {
    const page = await compactListOffices({ ...f, insurances: undefined })
    return { ...page, rows: page.rows.map(rich) }
  })
  servePaged((f) =>
    compactDirectorySearch(f.specialty as string | undefined).map((e) =>
      e.office?.id === 1 ? { ...e, office: { ...e.office, fax: RICH_FAX } } : e))
}

const pairs = (el: HTMLElement) =>
  Object.fromEntries([...el.querySelectorAll('.cr-kv dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]))

function expectFace(el: HTMLElement, layout: Layout, byGroup: boolean) {
  const name = within(el).getByRole('link', { name: /^Sample Clinic 1/ })
  expect(name).toHaveAttribute('href', '/offices/1')
  expect(el.querySelector('h3')).toContainElement(name)
  expect(el).toHaveTextContent('New patients: Taking')
  // A By group card prints the office's own street after the town when it has
  // no building record; Every office has no street.
  const where = layout === 'cards' && byGroup ? /^Sampleton · 1 Sample Street$/ : /^Sampleton$/
  expect(el.querySelector(layout === 'cards' ? '.cr-k-where' : '.cr-c-town')).toHaveTextContent(where)
  const phone = el.querySelector<HTMLAnchorElement>('a[href^="tel:"]')!
  expect(phone).toHaveTextContent(/^262-555-01$/)
  expect(within(el).getByRole('button', { name: 'Copy phone 262-555-01' })).toBeInTheDocument()
  const fax = [...el.querySelectorAll('.cr-num-cell')].find((c) => c.textContent?.includes('Fax'))!
  expect(fax).toHaveTextContent(RICH_FAX)
  expect(within(el).getByRole('button', { name: `Copy fax ${RICH_FAX}` })).toBeInTheDocument()
  const ages = [...el.querySelectorAll('.cr-age')].find((c) => c.textContent?.includes('18+'))!
  expect(ages).toHaveAttribute('title', 'Adults 18 and over')
  // A card says Spanish as a mark and its word (no pill);
  // a List row says it in its Spanish column (1536 and up).
  const spanishWord = [...el.querySelectorAll('.cr-k-facts .cr-es')].some((c) => c.textContent === 'Spanish')
  expect(spanishWord).toBe(layout === 'cards')
  // The Ages chip (one line, full words on hover and to screen readers),
  // held view: a short chip is drawn whole with no clamp, and still carries its
  // full sentence as the title and as screen-reader text; the Cards chips column
  // keeps its cap so the name is not squeezed by it.
  const shown = ages.querySelector('[aria-hidden="true"]')
  expect(shown?.className ?? '').not.toContain('line-clamp')
  expect(ages.querySelector('.sr-only')).toHaveTextContent(/18/)
  if (layout === 'cards') {
    // The index card, one column.
    expect([...el.querySelector('.cr-ctop')!.children].map((c) => c.className.split(' ')[0])).toEqual(['cr-k-name', 'cr-k-spt', 'cr-k-lines', 'cr-k-facts', 'cr-k-foot'])
  }
}

async function expectOpenBlock(el: HTMLElement, byGroup: boolean) {
  const block = el.querySelector<HTMLElement>('.cr-odet')!
  expect(block).not.toHaveAttribute('hidden')
  expect(block).toHaveAttribute('role', 'region')
  const kv = pairs(block)
  if (byGroup) expect(kv.Address).toBe('1 Sample StreetSampleton')
  else expect(kv.Address).toBeUndefined()
  expect(kv.Website).toBe('sample-clinic.example (opens in a new tab)')
  expect(within(block).getByRole('link', { name: /sample-clinic\.example/ })).toHaveAttribute('href', SITE)
  expect(kv[COMPACT_SAMPLE_PLAN]).toBe('Takes it')
  expect(kv.Ages).toBe('Ages 18 and over')
  expect(kv.Spanish).toBe('Spoken')
  // Visible "Full details" unchanged; its accessible name says which office, on purpose.
  expect(within(block).getByRole('link', { name: 'Full details for Sample Clinic 1 (Sampleton)' })).toHaveAttribute('href', '/offices/1')
  fireEvent.click(within(block).getByRole('button', { name: 'Report a problem' }))
  expect(askOpen).toHaveBeenLastCalledWith({
    category: 'data_problem',
    about: { kind: 'office', id: '1', label: 'Sample Clinic 1 (Sampleton)' },
  })
  // The opened office's foot, held view: "Suggest a change for this
  // office" is always the one office, and opens that office's own record in the drawer
  // with the form open (the held clinic gets the same foot; nothing else about it moves).
  const suggest = within(block).getByRole('button', { name: 'Suggest a change for this office' })
  expect(within(block).queryByRole('button', { name: /Suggest a change for these/ })).toBeNull()
  fireEvent.click(suggest)
  expect(await screen.findByText('OFFICE_PANEL 1')).toBeInTheDocument()
}

describe('D-B (2d): nothing today\'s office card shows is lost', () => {
  for (const view of ['organization', 'office'] as const) {
    for (const layout of LAYOUTS) {
      it(`${view === 'organization' ? 'By group' : 'Every office'}, ${layout}: every value is on the face or in the open block`, async () => {
        serveRich()
        prefs.view = view
        prefs.layout = layout
        renderSearch('/?specialty=Cardiology&insurances=3')
        await loaded(24)
        const el = face(1)
        // the age chip draws after the rows; on a busy machine that is a moment later
        await waitFor(() => expect([...el.querySelectorAll('.cr-age')].some((c) => c.textContent?.includes('18+'))).toBe(true))
        expectFace(el, layout, view === 'organization')
        // Closed: the block's values are not yet read or shown.
        // Only the empty, hidden shell.
        expect(el.querySelector('.cr-odet')).toHaveAttribute('hidden')
        expect(el.querySelector('.cr-odet')?.childNodes).toHaveLength(0)
        fireEvent.click(detailsButton(el))
        await waitFor(() => expect(el).toHaveAttribute('data-open'))
        await expectOpenBlock(el, view === 'organization')
      })
    }
  }
})

describe('D-B (2d): a group-less office with 7 people shows all 7 after one office read', () => {
  for (const view of ['organization', 'office'] as const) {
    for (const layout of LAYOUTS) {
      it(`${view === 'organization' ? 'By group' : 'Every office'}, ${layout}`, async () => {
        prefs.view = view
        prefs.layout = layout
        renderSearch()
        await loaded(24)
        const el = face(clinicLoneOfficeId)
        // The node carries 5 of its 7 people; nothing is read before the click.
        expect(api.getDirectoryOffice).not.toHaveBeenCalled()
        // By group's card says it on the face; Every office has no count before
        // a read, and a List row no People column.
        if (view === 'organization' && layout === 'cards') expect(el).toHaveTextContent('7 people work here')
        if (layout === 'list') expect(el.querySelector('.cr-c-ppl')).toBeNull()
        fireEvent.click(detailsButton(el))
        await waitFor(() => expect(el.querySelectorAll('.cr-ptab > *')).toHaveLength(7))
        await settle()
        expect(api.getDirectoryOffice).toHaveBeenCalledTimes(1)
        expect(api.getDirectoryOffice.mock.calls[0][0]).toBe(clinicLoneOfficeId)
        // No place read: a group-less office has no building.
        expect(api.getDirectoryPlace).not.toHaveBeenCalled()
        expect(api.getDirectoryGroup).not.toHaveBeenCalled()
        const block = el.querySelector<HTMLElement>('.cr-odet')!
        expect(block.querySelector('.cr-d-people .cr-d-h')).toHaveTextContent(/^People at this office\s*7$/)
        const text = block.querySelector('.cr-ptab')!.textContent ?? ''
        for (const p of [...clinicLoneOfficeWithPeople.people, ...clinicLoneOfficeExtraPeople]) {
          expect(text).toContain(p.display.split(',')[0])
        }
        // Shut and open again: the page keeps the record, no second read.
        fireEvent.click(detailsButton(el))
        fireEvent.click(detailsButton(el))
        await settle()
        expect(api.getDirectoryOffice).toHaveBeenCalledTimes(1)
      })
    }
  }
})

describe('D-B (2d): no request on page load beyond today\'s', () => {
  // A clinic's Search load makes: the five option lists and
  // the results -- By group: the tree
  // (`directorySearch`) plus ONE facts join (`listOffices`); Every office:
  // `listOffices` plus the layer block (`directoryLayerMatches`). No record
  // (group, place, office, person) is read until someone opens something.
  const OPTIONS = { listSpecialties: 1, listInsurancePlans: 1, listPlaces: 1, listSubspecialties: 1, listSavedFilters: 1 }
  for (const layout of LAYOUTS) {
    it(`By group, ${layout}: the tree and the facts join, nothing else`, async () => {
      prefs.view = 'organization'
      prefs.layout = layout
      renderSearch()
      await loaded(24)
      expect(calls()).toEqual({ ...OPTIONS, directorySearch: 1, listOffices: 1 })
      expect(api.listOffices.mock.calls[0][0]).toMatchObject({ specialty: 'Cardiology' })
    })
    it(`Every office, ${layout}: the offices and the layer block, nothing else`, async () => {
      prefs.view = 'office'
      prefs.layout = layout
      renderSearch()
      await loaded(24)
      expect(calls()).toEqual({ ...OPTIONS, listOffices: 1, directoryLayerMatches: 1 })
    })
  }
})
