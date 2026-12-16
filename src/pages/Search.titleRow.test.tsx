import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'

// The account's default layout at a desk, and where Recent, Saved and Save
// this search sit -- in the page's title row, or at the end of the results
// bar on a short screen. Every name here is synthetic.

const { layoutFallback, saveProps } = vi.hoisted(() => ({
  layoutFallback: { current: null as string | null },
  saveProps: { current: null as Record<string, unknown> | null },
}))

const office = (id: number): Office => ({
  id, provider_name: `Sample Clinic ${id}`, specialty: 'Cardiology', subspecialty: '', location: 'Twin Lakes', region: 'Kenosha',
  phone: '2625550100', fax: '2625550101', new_patients: 'accepted', pedi: 'unknown', spanish: 'unknown', booking_delay: '',
  notes: '', website: '', is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
})

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 10 }])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [], legacy: {} })),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listSavedFilters: vi.fn(() => Promise.resolve([])),
    listOffices: vi.fn(() => Promise.resolve({ rows: [office(1)], total: 1 })),
    directorySearch: vi.fn(() => Promise.resolve({ rows: [], total: 0, siteTotal: 0 })),
    directoryLayerMatches: vi.fn(() => Promise.resolve({ rows: [], total: 0 })),
    directoryFilterCounts: vi.fn(() => Promise.resolve(null)),
  },
  directoryApiLoaders: { loadGroup: vi.fn(), loadPlace: vi.fn(), loadPerson: vi.fn() },
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff', ui_prefs: { search_group_by: 'none' } } }),
  hasRole: () => true,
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
  useSearchLayoutPref: (fallback: string) => {
    layoutFallback.current = fallback
    return { layout: fallback, setLayout: vi.fn() }
  },
}))
vi.mock('./OfficeDetailPanel', () => ({ default: () => null }))
vi.mock('./directory/DirectoryRecordPanel', () => ({ default: () => null }))
vi.mock('./directory/LayerResults', () => ({ default: () => null }))
vi.mock('./OfficeWizard', () => ({ default: () => null }))
vi.mock('./BulkEditDrawer', () => ({ default: () => null }))
vi.mock('../components/SavedFilterMenu', () => ({
  default: () => <button type="button">Saved</button>,
  SaveSearchButton: (props: Record<string, unknown>) => {
    saveProps.current = props
    return <button type="button">Save this search</button>
  },
}))
vi.mock('../components/ColumnPicker', () => ({ default: () => null }))

/** A computer of the given width and height, answering the page's own media queries. */
function screenOf(width: number, height: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    // The page asks in rem (16 px each, as a media query reads them).
    const px = (m: RegExpExecArray | null) => (m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : null)
    const min = px(/min-width: ([\d.]+)(px|rem)/.exec(query))
    const maxW = px(/max-width: ([\d.]+)(px|rem)/.exec(query))
    const maxH = px(/max-height: ([\d.]+)(px|rem)/.exec(query))
    const matches = !query.includes('prefers-reduced-motion')
      && (min === null || width >= min) && (maxW === null || width <= maxW) && (maxH === null || height <= maxH)
    return { matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  })
}

/** Search inside a shell-like main: its title row first, as AppShell draws it. */
function renderInShell(path: string) {
  const paletteRef: MutableRefObject<PagePaletteHandlers> = { current: {} }
  return render(
    <PaletteContext.Provider value={paletteRef}>
      <MemoryRouter initialEntries={[path]}>
        <main>
          <div className="page-head"><h1 className="page-title">Find an office</h1></div>
          <Routes>
            <Route path="/" element={<Search />} />
          </Routes>
        </main>
      </MemoryRouter>
    </PaletteContext.Provider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  layoutFallback.current = null
  saveProps.current = null
})

describe('the layout an account that never chose opens on', () => {
  it('List at a desk', () => {
    screenOf(1536, 864)
    renderInShell('/')
    expect(layoutFallback.current).toBe('list')
    // List first in the switch.
    const layout = screen.getByRole('radiogroup', { name: 'Layout' })
    expect(within(layout).getAllByRole('radio').map((r) => r.textContent)).toEqual(['List', 'Cards'])
    expect(within(layout).getByRole('radio', { name: 'List' })).toHaveAttribute('aria-checked', 'true')
  })

  it('Cards on a phone', () => {
    screenOf(390, 844)
    renderInShell('/')
    expect(layoutFallback.current).toBe('cards')
  })
})

describe('Recent, Saved and Save this search in the title row', () => {
  it('sit in the title row beside "Find an office", Save this search the green one', async () => {
    screenOf(1536, 864)
    renderInShell('/?specialty=Cardiology')
    const head = document.querySelector<HTMLElement>('.page-head')!
    await waitFor(() => expect(within(head).getByRole('button', { name: 'Save this search' })).toBeInTheDocument())
    expect(within(head).getByRole('button', { name: /^Recent/ })).toBeInTheDocument()
    expect(within(head).getByRole('button', { name: 'Saved' })).toBeInTheDocument()
    expect(head.querySelector('[data-tour="recent-saved"]')).not.toBeNull()
    expect(saveProps.current?.primary).toBe(true)
    // None of them sits in the finder or the results bar.
    expect(within(screen.getByRole('region', { name: 'Search the directory' })).queryByRole('button', { name: /^Recent/ })).toBeNull()
  })

  it('on a short screen (768 tall or less) the title row leaves and they end the results bar', async () => {
    screenOf(1366, 768)
    renderInShell('/?specialty=Cardiology')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save this search' })).toBeInTheDocument())
    const head = document.querySelector<HTMLElement>('.page-head')!
    expect(within(head).queryByRole('button', { name: 'Save this search' })).toBeNull()
    const layout = document.querySelector<HTMLElement>('[data-tour="results-layout"]')!
    const tools = screen.getByRole('button', { name: 'Save this search' }).closest('.cr-tools')!
    expect(tools.parentElement).toBe(layout.parentElement)
    expect(layout.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('before any criterion there is nothing to save: Recent and Saved only', () => {
    screenOf(1536, 864)
    renderInShell('/')
    const head = document.querySelector<HTMLElement>('.page-head')!
    expect(within(head).getByRole('button', { name: /^Recent/ })).toBeInTheDocument()
    expect(within(head).queryByRole('button', { name: 'Save this search' })).toBeNull()
  })
})
