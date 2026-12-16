import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import Search from './Search'
import type { Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'

// The location filter holds typed
// ids. Options come from GET /catalog/places; an old text URL is converted
// once through its `legacy` answer and rewritten; browser Recents holding
// text are converted once on load.

const plans = [
  { id: 3, name: 'Ashcombe Health', sort_order: 1 },
  { id: 4, name: 'Corvale Health', sort_order: 2 },
]

const OPTIONS = [
  { id: 'town:4103907000', kind: 'town', label: 'Eugene', state: 'OR', county_id: '41039', count: 2, town_id: 77 },
  { id: 'place:4103907000:whiteaker', kind: 'place', label: 'Whiteaker (Eugene)', state: 'OR', parent: 'town:4103907000', count: 1 },
  { id: 'town:5513359000', kind: 'town', label: 'Waukesha', state: 'WI', county_id: '55133', count: 8, town_id: 41 },
  { id: 'town:5513354640', kind: 'town', label: 'Brookfield', state: 'WI', county_id: '55133', count: 5 },
  { id: 'county:55133', kind: 'county', label: 'Waukesha County', state: 'WI', count: 13 },
]
const LEGACY: Record<string, string[]> = {
  Waukesha: ['town:5513359000', 'county:55133'],
  Brookfield: ['town:5513354640'],
  Racine: ['county:55101'],
}

const { listOffices, listPlaces, settings } = vi.hoisted(() => ({
  listOffices: vi.fn((_filters: { insurances?: string[]; specialty?: string; locations?: string[] }) =>
    Promise.resolve({ rows: [] as Office[], total: 0 })),
  listPlaces: vi.fn((_opts?: { legacy?: string[] }) => Promise.resolve({ options: [] as unknown[], legacy: {} as Record<string, string[]> })),
  settings: { recentFilterCombos: [] as unknown[], update: vi.fn() },
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve(plans)),
    listPlaces,
    directoryFilterCounts: vi.fn(() => Promise.resolve({
      insurances: [], towns: [], counties: [], specialties: [],
      places: [{ value: 'town:5513359000', count: 8 }],
      new_patients: 0, new_patients_taking: 0, spanish: 0, include_closed: 0,
    })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices,
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
  },
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

vi.mock('../auth/AuthProvider', () => ({
  // Every office (stored `none`).
  useAuth: () => ({ profile: { role: 'owner', ui_prefs: { search_group_by: 'none' } } }),
  hasRole: () => true,
}))

vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: settings.recentFilterCombos, update: settings.update }),
}))

vi.mock('../lib/useMediaQuery', () => ({
  useMediaQuery: () => false,
  // 0 is "unmeasured", which the fit rule reads as room for the table.
  useElementRemWidth: () => 0,
}))

vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return {
    ...actual,
    useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }),
    visibleColumnDefs: () => [],
    columnWidth: () => undefined,
  }
})

vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchGroupPref: () => ({ grouped: false, toggleGrouped: vi.fn() }),
  // Search reads the view control's hook.
  useSearchViewPref: () => ({ view: 'office', setView: vi.fn() }),
  // The account's layout (Cards unless it chose List).
  useSearchLayoutPref: () => ({ layout: 'cards', setLayout: vi.fn() }),
}))

vi.mock('./OfficeDetailPanel', () => ({ default: () => null }))
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({ default: () => null, SaveSearchButton: () => null }))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

function Probe() {
  const location = useLocation()
  return <div data-testid="loc-search">{location.search}</div>
}

function renderAt(path: string) {
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<><Probe /><Search /></>} />
      </Routes>
    </MemoryRouter>,
  )
  return { ...utils, getSearch: () => decodeURIComponent(screen.getByTestId('loc-search').textContent ?? '') }
}

