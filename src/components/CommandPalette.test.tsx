import { useState, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CommandPalette, { type GuideOption } from './CommandPalette'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import type { Office } from '../lib/types'
import type { NavEntry } from './navEntries'
import { kestrowBreastHealth } from '../dev/fixtureData'
import type { Session } from '@supabase/supabase-js'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser, Role } from '../lib/types'

/* The palette's GUIDES rows come from the docs bundle: the small fixed one,
   so the level rules are tested on known aids (src/test/docsFixture.ts). */
vi.mock('../lib/docsBundle/manifest.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_MANIFEST }))
vi.mock('../lib/docsBundle/bodies.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_BODIES }))

const PROFILE: CurrentUser = {
  id: 'palette-test', username: 'lena', email: null, display_name: 'Lena Hartlowe', role: 'lite',
  tutorial_dismissed_at: null, disabled_at: null, ui_prefs: {}, created_at: '2025-06-01T09:00:00Z',
}
const authFor = (role: Role): AuthState => ({
  session: {} as Session, profile: { ...PROFILE, role }, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
})

// No mocks for the app's own modules -- the
// stub `searchProviders` below stands in for the API, exactly as the gallery
// and OfficeDetailPanel's real caller do.

afterEach(() => cleanup())

/** Resolves the one office the fixture names, and nothing else. */
const searchProviders = (query: string): Promise<Office[]> =>
  Promise.resolve(query.trim().toLowerCase() === 'racine' ? [kestrowBreastHealth] : [])

/** A destination that matches "racine" (Racine Providers) and one that doesn't
 *  (Search & Browse) -- so the destination filter has something to prove. */
const DESTINATIONS: NavEntry[] = [
  { to: '/', icon: 'search', label: 'Search & Browse' },
  { to: '/racine-directory', icon: 'building', label: 'Racine Providers' },
]

/** Prints the current route, so a fallback `navigate()` (no page handler
 *  registered) can be asserted the same way a real page would observe it. */
function LocationProbe() {
  const location = useLocation()
  return <p>at {location.pathname}</p>
}

function Providers({ handlers, children }: { handlers?: PagePaletteHandlers; children: ReactNode }) {
  const tree = (
    <MemoryRouter initialEntries={['/search']}>
      {children}
      <Routes>
        <Route path="/offices/:id" element={<LocationProbe />} />
        <Route path="/docs" element={<LocationProbe />} />
        <Route path="/docs/:id" element={<LocationProbe />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>
  )
  return handlers ? <PaletteContext.Provider value={{ current: handlers }}>{tree}</PaletteContext.Provider> : tree
}

function renderPalette(
  handlers?: PagePaletteHandlers,
  onClose: () => void = vi.fn(),
  destinations: NavEntry[] = DESTINATIONS,
) {
  render(
    <Providers handlers={handlers}>
      <CommandPalette open onClose={onClose} destinations={destinations} searchProviders={searchProviders} />
    </Providers>,
  )
  return { onClose }
}

describe('CommandPalette', () => {
  it('opens with focus on the combobox, an unfiltered destination list, and no OFFICES group', () => {
    renderPalette()

    expect(screen.getByRole('dialog', { name: 'Search or jump' })).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toHaveFocus()
    expect(screen.getByRole('option', { name: /Go to Search & Browse/ })).toBeInTheDocument()
    expect(screen.queryByText('Offices')).not.toBeInTheDocument()
  })

  it('typing a query surfaces the matching provider, Suggest a change, and a matching destination', async () => {
    renderPalette()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'racine' } })

    const option = await screen.findByRole('option', { name: /^Kestrow Regional Breast Health/ })
    expect(within(option).getByText('Oncology · Caledonia')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Suggest a change…/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Go to Racine Providers/ })).toBeInTheDocument()
    // "Search & Browse" does not contain "racine" -- it must not survive the filter.
    expect(screen.queryByRole('option', { name: /Go to Search & Browse/ })).not.toBeInTheDocument()
  })

  it('Enter on the active provider calls openRecord with that office, then onClose', async () => {
    const openRecord = vi.fn()
    const { onClose } = renderPalette({ openRecord })

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'racine' } })
    await screen.findByRole('option', { name: /^Kestrow Regional Breast Health/ })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })

    expect(openRecord).toHaveBeenCalledWith(kestrowBreastHealth)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Enter navigates to the office route when no openRecord is registered', async () => {
    renderPalette()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'racine' } })
    await screen.findByRole('option', { name: /^Kestrow Regional Breast Health/ })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })

    expect(await screen.findByText(`at /offices/${kestrowBreastHealth.id}`)).toBeInTheDocument()
  })

  it('arrowing to Suggest a change and pressing Enter calls requestUpdate', async () => {
    const requestUpdate = vi.fn()
    renderPalette({ requestUpdate })

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'racine' } })
    await screen.findByRole('option', { name: /^Kestrow Regional Breast Health/ })
    const dialog = screen.getByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'ArrowDown' })
    fireEvent.keyDown(dialog, { key: 'Enter' })

    expect(requestUpdate).toHaveBeenCalledWith(kestrowBreastHealth)
  })

  it('a registered page action appears under ACTIONS and Enter runs it', () => {
    const run = vi.fn()
    const { onClose } = renderPalette({
      actions: [{ id: 'export-csv', label: 'Export current results as CSV', icon: 'download', run }],
    })

    // Empty query: the action is first (Suggest a change is skipped -- no
    // providers yet -- and destinations come after page actions).
    expect(screen.getByRole('option', { name: 'Export current results as CSV' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })

    expect(run).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape closes the palette and returns focus to what had it before opening', () => {
    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>opener</button>
          <MemoryRouter>
            <CommandPalette open={open} onClose={() => setOpen(false)} destinations={DESTINATIONS} searchProviders={searchProviders} />
          </MemoryRouter>
        </>
      )
    }
    render(<Harness />)

    const opener = screen.getByRole('button', { name: 'opener' })
    opener.focus()
    expect(opener).toHaveFocus()
    fireEvent.click(opener)
    expect(screen.getByRole('combobox')).toHaveFocus()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('an unmatched query shows the no-match hint', async () => {
    renderPalette()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzz' } })

    expect(await screen.findByText('No offices match “zzz”.')).toBeInTheDocument()
  })
})

