import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Outlet, useLocation } from 'react-router-dom'
import type { CurrentUser } from './lib/types'

/**
 * `/tickets` and `/tickets/:id` are routes for every role, and `/help`
 * redirects to `/tickets?ask=1`, which opens the drawer (a valid category
 * travels with it; anything else is dropped). The same stand-in harness as
 * `App.route.test.tsx`: only routing is real.
 */
const profile: CurrentUser = {
  id: 'u1', username: 'lee', email: null, display_name: 'Lee Sample', role: 'lite', acting_role: 'lite',
  tutorial_dismissed_at: '2026-01-01T00:00:00Z', disabled_at: null, mfa_required: false,
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({
      session: { user: { id: 'u1' } }, loading: false, unprovisioned: false, profile,
      signOut: () => Promise.resolve(), passwordRecovery: false, aal: { current: 'aal1' },
    }),
  }
})
vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/TutorialHost', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
vi.mock('./pages/Search', () => ({ default: () => <div>SEARCH_PAGE</div> }))
vi.mock('./pages/tickets/TicketsPage', () => ({
  default: function TicketsStandIn() {
    const loc = useLocation()
    return <div>{`TICKETS_PAGE ${loc.pathname}${loc.search}`}</div>
  },
}))

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  vi.resetModules()
  window.history.pushState({}, '', '/')
})

async function renderAppAt(path: string) {
  window.history.pushState({}, '', path)
  const { default: App } = await import('./App')
  return render(<App />)
}

describe('App, the tickets routes', () => {
  it('mounts /tickets for a Lite account', async () => {
    await renderAppAt('/tickets')
    expect(await screen.findByText('TICKETS_PAGE /tickets')).toBeInTheDocument()
  })

  it('mounts /tickets/:id', async () => {
    await renderAppAt('/tickets/3f9c2a10-0000-4000-8000-000000000001')
    expect(await screen.findByText('TICKETS_PAGE /tickets/3f9c2a10-0000-4000-8000-000000000001')).toBeInTheDocument()
  })

  it('redirects /help to the drawer, keeping only a valid category', async () => {
    await renderAppAt('/help?category=feature_request&about=office')
    expect(await screen.findByText('TICKETS_PAGE /tickets?ask=1&category=feature_request')).toBeInTheDocument()
    cleanup()
    await renderAppAt('/help?category=Smith')
    expect(await screen.findByText('TICKETS_PAGE /tickets?ask=1')).toBeInTheDocument()
  })
})
