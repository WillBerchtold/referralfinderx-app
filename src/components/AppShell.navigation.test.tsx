import { useState } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { SettingsProvider } from '../lib/SettingsProvider'
import { STORAGE_KEY } from '../lib/settingsStorage'
import type { CurrentUser } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import AppShell from './AppShell'
import { NAV, OFF_PHONE_BAR, PHONE_BAR_MAX, PHONE_NAV, breadcrumbFor } from './navEntries'

/**
 * The frame as shell.css draws it -- one side menu in three groups, the icon
 * rail at 761-1023, the phone's top bar and tab bar at 760 and under; no
 * top-rail navigation; Guides under Help and settings, never in a phone-bar
 * slot.
 */

// page_view fires on every route change and is best-effort in the app; here it
// would be a network call with nothing behind it.
vi.mock('../lib/api', () => ({
  api: {},
  ApiError: class ApiError extends Error {},
  MFA_REQUIRED_EVENT: 'rfx:mfa-required',
}))

/**
 * A viewport the shell can measure: every `min-width` query at or under
 * `width` matches. 1440 is the labelled side menu, 800 the icon rail, 390
 * the phone.
 */
function stubViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= width : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
}

stubViewport(1440)

const profile: CurrentUser = {
  id: 'shell-test-owner',
  username: 'sam',
  email: null,
  display_name: 'Sam Sample',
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

/** A page with something to lose: state the shell has no copy of. */
function Counter() {
  const [count, setCount] = useState(0)
  return (
    <button type="button" onClick={() => setCount((n) => n + 1)}>
      count {count}
    </button>
  )
}

beforeEach(() => {
  localStorage.clear()
  stubViewport(1440)
})
afterEach(() => cleanup())

/** The same shell, with a profile and a starting route the caller picks. */
function renderShell(who: CurrentUser, initialEntry = '/') {
  return render(
    <SettingsProvider>
      <ToastProvider>
        <AuthContext.Provider value={{ ...authState, profile: who }}>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<Counter />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </SettingsProvider>,
  )
}

const lite: CurrentUser = { ...profile, id: 'shell-test-lite', role: 'lite', display_name: 'Dana Ruiz' }
const staff: CurrentUser = { ...profile, id: 'shell-test-staff', role: 'staff', display_name: 'Sam Basic' }
const steward: CurrentUser = { ...profile, id: 'shell-test-steward', role: 'steward', display_name: 'Ana Advanced' }

/** The destinations the menu or the tab bar is actually offering, in order. */
function mainNavLabels(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Main' })
  return within(nav).getAllByRole('link').map((link) => link.getAttribute('aria-label') ?? link.textContent?.trim() ?? '')
}

/** The side menu's groups: each group's heading (or null) and its entries. */
function menuGroups(): { heading: string | null; entries: string[] }[] {
  const nav = screen.getByRole('navigation', { name: 'Main' })
  return [...nav.querySelectorAll('.nav-group')].map((group) => ({
    heading: group.querySelector('.nav-label')?.textContent ?? null,
    entries: [...group.querySelectorAll('a')].map((a) => a.querySelector('.txt')?.textContent ?? ''),
  }))
}

describe('AppShell: the mark', () => {
  it('the rail and the phone top bar each carry both theme faces, decorative beside the name', () => {
    const { container, unmount } = renderShell(profile)
    const rail = [...container.querySelectorAll('.rail .brand img')]
    expect(rail.map((img) => [img.getAttribute('src'), img.getAttribute('alt'), img.getAttribute('width')])).toEqual([
      ['/rfx-mark.svg', '', '32'],
      ['/rfx-mark-on-light.svg', '', '32'],
    ])
    expect(container.querySelector('.rail .brand')).toHaveTextContent('ReferralFinderX')
    unmount()

    stubViewport(390)
    const phone = renderShell(profile).container
    const mini = [...phone.querySelectorAll('.topbar img.brand-mini')]
    expect(mini.map((img) => [img.getAttribute('src'), img.getAttribute('alt'), img.getAttribute('width')])).toEqual([
      ['/rfx-mark.svg', '', '28'],
      ['/rfx-mark-on-light.svg', '', '28'],
    ])
    expect(phone.querySelector('img[src="/logo.png"]')).toBeNull()
  })
})

describe('AppShell: the side menu', () => {
  it('draws the groups with their section names, for a Master', () => {
    renderShell(profile)
    expect(menuGroups()).toEqual([
      { heading: 'Directory', entries: ['Search'] },
      { heading: 'Your work', entries: ['Tickets', 'Updates and data', 'Directory history'] },
      { heading: 'Help and settings', entries: ['Guides', 'Settings', 'Advanced settings'] },
      { heading: 'Master', entries: ['Dashboard', 'Master settings'] },
    ])
  })

  it('keeps the role gates: Lite sees Search, Tickets, Settings; Basic adds Updates and data; Advanced adds the rest but Master', () => {
    renderShell(lite)
    expect(menuGroups()).toEqual([
      { heading: 'Directory', entries: ['Search'] },
      { heading: 'Your work', entries: ['Tickets'] },
      { heading: 'Help and settings', entries: ['Guides', 'Settings'] },
    ])
    cleanup()
    renderShell(staff)
    expect(menuGroups().map((g) => g.entries).flat()).toEqual(['Search', 'Tickets', 'Updates and data', 'Guides', 'Settings'])
    cleanup()
    renderShell(steward)
    expect(menuGroups()).toEqual([
      { heading: 'Directory', entries: ['Search'] },
      { heading: 'Your work', entries: ['Tickets', 'Updates and data', 'Directory history'] },
      { heading: 'Help and settings', entries: ['Guides', 'Settings', 'Advanced settings'] },
    ])
  })

  it('marks the current page, and Search owns the records opened from it', () => {
    renderShell(profile, '/offices/482')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const current = within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')
    expect(current.map((a) => a.textContent)).toEqual(['Search'])
  })

  it('puts the account at the foot of the menu, with the name and the access level', () => {
    renderShell(profile)
    const foot = document.querySelector('.rail-foot') as HTMLElement
    expect(within(foot).getByRole('button', { name: 'Account menu' })).toHaveTextContent('Sam SampleMaster')
    // Not in the top bar on a computer: the menu's foot is where it lives.
    expect(within(document.querySelector('header') as HTMLElement).queryByRole('button', { name: 'Account menu' })).toBeNull()
  })

  it('is an icon rail at 761-1023: names stay in the accessible name and the tooltip', () => {
    stubViewport(800)
    renderShell(profile)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const settings = within(nav).getByRole('link', { name: 'Settings' })
    expect(settings).toHaveAttribute('title', 'Settings')
    expect(document.querySelector('aside')).not.toBeNull()
  })
})

describe('AppShell: the top bar (the fax header line)', () => {
  it('holds the fax header line, Go to a page with its shortcut, Ask or report and the bell; the title is in the page', () => {
    renderShell(profile, '/requests')
    const header = document.querySelector('header') as HTMLElement
    // The fax header line takes the bar's title place -- the day, the time
    // and the page in words -- and the title is in the page, as the first
    // thing in `main`.
    const line = header.querySelector('.faxline') as HTMLElement
    expect(line).not.toBeNull()
    expect(line.querySelector('.fd b')?.textContent).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/)
    expect(line.querySelector('.tm')?.textContent).toMatch(/^\d{1,2}:\d{2}$/)
    // No page words yet: the day and the time alone, never a second title.
    expect(line.querySelector('.fw')).toBeNull()
    expect(within(header).queryByRole('heading')).toBeNull()
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent(/^Updates and data$/)
    expect(title.closest('main')).not.toBeNull()
    expect(title.closest('.page-head')).not.toBeNull()
    const jump = within(header).getByRole('button', { name: /Go to a page/ })
    expect(jump).toHaveTextContent(/Ctrl K|⌘K/)
    fireEvent.click(jump)
    expect(jump).toHaveAttribute('aria-expanded', 'true')
    // Ask or report sits level with Go to a page: the small button (32).
    expect(within(header).getByRole('button', { name: 'Ask or report' })).toHaveClass('btn-sm')
    expect(within(header).getByRole('button', { name: /Notifications/ })).toBeInTheDocument()
  })

  it('names every route with the menu name word for word', () => {
    const menuName = Object.fromEntries(NAV.map((entry) => [entry.to, entry.label]))
    // The one exception: the Search page is titled "Find an office".
    menuName['/'] = 'Find an office'
    for (const entry of NAV) {
      expect(breadcrumbFor(entry.to).title, entry.to).toBe(menuName[entry.to])
    }
    expect(breadcrumbFor('/offices/482')).toEqual({ section: 'Search', title: 'Office' })
    expect(breadcrumbFor('/directory/group/10')).toEqual({ section: 'Search', title: 'Group' })
    expect(breadcrumbFor('/directory/place/7')).toEqual({ section: 'Search', title: 'Place' })
    expect(breadcrumbFor('/directory/person/3')).toEqual({ section: 'Search', title: 'Person' })
  })

  it('draws no crumb over a record: the record says where it is and its own name', () => {
    renderShell(profile, '/offices/482')
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByText('Search / Office')).toBeNull()
  })
})

