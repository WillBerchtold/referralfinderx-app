import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Outlet } from 'react-router-dom'

/**
 * The first-screen clock, pinned through the whole app. Only the page's first React screen counts its wait
 * from page start; the app root's <FirstBootClaim /> makes every later screen count from its own mount
 * (BootScreen.stay.test.tsx). Providers and pages are stood in; Gate and App are real.
 */

const mockAuth = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}))

function state(overrides: Record<string, unknown>) {
  mockAuth.current = {
    session: null,
    profile: null,
    loading: false,
    unprovisioned: false,
    passwordRecovery: false,
    aal: null,
    ...overrides,
  }
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({ ...mockAuth.current, signOut: () => Promise.resolve() }),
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
vi.mock('./lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn() } },
}))

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(performance, 'timeOrigin')
  vi.resetModules()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

// A slow first load whose first screen is the BootScreen keeps the lines at mount.
const NOW = Date.UTC(2026, 9, 12, 0, 0, 0)
const sub = () => document.querySelector('.boot__sub')?.textContent ?? ''
const help = () => document.querySelector('.boot__help')?.textContent ?? ''

describe('first-screen clock: real App root', () => {
  it('slow first load: the first screen is the BootScreen and shows the lines at mount', async () => {
    const { default: App } = await import('./App')
    vi.useFakeTimers(); vi.setSystemTime(NOW)
    Object.defineProperty(performance, 'timeOrigin', { value: NOW - 20_000, configurable: true })
    state({ loading: true })
    render(<App />)
    expect(sub()).toMatch(/taking longer than usual/); expect(help()).toMatch(/Still not loading/)
  })
})
