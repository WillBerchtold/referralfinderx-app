import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { SettingsProvider } from '../lib/SettingsProvider'
import type { CurrentUser } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import { resetPrintInForTests } from '../ui/motion'
import AppShell from './AppShell'
import { usePageHeadingLevel } from './pageTitle'

/**
 * The page-title contract. Every page has one h1 at
 * every size. A destination gets it from the shell; a record the shell titles
 * nothing for is told to draw its own name as the h1, and a record opened over
 * a destination (Search's panel) stays an h2 under that page's h1.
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

/** A record: it renders its name at the level the shell gives it. */
function Record() {
  const Tag = usePageHeadingLevel() === 1 ? 'h1' : 'h2'
  return <Tag>Brindlecove Cardiology Associates</Tag>
}

function renderShell(path = '/', page = <Record />) {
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

beforeEach(() => {
  localStorage.clear()
  stubViewport(1440)
  resetPrintInForTests()
})
afterEach(() => cleanup())

describe('the page-title contract', () => {
  it('a record page has no title from the shell: its own name is the one h1, at the level it is given', () => {
    renderShell('/offices/7')
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Brindlecove Cardiology Associates')
    expect(document.querySelector('.page-head')).toBeNull()
  })

  it('is the same on a phone: still one h1, the record\'s', () => {
    stubViewport(390)
    renderShell('/offices/7')
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Brindlecove Cardiology Associates')
  })

  it('a destination gets its h1 from the shell, and a record shown over it stays an h2', () => {
    renderShell('/settings')
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Settings')
    expect(screen.getByRole('heading', { level: 2, name: 'Brindlecove Cardiology Associates' })).toBeInTheDocument()
  })
})

/* WCAG 2.4.2: a browser tab reading "ReferralFinderX" on every page would
   have a screen reader announce the same title wherever the reader went.
   The title names the page first. */
describe('the document title', () => {
  it('names the page, then the product', () => {
    renderShell('/settings')
    expect(document.title).toBe('Settings · ReferralFinderX')
    cleanup()
    renderShell('/')
    expect(document.title).toBe('Find an office · ReferralFinderX')
  })

  it('names a record and where it was opened from', () => {
    renderShell('/offices/7')
    expect(document.title).toBe('Office · Search · ReferralFinderX')
  })
})

/* WCAG 2.4.1: nine menu and bar controls stand before the page on every
   Tab walk. The first stop is a link that moves focus to the page; it shows only while it has focus. */
describe('the skip link', () => {
  it('is the first stop and moves focus to the page', async () => {
    renderShell('/settings')
    const skip = screen.getByRole('link', { name: 'Skip to the page' })
    const first = document.querySelector<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
    expect(first).toBe(skip)
    expect(skip).toHaveClass('sr-only')
    skip.click()
    expect(document.activeElement).toBe(document.querySelector('main'))
  })
})
