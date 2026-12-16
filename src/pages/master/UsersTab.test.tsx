import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { TEAMS, TRIAGE, USERS } from './teamsFixtures'

/**
 * "Users tab": Teams and Works as, reading "Basic (Site A front desk’s limit)" with the reason when
 * the two differ; a team
 * picker on create (every non-Master is on a team), and with no
 * team yet "Create a team first" linking to Teams; demoting a Master asks for
 * the teams they join in the same request.
 *
 * One card per person at every width (a row's editors and six
 * actions don't fit a table column), `[data-user-row]` on each.
 */

const h = vi.hoisted(() => ({
  listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), deleteUser: vi.fn(), listTeams: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return {
    ...real,
    api: {
      listUsers: h.listUsers, createUser: h.createUser, updateUser: h.updateUser, deleteUser: h.deleteUser,
    },
  }
})
vi.mock('../../lib/teamsApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/teamsApi')>()
  return { ...real, teamsApi: { ...real.teamsApi, listTeams: h.listTeams } }
})
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))

import UsersTab from './UsersTab'

const base: AuthState = {
  session: {} as Session, profile: USERS[0], loading: false, unprovisioned: false, passwordRecovery: false,
  clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
}

beforeEach(() => {
  h.listUsers.mockResolvedValue(USERS)
  h.listTeams.mockResolvedValue(TEAMS)
})
afterEach(() => {
  cleanup()
  Object.values(h).forEach((fn) => fn.mockReset())
})

async function renderTab() {
  render(
    <AuthContext.Provider value={base}>
      <MemoryRouter><UsersTab /></MemoryRouter>
    </AuthContext.Provider>,
  )
  return screen.findByRole('list', { name: 'Users' })
}

function rowOf(name: string) {
  const cell = screen.getAllByText(name).find((el) => el.closest('[data-user-row]'))!
  return cell.closest('[data-user-row]')! as HTMLElement
}

describe('Teams and Works as', () => {
  it('names both on every person, with "Works as" (never "Acts as")', async () => {
    const list = await renderTab()
    const cards = within(list).getAllByRole('listitem').filter((el) => el.hasAttribute('data-user-row'))
    expect(cards.length).toBe(USERS.length)
    for (const card of cards) {
      const terms = [...card.querySelectorAll('dt')].map((dt) => dt.textContent)
      expect(terms).toEqual(['Access level', 'Works as', 'Teams'])
    }
    expect(document.body.textContent).not.toMatch(/acts as/i)
  })

  it("lists each person's teams and what they act as, with the reason when lower", async () => {
    await renderTab()
    await waitFor(() => expect(rowOf('Ana')).toHaveTextContent('Referrals'))
    expect(rowOf('Ana')).toHaveTextContent('Site A front desk')
    expect(rowOf('Ana')).toHaveTextContent('Advanced')
    expect(rowOf('Nia')).toHaveTextContent('No team')
    // Only the result and the reason; Access level already shows Basic.
    expect(rowOf('Nia')).toHaveTextContent('Lite (not on a team yet)')
    expect(rowOf('Nia')).not.toHaveTextContent('Basic · works as')
    expect(rowOf('Maureen')).toHaveTextContent('Master')
  })

  it('reads "Basic (Site A front desk’s limit)" with the team that caps it', async () => {
    h.listTeams.mockResolvedValue([TRIAGE, TEAMS[3]]) // Site A only
    await renderTab()
    await waitFor(() => expect(rowOf('Ana')).toHaveTextContent('Basic (Site A front desk’s limit)'))
  })
})

