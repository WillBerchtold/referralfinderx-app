import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { Office, SavedFilter, SavedFilterPayload } from '../lib/types'
import type { DirectoryEntry, LayerMatch, OfficeNode } from '../lib/directory'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import type { RecentFilterCombo } from '../lib/useSettings'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'

// The finder panel -- name box, Recent, Saved, the five-filter bar, the chip row
// -- then "By group" (the default) or "Every office". Taking new patients is
// on at every cold load and is a modifier, not a criterion: nothing loads
// until a real filter applies. "Show unknown" lives in the Taking chip's
// menu ("Taking" / "Taking or not recorded").
//
// The group tree and the layer block are other components; they
// are stood in for here by small stubs that print what they were given, so
// these tests hold the page's own wiring. Every office, person and group name
// here is synthetic.

const plans = [{ id: 3, name: 'Ashcombe Health', sort_order: 1 }]

const { listOffices, directorySearch, directoryLayerMatches, viewRef, setView, profileRef } = vi.hoisted(() => ({
  listOffices: vi.fn((_filters: {
    new_patients?: boolean; show_unknown?: boolean; specialty?: string; include_closed?: boolean
    search_field?: string; name?: string; offset?: number; spanish?: boolean
  }) => Promise.resolve({ rows: [] as Office[], total: 0 })),
  directorySearch: vi.fn((_filters: object) =>
    Promise.resolve({ rows: [] as unknown[], total: 0, siteTotal: 0 })),
  directoryLayerMatches: vi.fn((_filters: object) => Promise.resolve({ rows: [] as unknown[], total: 0 })),
  viewRef: { current: 'office' as 'organization' | 'practice' | 'office' },
  setView: vi.fn(),
  // The account's stored view: `none` is Every office. A test that wants the
  // never-chosen default clears it.
  profileRef: { current: { role: 'owner', ui_prefs: { search_group_by: 'none' } } as Record<string, unknown> },
}))

const { recentCombosRef } = vi.hoisted(() => ({
  recentCombosRef: { current: [] as RecentFilterCombo[] },
}))

