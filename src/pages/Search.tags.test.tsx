import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { Office, SavedFilter } from '../lib/types'
import type { DirectoryEntry, LayerMatch, SearchTagOption } from '../lib/directory'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import type { RecentFilterCombo } from '../lib/useSettings'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'

// release1 renames the Subspecialty box to Tags with typed picks
// (`tags=type:name`); held keeps the Subspecialty box, query and saved shape
// exactly.

const TAG_OPTIONS: SearchTagOption[] = [
  { value: 'Allergy Immunotherapy', count: 7, type: 'procedure' },
  { value: 'Allergy Skin Testing', count: 9, type: 'test' },
]

const { listOffices, directorySearch, directoryLayerMatches, profileRef } = vi.hoisted(() => ({
  listOffices: vi.fn((_filters: object) => Promise.resolve({ rows: [] as Office[], total: 0 })),
  directorySearch: vi.fn((_filters: object) =>
    Promise.resolve({ rows: [] as unknown[], total: 0, siteTotal: 0 })),
  directoryLayerMatches: vi.fn((_filters: object) => Promise.resolve({ rows: [] as unknown[], total: 0 })),
  profileRef: {
    current: { role: 'owner', ui_prefs: { search_group_by: 'none' }, release1: true } as Record<string, unknown>,
  },
}))

const { recentCombosRef } = vi.hoisted(() => ({
  recentCombosRef: { current: [] as RecentFilterCombo[] },
}))

const { toastFn, savedMenuProps, saveButtonProps, updateSettings } = vi.hoisted(() => ({
  toastFn: vi.fn(),
  savedMenuProps: { current: null as null | { onApply: (f: SavedFilter) => void; currentPayload: unknown } },
  saveButtonProps: { current: null as null | { currentPayload: unknown; canSave: boolean } },
  updateSettings: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ id: 3, name: 'Ashcombe Health', sort_order: 1 }])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'county:55133', kind: 'county', label: 'Waukesha County', state: 'WI', count: 2 }, { id: 'town:5513354640', kind: 'town', label: 'Brookfield', state: 'WI', count: 2 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([{ value: 'Allergy', count: 4 }])),
    listSearchTags: vi.fn(() => Promise.resolve(TAG_OPTIONS)),
    suggestVocabulary: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices,
    directorySearch,
    directoryLayerMatches,
  },
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: toastFn }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: profileRef.current }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({
    ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: recentCombosRef.current, update: updateSettings,
  }),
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
  useSearchViewPref: () => ({ view: 'office', setView: vi.fn() }),
  useSearchLayoutPref: () => ({ layout: 'cards', setLayout: vi.fn() }),
}))
vi.mock('./OfficeDetailPanel', () => ({
  default: ({ officeId }: { officeId: number }) => <div>OFFICE_PANEL {officeId}</div>,
}))
vi.mock('./directory/DirectoryRecordPanel', () => ({
  default: ({ kind, id }: { kind: string; id: number }) => <div>RECORD_PANEL {kind} {id}</div>,
}))
vi.mock('./search/compact/CompactGroups', () => ({
  default: ({ entries }: { entries: DirectoryEntry[] }) => <div data-testid="tree">GROUPS {entries.length}</div>,
}))
vi.mock('./search/compact/CompactOffices', () => ({
  default: () => <div data-testid="offices" />,
}))
vi.mock('./directory/LayerResults', () => ({
  default: ({ results }: { results: LayerMatch[] }) =>
    results.length ? <div data-testid="layers">LAYERS {results.length}</div> : null,
}))
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({
  default: (props: { onApply: (f: SavedFilter) => void; currentPayload: unknown }) => {
    savedMenuProps.current = props
    return <span data-testid="saved-menu" />
  },
  SaveSearchButton: (props: { currentPayload: unknown; canSave: boolean }) => {
    saveButtonProps.current = props
    return <span data-testid="save-search" />
  },
}))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

