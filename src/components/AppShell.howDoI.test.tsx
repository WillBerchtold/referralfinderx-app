import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { DocsManifest } from '../lib/docs'
import { SettingsProvider } from '../lib/SettingsProvider'
import type { CurrentUser } from '../lib/types'
import { ToastProvider } from '../ui/Toast'
import AppShell from './AppShell'
import HowDoI from './HowDoI'

/**
 * The shell's "How do I…?" -- one link
 * in a desk's top bar, between Go to a page and Ask or report (go-to-a-page,
 * filing-a-ticket, messages, notifications), and one in the account menu
 * (signing-in).
 *
 * The manifest is a fixture with every aid checked, so the tests do not move
 * with the published bundle's claim-check flags.
 */

const h = vi.hoisted(() => ({
  manifest: {
    bundleVersion: 1,
    edition: 'fixture',
    whatsNew: { lines: [], link: null },
    entries: [
      { id: 'go-to-a-page', kind: 'jobaid', title: 'Going to a page or an office from anywhere', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/go-to-a-page' },
      { id: 'filing-a-ticket', kind: 'jobaid', title: 'Sending a ticket and following it up', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/filing-a-ticket' },
      { id: 'messages', kind: 'jobaid', title: 'Error and status messages', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/messages' },
      { id: 'notifications', kind: 'jobaid', title: 'The bell: replies, decisions and other news', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/notifications' },
      { id: 'signing-in', kind: 'jobaid', title: 'Signing in and out', answers: '', minLevel: 'lite', updated: false, checked: true, to: '/docs/signing-in' },
    ],
  },
}))

vi.mock('../lib/docsSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/docsSource')>()),
  DOCS_MANIFEST: h.manifest as unknown as DocsManifest,
}))
vi.mock('../lib/api', () => ({
  api: {
    updateMe: () => Promise.resolve({}),
  },
  ApiError: class ApiError extends Error {},
  MFA_REQUIRED_EVENT: 'rfx:mfa-required',
}))

function stubViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return {
      matches: min ? Number(min[1]) <= width : false,
      media: query, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
}

const lite: CurrentUser = {
  id: 'shell-howdoi-lite', username: 'dana', email: null, display_name: 'Dana Ruiz', role: 'lite',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z', disabled_at: null, ui_prefs: {},
  created_at: '2025-06-01T09:00:00Z',
}