/**
 * "Go to Guides" is a
 * destination like any other (it is in NAV); for a typed query the group
 * lists the matching job aids on the viewer's own shelf -- never a chapter,
 * never an aid above the level, never a Master aid below Master -- and
 * only where the shell offers Guides at all.
 */
const GUIDES_DESTINATION: NavEntry = { to: '/docs', icon: 'help', label: 'Guides' }
const WITH_GUIDES = [...DESTINATIONS, GUIDES_DESTINATION]

function renderAs(role: Role | null, destinations: NavEntry[] = WITH_GUIDES, guides?: GuideOption[]) {
  const palette = <CommandPalette open onClose={vi.fn()} destinations={destinations} searchProviders={searchProviders} guides={guides} />
  render(
    <Providers>
      {role ? <AuthContext.Provider value={authFor(role)}>{palette}</AuthContext.Provider> : palette}
    </Providers>,
  )
}

const type = (value: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value } })
const guideRows = () => {
  const heading = screen.queryByText('Guides', { selector: '[role="presentation"]' })
  if (!heading) return []
  return screen.getAllByRole('option').filter((o) => o.id && o.textContent?.includes('Job aid')).map((o) => o.textContent?.replace('Job aid', '').trim())
}

describe('CommandPalette GUIDES (open-guides)', () => {
  it('offers "Go to Guides" as a destination, and no guide rows before a query', () => {
    renderAs('lite')
    expect(screen.getByRole('option', { name: /Go to Guides/ })).toBeInTheDocument()
    expect(guideRows()).toEqual([])
    // The cursor still opens on the first destination, not on a guide.
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('Go to Search & Browse')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('lists the matching job aids on the viewer’s own shelf for a query, and opens one', () => {
    renderAs('lite')
    type('search')
    expect(screen.getByText('Guides', { selector: '[role="presentation"]' })).toBeInTheDocument()
    const row = screen.getByRole('option', { name: /Searching the directory/ })
    expect(row).toHaveTextContent('Job aid')
    fireEvent.click(row)
    expect(screen.getByText('at /docs/searching')).toBeInTheDocument()
  })

  it('never offers a chapter, a reference entry or an aid still being rewritten', () => {
    renderAs('owner')
    type('sav')
    // ch-7 "Saved filters" is a chapter: not offered; the aid is.
    expect(screen.queryByRole('option', { name: /^Saved filters/ })).toBeNull()
    expect(screen.getByRole('option', { name: /Saving the searches you repeat/ })).toBeInTheDocument()
    type('rewritten')
    expect(screen.queryByRole('option', { name: /An aid still being rewritten/ })).toBeNull()
    type('words')
    expect(screen.queryByRole('option', { name: /Words the directory uses/ })).toBeNull()
  })

  it('never offers an aid above the level, and a Master aid to Master only', () => {
    for (const role of ['lite', 'staff', 'steward'] as Role[]) {
      renderAs(role)
      type('teams')
      expect(screen.queryByRole('option', { name: /Setting up your teams/ }), role).toBeNull()
      cleanup()
    }
    renderAs('lite')
    type('review')
    expect(screen.queryByRole('option', { name: /Sending a change for review/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Reviewing changes from your team/ })).toBeNull()
    cleanup()
    renderAs('owner')
    type('teams')
    expect(screen.getByRole('option', { name: /Setting up your teams/ })).toBeInTheDocument()
  })

  it('reads as Lite with no account (the gallery), never as anything higher', () => {
    renderAs(null)
    type('teams')
    expect(screen.queryByRole('option', { name: /Setting up your teams/ })).toBeNull()
  })

  it('offers no guide where the shell offers no Guides', () => {
    renderAs('lite', DESTINATIONS)
    type('search')
    expect(screen.queryByText('Guides', { selector: '[role="presentation"]' })).toBeNull()
    expect(screen.queryByRole('option', { name: /Searching the directory/ })).toBeNull()
  })

  it('lists at most six aids for one query', () => {
    const many: GuideOption[] = Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, label: `Aid ${i}`, meta: 'Job aid', to: `/docs/a${i}` }))
    renderAs('owner', WITH_GUIDES, many)
    type('aid')
    expect(screen.getAllByRole('option', { name: /^Aid \d/ })).toHaveLength(6)
  })
})