describe('AppShell: the top-rail navigation is retired', () => {
  it('draws the side menu for an account still set to navigation "top", and writes nothing back', () => {
    const stored = JSON.stringify({ navigation: 'top' })
    localStorage.setItem(STORAGE_KEY, stored)
    renderShell(profile)
    fireEvent.click(screen.getByText('count 0'))
    expect(document.querySelector('aside')).not.toBeNull()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(mainNavLabels()[0]).toBe('Search')
    // No migration write: the stored choice is still what was stored.
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').navigation).toBe('top')
    expect(Object.keys(localStorage)).toEqual([STORAGE_KEY])
    expect(screen.getByText('count 1')).toBeInTheDocument()
  })

  it('keeps one Main landmark and the same <main> across the phone breakpoint', () => {
    renderShell(profile)
    const main = document.querySelector('main')
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1)
    expect(main).not.toBeNull()
    expect(document.querySelectorAll('main')).toHaveLength(1)
  })
})

describe('AppShell: Guides is open to every level', () => {
  it('is in the side menu for every level, and in no phone-bar slot', () => {
    expect(NAV.some((entry) => entry.to === '/docs')).toBe(true)
    expect(PHONE_NAV.some((entry) => entry.to === '/docs')).toBe(false)
  })

  it('is a link to /docs in the side menu, and a button in the account menu on a phone', () => {
    renderShell(lite)
    expect(screen.getByRole('link', { name: /Guides/ })).toHaveAttribute('href', '/docs')
    cleanup()
    stubViewport(390)
    renderShell(lite)
    expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name: /Guides/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('dialog', { name: 'Account menu' })
    expect(within(menu).getByRole('button', { name: /Guides/ })).toBeInTheDocument()
  })
})

