import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, within, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { MutableRefObject } from 'react'
import Search from './Search'
import type { Office } from '../lib/types'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'

// Search on a phone. The results are
// always phone cards (no List | Cards switch, whatever the account saved), a
// filter opens as the bottom sheet with its search box, and with a search on the form folds to
// its "Filters N" line. At a desk nothing changes. Every name is synthetic.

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
  // The account saved List: a desk draws it, a phone still draws cards.
  useSearchLayoutPref: (fallback: string) => {
    layoutFallback.current = fallback
    return { layout: 'list', setLayout: vi.fn() }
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

describe('Search on a phone', () => {
  it('draws phone cards with no List | Cards switch, though the account saved List', async () => {
    screenOf(390, 844)
    renderInShell('/?specialty=Cardiology')
    // The phone's `.pc` row, not the desk's boxed card.
    await waitFor(() => expect(document.querySelector('.cr-pc')).not.toBeNull())
    expect(document.querySelector('.cr-ocard')).toBeNull()
    expect(document.querySelector('.cr-oline')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Layout' })).toBeNull()
    expect(document.querySelector('[data-tour="results-layout"]')).toBeNull()
    // By group | Every office stays.
    expect(screen.getByRole('radiogroup', { name: 'Show results' })).toBeInTheDocument()
  })

  it('opens Specialty as the bottom sheet with its search box, under the cell\'s tour hook', async () => {
    screenOf(390, 844)
    renderInShell('/')
    const segment = await screen.findByRole('button', { name: 'Specialty, Any' })
    fireEvent.click(segment)
    const sheet = await screen.findByRole('dialog', { name: 'Specialty' })
    expect(segment).toHaveAttribute('aria-expanded', 'true')
    expect(segment).toHaveAttribute('aria-haspopup', 'dialog')
    // Drawn on <body>, outside the finder, in a wrapper that repeats the
    // cell's tour hook, so the tour's `[data-tour=filter-specialty] [role=dialog]` finds it.
    expect(within(screen.getByRole('region', { name: 'Search the directory' })).queryByRole('dialog')).toBeNull()
    expect(sheet.closest('[data-picker-sheet]')).toHaveAttribute('data-tour', 'filter-specialty')
    expect(document.querySelector('[data-tour="filter-specialty"] [role="dialog"]')).toBe(sheet)
    expect(sheet).toHaveClass('psheet')
    expect(sheet).toHaveAttribute('aria-modal', 'true')
    expect(within(sheet).getByRole('heading', { name: 'Specialty' })).toBeInTheDocument()
    expect(within(sheet).getByRole('textbox', { name: 'Type a specialty' }).closest('.ff-psearch')).not.toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    // Focus is in the sheet, not in its search box (a phone's keyboard would cover the list).
    expect(document.activeElement).toBe(sheet)
    // A pick closes it and the cell holds the choice.
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Cardiology' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Specialty' })).toBeNull())
    await waitFor(() => expect(document.querySelector('[data-filter="specialty"][data-set]')).not.toBeNull())
  })

  it('Escape and Close shut the sheet and give focus back to the cell', async () => {
    screenOf(390, 844)
    renderInShell('/')
    const segment = await screen.findByRole('button', { name: 'Insurance, Any' })
    fireEvent.click(segment)
    const sheet = await screen.findByRole('dialog', { name: 'Insurance' })
    fireEvent.keyDown(sheet, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Insurance' })).toBeNull())
    expect(document.activeElement).toBe(segment)
    fireEvent.click(segment)
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Insurance' })).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Insurance' })).toBeNull())
  })

  it('with a search on, folds the form to the name box and its "Filters N" line', async () => {
    screenOf(390, 844)
    renderInShell('/?specialty=Cardiology')
    await waitFor(() => expect(document.querySelector('.ff-form[data-folded]')).not.toBeNull())
    const form = document.querySelector('.ff-form')!
    expect(form.querySelector('.ff-cells > .ff-name input')).not.toBeNull()
    expect(within(form as HTMLElement).getByRole('button', { name: /^Filters/ })).toHaveAttribute('aria-expanded', 'false')
  })
})

