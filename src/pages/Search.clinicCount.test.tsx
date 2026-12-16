import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import Search from './Search'
import type { DirectoryEntry } from '../lib/directory'
import { clinicEntries } from './directory/clinicFixture'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import type { MutableRefObject } from 'react'

/**
 * A clinic with NO groups reads its count in the one form: "23 offices on
 * their own, N taking new patients".
 * Unlike Search.defaults.test.tsx this file keeps the REAL results lists (the
 * compact lists), so the count text and the drawn cards come from the same
 * entries. The sentence, the card count and the band are separate tests, so
 * one cannot hide another's failure.
 */

const { listOffices, directorySearch, directoryLayerMatches, setView, profileRef } = vi.hoisted(() => ({
  listOffices: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
  directorySearch: vi.fn((): Promise<{ rows: DirectoryEntry[]; total: number; siteTotal: number }> =>
    Promise.resolve({ rows: [], total: 0, siteTotal: 0 })),
  directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
  setView: vi.fn(),
  profileRef: { current: { role: 'owner', ui_prefs: { search_group_by: 'organization' } } as Record<string, unknown> },
}))

const { toastFn } = vi.hoisted(() => ({ toastFn: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 23 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'town:4400000001', kind: 'town', label: 'Sampleton', state: 'WI', count: 1 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices,
    directorySearch,
    directoryLayerMatches,
  },
  directoryApiLoaders: {
    loadGroup: vi.fn(() => Promise.reject(new Error('no groups in this test'))),
    loadPlace: vi.fn(() => Promise.reject(new Error('no places in this test'))),
    loadPerson: vi.fn(() => Promise.reject(new Error('no people in this test'))),
  },
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: toastFn }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: profileRef.current }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return {
    ...actual,
    useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }),
    visibleColumnDefs: () => [],
  }
})
vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchViewPref: () => ({ view: 'organization', setView }),
  // The account's layout (Cards unless it chose List).
  useSearchLayoutPref: () => ({ layout: 'cards', setLayout: vi.fn() }),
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
vi.mock('../components/SavedFilterMenu', () => ({
  default: () => <span data-testid="saved-menu" />,
  SaveSearchButton: () => <span data-testid="save-search" />,
}))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
})

/** The clinic page: 23 group-less offices, By group, Cards. */
function renderClinic() {
  const entries = clinicEntries(23)
  directorySearch.mockResolvedValue({ rows: entries, total: 23, siteTotal: 23 })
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

describe('D-B: a clinic with no groups keeps its count text', () => {
  // The sentence: its own test. It is in the one form the line and the fax
  // header line share -- the count once, then how many take new patients.
  it('reads "23 offices on their own, N taking new patients"', async () => {
    renderClinic()
    expect(
      await screen.findByText(
        (_, el) => el?.tagName === 'P' && /^23 offices on their own, \d+ taking new patients$/.test(el.textContent ?? ''),
      ),
    ).toBeInTheDocument()
  })

  // The cards are the markers (one `[data-tour="office-card"]` per office).
  it('draws 23 office cards', async () => {
    renderClinic()
    await waitFor(() => expect(document.querySelectorAll('[data-tour="office-card"]').length).toBe(23))
    expect(document.querySelectorAll('[data-office-card]').length).toBe(23)
  })

  // The "On their own" band is a band, not a group: it carries no `data-group`.
  it('draws no group box: the "On their own" band has no data-group', async () => {
    renderClinic()
    await waitFor(() => expect(document.querySelectorAll('[data-tour="office-card"]').length).toBe(23))
    expect(document.querySelectorAll('[data-group]').length).toBe(0)
    expect(document.querySelectorAll('.cr-gband')).toHaveLength(1)
    expect(document.querySelector('.cr-gband')).toHaveTextContent('On their own')
  })
})
