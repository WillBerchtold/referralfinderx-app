import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from '../pages/Search'
import type { FilterCounts, Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import { FaxLineContext, type FaxLineSay } from './faxLine'

// The filter count and the results line must agree: an empty directory reading "Taking new patients · 510
// offices" while the same directory's results read "43 offices, 0 taking new patients" would count offices
// nobody has asked as taking. Rule: unknown is never counted as taking. One fixture gives the same number in the
// filter count and in the results line.
//
// The fixture is one list of offices. The fake `directoryFilterCounts` answers the way the live route does
// (its new-patients filter): with show_unknown on, "taking" there also holds unknown and
// never-recorded offices; with it off, accepted only. The fake `listOffices` answers the way the live search does
// under the page's toggles. The page may ask the route for the figure however it likes: this test pins what the
// person reads. Every name here is synthetic.

const OFFICES: Array<{ id: number; np: 'accepted' | 'unknown' | 'declined' }> = [
  { id: 1, np: 'accepted' }, { id: 2, np: 'accepted' }, { id: 3, np: 'accepted' },
  { id: 4, np: 'unknown' }, { id: 5, np: 'unknown' }, { id: 6, np: 'unknown' },
  { id: 7, np: 'declined' }, { id: 8, np: 'declined' },
]
const TAKING = OFFICES.filter((o) => o.np === 'accepted').length
const UNKNOWN = OFFICES.filter((o) => o.np === 'unknown').length

const office = (id: number, np: string): Office => ({
  id, provider_name: `Sample Clinic ${id}`, specialty: 'Cardiology', subspecialty: '', location: 'Twin Lakes', region: 'Kenosha',
  phone: '2625550100', fax: '2625550101', new_patients: np, pedi: 'unknown', spanish: 'unknown', booking_delay: '',
  notes: '', website: '', is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
} as unknown as Office)

/** The live rule of the route, from the page's toggles. */
const keeps = (np: string, f: { new_patients?: boolean; show_unknown?: boolean }) =>
  !f.new_patients || np === 'accepted' || (f.show_unknown !== false && np === 'unknown')

const { listOffices, directoryFilterCounts, profileRef } = vi.hoisted(() => ({
  listOffices: vi.fn(),
  directoryFilterCounts: vi.fn(),
  profileRef: { current: { role: 'staff', ui_prefs: { search_group_by: 'none' } } as Record<string, unknown> },
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 8 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'town:5505977000', kind: 'town', label: 'Twin Lakes', state: 'WI', count: 1 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices,
    directorySearch: vi.fn(() => Promise.resolve({ rows: [], total: 0, siteTotal: 0 })),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    directoryFilterCounts,
  },
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: profileRef.current }),
  hasRole: (p: { role?: string } | null, min: string) =>
    min === 'staff' ? ['staff', 'steward', 'owner'].includes(p?.role ?? '') : true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }), visibleColumnDefs: () => [] }
})
vi.mock('../lib/uiPrefs', () => ({
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchViewPref: () => ({ view: 'office', setView: vi.fn() }),
  useSearchLayoutPref: () => ({ layout: 'list', setLayout: vi.fn() }),
}))
vi.mock('../pages/OfficeDetailPanel', () => ({ default: () => null }))
vi.mock('../pages/directory/DirectoryRecordPanel', () => ({ default: () => null }))
vi.mock('../pages/directory/LayerResults', () => ({ default: () => null }))
vi.mock('../pages/OfficeWizard', () => ({ default: () => null }))
vi.mock('../pages/BulkEditDrawer', () => ({ default: () => null }))
vi.mock('./SavedFilterMenu', () => ({ default: () => null, SaveSearchButton: () => null }))
vi.mock('./ColumnPicker', () => ({ default: () => null }))

const said: { current: FaxLineSay | null } = { current: null }
const publish = (say: FaxLineSay | null) => { said.current = say }

function renderAt(path: string) {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <FaxLineContext.Provider value={publish}>
      <PaletteContext.Provider value={paletteRef}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<Search />} />
          </Routes>
        </MemoryRouter>
      </PaletteContext.Provider>
    </FaxLineContext.Provider>,
  )
}

function installFakes() {
  directoryFilterCounts.mockImplementation((q: { new_patients?: boolean; show_unknown?: boolean }) => {
    // the live chip count: the offices that chip alone would find, under the page's toggles
    const taking = OFFICES.filter((o) => o.np === 'accepted' || (q.show_unknown !== false && o.np === 'unknown')).length
    const counts: FilterCounts = {
      insurances: [], towns: [], counties: [], specialties: [{ value: 'Cardiology', count: OFFICES.length }],
      new_patients: taking, new_patients_taking: OFFICES.filter((o) => o.np === 'accepted').length,
      spanish: 0, include_closed: 0,
    }
    return Promise.resolve(counts)
  })
  listOffices.mockImplementation((f: { new_patients?: boolean; show_unknown?: boolean }) => {
    const rows = OFFICES.filter((o) => keeps(o.np, f)).map((o) => office(o.id, o.np))
    return Promise.resolve({ rows, total: rows.length })
  })
}

afterEach(() => {
  cleanup()
  listOffices.mockReset()
  directoryFilterCounts.mockReset()
  said.current = null
})

/** The number the Taking chip shows on the empty directory ("Taking new patients · N offices"). */
async function chipNumber(): Promise<number> {
  renderAt('/')
  const chip = await screen.findByRole('button', { name: /^Taking new patients\s·\s\d+\s+offices?/ }, { timeout: 2000 })
  return Number(/·\s*(\d[\d,]*)/.exec(chip.textContent ?? '')?.[1].replace(/,/g, ''))
}

/** The number the results line says take new patients ("6 offices, 3 taking new patients"). */
async function lineNumber(): Promise<number> {
  renderAt('/?specialty=Cardiology')
  await waitFor(() => expect(document.body.textContent).toMatch(/\d+ taking new patients/), { timeout: 2000 })
  return Number(/(\d[\d,]*) taking new patients/.exec(document.body.textContent ?? '')?.[1].replace(/,/g, ''))
}

describe('one rule for "taking new patients"', () => {
  it('the results line counts only offices recorded as taking (unknown is never counted as taking)', async () => {
    installFakes()
    const line = await lineNumber()
    expect(line).toBe(TAKING)
    expect(UNKNOWN).toBeGreaterThan(0)
    // the list itself still shows the unrecorded offices the toggle lets in; only the "taking" number leaves them out
    expect(document.body.textContent).toMatch(new RegExp(`${TAKING + UNKNOWN} offices`))
  })

  it('the Taking chip on the empty directory counts only offices recorded as taking', async () => {
    installFakes()
    const chip = await chipNumber()
    expect(chip).toBe(TAKING)
  })

  it('the same fixture gives the same number in the chip and in the results line', async () => {
    installFakes()
    const chip = await chipNumber()
    cleanup()
    const line = await lineNumber()
    expect(chip).toBe(line)
  })

  it('the fax header line before a search carries the same number as the chip', async () => {
    installFakes()
    const chip = await chipNumber()
    await waitFor(() => expect(said.current?.words).toBe('Pick a specialty to start, taking new patients'), { timeout: 2000 })
    expect(said.current?.count?.n).toBe(chip)
  })
})