const authState: AuthState = {
  session: {} as Session, profile: lite, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

function renderShell(who: CurrentUser = lite, at = '/', page = <p>page</p>) {
  return render(
    <SettingsProvider>
      <ToastProvider>
        <AuthContext.Provider value={{ ...authState, profile: who }}>
          <MemoryRouter initialEntries={[at]}>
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
})
afterEach(() => {
  cleanup()
})

describe('the top bar: one "How do I…?" (place-shell)', () => {
  it('sits between Go to a page and Ask or report, and lists the bar\'s four aids in order', () => {
    renderShell()
    const bar = document.querySelector('header.topbar') as HTMLElement
    const link = within(bar).getByText('How do I…?').closest('[data-how-do-i]') as HTMLElement
    const jump = within(bar).getByRole('button', { name: /Go to a page/ })
    const ask = within(bar).getByRole('button', { name: 'Ask or report' })
    expect(jump.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(link.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(link)
    const list = screen.getByRole('dialog', { name: 'How do I…?' })
    expect(within(list).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Going to a page or an office from anywhere', '/docs/go-to-a-page'],
      ['Sending a ticket and following it up', '/docs/filing-a-ticket'],
      ['Error and status messages', '/docs/messages'],
      ['The bell: replies, decisions and other news', '/docs/notifications'],
    ])
  })

  it('is the only one in the bar, and is not drawn on a phone (the bar there has no Ask or report)', () => {
    renderShell()
    const bar = document.querySelector('header.topbar') as HTMLElement
    expect(within(bar).getAllByText('How do I…?')).toHaveLength(1)
    cleanup()
    stubViewport(390)
    renderShell()
    const phoneBar = document.querySelector('header.topbar') as HTMLElement
    expect(within(phoneBar).queryByText('How do I…?')).toBeNull()
  })

  it('is gone when the person turned the links off', () => {
    renderShell({ ...lite, ui_prefs: { show_how_do_i: false } })
    expect(screen.queryByText('How do I…?')).toBeNull()
  })

  // Beside the icon rail (761-1023) the bar has no room for it; the fax
  // line's count would be pushed out of its box at 768.
  it('is only on the full desk bar: not beside the icon rail (768)', () => {
    stubViewport(1024)
    renderShell()
    expect(within(document.querySelector('header.topbar') as HTMLElement).getByText('How do I…?')).toBeInTheDocument()
    cleanup()
    stubViewport(768)
    renderShell()
    const bar = document.querySelector('header.topbar') as HTMLElement
    expect(within(bar).getByRole('button', { name: 'Ask or report' })).toBeInTheDocument()
    expect(within(bar).queryByText('How do I…?')).toBeNull()
  })

  // Not placed on /docs, where these links lead.
  it.each(['/docs', '/docs/filing-a-ticket'])('is not on the reader (%s)', (at) => {
    renderShell(lite, at)
    expect(within(document.querySelector('header.topbar') as HTMLElement).queryByText('How do I…?')).toBeNull()
    expect(screen.queryByText('How do I…?')).toBeNull()
  })

  it('is still on a path that only starts with the same letters (/docsearch)', () => {
    renderShell(lite, '/docsearch')
    expect(within(document.querySelector('header.topbar') as HTMLElement).getByText('How do I…?')).toBeInTheDocument()
  })

  // One link per screen: a screen that places
  // its own link keeps it, and the bar's copy steps aside while it is drawn.
  it("steps aside on a screen that places its own, and comes back when that one is gone", () => {
    renderShell(lite, '/', <HowDoI ids={['messages']} />)
    const bar = document.querySelector('header.topbar') as HTMLElement
    expect(within(bar).queryByText('How do I…?')).toBeNull()
    expect(screen.getAllByText('How do I…?')).toHaveLength(1)
    cleanup()
    // A page link that draws nothing (no aid for this reader) claims nothing.
    renderShell(lite, '/', <HowDoI ids={['no-such-aid']} />)
    expect(within(document.querySelector('header.topbar') as HTMLElement).getByText('How do I…?')).toBeInTheDocument()
  })

  it('is not pushed aside by the account menu’s own link (chrome)', () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(within(document.querySelector('header.topbar') as HTMLElement).getByText('How do I…?')).toBeInTheDocument()
  })
})

describe('the account menu: signing-in (place-shell)', () => {
  it('links straight to the signing-in aid, above Sign out, and closes the menu when followed', () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('dialog', { name: 'Account menu' })
    const link = within(menu).getByRole('link', { name: /How do I…\?/ })
    expect(link).toHaveAttribute('href', '/docs/signing-in')
    expect(link).toHaveAttribute('title', 'Signing in and out')
    const signOut = within(menu).getByRole('button', { name: /Sign out/ })
    // One of the menu's rows, as its neighbors are --
    // the menu row's classes, its muted icon column, its ink type.
    for (const cls of signOut.className.split(/\s+/).filter((c) => c === 'opt' || c === 'opt-hover')) {
      expect(link).toHaveClass(cls)
    }
    expect(link).toHaveClass('opt')
    expect(link.className).not.toContain('text-[var(--accent)]')
    expect(link.firstElementChild?.className).toContain('text-[var(--ds-color-muted)]')
    expect(link.parentElement).toHaveClass('contents')
    expect(link.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(link)
    expect(screen.queryByRole('dialog', { name: 'Account menu' })).toBeNull()
  })

  it('is in the phone account menu too', () => {
    stubViewport(390)
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    const menu = screen.getByRole('dialog', { name: 'Account menu' })
    expect(within(menu).getByRole('link', { name: /How do I…\?/ })).toHaveAttribute('href', '/docs/signing-in')
  })
})
