import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser, Role } from '../lib/types'

/**
 * Settings registers My teams, which is where a `team_access_changed` note
 * opens, and its tab gate reads the acting role: an Advanced person who acts as Lite
 * loses My notes, exactly as a Lite account does.
 */

vi.mock('./settings/AppearanceTab', () => ({ default: () => <p>Appearance panel</p> }))
vi.mock('./settings/AccountTab', () => ({ default: () => <p>Account panel</p> }))
vi.mock('./settings/NotesTab', () => ({ default: () => <p>Notes panel</p> }))
vi.mock('./settings/SavedFiltersTab', () => ({ default: () => <p>Filters panel</p> }))
vi.mock('./settings/MyTeamsTab', () => ({ default: () => <p>My teams panel</p> }))
// The page's "How do I…?" reads the account's switch (on);
// Settings.howDoI.test.tsx covers the link itself.
vi.mock('../lib/uiPrefs', () => ({ useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }) }))

const base: AuthState = {
  session: {} as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

async function renderAt(url: string, role: Role, acting?: Role) {
  const { default: Settings } = await import('./Settings')
  const profile: CurrentUser = {
    id: 'u-1', username: 'ben', email: null, display_name: 'Ben', role,
    tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
    ...(acting ? { acting_role: acting, teams: [] } : {}),
  }
  return render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter initialEntries={[url]}><Settings /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

afterEach(() => cleanup())

describe('Settings tabs', () => {
  // On the narrowest bar, one full-width tab per row would stack six rows over
  // the tab's content. There they wrap as content-width tabs, as Master
  // settings does. The two-column grid holds while its two widest labels fit
  // side by side (390 with 125 % text), and where it gives way every label
  // keeps one line ("Saved searches" would break in two inside a half-width
  // tab).
  it('wraps as content-width tabs on the narrowest bar, never one tab per row', async () => {
    await renderAt('/settings', 'staff', 'staff')
    const holder = screen.getByRole('tablist').parentElement as HTMLElement
    const at = '@max-[calc(11.75rem+6.25rem)]:'
    expect(holder.className).toContain(`${at}[&>[role=tablist]]:flex!`)
    expect(holder.className).not.toContain('@max-[21rem]:')
    expect(holder.className).not.toContain('grid-cols-1')
  })

  it('keeps every tab label on one line where the grid gives way, six tabs or four', async () => {
    for (const [role, at] of [['staff', '@max-[calc(11.75rem+6.25rem)]:'], ['lite', '@max-[calc(11rem+6rem)]:']] as const) {
      await renderAt('/settings', role, role)
      const holder = screen.getByRole('tablist').parentElement as HTMLElement
      for (const cls of ['[&_[role=tab]]:whitespace-nowrap', '[&_[role=tab]]:min-w-max', '[&_[role=tab]]:basis-auto']) {
        expect(holder.className.split(' ')).toContain(at + cls)
      }
      cleanup()
    }
  })

  it('registers My teams, and /settings?tab=teams opens it', async () => {
    await renderAt('/settings?tab=teams', 'staff', 'staff')
    expect(screen.getByRole('tab', { name: 'My teams' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('My teams panel')).toBeInTheDocument()
  })

  it('gates My notes on the acting role', async () => {
    await renderAt('/settings?tab=notes', 'steward', 'lite')
    expect(screen.queryByRole('tab', { name: 'My notes' })).not.toBeInTheDocument()
    expect(screen.getByText('Appearance panel')).toBeInTheDocument()
  })

  it('shows My notes to a Basic person who acts as Basic', async () => {
    await renderAt('/settings?tab=notes', 'staff', 'staff')
    expect(screen.getByRole('tab', { name: 'My notes' })).toBeInTheDocument()
    expect(screen.getByText('Notes panel')).toBeInTheDocument()
  })
})
