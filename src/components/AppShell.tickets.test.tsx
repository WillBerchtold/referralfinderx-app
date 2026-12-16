import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { SettingsProvider } from '../lib/SettingsProvider'
import { NotificationsContext, type NotificationsState } from '../lib/useNotifications'
import type { CurrentUser } from '../lib/types'
import { ToastProvider } from '../ui/Toast'

/**
 * The badge renders the For me count, in both chromes:
 * the side menu (shell.css `.nav .count`) and the phone tab bar (`.badge`).
 * Ask or report replaces the Help button on a computer; on a phone the top
 * bar holds only the bell (Ask or report is desk-only there, and the
 * Tickets tab offers it).
 */

vi.mock('../lib/api', () => ({
  api: {},
  ApiError: class ApiError extends Error {},
  MFA_REQUIRED_EVENT: 'rfx:mfa-required',
}))
vi.mock('../lib/teamsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/teamsApi')>()),
  teamsApi: { listRoutes: () => Promise.resolve([]), listTeams: () => Promise.resolve([]) },
}))

import AppShell from './AppShell'

function stubViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= width : false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
}

const profile: CurrentUser = {
  id: 'dev', username: 'dev', email: null, display_name: 'Dev Sample', role: 'staff', acting_role: 'staff',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z', disabled_at: null,
  ui_prefs: { tickets_intro_seen: true } as CurrentUser['ui_prefs'], created_at: '2025-06-01T09:00:00Z',
}
const authState: AuthState = {
  session: {} as Session, profile, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

function renderShell(forMe = 3, at = '/') {
  const value: NotificationsState = { forMe, unread: 2, summary: null, refresh: () => {} }
  return render(
    <SettingsProvider>
      <ToastProvider>
        <AuthContext.Provider value={authState}>
          <NotificationsContext.Provider value={value}>
            <MemoryRouter initialEntries={[at]}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route path="/" element={<p>page</p>} />
                  <Route path="/tickets/*" element={<p>tickets</p>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </NotificationsContext.Provider>
        </AuthContext.Provider>
      </ToastProvider>
    </SettingsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => cleanup())

describe('AppShell: the Tickets badge (test 22)', () => {
  it('draws the For me count on the side rail entry, and says it in words', () => {
    stubViewport(1440)
    renderShell(3)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const link = within(nav).getByRole('link', { name: 'Tickets, 3 need you' })
    expect(link).toHaveAttribute('href', '/tickets')
    expect(within(link).getByText('3')).toBeInTheDocument()
  })

  it('draws it on the phone bar', () => {
    stubViewport(390)
    renderShell(1)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const link = within(nav).getByRole('link', { name: 'Tickets, 1 needs you' })
    expect(within(link).getByText('1')).toBeInTheDocument()
    // On the glyph's corner (`.tabbar .badge`), so it follows the
    // glyph when larger text moves it, never pinned to the tab's top.
    expect(within(link).getByText('1').parentElement).toHaveClass('tab-ico')
  })

  it('draws nothing at zero', () => {
    stubViewport(1440)
    renderShell(0)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Tickets' })).toBeInTheDocument()
  })
})

describe('AppShell: Ask or report and the bell', () => {
  it('on a computer, Ask or report replaces Help and opens the drawer', async () => {
    stubViewport(1440)
    renderShell()
    expect(screen.queryByRole('button', { name: 'Get help' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ask or report' }))
    expect(await screen.findByRole('radiogroup', { name: "What's this about?" })).toBeInTheDocument()
  })

  it('on a phone, the bell sits in the top bar and Ask or report does not (desk only)', () => {
    stubViewport(390)
    renderShell()
    const header = document.querySelector('header') as HTMLElement
    expect(within(header).queryByRole('button', { name: 'Ask or report' })).toBeNull()
    expect(within(header).getByRole('button', { name: /Notifications/ })).toBeInTheDocument()
  })

  it('leaves Ask or report out of the top bar on Tickets, whose own intro holds it', () => {
    stubViewport(1440)
    renderShell(3, '/tickets')
    const header = document.querySelector('header') as HTMLElement
    expect(within(header).queryByRole('button', { name: 'Ask or report' })).toBeNull()
    expect(within(header).getByRole('button', { name: /Notifications/ })).toBeInTheDocument()
    cleanup()
    renderShell(3, '/tickets/abc')
    expect(within(document.querySelector('header') as HTMLElement).queryByRole('button', { name: 'Ask or report' })).toBeNull()
  })
})