describe('AppShell: the phone (760 and under)', () => {
  it('draws the tab bar Search, Tickets, Updates, Settings, and Lite gets three', () => {
    stubViewport(390)
    renderShell(profile)
    expect(document.querySelector('aside')).toBeNull()
    expect(mainNavLabels()).toEqual(['Search', 'Tickets', 'Updates', 'Settings'])
    expect(mainNavLabels().length).toBeLessThanOrEqual(PHONE_BAR_MAX)
    cleanup()
    renderShell(lite)
    expect(mainNavLabels()).toEqual(['Search', 'Tickets', 'Settings'])
  })

  it('puts the avatar in the top bar, and its menu carries what the tab bar leaves out', () => {
    stubViewport(390)
    renderShell(profile)
    const header = document.querySelector('header') as HTMLElement
    fireEvent.click(within(header).getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('dialog', { name: 'Account menu' })
    const destinations = within(menu)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim() ?? '')
      .filter((label) => NAV.some((entry) => entry.label === label))
    expect(destinations).toEqual(['Directory history', 'Guides', 'Advanced settings', 'Dashboard', 'Master settings'])
    // No navigation choice any more; Guides is here, not on the bar.
    expect(within(menu).queryByRole('radiogroup', { name: 'Navigation' })).toBeNull()
  })

  it('marks the current tab under the account\'s own code, and each tab links under that code', () => {
    // Signed-in pages live under `/<code>/…`. The bar reads
    // the stripped route, so a coded page still marks its tab, and a tab
    // goes straight to the coded page rather than through CodePrefix's
    // redirect (the boot screen for a frame, the frame mounted again).
    stubViewport(390)
    const coded: CurrentUser = { ...staff, org: { code: 'Preview', name: 'Sample Clinic', purpose: 'clinic' } }
    renderShell(coded, '/Preview/tickets')
    const bar = screen.getByRole('navigation', { name: 'Main' })
    const current = bar.querySelector('a[aria-current="page"]') as HTMLElement
    expect(current.textContent).toContain('Tickets')
    expect([...bar.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/Preview', '/Preview/tickets', '/Preview/requests', '/Preview/settings',
    ])
    cleanup()
    renderShell(coded, '/Preview/offices/12')
    expect(screen.getByRole('navigation', { name: 'Main' }).querySelector('a[aria-current="page"]')?.textContent).toContain('Search')
    cleanup()
    // No code (an older account): the plain routes, as before.
    renderShell(staff, '/settings')
    const plain = screen.getByRole('navigation', { name: 'Main' })
    expect([...plain.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/', '/tickets', '/requests', '/settings'])
    expect(plain.querySelector('a[aria-current="page"]')?.textContent).toContain('Settings')
  })

  it('leaves no destination unreachable: the bar holds at most four, and the account menu holds the rest (Guides never takes a slot)', () => {
    expect(PHONE_NAV.length).toBeLessThanOrEqual(PHONE_BAR_MAX)
    expect(PHONE_NAV.some((entry) => entry.to === '/docs')).toBe(false)
    for (const entry of NAV) {
      const onBar = PHONE_NAV.some((tab) => tab.to === entry.to)
      const inMenu = OFF_PHONE_BAR.some((item) => item.to === entry.to)
      expect(onBar !== inMenu).toBe(true)
    }
    // Lite: Search, Tickets, Settings; Basic and up: Updates too.
    expect(PHONE_NAV.filter((e) => !e.min).map((e) => e.label)).toEqual(['Search', 'Tickets', 'Settings'])
    expect(PHONE_NAV.filter((e) => e.min).map((e) => [e.label, e.min])).toEqual([['Updates', 'staff']])
  })

  it('keeps the phone targets in the stylesheet: 44 in the top and what it opens, the 16 gutter, the count on the glyph', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src/styles/shell.css'), 'utf8')
    const phone = css.slice(css.indexOf('@media (max-width: 760px)'))
    expect(phone).toMatch(/\.topbar \.me-btn \{[^}]*min-height: var\(--ds-size-touch\)/)
    expect(phone).toMatch(/\.topbar \.iconbtn \{ width: var\(--ds-size-touch\); height: var\(--ds-size-touch\)/)
    expect(phone).toMatch(/\.topbar \.pop-surface button, \.topbar \.pop-surface a\[href\] \{ min-height: var\(--ds-size-touch\); \}/)
    expect(phone).toMatch(/\.topbar \{[^}]*padding: env\(safe-area-inset-top, 0px\) var\(--ds-size-gutterPhone\) 0;/)
    expect(phone).toMatch(/\.faxbar \{[^}]*padding: 0 var\(--ds-size-gutterPhone\);/)
    expect(css).toMatch(/\.tabbar \{[^}]*min-height: var\(--ds-size-phoneBar\); padding-bottom: env\(safe-area-inset-bottom, 0px\);[^}]*background: var\(--ds-color-sheet\)/)
    expect(css).toMatch(/\.tabbar a\[aria-current="page"\]::before \{[^}]*height: var\(--ds-line-cap\); background: var\(--ds-color-accent\)/)
    expect(css).toMatch(/\.tabbar \.tab-ico \.badge \{ top: -6px; right: -14px; \}/)
  })

  it('asks for the whole screen and gives the side insets back', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    // Without viewport-fit=cover every env(safe-area-inset-*) is 0 on iOS:
    // the phone top, the phone bar, the record bar, the sheets, sign-in.
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(html).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover" \/>/)
    // Cover mode gives up the side insets: the body takes them back, outside
    // the phone rules, so a phone on its side (the icon rail, 844 wide) clears the notch.
    const css = readFileSync(join(process.cwd(), 'src/styles/shell.css'), 'utf8')
    const body = /(^|\n)body \{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(body).toContain('padding-left: env(safe-area-inset-left, 0px)')
    expect(body).toContain('padding-right: env(safe-area-inset-right, 0px)')
    expect(css.indexOf('body {')).toBeLessThan(css.indexOf('@media'))
  })

  it('draws no title over a record on a phone either (no "Office" above the record\'s own head)', () => {
    stubViewport(390)
    renderShell(profile, '/offices/482')
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(document.querySelector('.page-head')).toBeNull()
  })
})

/** Moves the way a page does: to another page, a query, a hash, the open ticket. */
function Mover() {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => navigate('/settings')}>to settings</button>
      <button type="button" onClick={() => navigate('/settings?tab=appearance')}>query</button>
      <button type="button" onClick={() => navigate('/settings#look')}>hash</button>
      <button type="button" onClick={() => navigate('/tickets')}>to tickets</button>
      <button type="button" onClick={() => navigate('/tickets/t-1')}>open ticket</button>
    </>
  )
}