// The saved-search controls' props are captured (to apply an old saved
// search, and to read what would be saved) rather than thrown away.
const { toastFn, savedMenuProps, saveButtonProps, updateSettings } = vi.hoisted(() => ({
  toastFn: vi.fn(),
  savedMenuProps: { current: null as null | { onApply: (f: unknown) => void; currentPayload: unknown; hasUnsavedChanges: boolean } },
  saveButtonProps: { current: null as null | { currentPayload: unknown; canSave: boolean } },
  updateSettings: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve(plans)),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'county:55133', kind: 'county', label: 'Waukesha County', state: 'WI', count: 2 }, { id: 'town:5513354640', kind: 'town', label: 'Brookfield', state: 'WI', count: 2 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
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
  useSearchViewPref: () => ({ view: viewRef.current, setView }),
  // The account's layout (Cards unless it chose List).
  useSearchLayoutPref: () => ({ layout: 'cards', setLayout: vi.fn() }),
}))
vi.mock('./OfficeDetailPanel', () => ({
  default: ({ officeId }: { officeId: number }) => <div>OFFICE_PANEL {officeId}</div>,
}))
vi.mock('./directory/DirectoryRecordPanel', () => ({
  default: ({ kind, id }: { kind: string; id: number }) => <div>RECORD_PANEL {kind} {id}</div>,
}))
// By group's list (CompactGroups): the plain links the real
// bands and faces print, one per entry, and the layout it was handed.
vi.mock('./search/compact/CompactGroups', () => ({
  default: ({ entries, layout }: { entries: DirectoryEntry[]; layout: string }) => (
    <div data-testid="tree" data-layout={layout}>
      {entries.map((e) => (
        <div key={e.group?.id ?? e.office?.id}>
          <span>GROUP {e.group?.name}</span>
          {e.places.map((p) => <a key={p.id} href={`/directory/place/${p.id}`}>{p.name}</a>)}
          {e.places.flatMap((p) => p.offices).map((o) => <a key={o.id} href={`/offices/${o.id}`}>{o.name}</a>)}
        </div>
      ))}
    </div>
  ),
}))
vi.mock('./directory/LayerResults', () => ({
  default: ({ results, firstPage }: { results: LayerMatch[]; firstPage?: boolean }) =>
    results.length ? <div data-testid="layers">LAYERS {results.length} {firstPage ? 'page-1' : 'later-page'}</div> : null,
}))
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({
  default: (props: { onApply: (f: unknown) => void; currentPayload: unknown; hasUnsavedChanges: boolean }) => {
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
  const utils = render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<Search />} />
        </Routes>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
  return { ...utils, paletteRef }
}

/** The account's stored view, as `ui_prefs.search_group_by` and the hook read it. */
function storedView(stored: 'organization' | 'practice' | 'none' | undefined) {
  profileRef.current = stored === undefined ? { role: 'owner' } : { role: 'owner', ui_prefs: { search_group_by: stored } }
  viewRef.current = stored === 'none' || stored === undefined ? 'office' : stored
}

afterEach(() => {
  cleanup()
  listOffices.mockReset()
  listOffices.mockResolvedValue({ rows: [], total: 0 })
  directorySearch.mockReset()
  directorySearch.mockResolvedValue({ rows: [], total: 0, siteTotal: 0 })
  directoryLayerMatches.mockReset()
  directoryLayerMatches.mockResolvedValue({ rows: [], total: 0 })
  setView.mockReset()
  storedView('none')
  recentCombosRef.current = []
  window.sessionStorage.clear()
  toastFn.mockReset()
  updateSettings.mockReset()
  savedMenuProps.current = null
  saveButtonProps.current = null
})

const START = 'Pick a specialty to start, or open Recent or Saved.'
const takingChip = (pressed: boolean) => screen.getByRole('button', { name: 'Taking new patients', pressed })
const lastQuery = () => listOffices.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined
/** The last search itself, not the empty state's extra read without the plan. */
const lastSearch = () => listOffices.mock.calls.map((c) => c[0] as Record<string, unknown>).filter((q) => 'sort' in q).at(-1)
const segment = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}, `) })

function chooseTaking(choice: 'Taking' | 'Taking or not recorded') {
  fireEvent.click(screen.getByRole('button', { name: 'Which offices count as taking' }))
  const menu = screen.getByRole('dialog', { name: 'Which offices count as taking' })
  fireEvent.click(within(menu).getByRole('button', { name: new RegExp(`^${choice}(?! or)`) }))
}

describe('Taking new patients on load', () => {
  it('is on, but on its own starts no search', async () => {
    storedView(undefined)
    renderAt('/')
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(takingChip(true)).toBeInTheDocument()
    expect(listOffices).not.toHaveBeenCalled()
    expect(directorySearch).not.toHaveBeenCalled()
  })

  it('travels with the first real filter, with the not-recorded offices', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    expect(lastQuery()).toMatchObject({ specialty: 'Cardiology', new_patients: true, show_unknown: true })
  })

  it('turned off, searches without it and says the rest in the empty state', async () => {
    renderAt('/?specialty=Cardiology')
    expect(await screen.findByText('This search includes offices with no intake information. Turn off Taking new patients to see the rest.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Taking new patients or not recorded', pressed: true }))
    await waitFor(() => expect(lastQuery()?.new_patients).toBeUndefined())
    expect(takingChip(false)).toBeInTheDocument()
  })
})

describe('The chip row: Taking, Spanish spoken, Include closed offices', () => {
  it('"Show unknown" is folded into the Taking menu: Taking alone, or Taking or not recorded', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Show unknown/ })).toBeNull()

    chooseTaking('Taking')
    await waitFor(() => expect(lastQuery()).toMatchObject({ new_patients: true, show_unknown: false }))
    expect(await screen.findByText(/Choose Taking or not recorded to add offices nobody has asked yet/)).toBeInTheDocument()

    chooseTaking('Taking or not recorded')
    await waitFor(() => expect(lastQuery()).toMatchObject({ new_patients: true, show_unknown: true }))
  })

  it('choosing from the menu turns the chip on; turning it off puts the not-recorded choice back', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    chooseTaking('Taking')
    await waitFor(() => expect(lastQuery()?.show_unknown).toBe(false))
    fireEvent.click(takingChip(true))
    await waitFor(() => expect(lastQuery()).toMatchObject({ show_unknown: true }))
    expect(lastQuery()?.new_patients).toBeUndefined()
    chooseTaking('Taking')
    await waitFor(() => expect(lastQuery()).toMatchObject({ new_patients: true, show_unknown: false }))
    expect(takingChip(true)).toBeInTheDocument()
  })

  it('Spanish spoken and Include closed offices start off and each flip their own filter', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Spanish spoken', pressed: false }))
    await waitFor(() => expect(lastQuery()?.spanish).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Include closed offices', pressed: false }))
    await waitFor(() => expect(lastQuery()?.include_closed).toBe(true))
    expect(screen.getByRole('button', { name: 'Include closed offices', pressed: true })).toBeInTheDocument()
  })

  it('Clear all puts every filter back, Taking on', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Spanish spoken', pressed: false }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0])
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(segment('Specialty')).toHaveAccessibleName('Specialty, Any')
    expect(screen.queryByRole('button', { name: 'Clear Specialty' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Spanish spoken', pressed: false })).toBeInTheDocument()
    expect(takingChip(true)).toBeInTheDocument()
  })
})

describe('The filter bar', () => {
  it('has five labeled segments, each reading its value', async () => {
    renderAt('/?specialty=Cardiology&locations=county:55133')
    const bar = screen.getByRole('group', { name: 'Filters' })
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Specialty, Cardiology' })).toBeInTheDocument())
    // The county's id reads as the list names it.
    // A set segment carries its clear button straight after it; an empty one none.
    // The intake form's order -- the name cell (its Search by choice) first,
    // then Specialty and Tags (held: Subspecialty) beside it, then Insurance, Town or county,
    // and the Patient's age last.
    await waitFor(() => expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Search by: Name', 'Specialty, Cardiology', 'Clear Specialty', 'Subspecialty, Any', 'Insurance, Any',
      'Town or county, Waukesha County', 'Clear Town or county', "Patient's age, Any age",
    ]))
  })

  it('each clear button takes its one filter off in one click: the search and the URL follow, no picker opens', async () => {
    renderAt('/?specialty=Cardiology&locations=Waukesha&insurances=3')
    await waitFor(() => expect(lastSearch()).toMatchObject({ specialty: 'Cardiology', locations: ['Waukesha'], insurances: ['Ashcombe Health'] }))

    fireEvent.click(await screen.findByRole('button', { name: 'Clear Insurance' }))
    await waitFor(() => expect(lastSearch()?.insurances).toBeUndefined())
    expect(lastSearch()).toMatchObject({ specialty: 'Cardiology', locations: ['Waukesha'] })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(segment('Insurance')).toHaveAccessibleName('Insurance, Any')
    expect(segment('Insurance')).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Clear Town or county' }))
    await waitFor(() => expect(lastSearch()?.locations).toBeUndefined())
    expect(segment('Town or county')).toHaveAccessibleName('Town or county, Anywhere')
    expect(segment('Town or county')).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Clear Specialty' }))
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(segment('Specialty')).toHaveAccessibleName('Specialty, Any')
    expect(screen.queryByRole('button', { name: /^Clear (Specialty|Insurance|Town or county)$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
  })

  it('clears Subspecialty, and the Patient\'s age through the page\'s own age clear', async () => {
    recentCombosRef.current = [{
      name: '', searchField: 'provider_name',
      specialty: ['Cardiology'], subspecialties: ['Echo'], insurances: [], locations: [],
      ageBand: 'child', spanish: false,
      newPatients: true, showUnknown: true, includeClosed: false,
    }]
    renderAt('/')
    await screen.findByText(START)
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Recent searches' })).getByRole('button', { name: /Cardiology/ }))
    await waitFor(() => expect(lastSearch()).toMatchObject({ subspecialties: ['Echo'], age_under_months: 216 }))

    fireEvent.click(screen.getByRole('button', { name: 'Clear Subspecialty' }))
    await waitFor(() => expect(lastSearch()?.subspecialties).toBeUndefined())
    expect(segment('Subspecialty')).toHaveAccessibleName('Subspecialty, Any')

    fireEvent.click(screen.getByRole('button', { name: "Clear Patient's age" }))
    await waitFor(() => expect(lastSearch()?.age_under_months).toBeUndefined())
    expect(segment("Patient's age")).toHaveAccessibleName("Patient's age, Any age")
    expect(segment("Patient's age")).toHaveFocus()
    expect(screen.queryByRole('dialog')).toBeNull()
    // Specialty is still in force.
    expect(lastSearch()?.specialty).toBe('Cardiology')
  })

  it('a typed age has a clear button too', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: "Clear Patient's age" })).toBeNull()
    fireEvent.click(segment("Patient's age"))
    fireEvent.change(screen.getByRole('textbox', { name: "Patient's age" }), { target: { value: '40' } })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(lastQuery()?.age_from_months).toBe(480))
    fireEvent.click(screen.getByRole('button', { name: "Clear Patient's age" }))
    await waitFor(() => expect(lastQuery()?.age_from_months).toBeUndefined())
    expect(segment("Patient's age")).toHaveAccessibleName("Patient's age, Any age")
  })

  it('Town or county offers its grouped list, Counties then Towns, and sends the typed id', async () => {
    renderAt('/')
    await screen.findByText(START)
    fireEvent.click(segment('Town or county'))
    const listbox = await screen.findByRole('listbox', { name: 'Town or county' })
    await waitFor(() => expect(within(listbox).getAllByRole('group').map((g) => within(g).getAllByRole('option').map((o) => o.dataset.label))).toEqual(
      [['Waukesha County'], ['Brookfield']],
    ))
    // The label is words only: the filter is sent the county's id.
    fireEvent.click(within(listbox).getByRole('option', { name: /^Waukesha County/ }))
    await waitFor(() => expect(lastQuery()?.locations).toEqual(['county:55133']))
    expect(segment('Town or county')).toHaveAccessibleName('Town or county, Waukesha County')
  })

  it('a pick in the Specialty picker searches with it', async () => {
    renderAt('/')
    await screen.findByText(START)
    fireEvent.click(segment('Specialty'))
    fireEvent.click(await screen.findByRole('button', { name: /^Cardiology/ }))
    await waitFor(() => expect(lastQuery()?.specialty).toBe('Cardiology'))
  })
})

describe('Recent', () => {
  const combo: RecentFilterCombo = {
    name: 'Riverside', searchField: 'provider_name',
    specialty: ['Cardiology'], subspecialties: [], insurances: [], locations: [],
    ageBand: 'child', spanish: false,
    newPatients: true, showUnknown: true, includeClosed: false,
  }

  it('says where searches will appear when none has been run on this computer', async () => {
    renderAt('/')
    await screen.findByText(START)
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }))
    const pop = screen.getByRole('dialog', { name: 'Recent searches' })
    expect(within(pop).getByText('last 5 on this computer')).toBeInTheDocument()
    expect(within(pop).getByText('Searches you run show here, newest first.')).toBeInTheDocument()
  })

  it('reads each entry as the search it was, and restores it on click (the band with it)', async () => {
    recentCombosRef.current = [combo]
    renderAt('/')
    await screen.findByText(START)
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }))
    const row = within(screen.getByRole('dialog', { name: 'Recent searches' })).getByRole('button', { name: /Cardiology/ })
    expect(row).toHaveTextContent('“Riverside” · Child (under 18) · Taking new patients')
    fireEvent.click(row)
    await waitFor(() =>
      expect(screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })).toHaveValue('Riverside'),
    )
    expect(segment("Patient's age")).toHaveAccessibleName("Patient's age, Child (under 18)")
    // The segment itself shows the short form, which fits beside its clear button.
    expect(segment("Patient's age")).toHaveTextContent(/Under 18$/)
  })
})

// ─── The two views ──────────────────────────────────────────────────────────

const PT = 'Physical Therapy'

const office = (id: number, over: Partial<Office> = {}): Office => ({
  id,
  provider_name: `Sample Office ${id}`,
  specialty: PT,
  subspecialty: '',
  location: 'Harbor Town',
  region: 'South County',
  phone: `262-555-01${String(id).padStart(2, '0')}`,
  fax: '',
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: false,
  closure: null,
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
  specialty_match: null,
  derived: null,
  ...over,
})

const node = (id: number, over: Partial<OfficeNode> = {}): OfficeNode => ({
  id,
  name: `Sample Node Office ${id}`,
  practice: { id: 1, name: 'Sample Rehab Partners' },
  specialty: PT,
  phone: '262-555-0182',
  fax: '',
  website: '',
  new_patients: '',
  is_closed: false,
  verified_at: null,
  match: null,
  context: false,
  location: 'Mill Town',
  address_line: '2 Sample Road',
  own_address: false,
  people: [],
  people_count: 0,
  ...over,
})

const layer = (over: Partial<LayerMatch> = {}): LayerMatch => ({
  layer: 'practice',
  id: 200,
  name: 'Sample Rehab Partners',
  kind: 'practice',
  group: { id: 20, name: 'Sample Coast Health' },
  place: null,
  match: { tier: 3, reason: 'practice_label', label: PT, people: [], people_count: 0 },
  offices: [node(300, { context: true, name: 'Sample Coast Office' })],
  offices_total: 1,
  offices_in_results: 0,
  ...over,
})

const groupEntry: DirectoryEntry = {
  kind: 'group',
  best_tier: 0,
  office_matches: 1,
  group: { id: 10, name: 'Sample Health Group', kind: 'health_system', website: '', matched_alias: null, match: null, context_total: 0 },
  practice_matches: [],
  places: [
    {
      id: 30, name: 'Sample Tower', kind: 'building', address_line: '1 Test Way', town: 'Harbor Town', state: 'WI',
      postal_code: '53000', website: '', match: null, context_total: 0,
      offices: [node(100, { match: { tier: 0, reason: 'main', label: PT, people: [], people_count: 0 } })],
    },
  ],
  offices: [],
  office: null,
}

describe('The view switch: By group (default) and Every office', () => {
  it('is one switch, By group · Every office, in place of Organizations · Practices · Offices', async () => {
    renderAt('/?specialty=Cardiology')
    const control = await screen.findByRole('radiogroup', { name: 'Show results' })
    expect(within(control).getAllByRole('radio').map((r) => r.textContent)).toEqual(['By group', 'Every office'])
    expect(within(control).getByRole('radio', { name: 'Every office' })).toHaveAttribute('aria-checked', 'true')
  })

  it('an account that never chose opens on By group, from GET /directory/search', async () => {
    storedView(undefined)
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(directorySearch).toHaveBeenCalled())
    expect(listOffices).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: 'By group' })).toHaveAttribute('aria-checked', 'true')
  })

  it.each([['organization'], ['practice']] as const)('an old stored %s reads as By group', async (stored) => {
    storedView(stored)
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(directorySearch).toHaveBeenCalled())
    expect(listOffices).not.toHaveBeenCalled()
  })

  it('persists the choice in ui_prefs.search_group_by: By group as organization, Every office as office (none)', async () => {
    renderAt('/?specialty=Cardiology')
    fireEvent.click(await screen.findByRole('radio', { name: 'By group' }))
    expect(setView).toHaveBeenLastCalledWith('organization')
    await waitFor(() => expect(directorySearch).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('radio', { name: 'Every office' }))
    expect(setView).toHaveBeenLastCalledWith('office')
  })
})

/** Watches the page while `run` happens: true when "No offices match" was
 *  ever put on screen, even for one commit that the next one replaced. */
async function everShowedEmpty(run: () => void | Promise<void>) {
  const seen: Node[] = []
  const watch = new MutationObserver((records) => records.forEach((r) => seen.push(...r.addedNodes)))
  watch.observe(document.body, { childList: true, subtree: true })
  await run()
  watch.takeRecords().forEach((r) => seen.push(...r.addedNodes))
  watch.disconnect()
  return seen.some((n) => n.textContent?.includes('No offices match'))
}

/** The results' loading rows (ui/Skeleton), drawn while a search is out. */
const loadingRows = () => document.querySelector('[data-tour="results"] .skel-rows')

describe('Switching the view never flashes the empty search', () => {
  it('By group to Every office: the loading rows hold until the offices arrive', async () => {
    storedView('organization')
    directorySearch.mockResolvedValue({ rows: [groupEntry], total: 1, siteTotal: 1 })
    let answer: (page: { rows: Office[]; total: number }) => void = () => {}
    listOffices.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    renderAt('/?specialty=Cardiology')
    await screen.findByText('GROUP Sample Health Group')
    const flashed = await everShowedEmpty(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Every office' }))
      await act(async () => {})
    })
    expect(flashed).toBe(false)
    expect(loadingRows()).not.toBeNull()
    await act(async () => answer({ rows: [office(1)], total: 1 }))
    expect(await screen.findByText('Sample Office 1')).toBeInTheDocument()
    expect(screen.queryByText('No offices match')).toBeNull()
  })

  it('Every office to By group: the loading rows hold until the groups arrive', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    let answer: (page: { rows: DirectoryEntry[]; total: number; siteTotal: number }) => void = () => {}
    directorySearch.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    renderAt('/?specialty=Cardiology')
    await screen.findByText('Sample Office 1')
    const flashed = await everShowedEmpty(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'By group' }))
      await act(async () => {})
    })
    expect(flashed).toBe(false)
    expect(loadingRows()).not.toBeNull()
    await act(async () => answer({ rows: [groupEntry], total: 1, siteTotal: 1 }))
    expect(await screen.findByText('GROUP Sample Health Group')).toBeInTheDocument()
  })

  it('still says "No offices match" once the new view answers with none', async () => {
    storedView('organization')
    directorySearch.mockResolvedValue({ rows: [groupEntry], total: 1, siteTotal: 1 })
    renderAt('/?specialty=Cardiology')
    await screen.findByText('GROUP Sample Health Group')
    fireEvent.click(screen.getByRole('radio', { name: 'Every office' }))
    expect(await screen.findByText('No offices match')).toBeInTheDocument()
    expect(loadingRows()).toBeNull()
  })
})

describe('By group', () => {
  it('reads GET /directory/search, draws the tree, and counts groups and offices', async () => {
    storedView('organization')
    directorySearch.mockResolvedValue({ rows: [groupEntry], total: 1, siteTotal: 1 })
    renderAt('/?specialty=Cardiology')
    expect(await screen.findByText('GROUP Sample Health Group')).toBeInTheDocument()
    expect(directorySearch.mock.calls[0][0]).toMatchObject({ specialty: 'Cardiology' })
    // Its layer results are nodes in the tree, not a block.
    expect(directoryLayerMatches).not.toHaveBeenCalled()
    // One form on the line and in the fax header line.
    expect(screen.getByText((_, el) => el?.tagName === 'P' && /^1 office in 1 group, \d+ taking new patients$/.test(el.textContent ?? ''))).toBeInTheDocument()
  })

  it('names both kinds when groups and an office with no group mix', async () => {
    storedView('organization')
    const lone: DirectoryEntry = {
      kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], offices: [],
      office: node(101, { name: 'Sample Lone Office' }),
    }
    directorySearch.mockResolvedValue({ rows: [groupEntry, lone], total: 2, siteTotal: 2 })
    renderAt('/?specialty=Cardiology')
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && /^2 offices in 1 group and 1 on its own, \d+ taking new patients$/.test(el.textContent ?? ''))).toBeInTheDocument()
  })

  it('reads the two kinds together when a mixed list runs over pages', async () => {
    storedView('organization')
    const lone: DirectoryEntry = {
      kind: 'office', best_tier: 0, office_matches: 1, group: null, practice_matches: [], places: [], offices: [],
      office: node(101, { name: 'Sample Lone Office' }),
    }
    directorySearch.mockResolvedValue({ rows: [groupEntry, lone], total: 30, siteTotal: 41 })
    renderAt('/?specialty=Cardiology')
    // Taking is counted on the page, so a paged list leaves it out.
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === '41 offices · showing 1–2 of 30 groups and offices on their own')).toBeInTheDocument()
  })

  it('opens a place in the record drawer, and an office in the office record', async () => {
    storedView('organization')
    directorySearch.mockResolvedValue({ rows: [groupEntry], total: 1, siteTotal: 1 })
    renderAt('/?specialty=Cardiology')
    fireEvent.click(await screen.findByRole('link', { name: 'Sample Tower' }))
    expect(await screen.findByText('RECORD_PANEL place 30')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Sample Node Office 100' }))
    expect(await screen.findByText('OFFICE_PANEL 100')).toBeInTheDocument()
    expect(screen.queryByText(/RECORD_PANEL/)).toBeNull()
  })
})

describe('Every office, with the layer block', () => {
  it('fetches /offices and /directory/layer-matches together, and puts the block above the cards on page 1', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    directoryLayerMatches.mockResolvedValue({ rows: [layer()], total: 1 })
    renderAt('/?specialty=Physical+Therapy')
    await waitFor(() => expect(directoryLayerMatches).toHaveBeenCalled())
    expect(directoryLayerMatches.mock.calls[0][0]).toMatchObject({ specialty: PT })
    const block = await screen.findByText('LAYERS 1 page-1')
    const card = screen.getByText('Sample Office 1')
    expect(block.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText((_, el) => el?.tagName === 'P' && /^1 office, \d+ taking new patients · 1 practice$/.test(el.textContent ?? ''))).toBeInTheDocument()
  })

  it('says "other results" for a mix of layers', async () => {
    listOffices.mockResolvedValue({ rows: [office(1), office(2)], total: 2 })
    directoryLayerMatches.mockResolvedValue({
      rows: [layer(), layer({ layer: 'place', id: 201, name: 'Sample Annex', kind: 'building' })], total: 2,
    })
    renderAt('/?specialty=Physical+Therapy')
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && /^2 offices, \d+ taking new patients · 2 other results$/.test(el.textContent ?? ''))).toBeInTheDocument()
  })

  it('pages the cards and keeps the block to page 1, fetched once', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 250 })
    directoryLayerMatches.mockResolvedValue({ rows: [layer()], total: 1 })
    renderAt('/?specialty=Physical+Therapy')
    await screen.findByText('LAYERS 1 page-1')
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByText('LAYERS 1 later-page')).toBeInTheDocument()
    expect(directoryLayerMatches).toHaveBeenCalledTimes(1)
  })

  it('reads plainly with no layer result', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    renderAt('/?specialty=Physical+Therapy')
    await screen.findByText('Sample Office 1')
    await waitFor(() => expect(directoryLayerMatches).toHaveBeenCalled())
    expect(screen.queryByTestId('layers')).toBeNull()
    expect(screen.getByText((_, el) => el?.tagName === 'P' && /^1 office, \d+ taking new patients$/.test(el.textContent ?? ''))).toBeInTheDocument()
  })

  it('is not fetched without a specialty, and a failed layer call never costs the cards', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    renderAt('/?locations=Brookfield')
    await screen.findByText('Sample Office 1')
    expect(directoryLayerMatches).not.toHaveBeenCalled()
    cleanup()
    directoryLayerMatches.mockRejectedValue(new Error('down'))
    renderAt('/?specialty=Physical+Therapy')
    expect(await screen.findByText('Sample Office 1')).toBeInTheDocument()
    expect(screen.queryByText('The search didn’t finish')).toBeNull()
  })

  it("an office's name (a link to its record) opens the office record in the drawer", async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    renderAt('/?specialty=Physical+Therapy')
    const name = await screen.findByRole('link', { name: 'Sample Office 1, Harbor Town' })
    expect(name).toHaveAttribute('href', '/offices/1')
    fireEvent.click(name)
    expect(await screen.findByText('OFFICE_PANEL 1')).toBeInTheDocument()
  })
})

describe('The name box: office, practice or doctor', () => {
  const box = () => screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })

  it('has the search placeholder, and its Search by choice lists the five fields', async () => {
    renderAt('/')
    // The intake form's first cell, "Office or doctor"
    // over "Type a name"; the box's name stays the field's whole sentence.
    expect(box()).toHaveAttribute('placeholder', 'Type a name')
    expect(screen.getByText('Office or doctor')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search by: Name' }))
    const menu = screen.getByRole('dialog', { name: 'Search by' })
    expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual(
      ['Name', 'Doctor or NPI', 'Phone', 'Fax', 'Shared notes'],
    )
    fireEvent.click(within(menu).getByRole('button', { name: 'Doctor or NPI' }))
    const doctor = screen.getByRole('searchbox', { name: 'Find a doctor by name or NPI' })
    fireEvent.change(doctor, { target: { value: 'Sample' } })
    await waitFor(() => expect(lastQuery()).toMatchObject({ name: 'Sample', search_field: 'person' }))
  })

  it('a name no office or practice has is tried on the doctors (search_field=person), and says so', async () => {
    listOffices.mockImplementation((f) =>
      Promise.resolve(f.search_field === 'person' ? { rows: [office(7)], total: 1 } : { rows: [], total: 0 }))
    renderAt('/')
    fireEvent.change(box(), { target: { value: 'Choudhary' } })
    expect(await screen.findByText('Sample Office 7')).toBeInTheDocument()
    const fields = listOffices.mock.calls.map(([f]) => f.search_field)
    expect(fields.slice(-2)).toEqual(['provider_name', 'person'])
    expect(screen.getByText(/No office or practice is named “Choudhary”/)).toBeInTheDocument()
  })

  it('a ten-digit number is an NPI, sent to the people at once', async () => {
    renderAt('/')
    fireEvent.change(box(), { target: { value: '9639391741' } })
    await waitFor(() => expect(lastQuery()).toMatchObject({ name: '9639391741', search_field: 'person' }))
    expect(listOffices.mock.calls.every(([f]) => f.search_field !== 'provider_name')).toBe(true)
  })
})

describe('Export these results', () => {
  async function exportedCsv(): Promise<string> {
    let captured: Blob | null = null
    const create = vi.fn((b: Blob) => { captured = b; return 'blob:x' })
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = create as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Export these results' }))
      await waitFor(() => expect(create).toHaveBeenCalled())
    } finally {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      click.mockRestore()
    }
    return (captured as unknown as Blob).text()
  }

  it('is one button with one label, and writes each reason, the layer offices and the derived values', async () => {
    listOffices.mockResolvedValue({
      rows: [
        office(1, {
          specialty: 'PT/OT', specialty_match: { tier: 0, reason: 'main', label: 'PT/OT', people: [], people_count: 0 },
          ages_text: 'Children under 18 · Adults 65 and over',
        }),
        office(2, { specialty_match: { tier: 0, reason: 'main', label: PT, people: [], people_count: 0 } }),
        office(3, { specialty_match: { tier: 1, reason: 'office_label', label: PT, people: [], people_count: 0 } }),
        office(4, { specialty_match: { tier: 1, reason: 'listed', label: 'PT', people: [], people_count: 0 } }),
        office(5, { specialty_match: { tier: 2, reason: 'person_label', label: PT, people: ['Dr. Sample'], people_count: 1 } }),
        office(6, {
          specialty: '', location: '', region: '',
          derived: { specialty: PT, town: 'Mill Town', region: 'Racine' },
          specialty_match: { tier: 0, reason: 'main', label: PT, people: [], people_count: 0 },
        }),
      ],
      total: 6,
    })
    directoryLayerMatches.mockResolvedValue({ rows: [layer()], total: 1 })
    renderAt('/?specialty=Physical+Therapy')
    await screen.findByText('LAYERS 1 page-1')
    expect(screen.getAllByRole('button', { name: /Export/ })).toHaveLength(1)

    const lines = (await exportedCsv()).split('\n')
    expect(lines[0]).toBe('Office Name,Specialty,Subspecialty,Location,Region,Phone,New Patients,Ages seen,Spanish,Why listed')
    const byId = (n: number) => lines.find((l) => l.startsWith(`"Sample Office ${n}"`))!
    expect(byId(1)).toContain('"Main specialty (PT/OT)"')
    expect(byId(2)).toContain('"Main specialty"')
    expect(byId(3)).toContain(`"Labelled ${PT}"`)
    expect(byId(4)).toContain('"Listed as PT"')
    expect(byId(5)).toContain('"Through Dr. Sample"')
    expect(byId(6)).toBe(`"Sample Office 6","${PT}","","Mill Town","Racine","262-555-0106","accepted","Ages not recorded","unknown","Main specialty"`)
    expect(byId(1)).toContain('"Children under 18 · Adults 65 and over"')
    const layerLine = lines.find((l) => l.startsWith('"Sample Coast Office"'))!
    expect(layerLine).toContain('"Offered by Sample Rehab Partners; no specific office listed."')
  })

  it('By group exports the matched and context offices, and the group\'s offices with no place', async () => {
    storedView('organization')
    const withContext: DirectoryEntry = {
      ...groupEntry,
      group: { ...groupEntry.group!, match: { tier: 3, reason: 'group_label', label: PT, people: [], people_count: 0 } },
      places: [
        {
          ...groupEntry.places[0],
          match: { tier: 3, reason: 'place_label', label: PT, people: [], people_count: 0 },
          offices: [...groupEntry.places[0].offices, node(101, { context: true, name: 'Sample Context Office', practice: null })],
        },
      ],
      offices: [node(102, { context: true, name: 'Sample Placeless Office', practice: null })],
    }
    directorySearch.mockResolvedValue({ rows: [withContext], total: 1, siteTotal: 3 })
    renderAt('/?specialty=Physical+Therapy')
    await screen.findByText('GROUP Sample Health Group')
    const lines = (await exportedCsv()).split('\n')
    expect(lines.find((l) => l.startsWith('"Sample Node Office 100"'))).toContain('"Main specialty"')
    expect(lines.find((l) => l.startsWith('"Sample Context Office"'))).toContain(
      '"Offered by Sample Tower; no specific office listed."',
    )
    expect(lines.find((l) => l.startsWith('"Sample Placeless Office"'))).toContain(
      '"Offered by Sample Health Group; no specific office listed."',
    )
  })
})

describe('Export', () => {
  it('renders Export and registers export-csv', async () => {
    listOffices.mockResolvedValue({ rows: [office(1)], total: 1 })
    const { paletteRef } = renderAt('/?specialty=Physical+Therapy')
    await screen.findByText('Sample Office 1')
    // Wait for the control itself rather than assume it has rendered by now
    // (it follows the results by a render; under load the assumption failed).
    expect(await screen.findByRole('button', { name: 'Export these results' })).toBeInTheDocument()
    await waitFor(() =>
      expect(paletteRef.current.actions?.find((a) => a.id === 'export-csv')?.label).toBe('Export these results'),
    )
  })
})

// ─── The patient's age ───

// The age's assertions read the search itself (lastSearch): its empty
// answer's drop-a-filter reads follow at once, since a search's loading
// state is set in the background, so the very
// last call is one of those -- the age there is dropped on purpose.
function openAge() {
  if (!screen.queryByRole('textbox', { name: "Patient's age" })) fireEvent.click(segment("Patient's age"))
}

function typeAge(value: string) {
  openAge()
  fireEvent.change(screen.getByRole('textbox', { name: "Patient's age" }), { target: { value } })
}

function chooseUnit(unit: 'years' | 'months') {
  openAge()
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Age unit' })).getByRole('radio', { name: unit }))
}

function chooseBand(label: 'Child (under 18)' | 'Adult (18 and over)') {
  openAge()
  fireEvent.click(screen.getByRole('button', { name: label }))
}

const ageValue = () => segment("Patient's age").getAttribute('aria-label')?.replace("Patient's age, ", '')

describe("The Patient's age segment", () => {
  it('sends a whole year as [12Y, 12Y+12) and reads it on the segment', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    typeAge('7')
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 84, age_under_months: 96 }))
    expect(lastSearch()).not.toHaveProperty('pedi_only')
    expect(lastSearch()).not.toHaveProperty('adult_only')
    expect(ageValue()).toBe('Age 7')
  })

  it('never rounds: 17 is [204, 216), and a decimal is refused in plain words', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    typeAge('17')
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 204, age_under_months: 216 }))
    typeAge('17.9')
    expect(await screen.findByText('Enter whole years (for example 17), or months for a child under 3 (for example 20).')).toBeInTheDocument()
    // The search itself (an empty answer also reads the drop-a-filter
    // counts, one filter fewer each, with no sort).
    await waitFor(() => expect(lastSearch()?.age_from_months).toBeUndefined())
    expect(ageValue()).toBe('Check the age')
  })

  it('asks for months for a child under 3, and sends months as [a, a+1)', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    typeAge('2')
    expect(await screen.findByText('For a child under 3, enter the age in months (for example 20).')).toBeInTheDocument()
    expect(lastSearch()?.age_from_months).toBeUndefined()
    chooseUnit('months')
    typeAge('20')
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 20, age_under_months: 21 }))
    expect(ageValue()).toBe('Age 20 months')
    typeAge('40')
    expect(await screen.findByText('From age 3 up, enter the age in years.')).toBeInTheDocument()
  })

  it('clamps 90 and over to "90 or older": no exact age reaches the query', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    typeAge('97')
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(1080))
    expect(lastSearch()?.age_under_months).toBeUndefined()
    expect(ageValue()).toBe('Age 90 or older')
    const everything = JSON.stringify(listOffices.mock.calls)
    expect(everything).not.toContain('97')
    expect(everything).not.toContain('1164')
  })

  it('an age on its own is a search, and Clear empties it', async () => {
    renderAt('/')
    await screen.findByText(START)
    typeAge('7')
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 84 }))
    // The picker's own Clear (the segment's round clear button has the same name).
    fireEvent.click(within(screen.getByRole('dialog', { name: "Patient's age" })).getByRole('button', { name: "Clear Patient's age" }))
    expect(ageValue()).toBe('Any age')
    expect(await screen.findByText(START)).toBeInTheDocument()
  })
})

describe('Child and Adult', () => {
  it('Child sends [0, 216) and Adult sends 216 alone, one at a time', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    chooseBand('Child (under 18)')
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 0, age_under_months: 216 }))
    expect(ageValue()).toBe('Child (under 18)')

    chooseBand('Adult (18 and over)')
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(216))
    expect(lastSearch()?.age_under_months).toBeUndefined()
    expect(ageValue()).toBe('Adult (18 and over)')
  })

  it('typing an age lets go of the choice, and a choice clears the box', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    chooseBand('Adult (18 and over)')
    typeAge('30')
    expect(screen.getByRole('button', { name: 'Adult (18 and over)', pressed: false })).toBeInTheDocument()
    chooseBand('Child (under 18)')
    openAge()
    expect(screen.getByRole('textbox', { name: "Patient's age" })).toHaveValue('')
  })

  it('saves the band only, never an exact age', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    chooseBand('Child (under 18)')
    expect((saveButtonProps.current!.currentPayload as SavedFilterPayload).age_band).toBe('child')
    typeAge('7')
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(84))
    const payload = saveButtonProps.current!.currentPayload as SavedFilterPayload
    expect(payload.age_band).toBeNull()
    const saved = JSON.stringify(payload)
    expect(saved).not.toContain('pedi_only')
    expect(saved).not.toContain('adult_only')
    expect(saved).not.toContain('age_from_months')
    expect(saved).not.toMatch(/"7"|:7\b|84/)
  })

  it('a Recent entry keeps the band only', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    typeAge('7')
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(84))
    await waitFor(() => expect(updateSettings).toHaveBeenCalled())
    for (const [patch] of updateSettings.mock.calls) {
      for (const combo of (patch.recentFilterCombos ?? []) as Record<string, unknown>[]) {
        expect(combo.ageBand).toBeNull()
        expect(JSON.stringify(combo)).not.toMatch(/"7"|84/)
      }
    }
  })
})

describe('Saved searches', () => {
  const saved = (filters: Partial<SavedFilterPayload>): SavedFilter => ({
    id: 5, name: 'Sample saved search', created_at: '2026-09-01T00:00:00Z',
    filters: {
      name: '', specialty: ['Cardiology'], subspecialties: [], insurances: [], locations: [],
      spanish: false, new_patients: true, show_unknown: true, ...filters,
    } as SavedFilterPayload,
  })

  it('Save this search is offered only once something is set', async () => {
    renderAt('/')
    await screen.findByText(START)
    // With nothing set, Save is left out (no disabled button alone on a row).
    expect(saveButtonProps.current).toBeNull()
    cleanup()
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(saveButtonProps.current!.canSave).toBe(true))
  })

  it('old pedi_only reads as Child, adult_only as Adult', async () => {
    renderAt('/')
    await screen.findByTestId('saved-menu')
    act(() => savedMenuProps.current!.onApply(saved({ pedi_only: true })))
    await waitFor(() => expect(lastSearch()).toMatchObject({ age_from_months: 0, age_under_months: 216 }))
    expect(ageValue()).toBe('Child (under 18)')
    act(() => savedMenuProps.current!.onApply(saved({ adult_only: true })))
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(216))
    expect(ageValue()).toBe('Adult (18 and over)')
    expect(toastFn).not.toHaveBeenCalled()
  })

  it('both old flags together are dropped, with one plain note', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    act(() => savedMenuProps.current!.onApply(saved({ pedi_only: true, adult_only: true })))
    await waitFor(() => expect(toastFn).toHaveBeenCalled())
    expect(lastSearch()).toMatchObject({ specialty: 'Cardiology' })
    for (const [filters] of listOffices.mock.calls) {
      expect(filters).not.toHaveProperty('age_from_months', expect.anything())
    }
    expect(ageValue()).toBe('Any age')
    expect(toastFn).toHaveBeenCalledTimes(1)
    expect(toastFn.mock.calls[0][0].title).toBe(
      'This saved search asked for children and adults at once, which matched nothing. The age filter was removed.',
    )
    expect(toastFn.mock.calls[0][0].title).not.toMatch(/pedi/i)
  })

  it('a typed age on top of a saved search reads as a change to it', async () => {
    const { api } = await import('../lib/api') as unknown as { api: { listSavedFilters: ReturnType<typeof vi.fn> } }
    const filter = saved({})
    api.listSavedFilters.mockResolvedValueOnce([filter])
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    act(() => savedMenuProps.current!.onApply(filter))
    await waitFor(() => expect(savedMenuProps.current!.hasUnsavedChanges).toBe(false))
    typeAge('7')
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(84))
    await waitFor(() => expect(savedMenuProps.current!.hasUnsavedChanges).toBe(true))
  })

  it('a saved band applies as its choice', async () => {
    renderAt('/')
    await screen.findByTestId('saved-menu')
    act(() => savedMenuProps.current!.onApply(saved({ age_band: 'adult' })))
    await waitFor(() => expect(lastSearch()?.age_from_months).toBe(216))
  })
})

describe('Age sections from age_match, in plain words', () => {
  it("draws one section heading before each tier, the matches first, in the server's order", async () => {
    listOffices.mockResolvedValue({
      rows: [
        office(1, { age_match: 'match' }),
        office(2, { age_match: 'likely', age_match_text: 'Sees children · ages not confirmed' }),
        office(3, { age_match: 'likely', age_match_text: 'Sees children · ages not confirmed' }),
        office(4, { age_match: 'partial', age_match_text: 'Sees part of this age group' }),
        office(5, { age_match: 'via_clinician', age_match_text: 'Through Dr. Sample · confirm at this office' }),
        office(6, { age_match: 'clinician_conflict' }),
        office(7, { age_match: 'not_recorded' }),
        office(8, { age_match: 'marked_not_pediatric' }),
      ],
      total: 8,
    })
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())
    chooseBand('Child (under 18)')
    const expected = [
      'Confirmed for this age',
      'Sees children, ages not confirmed',
      'Sees part of this age group',
      'A clinician here sees this age. Confirm with the office.',
      'A clinician here sees this age; the office lists different ages',
      'Ages not recorded, call to check',
      "Doesn't see children (ages not confirmed)",
    ]
    const sectionHeadings = () => [...document.querySelectorAll('[data-age-tier] h2')]
    await waitFor(() => expect(sectionHeadings().map((d) => d.textContent)).toEqual(expected))
    const order = [
      expected[0], 'Sample Office 1', expected[1], 'Sample Office 2', 'Sample Office 3', expected[2], 'Sample Office 4',
      expected[3], 'Sample Office 5', expected[4], 'Sample Office 6', expected[5], 'Sample Office 7',
      expected[6], 'Sample Office 8',
    ]
    const headings = sectionHeadings()
    const nodes = order.map((t) =>
      t.startsWith('Sample Office') ? screen.getByText(t) : headings.find((d) => d.textContent === t)!)
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('reads the adult wording on an adult query, and draws nothing without an age', async () => {
    listOffices.mockResolvedValue({
      rows: [office(1, { age_match: 'likely', age_match_text: 'Does not see children · ages not confirmed' })],
      total: 1,
    })
    renderAt('/?specialty=Cardiology')
    await screen.findByText('Sample Office 1')
    expect(screen.queryByRole('heading', { name: 'Does not see children, ages not confirmed' })).toBeNull()
    chooseBand('Adult (18 and over)')
    expect(await screen.findByRole('heading', { name: 'Does not see children, ages not confirmed' })).toBeInTheDocument()
  })

  it('By group sends the age parameters to /directory/search too', async () => {
    storedView('organization')
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(directorySearch).toHaveBeenCalled())
    chooseBand('Child (under 18)')
    await waitFor(() => expect(directorySearch).toHaveBeenCalledWith(
      expect.objectContaining({ age_from_months: 0, age_under_months: 216 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    ))
    chooseBand('Adult (18 and over)')
    await waitFor(() => {
      const [filters] = directorySearch.mock.calls.at(-1)!
      expect((filters as { age_from_months?: number }).age_from_months).toBe(216)
    })
    const [lastFilters] = directorySearch.mock.calls.at(-1)!
    expect((lastFilters as { age_under_months?: number }).age_under_months).toBeUndefined()
  })
})
