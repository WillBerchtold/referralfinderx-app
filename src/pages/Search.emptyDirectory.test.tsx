import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { FilterCounts, Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import { FaxLineContext, type FaxLineSay } from '../components/faxLine'

// The empty directory's filter
// counts (and none once a search is on), Add an office before a search for
// Basic and up, the empty result's drop-a-filter counts, and the fax header
// line's words and live count. Every name here is synthetic.

const plans = [{ id: 3, name: 'Ashcombe Health', sort_order: 1 }, { id: 4, name: 'Tarnwell Health', sort_order: 2 }]

const COUNTS: FilterCounts = {
  insurances: [{ value: 'Ashcombe Health', count: 12 }, { value: 'Tarnwell Health', count: 1 }],
  towns: [{ value: 'Twin Lakes', count: 4 }],
  counties: [{ value: 'Kenosha', count: 9 }],
  // The specialties route says 10 (every office); the empty directory under
  // the page's toggles holds 7.
  specialties: [{ value: 'Cardiology', count: 7 }],
  new_patients: 30,
  // the offices recorded as taking, read in the same answer
  new_patients_taking: 30,
  spanish: 1,
  include_closed: 2,
}

const { listOffices, directorySearch, directoryFilterCounts, profileRef, wizardOpen, listImportState } = vi.hoisted(() => ({
  listImportState: vi.fn(() => Promise.resolve({ offices: 12, can_load: true, towns_loaded: true, states: ['WI'] })),
  listOffices: vi.fn((_filters: Record<string, unknown>) => Promise.resolve({ rows: [] as Office[], total: 0 })),
  directorySearch: vi.fn((_filters: object) => Promise.resolve({ rows: [] as unknown[], total: 0, siteTotal: 0 })),
  directoryFilterCounts: vi.fn((_q: object) => Promise.resolve(null as unknown)),
  profileRef: { current: { role: 'staff', ui_prefs: { search_group_by: 'none' } } as Record<string, unknown> },
  wizardOpen: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve(plans)),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'county:55059', kind: 'county', label: 'Kenosha County', state: 'WI', count: 2 }, { id: 'town:5505977000', kind: 'town', label: 'Twin Lakes', state: 'WI', count: 2 }], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices,
    directorySearch,
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    directoryFilterCounts,
    listImportState,
  },
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: profileRef.current }),
  // The real ladder: Lite, Basic (staff), Advanced (steward), Master (owner).
  hasRole: (p: { role?: string } | null, min: string) => {
    const ladder = ['lite', 'staff', 'steward', 'owner']
    return ladder.indexOf(p?.role ?? '') >= ladder.indexOf(min)
  },
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }), visibleColumnDefs: () => [] }
})
vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchViewPref: () => ({ view: 'office', setView: vi.fn() }),
  useSearchLayoutPref: () => ({ layout: 'list', setLayout: vi.fn() }),
}))
vi.mock('./OfficeDetailPanel', () => ({ default: () => null }))
vi.mock('./directory/DirectoryRecordPanel', () => ({ default: () => null }))
vi.mock('./directory/LayerResults', () => ({ default: () => null }))
vi.mock('./OfficeWizard', () => ({
  default: ({ open }: { open: boolean }) => {
    if (open) wizardOpen()
    return null
  },
}))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({ default: () => null, SaveSearchButton: () => null }))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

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

const START = 'Pick a specialty to start, or open Recent or Saved.'
const office = (id: number): Office => ({
  id, provider_name: `Sample Clinic ${id}`, specialty: 'Cardiology', subspecialty: '', location: 'Twin Lakes', region: 'Kenosha',
  phone: '2625550100', fax: '2625550101', new_patients: 'accepted', pedi: 'unknown', spanish: 'unknown', booking_delay: '',
  notes: '', website: '', is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
})

afterEach(() => {
  cleanup()
  listOffices.mockReset()
  listOffices.mockResolvedValue({ rows: [], total: 0 })
  directoryFilterCounts.mockReset()
  directoryFilterCounts.mockResolvedValue(null)
  wizardOpen.mockReset()
  listImportState.mockClear()
  listImportState.mockResolvedValue({ offices: 12, can_load: true, towns_loaded: true, states: ['WI'] })
  profileRef.current = { role: 'staff', ui_prefs: { search_group_by: 'none' } }
  said.current = null
})

