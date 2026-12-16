import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { ApiError } from '../../lib/api'
import { TEAMS, USERS } from './teamsFixtures'

/**
 * DELETE /users/{id} refuses with a plain 409. The Users tab must show the server's own words
 * when a removal is refused, and keep the person on the list.
 */

const h = vi.hoisted(() => ({
  listUsers: vi.fn(), deleteUser: vi.fn(), listTeams: vi.fn(), toast: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return {
    ...real,
    api: { listUsers: h.listUsers, deleteUser: h.deleteUser },
  }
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

// The API's HELD_ELSEWHERE_DELETE refusal, word for word.
const REFUSAL = 'This person is still named on a ticket this clinic cannot see. Disable them instead, and contact ReferralFinderX support.'

beforeEach(() => {
  h.listUsers.mockResolvedValue(USERS)
  h.listTeams.mockResolvedValue(TEAMS)
})
afterEach(() => {
  cleanup()
  Object.values(h).forEach((fn) => fn.mockReset())
})

function rowOf(name: string) {
  const cell = screen.getAllByText(name).find((el) => el.closest('[data-user-row]'))!
  return cell.closest('[data-user-row]')! as HTMLElement
}

describe('Users tab: a refused removal', () => {
  it("shows the server's 409 words and keeps the person listed", async () => {
    h.deleteUser.mockRejectedValueOnce(new ApiError(409, REFUSAL))
    render(
      <AuthContext.Provider value={base}>
        <MemoryRouter><UsersTab /></MemoryRouter>
      </AuthContext.Provider>,
    )
    await screen.findByRole('list', { name: 'Users' })
    const row = rowOf('Dev')
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }))
    fireEvent.click(within(row).getByRole('button', { name: 'Yes' }))
    await waitFor(() => expect(h.toast).toHaveBeenCalledTimes(1))
    expect(h.deleteUser).toHaveBeenCalledWith('u-dev')
    expect(h.toast).toHaveBeenCalledWith({ intent: 'negative', title: 'Could not remove dev', body: REFUSAL })
    expect(rowOf('Dev')).toBeInTheDocument()
  })
})