describe('creating an account below Master', () => {
  it('sends the chosen teams', async () => {
    h.createUser.mockResolvedValue({ ...USERS[3], username: 'kai', temporary_password: 'x', setup_link: null, email_sent: null })
    await renderTab()
    const form = screen.getByRole('form', { name: 'Add a user' })
    fireEvent.change(within(form).getByLabelText('Username'), { target: { value: 'kai' } })
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Referrals' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Add user' }))
    await waitFor(() => expect(h.createUser).toHaveBeenCalled())
    expect(h.createUser.mock.calls[0][0]).toMatchObject({ username: 'kai', role: 'staff', team_ids: ['t-ref'] })
  })

  it('asks for a team before sending', async () => {
    await renderTab()
    const form = screen.getByRole('form', { name: 'Add a user' })
    fireEvent.change(within(form).getByLabelText('Username'), { target: { value: 'kai' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Add user' }))
    expect(await screen.findByText('Choose at least one team. Everyone below Master is on a team.')).toBeInTheDocument()
    expect(h.createUser).not.toHaveBeenCalled()
  })

  it('says "Create a team first" and links to Teams when there is none', async () => {
    h.listTeams.mockResolvedValue([TRIAGE])
    await renderTab()
    const form = screen.getByRole('form', { name: 'Add a user' })
    expect(within(form).getByRole('link', { name: 'Create a team first' })).toHaveAttribute('href', '/master?tab=teams')
  })
})

describe('demoting a Master', () => {
  it('asks for the teams they join, and sends them in the same request', async () => {
    const otherMaster = { ...USERS[0], id: 'u-mo', username: 'mo', display_name: 'Mo' }
    h.listUsers.mockResolvedValue([...USERS, otherMaster])
    h.updateUser.mockResolvedValue({ ...otherMaster, role: 'staff', sign_in_name_changed: false })
    await renderTab()
    const row = rowOf('Mo')
    fireEvent.click(within(row).getByRole('combobox', { name: 'Access level for mo' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Basic' }))
    expect(h.updateUser).not.toHaveBeenCalled()
    const ask = screen.getByRole('group', { name: 'Teams for mo' })
    fireEvent.click(within(ask).getByRole('checkbox', { name: 'Site A front desk' }))
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.updateUser).toHaveBeenCalledWith('u-mo', { role: 'staff', team_ids: ['t-sa'] }))
  })
})

describe('the card\'s actions', () => {
  it("puts Remove in the card's header beside 'Added', not in the everyday action row", async () => {
    await renderTab()
    const row = rowOf('Dev')
    const remove = within(row).getByRole('button', { name: 'Remove' })
    const header = within(row).getByText(/^Added /).parentElement!
    expect(header).toContainElement(remove)
    const actions = within(row).getByRole('button', { name: 'Sign out' }).closest('.border-t')!
    expect(actions).not.toContainElement(remove)
  })

  it('sizes the new-password method to its longest choice instead of a fixed width that cut it off', async () => {
    await renderTab()
    const row = rowOf('Dev')
    const select = within(row).getByRole('combobox', { name: /New password by/ })
    expect(select.className).not.toMatch(/w-\[11rem\]/)
    // The invisible sizer copies share the select's grid cell.
    const cell = select.closest('.inline-grid')!
    expect(Array.from(cell.querySelectorAll('[aria-hidden="true"].invisible')).map((e) => e.textContent))
      .toEqual(['Temporary password', 'Setup link', 'Emailed link'])
  })
})

describe('UsersTab: intro and access-level help', () => {
  it('opens with one line and keeps the detail behind "How access levels work"', async () => {
    await renderTab()
    const help = screen.getByText('How access levels work').closest('details')!
    expect(help).not.toHaveAttribute('open')
    expect(within(help).getByText('Lite')).toBeInTheDocument()
    expect(within(help).getByText('Reset two-step')).toBeInTheDocument()
    expect(screen.queryByText(/Adding a user here creates their account/)).not.toBeInTheDocument()
  })

  // The filter words and the Teams link are 44 wide as well as tall on a phone.
  it('makes the level filters and the Teams link 44 wide on a phone', async () => {
    const many = [
      ...USERS,
      ...Array.from({ length: 6 }, (_, i) => ({ ...USERS[3], id: `u-x${i}`, username: `extra${i}`, display_name: `Extra ${i}` })),
    ]
    h.listUsers.mockResolvedValue(many)
    await renderTab()
    const group = screen.getByRole('group', { name: 'Show by level' })
    for (const b of within(group).getAllByRole('button')) {
      expect(b.className).toContain('max-[30rem]:min-h-11')
      expect(b.className).toContain('max-[30rem]:min-w-11')
      expect(b.className).toContain('justify-center')
    }
    const help = screen.getByText('How access levels work').closest('details')!
    const teams = within(help).getByText('Teams', { selector: 'a' })
    expect(teams.className).toContain('max-[30rem]:min-w-11')
    expect(teams.className).toContain('max-[30rem]:min-h-11')
    expect(teams.className).toContain('max-[30rem]:justify-center')
  })

  it('asks "How they\'ll sign in" when adding someone', async () => {
    await renderTab()
    const form = screen.getByRole('form', { name: 'Add a user' })
    expect(within(form).getByLabelText("How they'll sign in")).toBeInTheDocument()
    expect(within(form).queryByLabelText('Give them a')).not.toBeInTheDocument()
  })

  it('says "Reset two-step", never "Hide" or "2FA"', async () => {
    await renderTab()
    const row = rowOf('Ana')
    expect(within(row).getByRole('button', { name: 'Reset two-step' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\bHide\b|2FA|provider|Acts as/)
  })
})

describe('Find a user', () => {
  it('narrows the list by username, name or email', async () => {
    const many = [...USERS, ...Array.from({ length: 6 }, (_, i) => ({ ...USERS[3], id: `u-x${i}`, username: `extra${i}`, display_name: `Extra ${i}` }))]
    h.listUsers.mockResolvedValue(many)
    const list = await renderTab()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a user' }), { target: { value: 'ana' } })
    const cards = within(list).getAllByRole('listitem').filter((el) => el.hasAttribute('data-user-row'))
    expect(cards.map((c) => c.getAttribute('data-user-row'))).toEqual(['ana'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a user' }), { target: { value: 'zzz' } })
    expect(screen.getByText('No one matches “zzz”.')).toBeInTheDocument()
  })
  it('filters by level in plain words, each count the rows it shows', async () => {
    const many = [
      ...USERS,
      ...Array.from({ length: 6 }, (_, i) => ({ ...USERS[3], id: `u-x${i}`, username: `extra${i}`, display_name: `Extra ${i}` })),
      { ...USERS[4], id: 'u-off', username: 'offline', display_name: 'Off Line', disabled_at: '2026-09-01T00:00:00Z' },
    ]
    h.listUsers.mockResolvedValue(many)
    const list = await renderTab()
    const group = screen.getByRole('group', { name: 'Show by level' })
    const words = within(group).getAllByRole('button').map((b) => b.textContent)
    const count = (r: string) => many.filter((u) => u.role === r).length
    expect(words).toEqual([
      `All ${many.length}`, `Master ${count('owner')}`, `Advanced ${count('steward')}`, `Basic ${count('staff')}`,
      `Lite ${count('lite')}`, 'Disabled 1',
    ])
    // Plain words, the chosen one pressed and on the green rule; no boxed chips.
    const all = within(group).getByRole('button', { name: /^All/ })
    expect(all).toHaveAttribute('aria-pressed', 'true')
    expect(all.className).toMatch(/border-\[var\(--accent\)\]/)
    expect(all.className).not.toMatch(/\bborder(?!-b-2|-\[var|-transparent)\b|chip|bg-/)
    const cards = () => within(list).getAllByRole('listitem').filter((el) => el.hasAttribute('data-user-row'))
    for (const [word, n] of [['Basic', count('staff')], ['Lite', count('lite')], ['Disabled', 1]] as const) {
      fireEvent.click(within(group).getByRole('button', { name: new RegExp(`^${word}`) }))
      expect(cards()).toHaveLength(n)
    }
    expect(cards().map((c) => c.getAttribute('data-user-row'))).toEqual(['offline'])
    // With Find, each count is the rows it would show.
    fireEvent.click(within(group).getByRole('button', { name: /^All/ }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a user' }), { target: { value: 'extra' } })
    expect(within(group).getByRole('button', { name: /^Basic/ })).toHaveTextContent('Basic 6')
    expect(within(group).getByRole('button', { name: /^Lite/ })).toHaveTextContent('Lite 0')
  })
  it('shows 20 people at a time, then "Show more"', async () => {
    const many = [...USERS, ...Array.from({ length: 30 }, (_, i) => ({ ...USERS[3], id: `u-y${i}`, username: `more${i}`, display_name: `More ${i}` }))]
    h.listUsers.mockResolvedValue(many)
    const list = await renderTab()
    const cards = () => within(list).getAllByRole('listitem').filter((el) => el.hasAttribute('data-user-row'))
    expect(cards()).toHaveLength(20)
    expect(screen.getByText(`Showing 20 of ${many.length}`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `Show ${Math.min(20, many.length - 20)} more` }))
    expect(cards()).toHaveLength(Math.min(40, many.length))
  })
})

describe('UsersTab: full emails and the delete glyph', () => {
  it('shows the full email, never cut, and on hover', async () => {
    const long = 'bartholomew.featherstonehaugh-montgomery@pediatric-developmental-associates.example.org'
    h.listUsers.mockResolvedValue(USERS.map((u, i) => (i === 3 ? { ...u, email: long } : u)))
    await renderTab()
    const email = screen.getByText(long)
    expect(email).toHaveAttribute('title', long)
    expect(email.className).not.toMatch(/truncate|text-ellipsis/)
  })

  it('a real delete keeps its trash glyph (Remove)', async () => {
    await renderTab()
    const remove = screen.getAllByRole('button', { name: /^Remove/ })[0]
    expect(remove.querySelector('svg')).not.toBeNull()
  })
})