describe('the empty directory: every filter says how many offices it finds', () => {
  it('reads the counts once, under the page’s own Taking modifier, and paints "Spanish spoken · 1 office"', async () => {
    directoryFilterCounts.mockResolvedValue(COUNTS)
    renderAt('/')
    expect(await screen.findByRole('button', { name: /^Spanish spoken\s·\s1 office$/ })).toHaveAttribute('aria-pressed', 'false')
    // The figure that holds only the offices recorded as taking comes in the
    // same answer (`new_patients_taking`), so the call count is one; unknown is never counted as taking.
    expect(directoryFilterCounts).toHaveBeenCalledTimes(1)
    expect(directoryFilterCounts.mock.calls[0][0]).toEqual({ new_patients: true, show_unknown: true, include_closed: false })
    expect(screen.getByRole('button', { name: /^Taking new patients\s·\s30 offices/ })).toBeInTheDocument()
    // Include closed counts the closed offices it would add.
    expect(screen.getByRole('button', { name: /^Include closed offices\s·\s2 offices$/ })).toBeInTheDocument()
    expect(listOffices).not.toHaveBeenCalled()
  })

  it('under "Taking or not recorded" the chip says the taking offices and the not-recorded ones in their own words; under "Taking" only the taking ones', async () => {
    // The route's Taking figure under "or not recorded" holds the 4 offices nobody has asked as well; the taking
    // figure beside it does not.
    directoryFilterCounts.mockImplementation((q: { show_unknown?: boolean }) =>
      Promise.resolve({ ...COUNTS, new_patients: q.show_unknown === false ? 30 : 34, new_patients_taking: 30 }))
    renderAt('/')
    const chip = await screen.findByRole('button', { name: /^Taking new patients\s·\s30 offices\s·\s4 not recorded$/ })
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /34/ })).toBeNull()
    // the fax header line says the taking figure, as the chip does
    await waitFor(() => expect(said.current?.count?.n).toBe(30))
    // "Taking" alone: one read under the new toggles, and the chip says the 30 and nothing more
    fireEvent.click(screen.getByRole('button', { name: 'Which offices count as taking' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Taking\s*Only offices recorded as taking new patients/ }))
    expect(await screen.findByRole('button', { name: /^Taking new patients\s·\s30 offices$/ })).toBeInTheDocument()
    expect(directoryFilterCounts).toHaveBeenCalledTimes(2)
    expect(directoryFilterCounts.mock.calls[1][0]).toEqual({ new_patients: true, show_unknown: false, include_closed: false })
  })

  it('the pickers show the empty-directory counts: plans, towns, counties and specialties; never the specialties route’s', async () => {
    directoryFilterCounts.mockResolvedValue(COUNTS)
    renderAt('/')
    await screen.findByRole('button', { name: /^Spanish spoken\s·\s1 office$/ })
    fireEvent.click(screen.getByRole('button', { name: /^Insurance, / }))
    const ashcombe = await screen.findByRole('button', { name: /^Ashcombe Health/ })
    expect(ashcombe).toHaveTextContent('12')
    // Specialty is counted by the filter-counts
    // read, under the page's toggles. The specialties route counts every
    // office whatever they are, so its 10 is never shown.
    fireEvent.click(screen.getByRole('button', { name: /^Specialty, / }))
    const cardiology = await screen.findByRole('button', { name: /^Cardiology/ })
    expect(cardiology).toHaveTextContent('7')
    expect(cardiology).not.toHaveTextContent('10')
  })

  it('an answer without specialties (an older API) leaves the Specialty rows without a count', async () => {
    const { specialties: _gone, ...older } = COUNTS
    directoryFilterCounts.mockResolvedValue(older)
    renderAt('/')
    await screen.findByRole('button', { name: /^Spanish spoken\s·\s1 office$/ })
    fireEvent.click(screen.getByRole('button', { name: /^Specialty, / }))
    const row = await screen.findByRole('button', { name: 'Cardiology' })
    expect(row).not.toHaveTextContent(/\d/)
  })

  it('once any criterion is on, every count goes -- the chips, the plans and the specialty -- and none is read again', async () => {
    directoryFilterCounts.mockResolvedValue(COUNTS)
    renderAt('/')
    fireEvent.click(await screen.findByRole('button', { name: /^Spanish spoken\s·\s1 office$/ }))
    expect(await screen.findByRole('button', { name: 'Spanish spoken', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Include closed offices' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Taking new patients or not recorded' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Specialty, / }))
    const row = await screen.findByRole('button', { name: 'Cardiology' })
    expect(row).not.toHaveTextContent('10')
    expect(row).not.toHaveTextContent('7')
    // the empty directory's one read (the taking-only figure comes in the same answer), none after
    expect(directoryFilterCounts).toHaveBeenCalledTimes(1)
  })

  it('a read that fails, or an answer without a count, draws no count (never "0 offices")', async () => {
    directoryFilterCounts.mockRejectedValue(new Error('down'))
    renderAt('/')
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spanish spoken' })).toBeInTheDocument()
    expect(screen.queryByText(/0 offices/)).toBeNull()
  })
})

