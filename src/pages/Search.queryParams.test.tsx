import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import Search from './Search'
import type { Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { brindlecoveCardiologyWaukesha } from '../dev/fixtureData'

// The URL is the search: arrival applies ?insurances=, ?specialty=, ?locations=
// and does not strip them. page_view still records the route pattern
// only, never this query string.

const plans = [
  { id: 3, name: 'Ashcombe Health', sort_order: 1 },
  { id: 4, name: 'Corvale Health', sort_order: 2 },
]

const { listOffices } = vi.hoisted(() => ({
  listOffices: vi.fn((_filters: { insurances?: string[]; specialty?: string; locations?: string[] }) =>
    Promise.resolve({ rows: [] as Office[], total: 0 })),
}))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve(plans)),
    listPlaces: vi.fn(() => Promise.resolve({ options: [{ id: 'county:55133', kind: 'county', label: 'Waukesha County', state: 'WI', count: 2 }, { id: 'town:5513354640', kind: 'town', label: 'Brookfield', state: 'WI', count: 2 }], legacy: {} })),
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
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, update: vi.fn() }),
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
  return { ...utils, getSearch: () => screen.getByTestId('loc-search').textContent }
}

afterEach(() => {
  cleanup()
  listOffices.mockReset()
  listOffices.mockResolvedValue({ rows: [], total: 0 })
})

describe('Search arrival query string', () => {
  it('applies ?insurances=<id>,<id> as the insurances filter and keeps the query', async () => {
    const { getSearch } = renderAt('/?insurances=3,4')

    await waitFor(() => expect(listOffices).toHaveBeenCalled())

    const lastCall = listOffices.mock.calls.at(-1)
    expect(lastCall?.[0].insurances).toEqual(['Ashcombe Health', 'Corvale Health'])

    await waitFor(() => expect(getSearch()).toBe('?insurances=3,4'))
  })

  it('ignores garbage ids silently and writes an empty query once they fail to resolve', async () => {
    listOffices.mockClear()
    const { getSearch } = renderAt('/?insurances=abc,999,')

    await waitFor(() => expect(getSearch()).toBe(''))

    expect(listOffices).not.toHaveBeenCalled()
  })

  it('applies ?specialty= and ?locations= and keeps both with insurances', async () => {
    const { getSearch } = renderAt('/?specialty=Cardiology&locations=Waukesha&insurances=3')

    await waitFor(() =>
      expect(listOffices.mock.calls.some((call) =>
        call[0].specialty === 'Cardiology'
        && JSON.stringify(call[0].locations) === JSON.stringify(['Waukesha'])
        && JSON.stringify(call[0].insurances) === JSON.stringify(['Ashcombe Health']),
      )).toBe(true),
    )

    await waitFor(() =>
      expect(getSearch()).toBe('?specialty=Cardiology&locations=Waukesha&insurances=3'),
    )
  })

  it('a segment\'s clear button takes its parameter out of the URL and leaves the others', async () => {
    const { getSearch } = renderAt('/?specialty=Cardiology&locations=Waukesha&insurances=3')
    await waitFor(() =>
      expect(getSearch()).toBe('?specialty=Cardiology&locations=Waukesha&insurances=3'),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Clear Insurance' }))
    await waitFor(() => expect(getSearch()).toBe('?specialty=Cardiology&locations=Waukesha'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear Specialty' }))
    await waitFor(() => expect(getSearch()).toBe('?locations=Waukesha'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear Town or county' }))
    await waitFor(() => expect(getSearch()).toBe(''))
  })
})

describe('Copy this search and / focuses the box', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(() => Promise.resolve()) },
    })
  })

  it('Copy this search copies the current URL', async () => {
    // A search with a result: the empty search ends with Add an office and
    // draws no bar under it.
    listOffices.mockResolvedValue({ rows: [brindlecoveCardiologyWaukesha], total: 1 })
    renderAt('/?insurances=3')
    await waitFor(() => expect(listOffices).toHaveBeenCalled())

    // Under the results once the search has answered.
    fireEvent.click(await screen.findByRole('button', { name: 'Copy this search' }))

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalled(),
    )
  })

  it('/ focuses the query box when the user is not already typing in a field', async () => {
    renderAt('/')
    const box = screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })
    expect(box).not.toHaveFocus()

    fireEvent.keyDown(window, { key: '/' })
    expect(box).toHaveFocus()
  })

  it('/ does not steal focus from an already-focused field', async () => {
    renderAt('/')
    const box = screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })
    box.focus()
    fireEvent.keyDown(box, { key: '/' })
    expect(box).toHaveFocus()
    expect((box as HTMLInputElement).value).not.toBe('/')
  })
})

describe('Empty results that teach', () => {
  it('puts the teaching sentence in EmptyState when specialty, town, and plan match nobody accepted', async () => {
    const offices: Office[] = Array.from({ length: 14 }, (_, i) => ({
      id: i + 1,
      provider_name: `Office ${i + 1}`,
      specialty: 'Cardiology',
      subspecialty: '',
      location: 'Brookfield',
      region: 'Waukesha',
      phone: '',
      fax: '',
      new_patients: 'unknown',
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
      insurance: { 'Ashcombe Health': i < 6 ? 'unknown' : 'declined' },
      insurance_verified: null,
      custom: {},
      created_at: '2026-01-01',
    }))

    listOffices.mockImplementation((filters: { insurances?: string[] }) => {
      if (filters.insurances?.length) return Promise.resolve({ rows: [], total: 0 })
      return Promise.resolve({ rows: offices, total: 14 })
    })

    renderAt('/?specialty=Cardiology&locations=Waukesha&insurances=3')

    await waitFor(() =>
      expect(screen.getByText(/14 offices match this specialty and town/)).toBeTruthy(),
    )
    expect(screen.getByText(/None of them are recorded as accepting this plan/)).toBeTruthy()
    expect(screen.getByText(/Six of those 14 are marked unknown/)).toBeTruthy()
  })
})