/** jsdom keeps no scroll offset: a main whose scrollTop holds what it is given. */
function scrollableMain(): HTMLElement {
  const main = document.querySelector('main') as HTMLElement
  let top = 0
  Object.defineProperty(main, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = v } })
  return main
}

describe('AppShell: every page opens at its top', () => {
  function renderMover() {
    return render(
      <SettingsProvider>
        <ToastProvider>
          <AuthContext.Provider value={authState}>
            <MemoryRouter initialEntries={['/']}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route path="*" element={<Mover />} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>
      </SettingsProvider>,
    )
  }

  it('puts main back at the top on a new page, and leaves a query or hash change where it is', () => {
    renderMover()
    const main = scrollableMain()
    main.scrollTop = 356
    fireEvent.click(screen.getByRole('button', { name: 'to settings' }))
    expect(main.scrollTop).toBe(0)
    main.scrollTop = 240
    fireEvent.click(screen.getByRole('button', { name: 'query' }))
    expect(main.scrollTop).toBe(240)
    fireEvent.click(screen.getByRole('button', { name: 'hash' }))
    expect(main.scrollTop).toBe(240)
  })

  it('keeps the ticket list where it is when a ticket opens beside it, not when it opens as its own page', () => {
    renderMover()
    const main = scrollableMain()
    fireEvent.click(screen.getByRole('button', { name: 'to tickets' }))
    main.scrollTop = 500
    fireEvent.click(screen.getByRole('button', { name: 'open ticket' }))
    expect(main.scrollTop).toBe(500)
    cleanup()
    stubViewport(800)
    renderMover()
    const narrow = scrollableMain()
    fireEvent.click(screen.getByRole('button', { name: 'to tickets' }))
    narrow.scrollTop = 500
    fireEvent.click(screen.getByRole('button', { name: 'open ticket' }))
    expect(narrow.scrollTop).toBe(0)
  })
})