const segment = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}, `) })

beforeEach(() => {
  listPlaces.mockImplementation((opts?: { legacy?: string[] }) => Promise.resolve({
    options: OPTIONS,
    legacy: Object.fromEntries((opts?.legacy ?? []).map((t) => [t, LEGACY[t] ?? []])),
  }))
  settings.recentFilterCombos = []
  settings.update.mockReset()
})

afterEach(() => {
  cleanup()
  listOffices.mockReset()
  listOffices.mockResolvedValue({ rows: [], total: 0 })
  listPlaces.mockReset()
})

describe('Search location filter: typed ids', () => {
  it('converts an old text link through the legacy answer, rewrites the URL, and never searches the text', async () => {
    const { getSearch } = renderAt('/?specialty=Cardiology&locations=Waukesha,Brookfield')
    await waitFor(() => expect(getSearch()).toBe('?specialty=Cardiology&locations=town:5513359000,county:55133,town:5513354640'), { timeout: 2000 })
    expect(listPlaces).toHaveBeenCalledWith(expect.objectContaining({ legacy: ['Waukesha', 'Brookfield'] }))
    await waitFor(() => expect(listOffices.mock.calls.some((c) => JSON.stringify(c[0].locations) === JSON.stringify(['town:5513359000', 'county:55133', 'town:5513354640']))).toBe(true))
    for (const call of listOffices.mock.calls) expect(call[0].locations ?? []).not.toContain('Waukesha')
  })

  it('keeps a text value with no answer, which is still searched as before', async () => {
    const { getSearch } = renderAt('/?locations=Nowhere')
    await waitFor(() => expect(listOffices.mock.calls.at(-1)?.[0].locations).toEqual(['Nowhere']))
    expect(getSearch()).toBe('?locations=Nowhere')
  })

  it('a typed link stays as it is and the segment reads the label', async () => {
    const { getSearch } = renderAt('/?locations=place:4103907000:whiteaker')
    await waitFor(() => expect(segment('Town or county')).toHaveAccessibleName('Town or county, Whiteaker (Eugene)'))
    expect(getSearch()).toBe('?locations=place:4103907000:whiteaker')
    await waitFor(() => expect(listOffices.mock.calls.at(-1)?.[0].locations).toEqual(['place:4103907000:whiteaker']))
    // Typed ids never need the legacy read.
    for (const call of listPlaces.mock.calls) expect(call[0]?.legacy ?? []).toEqual([])
  })

  it('the picker: typing Whit lists Eugene and Whiteaker (Eugene); Enter picks into the URL', async () => {
    const { getSearch } = renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listPlaces).toHaveBeenCalled())
    fireEvent.click(segment('Town or county'))
    const box = await screen.findByRole('combobox', { name: 'Type a town or county' })
    fireEvent.change(box, { target: { value: 'Whit' } })
    const listbox = screen.getByRole('listbox', { name: 'Town or county' })
    expect(within(listbox).getAllByRole('option').map((o) => o.dataset.label)).toEqual(['Eugene', 'Whiteaker (Eugene)'])
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(getSearch()).toBe('?specialty=Cardiology&locations=place:4103907000:whiteaker'))
    await waitFor(() => expect(listOffices.mock.calls.at(-1)?.[0].locations).toEqual(['place:4103907000:whiteaker']))
  })

  it('the picker groups Counties and Towns, with counts, while nothing is searched', async () => {
    renderAt('/')
    await waitFor(() => expect(listPlaces).toHaveBeenCalled())
    fireEvent.click(segment('Town or county'))
    const listbox = await screen.findByRole('listbox', { name: 'Town or county' })
    expect(within(listbox).getByRole('group', { name: 'Counties' })).toBeInTheDocument()
    const towns = within(listbox).getByRole('group', { name: 'Towns' })
    expect(within(towns).getAllByRole('option').map((o) => o.dataset.label)).toEqual([
      'Brookfield', 'Eugene', 'Whiteaker (Eugene)', 'Waukesha',
    ])
    // The filter-counts row for the id, else the option's own count.
    await waitFor(() => expect(within(towns).getByRole('option', { name: 'Waukesha, 8 offices' })).toBeInTheDocument())
    expect(within(towns).getByRole('option', { name: 'Eugene, 2 offices' })).toBeInTheDocument()
  })

  it('converts browser Recents holding text locations once on load', async () => {
    settings.recentFilterCombos = [
      { ...DEFAULT_COMBO, locations: ['Waukesha', 'town:4103907000'] },
      { ...DEFAULT_COMBO, specialty: ['Neurology'], locations: ['Racine'] },
    ]
    renderAt('/')
    await waitFor(() => expect(settings.update).toHaveBeenCalledTimes(1))
    expect(listPlaces).toHaveBeenCalledWith(expect.objectContaining({ legacy: ['Waukesha', 'Racine'] }))
    const next = settings.update.mock.calls[0][0].recentFilterCombos as { locations: string[] }[]
    expect(next.map((c) => c.locations)).toEqual([
      ['town:5513359000', 'county:55133', 'town:4103907000'],
      ['county:55101'],
    ])
  })

  it('leaves Recents alone when none holds text', async () => {
    settings.recentFilterCombos = [{ ...DEFAULT_COMBO, locations: ['town:4103907000'] }]
    renderAt('/')
    await waitFor(() => expect(listPlaces).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(settings.update).not.toHaveBeenCalled()
  })
})

const DEFAULT_COMBO = {
  name: '', searchField: 'provider_name', specialty: ['Cardiology'], subspecialties: [], insurances: [],
  locations: [] as string[], ageBand: null, spanish: false, newPatients: true, showUnknown: true, includeClosed: false,
}