describe('Every office with a plan picked', () => {
  /** 130 offices by name, every tenth one confirmed for the plan. */
  const offices: Office[] = Array.from({ length: 130 }, (_, i) => ({
    ...brindlecoveCardiologyWaukesha, id: i + 1, provider_name: `Office ${String(i + 1).padStart(3, '0')}`,
    insurance: { 'Ashcombe Health': i % 10 === 9 ? 'accepted' : 'unknown' },
  }))
  // Read straight from the page: a query by role or by text over 100 rows takes seconds on a busy machine.
  const read = (selector: string) => [...document.querySelectorAll(selector)].map((n) => n.textContent ?? '')
  const names = () => read('h3').map((t) => /^Office \d{3}/.exec(t)?.[0]).filter(Boolean)
  const headings = () => read('h2').filter((t) => /onfirmed for/.test(t))
  /** As the server pages it: at most `limit` rows from `offset`. */
  const serve = (all: Office[]) => (f: { limit?: number; offset?: number }) =>
    Promise.resolve({ rows: all.slice(f.offset ?? 0, (f.offset ?? 0) + (f.limit ?? 100)), total: all.length })

  it('lists every confirmed office first, across its pages, and heads the rest', async () => {
    listOffices.mockImplementation(serve(offices) as never)
    renderAt('/?specialty=Cardiology&insurances=3')
    await waitFor(() => expect(names()).toHaveLength(100))
    expect(names().slice(0, 14)).toEqual([...Array.from({ length: 13 }, (_, i) => `Office ${String((i + 1) * 10).padStart(3, '0')}`), 'Office 001'])
    expect(headings()).toEqual(['Confirmed for Ashcombe Health', 'Not confirmed for Ashcombe Health'])
    // The next page is the rest of the same list, not a second search.
    const reads = listOffices.mock.calls.length
    fireEvent.click([...document.querySelectorAll('button')].find((b) => /next/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!)
    await waitFor(() => expect(names()).toHaveLength(30))
    expect(names().at(-1)).toBe('Office 129')
    expect(headings()).toEqual(['Not confirmed for Ashcombe Health'])
    expect(listOffices.mock.calls.length).toBe(reads)
  })

  it('keeps the server\'s order, with no such headings, where the server cut the list short', async () => {
    listOffices.mockImplementation(((f: { offset?: number }) => Promise.resolve({ rows: offices.slice(f.offset ?? 0, 20), total: 4000 })) as never)
    renderAt('/?specialty=Cardiology&insurances=3')
    await waitFor(() => expect(names()).toHaveLength(20))
    expect(names().slice(0, 2)).toEqual(['Office 001', 'Office 002'])
    expect(headings()).toEqual([])
  })

  const next = () => fireEvent.click([...document.querySelectorAll('button')].find((b) => /next/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!)
  /** `n` offices, every second one confirmed. */
  const half = (n: number): Office[] => Array.from({ length: n }, (_, i) => ({
    ...offices[0], id: i + 1, provider_name: `Office ${String(i + 1).padStart(4, '0')}`, insurance: { 'Ashcombe Health': i % 2 ? 'accepted' : 'unknown' },
  }))
  const first = () => /^Office \d{4}/.exec(read('h3').find((t) => t.startsWith('Office')) ?? '')?.[0]

  it('counts a heading over the whole list, the same on every page', async () => {
    listOffices.mockImplementation(serve(half(300)) as never)
    renderAt('/?specialty=Cardiology&insurances=3')
    const sections = () => read('[data-age-tier]')
    const confirmed = 'Section 1 of 2Confirmed for Ashcombe Health · 150 offices', rest = 'Section 2 of 2Not confirmed for Ashcombe Health · 150 offices'
    await waitFor(() => expect(sections()).toEqual([confirmed]))
    next()
    await waitFor(() => expect(sections()).toEqual([confirmed, rest]))
    next()
    await waitFor(() => expect(sections()).toEqual([rest]))
  })

  it('says that a list past 1,000 is not in that order, and keeps the page there until the next offices arrive', async () => {
    const all = half(1200)
    let arrive = () => {}
    listOffices.mockImplementation(((f: { limit?: number; offset?: number }) => (f.offset
      ? new Promise((resolve) => { arrive = () => void serve(all)(f).then(resolve) }) : serve(all)(f))) as never)
    renderAt('/?specialty=Cardiology&insurances=3')
    await waitFor(() => expect(first()).toBe('Office 0001'))
    expect(document.body.textContent).toContain('More than 1,000 offices match, so the confirmed ones are not listed first. Add a town to see them first.')
    for (let page = 2; page <= 10; page++) {
      next()
      await waitFor(() => expect(first()).toBe(`Office ${String((page - 1) * 100 + 1).padStart(4, '0')}`), { timeout: 5000 })
    }
    next()
    await waitFor(() => expect(listOffices.mock.calls.at(-1)?.[0]).toMatchObject({ offset: 1000 }))
    expect(first()).toBe('Office 0901')
    arrive()
    await waitFor(() => expect(first()).toBe('Office 1001'))
  }, 30_000)
})