function renderAt(path: string) {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<Search />} />
        </Routes>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  profileRef.current = { role: 'owner', ui_prefs: { search_group_by: 'none' }, release1: true }
  window.sessionStorage.clear()
  savedMenuProps.current = null
  saveButtonProps.current = null
})

const lastQuery = () => listOffices.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined
const tagsSegment = () => screen.getByRole('button', { name: /^Tags, / })
const subspecialtySegment = () => screen.getByRole('button', { name: /^Subspecialty, / })

function openTags() {
  fireEvent.click(tagsSegment())
  return screen.getByRole('dialog', { name: 'Tags' })
}

/**
 * The tag options arrive after the option-list fetch lands. Anchored: a
 * chosen chip's "Remove {name}" must not match.
 */
async function pickTag(dialog: HTMLElement, name: string) {
  fireEvent.click(await within(dialog).findByRole('option', { name: new RegExp(`^${name}`) }))
}

function savedFilter(filters: Record<string, unknown>): SavedFilter {
  return {
    id: 1, name: 't', created_at: '2026-10-04',
    filters: {
      name: '', specialty: [], subspecialties: [], insurances: [], locations: [],
      spanish: false, new_patients: true, show_unknown: true, ...filters,
    },
  } as unknown as SavedFilter
}

describe('Tags in search (release1)', () => {
  it('calls the box Tags with "Any tag", under the subspecialty key', async () => {
    renderAt('/')
    await waitFor(() => expect(tagsSegment()).toBeInTheDocument())
    expect(tagsSegment()).toHaveTextContent('Tags')
    expect(tagsSegment()).toHaveTextContent('Any tag')
    expect(document.querySelector('[data-filter="subspecialty"]')).not.toBeNull()
  })

  /* The tags filter sits next to the specialty filter in the filter pane.
     The cells, and so the Tab order, read the
     name, Specialty, Tags, Insurance, Town or county, then the age. */
  it('draws Tags next to Specialty: the name, Specialty, Tags, Insurance, Town or county, Patient\'s age', async () => {
    renderAt('/')
    await waitFor(() => expect(tagsSegment()).toBeInTheDocument())
    const cells = [...screen.getByRole('group', { name: 'Filters' }).children] as HTMLElement[]
    expect(cells[0]).toHaveClass('ff-name')
    expect(cells.slice(1).map((c) => c.dataset.filter)).toEqual(['specialty', 'subspecialty', 'insurance', 'location', 'age'])
    const segs = cells.slice(1).map((c) => c.querySelector('[data-seg]')?.getAttribute('aria-label')?.split(',')[0])
    expect(segs).toEqual(['Specialty', 'Tags', 'Insurance', 'Town or county', "Patient's age"])
  })

  it('sends tags=test:Allergy Skin Testing and never subspecialties', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['test:Allergy Skin Testing'] }))
    expect(lastQuery()?.subspecialties).toBeUndefined()
  })

  it('shows the first tag and "+1" with two picks', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await pickTag(dialog, 'Allergy Immunotherapy')
    await waitFor(() => expect(lastQuery()).toMatchObject({
      tags: ['test:Allergy Skin Testing', 'procedure:Allergy Immunotherapy'],
    }))
    expect(tagsSegment().textContent).toContain('Allergy Skin Testing')
    expect(tagsSegment().textContent).toContain('+1')
    // The count stands outside the name's ellipsis: a narrow box cuts the
    // name, never "+1".
    expect(tagsSegment().querySelector('.tn')).toHaveTextContent('Allergy Skin Testing')
    expect(tagsSegment().querySelector('.w')).toHaveTextContent('+1')
    // The cut value carries every picked name as its title and in
    // its accessible name, not just the first.
    const both = 'Allergy Skin Testing, Allergy Immunotherapy'
    expect(tagsSegment().querySelector('.tvs')).toHaveAttribute('title', both)
    expect(tagsSegment()).toHaveAccessibleName(`Tags, ${both}`)
    expect(tagsSegment().querySelector('.sr-only')).toHaveTextContent(both)
  })

  it('clear-all empties the picks', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['test:Allergy Skin Testing'] }))
    // Nothing left to search with: no new search fires, and the box is empty.
    // Scoped to the chip row: with no results the empty state shows its own
    // second "Clear all", and an unscoped query depends on which ran first.
    const calls = listOffices.mock.calls.length
    const chips = document.querySelector('[data-tour="filter-chips"]') as HTMLElement
    fireEvent.click(within(chips).getByRole('button', { name: 'Clear all' }))
    await waitFor(() => expect(tagsSegment()).toHaveTextContent('Any tag'))
    expect(listOffices.mock.calls.length).toBe(calls)
  })

  it('round-trips a saved filter with tags', async () => {
    renderAt('/')
    await waitFor(() => expect(savedMenuProps.current).not.toBeNull())
    savedMenuProps.current!.onApply(savedFilter({ tags: ['procedure:Allergy Immunotherapy'] }))
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['procedure:Allergy Immunotherapy'] }))
  })

  it('loads an old filter with only subspecialties as any picks', async () => {
    renderAt('/')
    await waitFor(() => expect(savedMenuProps.current).not.toBeNull())
    savedMenuProps.current!.onApply(savedFilter({ subspecialties: ['Allergy'] }))
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['any:Allergy'] }))
    // The segment reads the pick by name.
    expect(tagsSegment().textContent).toContain('Allergy')
  })

  it('saves picks as tags wires', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['test:Allergy Skin Testing'] }))
    expect(saveButtonProps.current?.currentPayload).toMatchObject({ tags: ['test:Allergy Skin Testing'] })
  })

  it('applies an old Recent entry with subspecialties as any picks, never the held filter', async () => {
    recentCombosRef.current = [{
      name: '', searchField: 'provider_name', specialty: ['Cardiology'], subspecialties: ['Allergy'],
      insurances: [], locations: [], ageBand: null, spanish: false,
      newPatients: true, showUnknown: true, includeClosed: false,
    }]
    try {
      renderAt('/')
      await waitFor(() => expect(tagsSegment()).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Recent' }))
      const row = within(screen.getByRole('dialog', { name: 'Recent searches' }))
        .getByRole('button', { name: /Cardiology/ })
      fireEvent.click(row)
      await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['any:Allergy'] }))
      expect(lastQuery()?.subspecialties).toBeUndefined()
      expect(tagsSegment().textContent).toContain('Allergy')
    } finally {
      recentCombosRef.current = []
    }
  })

  it('records tag picks in Recent searches', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['test:Allergy Skin Testing'] }))
    await waitFor(() => expect(updateSettings).toHaveBeenCalled())
    const patch = updateSettings.mock.calls.at(-1)?.[0] as { recentFilterCombos: RecentFilterCombo[] }
    expect(patch.recentFilterCombos[0]).toMatchObject({ tags: ['test:Allergy Skin Testing'] })
  })
})

describe('Tags in search: a held clinic', () => {
  it('keeps today: the Subspecialty box, query and option fetch', async () => {
    profileRef.current = { role: 'owner', ui_prefs: { search_group_by: 'none' } }
    const { api } = await import('../lib/api')
    renderAt('/')
    await waitFor(() => expect(subspecialtySegment()).toBeInTheDocument())
    expect(subspecialtySegment()).toHaveTextContent('Subspecialty')
    expect(api.listSearchTags).not.toHaveBeenCalled()
    expect(api.listSubspecialties).toHaveBeenCalled()
    fireEvent.click(subspecialtySegment())
    const dialog = screen.getByRole('dialog', { name: 'Subspecialty' })
    fireEvent.click(within(dialog).getByRole('button', { name: /^Allergy/ }))
    await waitFor(() => expect(lastQuery()).toMatchObject({ subspecialties: ['Allergy'] }))
    expect(lastQuery()?.tags).toBeUndefined()
  })
})
