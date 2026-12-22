import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { DOCS_SHELF_TITLE, type DocEntry } from '../lib/docs'
import { DOCS_MANIFEST } from '../lib/docsSource'
import { AskOrReportContext, type AskOrReportSeed } from '../lib/tickets'
import type { CurrentUser, Role } from '../lib/types'
import Docs from './Docs'

/**
 * Guides -- the shelf:
 *
 *   1. Every guide at or below the reader's level is on it, Lite through
 *      Master; nothing above the level is named, and a Master guide is on no
 *      shelf below Master.
 *   2. An empty shelf points at Ask or report, not at the old `/help`.
 *
 * And the page's older rules, still true: the level is a Chip, never a
 * StatusPill; the release card's What's new is the only accent plate; one
 * motion; no table.
 *
 * The page is exercised on the small fixed set in `src/test/docsFixture.ts`,
 * which carries a guide at every level.
 */

vi.mock('../lib/docsBundle/manifest.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_MANIFEST }))
vi.mock('../lib/docsBundle/bodies.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_BODIES }))

const profile: CurrentUser = {
  id: 'docs-test-owner',
  username: 'lena',
  email: null,
  display_name: 'Lena Hartlowe',
  role: 'owner',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z',
  disabled_at: null,
  ui_prefs: {},
  created_at: '2025-06-01T09:00:00Z',
}

// Nothing under test reads `session`; the cast satisfies the type for the
// places that pass it through without looking at it.
const authState: AuthState = {
  session: {} as Session,
  profile,
  loading: false,
  unprovisioned: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  setupLinkError: null,
  aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

function renderDocs(role: Role, extra: Partial<CurrentUser> = {}) {
  return render(
    <AuthContext.Provider value={{ ...authState, profile: { ...profile, role, ...extra } }}>
      <MemoryRouter initialEntries={['/docs']}>
        <Docs />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

/** The titles of the rows on the shelf, in order. */
function shelfTitles(): string[] {
  const list = screen.queryByRole('list', { name: DOCS_SHELF_TITLE })
  if (!list) return []
  return within(list).getAllByRole('listitem').map((row) => row.querySelector('.font-bold')?.textContent ?? '')
}

const byId = (id: string) => DOCS_MANIFEST.entries.find((e) => e.id === id) as DocEntry

afterEach(() => cleanup())

describe('the shelf', () => {
  it('lists every guide at or below the level', () => {
    renderDocs('lite')
    expect(shelfTitles()).toEqual([byId('searching').title, byId('column-picker').title, byId('saved-filters').title])
    cleanup()
    renderDocs('staff')
    expect(shelfTitles()).toContain(byId('sending-for-review').title)
    expect(shelfTitles()).not.toContain(byId('reviewing-changes').title)
    cleanup()
    renderDocs('steward')
    expect(shelfTitles()).toContain(byId('reviewing-changes').title)
    cleanup()
    renderDocs('owner')
    expect(shelfTitles()).toEqual([
      'Searching the directory', 'Choosing which columns show', 'Saving the searches you repeat',
      'Sending a change for review', 'Changing every office in a group', 'Reviewing changes from your team', 'Setting up your teams',
    ])
  })

  it('opens each row at its own address', () => {
    renderDocs('owner')
    const list = screen.getByRole('list', { name: DOCS_SHELF_TITLE })
    const hrefs = within(list).getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual([
      '/docs/searching', '/docs/column-picker', '/docs/saved-filters',
      '/docs/sending-for-review', '/docs/group-suggest', '/docs/reviewing-changes', '/docs/master-teams',
    ])
  })
})

describe('a Master aid is on no shelf below Master', () => {
  it('lists it for Master only, and names it nowhere on the page below Master', () => {
    for (const role of ['lite', 'staff', 'steward'] as Role[]) {
      const { container } = renderDocs(role)
      expect(container.textContent ?? '', role).not.toContain('Setting up your teams')
      expect(container.textContent ?? '', role).not.toContain('Master')
      cleanup()
    }
    renderDocs('owner')
    expect(shelfTitles()).toContain('Setting up your teams')
  })

  it('follows the acting role: a Master a ceiling holds at Advanced reads the Advanced shelf', () => {
    renderDocs('owner', { acting_role: 'steward', teams: [] })
    expect(shelfTitles()).not.toContain('Setting up your teams')
    expect(shelfTitles()).toContain('Reviewing changes from your team')
  })

  it('names no level above Lite to a Lite reader', () => {
    const { container } = renderDocs('lite')
    for (const word of ['Basic', 'Advanced', 'Master']) expect(container.textContent ?? '').not.toContain(word)
  })
})

describe('the row', () => {
  it('prints the level as a Chip and never as a StatusPill', () => {
    const { container } = renderDocs('owner')
    // A StatusPill always carries one of the four status inks. Not one is here.
    expect(container.querySelectorAll('[class*="--status-"]')).toHaveLength(0)
    const rows = within(screen.getByRole('list', { name: DOCS_SHELF_TITLE })).getAllByRole('listitem')
    const chips = rows.map((row) => row.querySelector('.chip')?.textContent)
    expect(chips).toEqual(['Lite', 'Lite', 'Lite', 'Basic', 'Basic', 'Advanced', 'Master'])
    for (const row of rows) expect(row.querySelector('.chip')?.classList.contains('status')).toBe(false)
  })

  it('ends the name line with the level and nothing else', () => {
    renderDocs('owner')
    const rows = within(screen.getByRole('list', { name: DOCS_SHELF_TITLE })).getAllByRole('listitem')
    for (const row of rows) expect(row.querySelector('.meta')?.textContent ?? '').toMatch(/^(?:Lite|Basic|Advanced|Master)$/)
  })

  /* The shelf is dense -- two lines a row, the chip on the name line. */
  it('keeps each row to two lines: no status line, no reserved gutter', () => {
    renderDocs('owner')
    const rows = within(screen.getByRole('list', { name: DOCS_SHELF_TITLE })).getAllByRole('listitem')
    for (const row of rows) {
      const nameLine = row.querySelector('.font-bold')?.parentElement as HTMLElement
      expect(nameLine.querySelector('.chip')).not.toBeNull()
      expect(row.querySelectorAll('p')).toHaveLength(1)
      expect(row.querySelector('.mt-1\\.5')).toBeNull()
      expect(row.className).not.toMatch(/\bpl-|\bborder-l\b/)
    }
  })

  it('drops the level chip where every row is at the reader\'s own level', () => {
    renderDocs('lite')
    const list = screen.getByRole('list', { name: DOCS_SHELF_TITLE })
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(list.querySelectorAll('.chip')).toHaveLength(0)
  })

  /* Containment: the answer line is the
     element that cuts with "...", so it carries the whole text on hover; under
     30rem it wraps to two lines instead. */
  it('puts the whole answer on the line that is cut, and wraps it to two lines on a phone', () => {
    renderDocs('owner')
    const rows = within(screen.getByRole('list', { name: DOCS_SHELF_TITLE })).getAllByRole('listitem')
    rows.forEach((row) => {
      const line = row.querySelector('p.byline.truncate') as HTMLElement
      expect(line).not.toBeNull()
      expect(line.getAttribute('title')).toBe(line.textContent)
      expect(line.firstElementChild?.className).toContain('max-[30rem]:line-clamp-2')
    })
  })
})

describe('an empty shelf points at Ask or report', () => {
  function renderEmpty(open?: (seed?: AskOrReportSeed) => void) {
    // Lite reads only Lite guides; make every one Basic for this render.
    const { entries } = DOCS_MANIFEST
    const saved = entries.map((e) => e.minLevel)
    entries.forEach((e) => { if (e.minLevel === 'lite') e.minLevel = 'basic' })
    const tree = (
      <AuthContext.Provider value={{ ...authState, profile: { ...profile, role: 'lite' } }}>
        <MemoryRouter initialEntries={['/docs']}>
          <Docs />
        </MemoryRouter>
      </AuthContext.Provider>
    )
    const out = render(open ? <AskOrReportContext.Provider value={{ open }}>{tree}</AskOrReportContext.Provider> : tree)
    entries.forEach((e, i) => { e.minLevel = saved[i] })
    return out
  }

  it('says so, and opens the Ask or report drawer with a question -- never a link to /help', () => {
    const open = vi.fn()
    const { container } = renderEmpty(open)
    expect(screen.getByText('No job aids for your level yet')).toBeInTheDocument()
    expect(container.querySelector('a[href^="/help"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'question' })
  })

  it('draws no button and no sentence about one where the shell offers no drawer', () => {
    const { container } = renderEmpty()
    expect(screen.getByText('No job aids for your level yet')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.textContent ?? '').not.toContain('Ask or report')
  })
})

describe("the release card is the page's only emphasis", () => {
  it('is the only element using the accent plate', () => {
    const { container } = renderDocs('owner')
    const plated = [...container.querySelectorAll('[class*="bg-[var(--accent)]"]')]
    expect(plated).toHaveLength(1)
    const card = screen.getByRole('region', { name: /What’s new in ReferralFinderX/ })
    expect(card.contains(plated[0])).toBe(true)
  })
})

describe('the page', () => {
  it('carries the overlay enter once, in the page column every page uses', () => {
    const { container } = renderDocs('owner')
    expect(container.querySelectorAll('.enter-overlay')).toHaveLength(1)
    expect(container.querySelector('.page.enter-overlay')).not.toBeNull()
  })

  it('draws no table and no h1 (the shell prints the one h1, "Guides")', () => {
    const { container } = renderDocs('owner')
    expect(container.querySelector('table')).toBeNull()
    expect(container.querySelector('h1')).toBeNull()
  })

  /* Found at 375px in the browser, not here: a grid with no declared track
     takes its content's min-content as the column's minimum, and a row of
     `truncate` text is `white-space: nowrap`, so the column measured 1641px
     and `main` scrolled sideways by 1283. `grid-cols-*` writes
     `minmax(0, 1fr)`, which is what lets the ellipsis do its job. */
  it('declares its grid track, in one column', () => {
    const { container } = renderDocs('owner')
    const grid = container.querySelector('.page > .grid')
    expect(grid?.className).toContain('grid-cols-1')
    expect(grid?.className).not.toContain('lg:grid-cols-2')
    expect(grid?.children).toHaveLength(1)
  })
})