// The head on a phone, and the record as its own page above the phone bar.
describe('Search on a phone: layout details', () => {
  it('before a search: the name box, Specialty, then More filters with Recent and Saved in the form, not the title row', async () => {
    screenOf(390, 844)
    renderInShell('/')
    const form = await waitFor(() => {
      const f = document.querySelector<HTMLElement>('.ff-form[data-start]')
      expect(f).not.toBeNull()
      return f!
    })
    expect(form).toHaveAttribute('data-phone')
    const more = within(form).getByRole('button', { name: 'More filters' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more.closest('.ff-more')).not.toBeNull()
    // Recent and Saved are the form's, beside More filters; the title row holds none.
    expect(within(form).getByRole('button', { name: /^Recent/ }).closest('.ff-more')).not.toBeNull()
    expect(within(form).getByRole('button', { name: 'Saved' }).closest('.ff-more')).not.toBeNull()
    expect(document.querySelector('.page-head .cr-tools')).toBeNull()
    // Nothing to save yet.
    expect(screen.queryByRole('button', { name: 'Save this search' })).toBeNull()
    fireEvent.click(more)
    expect(form).toHaveAttribute('data-more')
    expect(within(form).getByRole('button', { name: 'Fewer filters' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('with a search on: each set value is a chip with its own remove, Filters N last; Save this search waits in the form', async () => {
    screenOf(390, 844)
    renderInShell('/?specialty=Cardiology')
    const fold = await waitFor(() => {
      const f = document.querySelector<HTMLElement>('.ff-form[data-folded] .ff-fold')
      expect(f).not.toBeNull()
      return f!
    })
    const remove = within(fold).getByRole('button', { name: 'Remove Cardiology' })
    expect(within(fold).getByRole('button', { name: 'Remove Taking new patients' })).toBeInTheDocument()
    const filters = within(fold).getByRole('button', { name: /^Filters/ })
    expect(filters).toHaveTextContent('Filters 2')
    expect(fold.lastElementChild).toBe(filters)
    // Save this search sits in the form's tool row, shown once Filters opens it.
    expect(screen.getByRole('button', { name: 'Save this search' }).closest('.ff-more')).not.toBeNull()
    // The option lists have landed (the results are drawn), as a person sees them.
    await screen.findByRole('link', { name: 'Sample Clinic 1, Twin Lakes' })
    fireEvent.click(remove)
    await waitFor(() => expect(document.querySelector('.ff-form[data-start]')).not.toBeNull())
  })

  it('opens a card\'s record as its own page above the phone bar, with Back to search and where it sits in the list', async () => {
    screenOf(390, 844)
    renderInShell('/?specialty=Cardiology')
    const link = await screen.findByRole('link', { name: 'Sample Clinic 1, Twin Lakes' })
    fireEvent.click(link)
    const record = await screen.findByRole('dialog', { name: 'Sample Clinic 1, Twin Lakes' })
    expect(record).toHaveAttribute('data-phone-record')
    expect(record.parentElement).toBe(document.body)
    expect(within(record).getByText('Office 1 of 1')).toBeInTheDocument()
    // No drawer: the phone has the one record page.
    expect(document.querySelector('.drawer')).toBeNull()
    fireEvent.click(within(record).getByRole('button', { name: 'Back to search' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sample Clinic 1, Twin Lakes' })).toBeNull())
  })

  it('Escape closes the phone record too', async () => {
    screenOf(360, 780)
    renderInShell('/?specialty=Cardiology')
    fireEvent.click(await screen.findByRole('link', { name: 'Sample Clinic 1, Twin Lakes' }))
    await screen.findByRole('dialog', { name: 'Sample Clinic 1, Twin Lakes' })
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(document.querySelector('[data-phone-record]')).toBeNull())
  })
})

describe('Search at a desk keeps the pop-over and the switch', () => {
  it('Specialty opens its pop-over inside the cell; List | Cards stays', async () => {
    screenOf(1536, 864)
    renderInShell('/')
    expect(screen.getByRole('radiogroup', { name: 'Layout' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Specialty, Any' }))
    const pop = await screen.findByRole('dialog', { name: 'Specialty' })
    expect(pop.closest('[data-filter="specialty"]')).not.toBeNull()
    expect(document.querySelector('.psheet')).toBeNull()
    expect(within(pop).getByRole('textbox', { name: 'Type a specialty' }).closest('.ff-psearch')).not.toBeNull()
  })

  it('keeps Recent, Saved and Save this search in the title row, the record in the drawer, and the desk card', async () => {
    screenOf(1536, 864)
    renderInShell('/?specialty=Cardiology')
    await waitFor(() => expect(document.querySelector('.page-head .cr-tools')).not.toBeNull())
    expect(document.querySelector('.ff-more')).toBeNull()
    fireEvent.click(await screen.findByRole('link', { name: 'Sample Clinic 1, Twin Lakes' }))
    await waitFor(() => expect(document.querySelector('.drawer')).not.toBeNull())
    expect(document.querySelector('[data-phone-record]')).toBeNull()
  })
})

// On a phone the finder's one
// "How do I…?" is in the form's tool row (with More filters, Recent and
// Saved), a 44 target, and never also at the checkboxes' end.
describe('the finder’s "How do I…?" on a phone', () => {
  it('is one link, in the form’s tool row, 44 tall', async () => {
    screenOf(390, 844)
    renderInShell('/')
    const form = await waitFor(() => {
      const f = document.querySelector<HTMLElement>('.ff-form[data-start]')
      expect(f).not.toBeNull()
      return f!
    })
    const links = within(form).getAllByText('How do I…?')
    expect(links).toHaveLength(1)
    expect(screen.getAllByText('How do I…?')).toHaveLength(1)
    const link = links[0].closest('[data-how-do-i]') as HTMLElement
    expect(link.closest('.ff-more')).not.toBeNull()
    expect(link.closest('.ff-acts')).toBeNull()
    expect(link.className).toContain('min-h-[var(--ds-size-touch)]')
  })
})
