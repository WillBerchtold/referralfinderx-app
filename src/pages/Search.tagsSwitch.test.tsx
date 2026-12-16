import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { Office, SavedFilter } from '../lib/types'
import type { DirectoryEntry, LayerMatch, SearchTagOption } from '../lib/directory'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import type { RecentFilterCombo } from '../lib/useSettings'
import { AuthContext, type AuthState } from '../auth/authContext'
import { TagPill } from './directory/TreeParts'
import { shellProfile } from '../dev/fixtureApi'
import { fixtureProfile } from '../dev/fixtureData'

// A held clinic whose `/me` says `tag_types: true` gets the Release 1 Tags filter (type row,
// `tags=` picks) and tag type words — and nothing else of Release 1. A
// profile without `tag_types` keeps the held Subspecialty view exactly.

const TAG_OPTIONS: SearchTagOption[] = [
  { value: 'Allergy Immunotherapy', count: 7, type: 'procedure' },
  { value: 'Allergy Skin Testing', count: 9, type: 'test' },
]

// jsdom omits `scrollIntoView`, which the tag picker calls on its active
// option — stub it so opening the dialog never throws here.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const { listOffices, directorySearch, directoryLayerMatches, profileRef } = vi.hoisted(() => ({
  listOffices: vi.fn((_filters: object) => Promise.resolve({ rows: [] as Office[], total: 0 })),
  directorySearch: vi.fn((_filters: object) =>
    Promise.resolve({ rows: [] as unknown[], total: 0, siteTotal: 0 })),
  directoryLayerMatches: vi.fn((_filters: object) => Promise.resolve({ rows: [] as unknown[], total: 0 })),
  profileRef: {
    current: { role: 'owner', ui_prefs: { search_group_by: 'none' }, tag_types: true } as Record<string, unknown>,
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
  profileRef.current = { role: 'owner', ui_prefs: { search_group_by: 'none' }, tag_types: true }
  window.sessionStorage.clear()
  recentCombosRef.current = []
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

describe('tag_types switch: held clinic with tags on', () => {
  it('shows the Tags box with the type row and reads the tag options', async () => {
    const { api } = await import('../lib/api')
    renderAt('/')
    await waitFor(() => expect(tagsSegment()).toBeInTheDocument())
    expect(tagsSegment()).toHaveTextContent('Any tag')
    expect(api.listSearchTags).toHaveBeenCalled()
    expect(api.listSubspecialties).not.toHaveBeenCalled()
    const dialog = openTags()
    // The type row: All plus the five kinds to narrow by.
    const typeRow = within(dialog).getByRole('group', { name: 'Tag type' })
    expect(within(typeRow).getByRole('button', { name: /^All/ })).toBeInTheDocument()
    expect(within(typeRow).getByRole('button', { name: /^Procedure/ })).toBeInTheDocument()
  })

  it('sends tags=<type>:<name> and never subspecialties', async () => {
    renderAt('/')
    const dialog = openTags()
    await pickTag(dialog, 'Allergy Skin Testing')
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['test:Allergy Skin Testing'] }))
    expect(lastQuery()?.subspecialties).toBeUndefined()
  })

  it('applies a saved filter holding subspecialties as any: picks', async () => {
    renderAt('/')
    await waitFor(() => expect(savedMenuProps.current).not.toBeNull())
    savedMenuProps.current!.onApply(savedFilter({ subspecialties: ['Allergy'] }))
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['any:Allergy'] }))
    expect(lastQuery()?.subspecialties).toBeUndefined()
    expect(tagsSegment().textContent).toContain('Allergy')
  })

  it('applies a Recent entry holding subspecialties as any: picks', async () => {
    recentCombosRef.current = [{
      name: '', searchField: 'provider_name', specialty: ['Cardiology'], subspecialties: ['Allergy'],
      insurances: [], locations: [], ageBand: null, spanish: false,
      newPatients: true, showUnknown: true, includeClosed: false,
    }]
    renderAt('/')
    await waitFor(() => expect(tagsSegment()).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }))
    const row = within(screen.getByRole('dialog', { name: 'Recent searches' }))
      .getByRole('button', { name: /Cardiology/ })
    fireEvent.click(row)
    await waitFor(() => expect(lastQuery()).toMatchObject({ tags: ['any:Allergy'] }))
    expect(lastQuery()?.subspecialties).toBeUndefined()
  })

})

describe('tag_types switch: held clinic without it keeps today', () => {
  it('shows the Subspecialty box and sends subspecialties=', async () => {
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

describe('tag_types switch: TagPill type words', () => {
  const TAG = { type: 'procedure', name: 'Allergy Immunotherapy' } as unknown as Parameters<typeof TagPill>[0]['tag']
  const draw = (profile: Record<string, unknown>) =>
    render(
      <AuthContext.Provider value={{ profile } as unknown as AuthState}>
        <TagPill tag={TAG} />
      </AuthContext.Provider>,
    )

  it('shows the type word for a held clinic with tag_types', () => {
    const { container } = draw({ tag_types: true })
    const pill = container.querySelector('.tag')!
    expect(pill).toHaveAttribute('title', 'Procedure')
    expect(pill).toHaveTextContent(', Procedure')
  })

  it('shows no type word for a held clinic without it', () => {
    const { container } = draw({})
    const pill = container.querySelector('.tag')!
    expect(pill).not.toHaveAttribute('title')
    expect(pill).not.toHaveTextContent(', Procedure')
  })
})

describe('fixture view ?release1=0&tags=1', () => {
  it('answers tag_types true without release1; the other URLs stay as before', () => {
    const base = { ...fixtureProfile, release1: true }
    const both = shellProfile(base, '?release1=0&tags=1')
    expect(both.tag_types).toBe(true)
    expect('release1' in both).toBe(false)
    const off = shellProfile(base, '?release1=0')
    expect('tag_types' in off).toBe(false)
    expect('release1' in off).toBe(false)
    const tagsOnly = shellProfile(base, '?tags=1')
    expect(tagsOnly.release1).toBe(true)
    expect('tag_types' in tagsOnly).toBe(false)
  })
})
