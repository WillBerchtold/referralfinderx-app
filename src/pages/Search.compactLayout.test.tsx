import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { OfficeFilters } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { resetPrefQueueForTests } from '../lib/uiPrefs'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import {
  compactDirectorySearch, compactGetDirectoryOffice, compactListOffices, compactLoadPlace, setCompactFixtureState,
} from '../dev/compactResultsFixture'

/**
 * The Cards / List switch on the Search page. The REAL
 * compact lists and the REAL layout preference run here; only the network is
 * stood in for, by the dev fixture `cr-sample` (fictional names, sites and
 * numbers throughout).
 */

const { api, profileRef, refreshProfile, toastFn } = vi.hoisted(() => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 12 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices: vi.fn(),
    directorySearch: vi.fn(),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    getDirectoryPlace: vi.fn(),
    getDirectoryOffice: vi.fn(),
    getDirectoryGroup: vi.fn(() => Promise.reject(new Error('the results never read a group'))),
    getDirectoryPerson: vi.fn(() => Promise.reject(new Error('not in this test'))),
    updateMe: vi.fn(() => Promise.resolve({})),
  },
  profileRef: { current: { id: 'acct-1', role: 'owner', ui_prefs: {} } as Record<string, unknown> },
  refreshProfile: vi.fn(),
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
  useAuth: () => ({ profile: profileRef.current, refreshProfile }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }) }
})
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

beforeEach(() => {
  setCompactFixtureState('cr-sample')
  api.directorySearch.mockImplementation((f: OfficeFilters) => {
    const rows = compactDirectorySearch(f.specialty as string | undefined)
    return Promise.resolve({ rows, total: rows.length, siteTotal: rows.length })
  })
  api.listOffices.mockImplementation((f: OfficeFilters) => compactListOffices(f))
  api.getDirectoryPlace.mockImplementation((id: number) => compactLoadPlace(id))
  api.getDirectoryOffice.mockImplementation((id: number) => compactGetDirectoryOffice(id))
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.sessionStorage.clear()
  resetPrefQueueForTests()
  setCompactFixtureState(null)
  profileRef.current = { id: 'acct-1', role: 'owner', ui_prefs: {} }
})

function account(uiPrefs: Record<string, unknown>) {
  profileRef.current = { id: 'acct-1', role: 'owner', ui_prefs: uiPrefs }
}

function renderSearch() {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={['/?specialty=Cardiology']}>
        <Routes>
          <Route path="/" element={<Search />} />
        </Routes>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
}

const faces = () => [...document.querySelectorAll<HTMLElement>('[data-office-card]')]
const cards = () => document.querySelectorAll('.cr-ocard')
const rows = () => document.querySelectorAll('.cr-orow')
const face = (id: string) => document.querySelector<HTMLElement>(`[data-office-card="${id}"]`)!
const detailsOf = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('[aria-controls^="cr-o"][aria-controls$="-d"]')!
const layoutGroup = () => screen.getByRole('radiogroup', { name: 'Layout' })
const layoutRadio = (name: 'Cards' | 'List') => within(layoutGroup()).getByRole('radio', { name })

// The filter dropdowns must open ABOVE the results' pinned group band (z 3)
// and column header (z 4). jsdom has no layout, so the contract
// is held as classes: the finder keeps its lift (`z-[2]`, which its absolutely
// placed pickers ride on) and the results are their own stacking context
// (`isolate`), so nothing pinned inside them can outrank the finder. The real
// check needs a browser (elementFromPoint at every option).
describe('Stacking: the filter pickers open above the results', () => {
  it('the finder stays lifted and the results are an isolated stacking context', async () => {
    renderSearch()
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    const finder = document.querySelector<HTMLElement>('[data-tour="finder"]')!
    const results = document.querySelector<HTMLElement>('[data-tour="results"]')!
    expect(finder).toHaveClass('z-[2]')
    expect(results).toHaveClass('isolate')
    expect(finder.contains(results)).toBe(false)
    expect(results.contains(finder)).toBe(false)
    // the age picker is one of the finder's own, so it rides the same layer
    expect(finder.querySelector('[data-filter="age"]')).not.toBeNull()
  })
})

