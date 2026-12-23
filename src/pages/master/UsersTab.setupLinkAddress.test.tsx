import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { TEAMS, USERS } from './teamsFixtures'

/**
 * A build that signs in with the clinic's own identity system: a Master's "New setup link" takes the person's work
 * address, which replaces the account's sign-in address (an account from an installation that signed in with
 * usernames holds a made-up one). Left empty, the address is kept.
 */

const h = vi.hoisted(() => ({ listUsers: vi.fn(), resetUserPassword: vi.fn(), updateUser: vi.fn(), listTeams: vi.fn(), toast: vi.fn() }))
vi.mock('../../auth/signInKind', () => ({ USES_SETUP_LINKS: true }))
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, api: { listUsers: h.listUsers, resetUserPassword: h.resetUserPassword, updateUser: h.updateUser } }
})
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, listTeams: h.listTeams } }
})
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: h.toast }) }))

import UsersTab from './UsersTab'

const base: AuthState = {
  session: {} as Session, profile: USERS[0], loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

beforeEach(() => {
  h.listUsers.mockResolvedValue(USERS)
  h.listTeams.mockResolvedValue(TEAMS)
  h.updateUser.mockResolvedValue({ ...USERS[0], username: 'devon' })
  h.resetUserPassword.mockResolvedValue({ temporary_password: null, setup_link: 'https://app.example.test/sign-in/link#code=x', email_sent: null })
})
afterEach(() => {
  cleanup()
  Object.values(h).forEach((fn) => fn.mockReset())
})

function rowOf(name: string) {
  const cell = screen.getAllByText(name).find((el) => el.closest('[data-user-row]'))!
  return cell.closest('[data-user-row]')! as HTMLElement
}

async function open() {
  render(
    <AuthContext.Provider value={base}>
      <MemoryRouter><UsersTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
  await screen.findByRole('list', { name: 'Users' })
}

async function newLink(address: string | null) {
  await open()
  const row = rowOf('Dev')
  if (address !== null) {
    fireEvent.change(within(row).getByRole('textbox', { name: /New work address for dev/ }), { target: { value: address } })
  }
  fireEvent.click(within(row).getByRole('button', { name: 'New setup link' }))
  fireEvent.click(within(row).getByRole('button', { name: /Issue a new setup link|Yes/ }))
  await waitFor(() => expect(h.resetUserPassword).toHaveBeenCalledTimes(1))
}

describe('Users tab: a new setup link with a work address', () => {
  it('sends the work address with the link', async () => {
    await newLink('  dev.person@eastside.example.org ')
    expect(h.resetUserPassword).toHaveBeenCalledWith('u-dev', 'link', 'dev.person@eastside.example.org')
  })

  it('left empty, keeps the address the account has', async () => {
    await newLink(null)
    expect(h.resetUserPassword).toHaveBeenCalledWith('u-dev', 'link', undefined)
  })
})

describe('Users tab: the words on a username', () => {
  it('speak of no password and no sign-in name, which are the organization’s', async () => {
    await open()
    expect(screen.getByText(/^Changing a username changes/)).toHaveTextContent(
      'Changing a username changes the name this app shows for that person. How they sign in, their access level and history stay as they are.')
    const row = rowOf('Dev')
    fireEvent.click(within(row).getByRole('button', { name: 'Change username for dev' }))
    fireEvent.change(within(row).getByRole('textbox', { name: 'Username for dev' }), { target: { value: 'devon' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.updateUser).toHaveBeenCalledWith('u-dev', { username: 'devon' }))
  })
})
