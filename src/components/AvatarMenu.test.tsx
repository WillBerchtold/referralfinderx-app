import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser } from '../lib/types'

vi.mock('../lib/uiPrefs', () => ({
  // The page's "How do I…?" reads the account's switch (on).
  useShowHowDoI: () => ({ shown: true, setShown: vi.fn() }),
  useAppearancePref: () => ({ value: 'dark', set: () => {} }),
}))

import AvatarMenu from './AvatarMenu'

const base: AuthState = {
  session: {} as Session, profile: null, loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

const dana: CurrentUser = {
  id: 'u-dana', username: 'dana', email: null, display_name: 'Dana Whitmore', role: 'staff',
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-09-01T00:00:00Z',
}

afterEach(() => {
  cleanup()
})

function renderMenu(profile: CurrentUser | null, place: 'rail' | 'phone' = 'rail') {
  render(
    <AuthContext.Provider value={{ ...base, profile }}>
      <MemoryRouter><AvatarMenu place={place} /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
  return screen.getByRole('dialog', { name: 'Account menu' })
}

/**
 * The rail's foot shows the avatar, the name and the
 * access level (shell.css `.rail-foot`, `.avatar`, `.who`); the menu is the
 * pop-over with a `.pop-h` heading and a `.pop-foot`. There is no
 * Navigation choice, and the level reads "works as", never "acts as".
 */
describe('Avatar menu: the trigger and its pop-over', () => {
  it('shows the avatar, name and access level at the foot of the side menu', () => {
    renderMenu(dana)
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(trigger.querySelector('.avatar')).toHaveTextContent('DW')
    expect(trigger.querySelector('.who')).toHaveTextContent('Dana WhitmoreBasic')
  })

  it('offers Appearance and Sign out, and no Navigation choice', () => {
    renderMenu(dana)
    const menu = open()
    expect(within(menu).getByRole('radiogroup', { name: 'Appearance' })).toBeInTheDocument()
    expect(within(menu).queryByRole('radiogroup', { name: 'Navigation' })).toBeNull()
    expect(within(menu).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(menu.querySelector('.pop-h')).toHaveTextContent('Appearance')
    expect(menu.querySelector('.pop-foot')).toHaveTextContent('Access level: Basic')
  })

  it('says "works as" when a team holds the person lower', () => {
    renderMenu({ ...dana, role: 'steward', acting_role: 'staff' })
    const menu = open()
    expect(menu.querySelector('.pop-foot')).toHaveTextContent('Access level: Advanced · works as Basic')
    expect(menu.textContent).not.toMatch(/acts as/)
  })

  it('on a phone is the avatar alone, opening down, and carries the pages the tab bar leaves out', () => {
    renderMenu({ ...dana, role: 'owner' }, 'phone')
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(trigger.querySelector('.who')).toBeNull()
    const menu = open()
    const labels = within(menu).getAllByRole('button').map((b) => b.textContent?.trim())
    expect(labels).toEqual(expect.arrayContaining(['Directory history', 'Guides', 'Advanced settings', 'Dashboard', 'Master settings', 'Sign out']))
  })
})
