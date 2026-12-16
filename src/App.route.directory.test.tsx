import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Outlet } from 'react-router-dom'
import type { CurrentUser } from './lib/types'
import type { DirectoryLoaders } from './lib/directory'

/**
 * App.tsx's route `/directory/:kind/:id`: the full-page home of a group,
 * place or person record (`DirectoryRecordPage`), wired to `api`'s record reads.
 * Open to every signed-in level, as `/offices/:id` is. Built the way
 * App.route.test.tsx proves its role gate: every provider and page is a
 * stand-in, and only react-router's matching is real.
 */
const profile: CurrentUser = {
  id: 'u1',
  username: 'sam',
  email: null,
  display_name: 'Sam Sample',
  role: 'lite',
  tutorial_dismissed_at: '2026-01-01T00:00:00Z',
  disabled_at: null,
  mfa_required: false,
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('./auth/AuthProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth/AuthProvider')>()
  return {
    ...actual,
    AuthProvider: ({ children }: { children: React.ReactNode }) => children,
    useAuth: () => ({
      session: { user: { id: 'u1' } },
      loading: false,
      unprovisioned: false,
      profile,
      signOut: () => Promise.resolve(),
      passwordRecovery: false,
      aal: { current: 'aal1' },
    }),
  }
})

vi.mock('./lib/NotificationsProvider', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/TutorialHost', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./components/IdleTimeout', () => ({ default: () => null }))
vi.mock('./components/UiPrefsMirror', () => ({ default: () => null }))
vi.mock('./components/AppShell', () => ({ default: () => <Outlet /> }))
vi.mock('./pages/Search', () => ({ default: () => <div>SEARCH_PAGE</div> }))

const { seen } = vi.hoisted(() => ({ seen: { loaders: null as DirectoryLoaders | null } }))
vi.mock('./pages/directory/DirectoryRecordPage', () => ({
  default: ({ loaders }: { loaders: DirectoryLoaders }) => {
    seen.loaders = loaders
    return <div>DIRECTORY_RECORD_PAGE</div>
  },
}))

beforeAll(async () => {
  await import('./App')
}, 30_000)

afterEach(() => {
  cleanup()
  seen.loaders = null
  window.history.pushState({}, '', '/')
})

async function renderAppAt(path: string) {
  window.history.pushState({}, '', path)
  const { default: App } = await import('./App')
  return render(<App />)
}

describe('App, /directory/:kind/:id', () => {
  it.each(['/directory/group/10', '/directory/place/30', '/directory/person/5'])(
    'mounts the directory record page at %s, for any signed-in level',
    async (path) => {
      await renderAppAt(path)
      expect(await screen.findByText('DIRECTORY_RECORD_PAGE')).toBeInTheDocument()
      expect(screen.queryByText('SEARCH_PAGE')).not.toBeInTheDocument()
      expect(window.location.pathname).toBe(path)
    },
  )

  it('hands the page loaders that read through api', async () => {
    const { api } = await import('./lib/api')
    await renderAppAt('/directory/group/10')
    await screen.findByText('DIRECTORY_RECORD_PAGE')
    const spy = vi.spyOn(api, 'getDirectoryGroup').mockResolvedValue({ id: 10 } as never)
    await seen.loaders!.loadGroup(10)
    expect(spy).toHaveBeenCalledWith(10)
    spy.mockRestore()
  })
})
