import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { SettingsProvider } from '../lib/SettingsProvider'
import type { CurrentUser } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import { resetPrintInForTests } from '../ui/motion'
import AppShell from './AppShell'
import { useFaxLine } from './faxLine'

/**
 * The shell: the fax header line in the top bar, the page title in the page,
 * the filed tab, no forced capitals, the avatar and the motion budget.
 */

vi.mock('../lib/api', () => ({
  api: {},
  ApiError: class ApiError extends Error {},
  MFA_REQUIRED_EVENT: 'rfx:mfa-required',
}))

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

const profile: CurrentUser = {
  id: 'faxline-test',
  username: 'lena',
  email: null,
  display_name: 'Lena Sample',
  role: 'staff',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z',
  disabled_at: null,
  ui_prefs: {},
  created_at: '2025-06-01T09:00:00Z',
}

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

/** A page that says the search in words, as Search does. */
function Saying() {
  const [words, setWords] = useState('Cardiology')
  const [busy, setBusy] = useState(false)
  useFaxLine({ words, count: { n: 9, noun: 'offices' }, busy })
  return (
    <>
      <button type="button" onClick={() => setWords('Cardiology, Spanish spoken')}>narrow</button>
      <button type="button" onClick={() => setBusy((b) => !b)}>busy</button>
    </>
  )
}

function renderShell(path = '/', page = <p>A page</p>) {
  return render(
    <SettingsProvider>
      <ToastProvider>
        <AuthContext.Provider value={authState}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={page} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </SettingsProvider>,
  )
}

