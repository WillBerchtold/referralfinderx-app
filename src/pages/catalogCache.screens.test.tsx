import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, waitFor, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import OfficeDetailPanel from './OfficeDetailPanel'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { api } from '../lib/api'

// The real office panel and the real Search page, over the real API client
// with only the network and the sign-in stubbed: what do they actually send
// when they open, and how much of it is shared?
//
// Before: opening an office read 3 catalog lists (plans, specialties,
// subspecialties) every time; opening Search read 4 (specialties, plans,
// towns, subspecialties) plus the saved searches, every time.

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } })) },
  },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'u1', role: 'owner', ui_prefs: { search_group_by: 'none' } } }),
  hasRole: () => true,
}))
vi.mock('../lib/SettingsProvider', () => ({
  useSettings: () => ({ ...DEFAULT_SETTINGS, zoom: 100, recentFilterCombos: [], update: vi.fn() }),
}))
vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useSearchViewPref: () => ({ view: 'office', setView: vi.fn() }),
  useSearchLayoutPref: () => ({ layout: 'cards', setLayout: vi.fn() }),
}))
vi.mock('../lib/columns', async () => {
  const actual = await vi.importActual<typeof import('../lib/columns')>('../lib/columns')
  return { ...actual, useSearchColumnPrefs: () => ({ selected: [], toggle: vi.fn() }), visibleColumnDefs: () => [] }
})
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({
  default: () => null,
  SaveSearchButton: () => null,
}))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))
vi.mock('./directory/LayerResults', () => ({ default: () => null }))

const OFFICE = {
  id: 1, provider_name: 'Test Practice', insurance: {}, status: 'active',
  new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown',
}
const BODIES: Record<string, unknown> = {
  '/specialties': [{ value: 'Cardiology', count: 4 }],
  '/subspecialties': [],
  '/catalog/insurance-plans': [{ id: 1, name: 'Ashcombe Health', sort_order: 1 }],
  '/catalog/places': { options: [{ id: 'town:5513354640', kind: 'town', label: 'Brookfield', state: 'WI', count: 1 }], legacy: {} },
  '/offices/1': OFFICE,
  '/offices': { rows: [], total: 0 },
  '/notes/1': [],
  '/saved-filters': [],
}
const LISTS = ['/specialties', '/subspecialties', '/catalog/insurance-plans', '/catalog/places']

// The client sends `${VITE_API_URL}${path}` (lib/api.ts). Read the path off
// that prefix instead of parsing the whole URL: a checkout with no .env (every
// git worktree; .env is not tracked) leaves VITE_API_URL unset, the request
// goes to "undefined/offices/1", and `new URL()` of that throws "Invalid URL",
// so every read failed and nothing was counted.
const API_URL = String(import.meta.env.VITE_API_URL)
const pathOf = (url: string) => url.slice(API_URL.length).split('?')[0]

let paths: string[]
const fetched = (p: string) => paths.filter((x) => x === p).length
const counts = () => Object.fromEntries(LISTS.map((p) => [p, fetched(p)]))

beforeEach(() => {
  paths = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = pathOf(url)
    if ((init?.method ?? 'GET') === 'GET') paths.push(path)
    return {
      ok: true, status: 200, headers: new Headers(),
      json: async () => structuredClone(BODIES[path] ?? (path.startsWith('/directory') ? { rows: [], total: 0 } : {})),
    }
  }))
})

afterEach(async () => {
  cleanup()
  await api.addStandardNames(['reset']).catch(() => {}) // a write empties the kept lists
  vi.unstubAllGlobals()
})

function openOffice() {
  return render(
    <MemoryRouter>
      <OfficeDetailPanel officeId={1} />
    </MemoryRouter>,
  )
}

function openSearch() {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={['/']}>
        <Routes><Route path="/" element={<Search />} /></Routes>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
}

const officeLoaded = () => screen.findByText('Test Practice')
const searchLoaded = () => waitFor(() => expect(fetched('/catalog/places')).toBeGreaterThan(0))

describe('what opening a screen reads', () => {
  it('opening an office twice reads each of its three catalog lists once', async () => {
    const first = openOffice()
    await officeLoaded()
    first.unmount()
    openOffice()
    await waitFor(() => expect(fetched('/offices/1')).toBe(2))
    await officeLoaded()
    expect(fetched('/catalog/insurance-plans')).toBe(1)
    expect(fetched('/specialties')).toBe(1)
    expect(fetched('/subspecialties')).toBe(1)
  })

  it('opening Search twice reads each of its four catalog lists once', async () => {
    const first = openSearch()
    await searchLoaded()
    first.unmount()
    openSearch()
    await waitFor(() => expect(fetched('/saved-filters')).toBe(2))
    expect(counts()).toEqual({ '/specialties': 1, '/subspecialties': 1, '/catalog/insurance-plans': 1, '/catalog/places': 1 })
  })

  it('Search and then an office open share the fetch', async () => {
    const search = openSearch()
    await waitFor(() => expect(Object.values(counts())).toEqual([1, 1, 1, 1]))
    search.unmount()
    const office = openOffice()
    await officeLoaded()
    office.unmount()
    openOffice()
    await waitFor(() => expect(fetched('/offices/1')).toBe(2))
    await officeLoaded()
    expect(counts()).toEqual({ '/specialties': 1, '/subspecialties': 1, '/catalog/insurance-plans': 1, '/catalog/places': 1 })
  })

  it('an edit made between office opens makes the next one read afresh', async () => {
    for (let n = 1; n <= 2; n++) {
      const open = openOffice()
      await waitFor(() => expect(fetched('/offices/1')).toBe(n))
      await officeLoaded()
      open.unmount()
    }
    expect(fetched('/specialties')).toBe(1) // kept until the edit
    await api.addStandardNames(['cardiology'])
    openOffice()
    await waitFor(() => expect(fetched('/offices/1')).toBe(3))
    await waitFor(() => expect(fetched('/specialties')).toBe(2))
  })
})