describe('The Cards / List switch', () => {
  it('sits beside Show results, never inside it, in its own results-layout wrapper, after it in Tab order', async () => {
    account({ search_group_by: 'organization' })
    renderSearch()
    await waitFor(() => expect(faces().length).toBeGreaterThan(0))
    const view = document.querySelector<HTMLElement>('[data-tour="results-view"]')!
    const layout = document.querySelector<HTMLElement>('[data-tour="results-layout"]')!
    expect(layout).toContainElement(layoutGroup())
    expect(view).not.toContainElement(layoutGroup())
    expect(layout).not.toContainElement(screen.getByRole('radiogroup', { name: 'Show results' }))
    expect(view.parentElement).toBe(layout.parentElement)
    expect(view.compareDocumentPosition(layout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // List first (the Referral desk's own layout).
    expect(within(layoutGroup()).getAllByRole('radio').map((r) => r.textContent)).toEqual(['List', 'Cards'])
  })

  // At 390 with 125 % text the view switch would fold "By group" over
  // "Every office" inside its capsule. On a phone the row wraps,
  // so the switch drops under "Show results" at its one-row width (basis
  // auto) and grows to the full width there.
  it('lets the Show results row wrap on a phone, the switch asking for its one-row width', async () => {
    account({ search_group_by: 'organization' })
    renderSearch()
    await waitFor(() => expect(faces().length).toBeGreaterThan(0))
    const view = document.querySelector<HTMLElement>('[data-tour="results-view"]')!
    expect(view).toHaveClass('max-[47.5rem]:flex-wrap')
    const control = screen.getByRole('radiogroup', { name: 'Show results' })
    expect(control).toHaveClass('max-[47.5rem]:flex-[1_1_auto]')
    expect(control).not.toHaveClass('max-[47.5rem]:flex-1')
  })

  it('opens on Cards when the account has no search_layout, and writes nothing', async () => {
    account({ search_group_by: 'organization' })
    renderSearch()
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    expect(rows()).toHaveLength(0)
    expect(layoutRadio('Cards')).toHaveAttribute('aria-checked', 'true')
    expect(api.updateMe).not.toHaveBeenCalled()
  })

  it('opens on List when the account chose it, in both views', async () => {
    account({ search_group_by: 'organization', search_layout: 'list' })
    renderSearch()
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    expect(cards()).toHaveLength(0)
    fireEvent.click(screen.getByRole('radio', { name: 'Every office' }))
    await waitFor(() => expect(document.querySelector('[aria-label="Offices matching the search"]')).not.toBeNull())
    expect(rows().length).toBeGreaterThan(0)
    expect(cards()).toHaveLength(0)
  })

  it('switching to List saves search_layout on the account', async () => {
    account({ search_group_by: 'organization' })
    renderSearch()
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    fireEvent.click(layoutRadio('List'))
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledTimes(1))
    expect(api.updateMe).toHaveBeenCalledWith({ ui_prefs: expect.objectContaining({ search_layout: 'list' }) })
    expect(layoutRadio('List')).toHaveAttribute('aria-checked', 'true')
  })

  it('By group: switching to List keeps the open office, the folded group and the records read', async () => {
    account({ search_group_by: 'organization' })
    renderSearch()
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    const first = faces()[0]
    const id = first.getAttribute('data-office-card')!
    fireEvent.click(detailsOf(first))
    await waitFor(() => expect(face(id)).toHaveAttribute('data-open'))
    const toggles = document.querySelectorAll<HTMLButtonElement>('[data-tour="group-toggle"]')
    const lastToggle = toggles[toggles.length - 1]
    fireEvent.click(lastToggle)
    expect(lastToggle).toHaveAttribute('aria-expanded', 'false')
    const reads = api.getDirectoryPlace.mock.calls.length + api.getDirectoryOffice.mock.calls.length

    fireEvent.click(layoutRadio('List'))

    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    expect(cards()).toHaveLength(0)
    expect(face(id)).toHaveAttribute('data-open')
    expect(detailsOf(face(id))).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById(`cr-o${id}-d`)).not.toHaveAttribute('hidden')
    const togglesNow = document.querySelectorAll<HTMLButtonElement>('[data-tour="group-toggle"]')
    expect(togglesNow[togglesNow.length - 1]).toHaveAttribute('aria-expanded', 'false')
    // The record cache came across too: nothing is read again.
    expect(api.getDirectoryPlace.mock.calls.length + api.getDirectoryOffice.mock.calls.length).toBe(reads)
    expect(api.getDirectoryGroup).not.toHaveBeenCalled()
  })

  it('Every office: switching to List keeps the open office', async () => {
    account({ search_group_by: 'none' })
    renderSearch()
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    const second = faces()[1]
    const id = second.getAttribute('data-office-card')!
    fireEvent.click(detailsOf(second))
    await waitFor(() => expect(api.getDirectoryOffice).toHaveBeenCalledTimes(1))
    fireEvent.click(layoutRadio('List'))
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    expect(face(id)).toHaveAttribute('data-open')
    expect(faces().filter((f) => f.hasAttribute('data-open'))).toHaveLength(1)
    expect(api.getDirectoryOffice).toHaveBeenCalledTimes(1)
  })

  it("an office's name docks its record beside the list in either layout", async () => {
    account({ search_group_by: 'none', search_layout: 'list' })
    renderSearch()
    await waitFor(() => expect(rows().length).toBeGreaterThan(0))
    const first = faces()[0]
    const id = first.getAttribute('data-office-card')!
    fireEvent.click(first.querySelector('[data-tour="office-open"]')!)
    expect(await screen.findByText(`OFFICE_PANEL ${id}`)).toBeInTheDocument()
    // A plain link click docks the record; it does not open the office in place.
    expect(face(id)).not.toHaveAttribute('data-open')
    await waitFor(() => expect(face(id)).toHaveAttribute('data-selected'))
  })
})