describe('Add an office before a search', () => {
  it('Basic and up see "Can’t find the office you need? Add an office" on the empty page, before any criterion', async () => {
    renderAt('/')
    const start = await screen.findByText(START)
    const box = start.closest('.es') as HTMLElement
    expect(box).toHaveTextContent('Can’t find the office you need? Add an office')
    fireEvent.click(within(box).getByRole('button', { name: 'Add an office' }))
    await waitFor(() => expect(wizardOpen).toHaveBeenCalled())
  })

  it('Lite does not', async () => {
    profileRef.current = { role: 'lite', ui_prefs: { search_group_by: 'none' } }
    renderAt('/')
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(screen.queryByText(/Can’t find the office you need\?/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add an office' })).toBeNull()
  })
})

describe('the empty result offers to drop a filter, with its count', () => {
  it('each criterion off is that very search one filter fewer; only those that bring an office back show', async () => {
    listOffices.mockImplementation((f) => {
      // The search itself (it carries a sort) finds nothing; one filter fewer
      // finds what the counts say.
      if ('sort' in f) return Promise.resolve({ rows: [], total: 0 })
      if (f.spanish === undefined) return Promise.resolve({ rows: [], total: 1 })
      if (f.locations === undefined) return Promise.resolve({ rows: [], total: 4 })
      return Promise.resolve({ rows: [], total: 0 })
    })
    renderAt('/?specialty=Cardiology&locations=Twin Lakes')
    fireEvent.click(await screen.findByRole('button', { name: 'Spanish spoken' }))
    expect(await screen.findByRole('button', { name: 'Remove Spanish spoken: 1 office' })).toHaveTextContent('Spanish spoken· 1 office')
    // The empty search: the search in words, one line on the buttons.
    expect(screen.getByRole('heading', { level: 2, name: 'No cardiology office in Twin Lakes says it has Spanish spoken.' })).toBeInTheDocument()
    expect(screen.getByText('Take one filter off to widen the search. Each button says how many offices it brings back.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Twin Lakes: 4 offices' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove Cardiology/ })).toBeNull()
    const reads = listOffices.mock.calls.map((c) => c[0]).filter((f) => !('sort' in f))
    expect(reads.every((f) => f.limit === 1)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Spanish spoken: 1 office' }))
    expect(await screen.findByRole('button', { name: 'Spanish spoken', pressed: false })).toBeInTheDocument()
  })

  it('one criterion alone offers no drop (that would be the start page), and reads no count', async () => {
    renderAt('/?specialty=Cardiology')
    expect(await screen.findByText('No offices match')).toBeInTheDocument()
    // The search in words is the heading, and there is
    // no green button on the empty search (Clear all is in the form).
    expect(screen.getByRole('heading', { level: 2, name: 'No cardiology office matches this search.' })).toBeInTheDocument()
    expect(document.querySelector('[data-empty-search] .btn-primary')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull()
    expect(listOffices.mock.calls.every((c) => 'sort' in c[0])).toBe(true)
  })
})

describe('the fax header line', () => {
  it('says the search in words and the live count; before a criterion, the start in words and the Taking count', async () => {
    listOffices.mockResolvedValue({ rows: [office(1), office(2)], total: 2 })
    directoryFilterCounts.mockResolvedValue(COUNTS)
    renderAt('/')
    expect(await screen.findByText(START)).toBeInTheDocument()
    // The header says the empty state in words, with the
    // standing toggle's own count (the number its checkbox shows).
    await waitFor(() => expect(said.current?.words).toBe('Pick a specialty to start, taking new patients'))
    expect(said.current?.count).toEqual({ n: COUNTS.new_patients, noun: 'offices' })
    cleanup()
    renderAt('/?specialty=Cardiology&locations=Twin Lakes')
    await waitFor(() => expect(said.current?.count).toEqual({ n: 2, noun: 'offices' }))
    expect(said.current?.words).toBe('Cardiology in Twin Lakes, taking new patients or not recorded')
    expect(said.current?.busy).toBe(false)
  })

  it('a search that did not finish says so as a problem, with no count', async () => {
    listOffices.mockRejectedValue(new Error('down'))
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(said.current?.problem).toBe(true))
    expect(said.current?.words).toBe('The search didn’t finish')
    expect(said.current?.count).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

// The finder's one "How do I…?", at the end of the tool row (Recent, Saved,
// Save this search; at the checkbox row's end it would take a row of its own
// at 1024) with its list in order, and "Usually referred by a specialist
// (...)" on a result row (its own line under the name) and on every marked
// option of the Specialty picker. The published manifest is read as shipped; the link leaves out what
// is above the viewer's level or not yet claim-checked.
describe('the finder’s "How do I…?" and the specialist-referred note on the rows', () => {
  const SEARCH_AID_TITLES = [
    'Searching the directory', 'Filter reference', 'Names that look alike', 'Unexpected search results',
    'Choosing which columns show', 'Exporting results', 'Saving the searches you repeat',
    'Seeing results by group or office by office', 'Finding a doctor by name or NPI',
  ]

  it('is one link, at the end of the tool row (not the checkbox row), listing the nine aids in order', async () => {
    renderAt('/')
    const links = await screen.findAllByText('How do I…?')
    expect(links).toHaveLength(1)
    const link = links[0].closest('[data-how-do-i]') as HTMLElement
    const row = link.closest('.cr-tools') as HTMLElement
    expect(row).not.toBeNull()
    expect(row.lastElementChild?.contains(link)).toBe(true)
    expect(within(row).getByRole('button', { name: /Recent/ })).toBeInTheDocument()
    expect(document.querySelector('.ff-checks [data-how-do-i]')).toBeNull()
    fireEvent.click(link)
    const list = screen.getByRole('dialog', { name: 'How do I…?' })
    const titles = within(list).getAllByRole('link').map((a) => a.textContent)
    // Every title is one of the nine, in the ruled order (an aid still being
    // rewritten in the bundle is left out by the link itself).
    expect(titles.length).toBeGreaterThan(0)
    expect(titles).toEqual(SEARCH_AID_TITLES.filter((t) => titles.includes(t)))
  })

  it('shows the specialist-referred note on a List row whose specialty the API marked', async () => {
    const { api } = await import('../lib/api')
    const note = 'Usually referred by a specialist (ophthalmology or neurology)'
    vi.mocked(api.listSpecialties).mockResolvedValue([
      { value: 'Cardiology', count: 10 },
      { value: 'Neuro-ophthalmology', count: 1, id: 41, specialist_referred: { referred_by: 'ophthalmology or neurology', note } } as never,
    ])
    listOffices.mockResolvedValue({
      rows: [
        { ...office(7), specialty: 'Neuro-ophthalmology', specialties: [{ name: 'Neuro-ophthalmology', main: true }] },
        { ...office(8), specialties: [{ name: 'Cardiology', main: true }] },
      ],
      total: 2,
    })
    renderAt('/?specialty=Neuro-ophthalmology')
    const notes = await screen.findAllByText((_, el) => el?.getAttribute('data-specialist-note') === '' && el.textContent === note)
    expect(notes).toHaveLength(1)
    // Its own line in the name cell, never inside the specialty's one-line
    // forms (which a fit hides or clips), and the cell may wrap for it.
    expect(notes[0].closest('.cr-sp')).toBeNull()
    expect(notes[0].className).toContain('basis-full')
    expect(notes[0].closest('.cr-c-namebox')?.className).toContain('has-[[data-specialist-note]]:flex-wrap')
    // The record in the drawer: directly under the
    // band's specialty line, in that line's muted style, above the rule.
    const row = notes[0].closest('[data-office-card]') as HTMLElement
    fireEvent.click(row.querySelector('[data-tour="office-open"]')!)
    const band = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.drawer-head')
      expect(el).not.toBeNull()
      return el!
    })
    const sub = within(band).getByText((_, el) => el?.tagName === 'P' && Boolean(el.textContent?.startsWith('Neuro-ophthalmology')))
    const bandNote = sub.querySelector('[data-specialist-note]') as HTMLElement
    expect(bandNote.textContent).toBe(note)
    expect(bandNote).toHaveClass('block')
    vi.mocked(api.listSpecialties).mockResolvedValue([{ value: 'Cardiology', count: 10 }])
  })

  it('shows the specialist-referred note on every marked option of the Specialty picker, highlighted or not', async () => {
    const { api } = await import('../lib/api')
    const neuro = 'Usually referred by a specialist (ophthalmology or neurology)'
    const mfm = 'Usually referred by a specialist (obstetrics)'
    vi.mocked(api.listSpecialties).mockResolvedValue([
      { value: 'Cardiology', count: 10 },
      { value: 'Maternal-Fetal Medicine', count: 2, id: 52, specialist_referred: { referred_by: 'obstetrics', note: mfm } } as never,
      { value: 'Neuro-ophthalmology', count: 1, id: 41, specialist_referred: { referred_by: 'ophthalmology or neurology', note: neuro } } as never,
    ])
    renderAt('/')
    const cell = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tour="filter-specialty"]')
      expect(el).not.toBeNull()
      return el!
    })
    fireEvent.click(within(cell).getAllByRole('button')[0])
    const option = (name: string) => screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.startsWith(name)) as HTMLElement
    await waitFor(() => expect(option('Neuro-ophthalmology')).toBeTruthy())
    for (const [name, note] of [['Neuro-ophthalmology', neuro], ['Maternal-Fetal Medicine', mfm]]) {
      const opt = option(name)
      const hint = opt.querySelector('[data-option-hint]') as HTMLElement
      expect(hint.textContent).toBe(note)
      expect(hint.className).toContain('text-[var(--ds-color-muted)]')
      expect(hint.className).toContain('text-[length:var(--fs-12)]')
      // Read as the option's description, not its name.
      expect(opt.getAttribute('aria-describedby')).toBe(hint.id)
      expect(hint).toHaveAttribute('aria-hidden', 'true')
    }
    expect(option('Cardiology').querySelector('[data-option-hint]')).toBeNull()
    expect(option('Cardiology').hasAttribute('aria-describedby')).toBe(false)
    vi.mocked(api.listSpecialties).mockResolvedValue([{ value: 'Cardiology', count: 10 }])
  })
})

describe('a Master whose directory has no offices yet', () => {
  it('is offered their own spreadsheet from the first screen', async () => {
    profileRef.current = { role: 'owner', ui_prefs: { search_group_by: 'none' } }
    listImportState.mockResolvedValue({ offices: 0, can_load: true, towns_loaded: true, states: [] })
    renderAt('/')
    expect(await screen.findByText('Your directory has no offices yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load your spreadsheet' })).toBeInTheDocument()
    // Adding one office at a time stays beside it.
    expect(screen.getByRole('button', { name: 'Add an office' })).toBeInTheDocument()
  })

  it('a directory with offices, or anyone below Master, sees the usual first screen', async () => {
    profileRef.current = { role: 'owner', ui_prefs: { search_group_by: 'none' } }
    renderAt('/')
    await waitFor(() => expect(listImportState).toHaveBeenCalled())
    expect(screen.getByText(START)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load your spreadsheet' })).not.toBeInTheDocument()
    cleanup()
    listImportState.mockClear()
    profileRef.current = { role: 'steward', ui_prefs: { search_group_by: 'none' } }
    renderAt('/')
    expect(await screen.findByText(START)).toBeInTheDocument()
    expect(listImportState).not.toHaveBeenCalled()
  })
})