const css = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8').split(String.fromCharCode(13)).join('')
/** A stylesheet with its prose taken out, so a comment never satisfies or trips a check. */
const rules = (...p: string[]) => css(...p).replace(/\/\*[\s\S]*?\*\//g, '')
/** The declarations of the first rule whose selector list is exactly `selector`. */
function rule(sheet: string, selector: string): string {
  const at = sheet.indexOf(`\n${selector} {`)
  if (at < 0) return ''
  return sheet.slice(sheet.indexOf('{', at) + 1, sheet.indexOf('}', at))
}

beforeEach(() => {
  localStorage.clear()
  stubViewport(1440)
  resetPrintInForTests()
})
afterEach(() => cleanup())

describe('the fax header line', () => {
  it('says the day first and the time alone until the page says its own words: never a second title', () => {
    renderShell('/settings')
    const line = document.querySelector('header .faxline') as HTMLElement
    expect(line.querySelector('.fd b')?.textContent).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{4}$/)
    expect(line.querySelector('.tm .colon')).toHaveTextContent(':')
    expect(line.querySelector('.fw')).toBeNull()
    expect(line.querySelector('.fc')).toBeNull()
    expect(line).not.toHaveTextContent('Settings')
  })

  it('never names a record by its crumb (the record says its own name)', () => {
    renderShell('/offices/7')
    const line = document.querySelector('header .faxline') as HTMLElement
    expect(line.querySelector('.fw')).toBeNull()
    expect(line).not.toHaveTextContent(/Search|Office/)
  })

  it('carries the page\'s words and count, retypes the words when they change, and reads Searching… while busy', () => {
    renderShell('/', <Saying />)
    const line = document.querySelector('header .faxline') as HTMLElement
    expect(line.querySelector('.fw')).toHaveTextContent(/^Cardiology$/)
    expect(line.querySelector('.fw')).not.toHaveClass('retype')
    expect(line.querySelector('.fw')).toHaveAttribute('title', 'Cardiology')
    expect(line.querySelector('.fc')).toHaveTextContent(/^9 offices$/)
    fireEvent.click(screen.getByRole('button', { name: 'narrow' }))
    expect(line.querySelector('.fw')).toHaveTextContent(/^Cardiology, Spanish spoken$/)
    expect(line.querySelector('.fw')).toHaveClass('retype')
    const rule = document.querySelector('header .printrule') as HTMLElement
    expect(rule).not.toHaveClass('run')
    fireEvent.click(screen.getByRole('button', { name: 'busy' }))
    expect(line.querySelector('.busyw')).toHaveTextContent('Searching…')
    expect(rule).toHaveClass('run')
    expect(rule).toHaveAttribute('aria-hidden', 'true')
  })

  it('prints in once per app load, held in memory: a second shell arrives printed, and nothing is stored', () => {
    const { unmount } = renderShell('/')
    expect(document.querySelector('header .faxline')).toHaveClass('printing')
    unmount()
    renderShell('/settings')
    expect(document.querySelector('header .faxline')).not.toHaveClass('printing')
    expect(document.querySelector('header .faxline')).toHaveClass('ticking')
    // The settings provider's own key is the only browser storage key.
    expect(Object.keys(localStorage).every((k) => k === 'referralfinderx.settings')).toBe(true)
    expect(Object.keys(sessionStorage)).toEqual([])
  })

  it('keeps the time at the minute\'s turn', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      vi.setSystemTime(new Date(2026, 9, 14, 9, 59, 30))
      renderShell('/')
      const tm = () => document.querySelector('header .faxline .tm')?.textContent
      const ticking = () => document.querySelector('header .faxline .tm .tm-tick')
      // Two-digit hours, as a fax header prints them ("09:59", "00:02").
      expect(tm()).toBe('09:59')
      // The first minute arrives still; the tick is the minute's turn.
      expect(ticking()).toBeNull()
      expect(document.querySelector('header .faxline .fd b')).toHaveTextContent('Wed 14 Oct 2026')
      act(() => { vi.advanceTimersByTime(31_000) })
      expect(tm()).toBe('10:00')
      expect(ticking()).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('on a phone is its own row under the phone top, day first with the short weekday', () => {
    stubViewport(390)
    renderShell('/settings')
    const header = document.querySelector('header') as HTMLElement
    expect(header.querySelector('.faxline')).toBeNull()
    expect(header.querySelector('.word')).toHaveTextContent('ReferralFinderX')
    const row = document.querySelector('.faxbar .faxline') as HTMLElement
    expect(row.querySelector('.fd b')?.textContent).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{4}$/)
    expect(header.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('on a phone sits in a named region, so no page content is outside a landmark', () => {
    stubViewport(390)
    renderShell('/settings')
    const region = screen.getByRole('region', { name: 'Page summary' })
    expect(region.querySelector('.faxline')).not.toBeNull()
  })
})

describe('the page title, in the page', () => {
  it('is the first heading in main, at the page role for a destination', () => {
    renderShell('/tickets')
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent(/^Tickets$/)
    expect(title).toHaveClass('page-title')
    expect(title).not.toHaveClass('is-sub')
    expect(title.closest('main')).not.toBeNull()
    expect(within(document.querySelector('header') as HTMLElement).queryByRole('heading')).toBeNull()
  })

  it('is not drawn over a record, which draws its own way back and its own name', () => {
    for (const path of ['/offices/7', '/directory/group/3', '/docs/saved-filters']) {
      renderShell(path)
      expect(document.querySelector('.page-head'), path).toBeNull()
      expect(screen.queryByRole('heading', { level: 1 }), path).toBeNull()
      expect(screen.queryByText(/Search \/ /), path).toBeNull()
      cleanup()
    }
  })

  it('keeps the Tickets title at a desk while a ticket is open beside the list', () => {
    renderShell('/tickets/12')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Tickets$/)
    cleanup()
    stubViewport(900)
    renderShell('/tickets/12')
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })
})

describe('shell.css: the filed tab', () => {
  const shell = rules('styles', 'shell.css')
  const filed = rule(shell, '.nav a[aria-current="page"]')

  it('is the page\'s own ground with ink text, a thin green edge on the rail side and a green icon', () => {
    expect(filed).toContain('background: var(--ds-color-rail-on)')
    expect(filed).toContain('color: var(--ds-color-rail-on-ink)')
    expect(filed).toMatch(/box-shadow: inset var\(--ds-line-cap\) 0 0 var\(--ds-color-accent\)/)
    expect(rule(shell, '.nav a[aria-current="page"] .nav-ico')).toContain('color: var(--ds-color-accent)')
    // Never a filled green block.
    expect(filed).not.toMatch(/background:[^;]*accent/)
  })

  it('joins the page with no line: no right edge, and it runs over the column\'s hairline', () => {
    const item = rule(shell, '.nav a')
    expect(item).toContain('border-right: 0')
    expect(item).toContain('margin-right: -1px')
    expect(rule(shell, '.rail')).toContain('z-index: 1')
    expect(rule(shell, '.fcol')).toContain('border-left: var(--ds-line-hair) solid var(--ds-color-line-2)')
    // The page column and main are the sheet, the same token rail-on equals.
    expect(rule(shell, '.fcol > main')).toContain('background: var(--ds-color-sheet)')
  })

  it('stacks the items on the standard\'s 40 pitch, 8 under a group label', () => {
    expect(rule(shell, '.nav-group')).toContain('gap: 0')
    expect(rule(shell, '.nav-label')).toMatch(/margin: \S+ \S+ var\(--ds-space-1\) 12px/)
  })

  it('pulls out 3 px on hover, by transform, in 160 ms', () => {
    expect(rule(shell, '.nav a')).toContain('transition: transform var(--ds-motion-fast) var(--ds-ease-out)')
    expect(shell).toMatch(/\.nav a:hover \{ transform: translateX\(-3px\);/)
  })

  it('puts the 3 px green cap on the phone bar\'s current tab, on the sheet', () => {
    expect(rule(shell, '.tabbar')).toContain('background: var(--ds-color-sheet)')
    const cap = rule(shell, '.tabbar a[aria-current="page"]::before')
    expect(cap).toContain('height: var(--ds-line-cap)')
    expect(cap).toContain('background: var(--ds-color-accent)')
  })
})

describe('plain labels, the avatar and the retired materials', () => {
  it('the menu labels, pop-over heads and section tags are plain words', () => {
    const shell = rules('styles', 'shell.css')
    const baseCss = rules('styles', 'base.css')
    for (const body of [rule(shell, '.nav-label'), rule(shell, '.pop-h'), rule(baseCss, '.kicker')]) {
      expect(body).not.toBe('')
      expect(body).not.toMatch(/text-transform/)
      expect(body).not.toMatch(/letter-spacing/)
    }
    expect(shell + baseCss).not.toMatch(/uppercase/)
  })

  it('the avatar is the solid treatment, no blue test-tag color mixed in', () => {
    const avatar = rule(rules('styles', 'shell.css'), '.avatar')
    expect(avatar).toContain('background: var(--ds-color-surface)')
    expect(avatar).not.toMatch(/k-test|gradient/)
  })

  it('uses no retired token, no colour literal, no glass and no blur in the shell\'s rules', () => {
    const shell = rules('styles', 'shell.css')
    const baseFromReset = rules('styles', 'base.css').slice(rules('styles', 'base.css').indexOf('*, *::before'))
    for (const sheet of [shell, baseFromReset]) {
      expect(sheet).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/)
      expect(sheet).not.toMatch(/--glass|--faint|--surface-3|--chrome|--rail-glass|--shadow-|--r-pill|--glow-/)
      expect(sheet).not.toMatch(/backdrop-filter|blur\(/)
    }
  })
})

describe('the motion budget', () => {
  const shell = rules('styles', 'shell.css')
  const baseCss = rules('styles', 'base.css')
  const index = rules('index.css')

  it('moves only transform and opacity, in every transition and keyframe the shell, base and index.css declare', () => {
    for (const sheet of [shell, baseCss, index]) {
      for (const [, list] of sheet.matchAll(/transition:\s*([^;]+);/g)) {
        for (const part of list.split(',')) {
          const prop = part.trim().split(/\s+/)[0]
          if (prop === 'none') continue
          expect(['transform', 'opacity', '--co-k', '--co-cx', '--co-cy']).toContain(prop)
        }
      }
      for (const [, body] of sheet.matchAll(/@keyframes [\w-]+ \{([^@]*?)\}\s*\}/g)) {
        for (const [, prop] of body.matchAll(/([\w-]+)\s*:/g)) expect(['transform', 'opacity']).toContain(prop)
      }
    }
  })

  it('loops only the colon (2 s) and the busy states', () => {
    const loops = [...(shell + baseCss + index).matchAll(/animation:\s*([\w-]+)[^;]*infinite/g)].map((m) => m[1])
    expect(loops.sort()).toEqual(['fax-colon', 'icon-spin', 'printrun'])
    expect(shell).toMatch(/\.faxline\.ticking \.colon \{ animation: fax-colon var\(--ds-motion-ambient\)/)
  })

  it('keeps the one reduced-motion rule first in base.css, every animation and transition off', () => {
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css('styles', 'base.css'))
    expect(reduced![1]).toContain('animation: none !important')
    expect(reduced![1]).toContain('transition: none !important')
  })

  it('ticks the time in at the minute\'s turn and runs the print-in rule for 300 ms', () => {
    expect(rule(shell, '.faxline .tm-tick')).toContain('animation: fax-tick var(--ds-motion-base)')
    expect(shell).toMatch(/@keyframes fax-tick \{ from \{ opacity: 0; transform: translateY\(-4px\); \} \}/)
    expect(rule(shell, '.printrule.printing:not(.run)')).toContain('animation: fax-rule 300ms var(--ds-ease-out) 400ms')
  })

  it('reads the body at the standard\'s body line height', () => {
    expect(rule(baseCss, 'body')).toContain('line-height: var(--ds-type-lh-body)')
  })
})
