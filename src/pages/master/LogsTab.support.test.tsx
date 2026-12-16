import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import LogsTab, { logsDaysParam } from './LogsTab'
import type { CurrentUser, LogRow } from '../../lib/types'

/**
 * Who a log row names: a current user by their username, and anyone else --
 * a deleted account (its events' `user_id` is set to null) or an id no
 * longer among `/users` -- as "Someone no longer listed".
 */

const { listUsers, listEventTypes, listLogs, exportLogsUrl } = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listEventTypes: vi.fn(),
  listLogs: vi.fn(),
  exportLogsUrl: vi.fn(),
}))
vi.mock('../../lib/api', () => ({ api: { listUsers, listEventTypes, listLogs, exportLogsUrl } }))

afterEach(cleanup)

const knownUser: CurrentUser = {
  id: 'u-known',
  username: 'jstaff',
  email: 'j.staff@example.com',
  display_name: 'J. Staff',
  role: 'staff',
  tutorial_dismissed_at: null,
  disabled_at: null,
  created_at: '2026-01-01T00:00:00Z',
}

function rowFor(overrides: Partial<LogRow>): LogRow {
  return {
    id: 1,
    event_type: 'office.updated',
    details: {},
    created_at: '2026-09-24T12:00:00Z',
    user_id: null,
    user_email: null,
    ...overrides,
  }
}

function setup(rows: LogRow[]) {
  listUsers.mockResolvedValue([knownUser])
  listEventTypes.mockResolvedValue(['office.updated'])
  listLogs.mockResolvedValue({ total: rows.length, rows })
  return render(<LogsTab />)
}

describe('LogsTab: who a log row names', () => {
  it('uses the deleted-account wording for a null user_id', async () => {
    setup([rowFor({ user_id: null, user_email: null })])
    expect(await screen.findByText('Someone no longer listed')).toBeInTheDocument()
  })

  it('uses the same wording for a user_id that is not in /users', async () => {
    setup([rowFor({ user_id: 'gone-id', user_email: null })])
    expect(await screen.findByText('Someone no longer listed')).toBeInTheDocument()
  })

  it('shows the username for a known, currently-listed user, not the email', async () => {
    setup([rowFor({ user_id: 'u-known', user_email: 'j.staff@example.com' })])
    expect(await screen.findByRole('cell', { name: 'jstaff' })).toBeInTheDocument()
    expect(screen.queryByText('j.staff@example.com')).not.toBeInTheDocument()
    expect(screen.queryByText('Someone no longer listed')).not.toBeInTheDocument()
  })
})

// On a phone each detail label sits above its value, and a value
// wraps at its spaces, so a name or "ReferralFinderX" is not broken inside a word.
describe('LogsTab: the Details column on a phone', () => {
  it('stacks each label over its value in one column and breaks inside a word only as a last resort', async () => {
    setup([rowFor({
      id: 7, event_type: 'ticket.moved', user_id: 'u-known',
      details: { reason: 'Belongs to the team that keeps fax numbers' },
    })])
    const label = await screen.findByText('Reason')
    const list = label.closest('dl')!
    // Important, so it outranks the card layout's own container-query columns.
    expect(list.className).toContain('max-[30rem]:grid-cols-[minmax(0,1fr)]!')
    const pair = label.parentElement!
    expect(pair.className).toContain('max-[30rem]:block')
    const value = screen.getByText('Belongs to the team that keeps fax numbers')
    expect(value.className).toContain('max-[30rem]:[overflow-wrap:break-word]')
    expect(value.closest('div')).toBe(pair)
  })
})

/**
 * "All time" (UI value `0`) must never send `days: undefined` to `GET /logs`:
 * the API's `logs` route reads an absent `days` as its own 30-day default, so
 * the table would silently stay on the last 30 days while the CSV export,
 * whose route defaults an absent `days` to no filter at all, covers every
 * day. Both calls go through `logsDaysParam`.
 */
describe('LogsTab: "All time" lists every day, as the export does', () => {
  it('logsDaysParam sends the /logs router\'s own ten-year ceiling for "All time", and every other range unchanged', () => {
    expect(logsDaysParam(0)).toBe(3650) // the API's logs route MAX_DAYS
    expect(logsDaysParam(7)).toBe(7)
    expect(logsDaysParam(30)).toBe(30)
    expect(logsDaysParam(90)).toBe(90)
  })

  it('choosing "All time" re-lists with every day, not the /logs 30-day default', async () => {
    setup([rowFor({ user_id: 'u-known', user_email: 'j.staff@example.com' })])
    await screen.findByRole('cell', { name: 'jstaff' })
    // The default "Range" is 30 days, sent as-is.
    expect(listLogs).toHaveBeenLastCalledWith(expect.objectContaining({ days: 30 }))

    fireEvent.click(screen.getByLabelText('Range'))
    fireEvent.click(screen.getByRole('option', { name: 'All time' }))

    await waitFor(() => expect(listLogs).toHaveBeenLastCalledWith(expect.objectContaining({ days: 3650 })))
    expect(listLogs).not.toHaveBeenLastCalledWith(expect.objectContaining({ days: 0 }))
    expect(listLogs).not.toHaveBeenLastCalledWith(expect.objectContaining({ days: undefined }))
  })

  it('the CSV export receives the same "All time" range as the list', async () => {
    setup([rowFor({ user_id: 'u-known', user_email: 'j.staff@example.com' })])
    await screen.findByRole('cell', { name: 'jstaff' })

    fireEvent.click(screen.getByLabelText('Range'))
    fireEvent.click(screen.getByRole('option', { name: 'All time' }))
    await waitFor(() => expect(listLogs).toHaveBeenLastCalledWith(expect.objectContaining({ days: 3650 })))

    exportLogsUrl.mockResolvedValue(new Blob(['csv']))
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:x') as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }))
      await waitFor(() => expect(exportLogsUrl).toHaveBeenCalled())
    } finally {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      click.mockRestore()
    }
    expect(exportLogsUrl).toHaveBeenLastCalledWith(expect.objectContaining({ days: 3650 }))
  })
})

/**
 * Event keys read as words, and a
 * row's details as label/value lines, never the raw JSON.
 */
describe('LogsTab: words, not keys or JSON', () => {
  it('names the event in words and lists its details as label/value lines', async () => {
    setup([rowFor({
      event_type: 'user.role_changed',
      user_id: 'u-known',
      details: { subject_id: 'u-known', old_role: 'lite', new_role: 'steward' },
    })])
    expect(await screen.findByText('Changed an access level')).toBeInTheDocument()
    expect(screen.queryByText('user.role_changed')).not.toBeInTheDocument()
    expect(screen.getByText('Level before')).toBeInTheDocument()
    expect(screen.getByText('Lite')).toBeInTheDocument()
    expect(screen.getByText('Level after')).toBeInTheDocument()
    expect(screen.getByText('Advanced')).toBeInTheDocument()
    // The account id reads as the person's username.
    expect(screen.getByText('Account')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('{')
    expect(document.body.textContent).not.toContain('u-known')
  })

  it('folds a long details list after three lines behind "Show all"', async () => {
    setup([rowFor({
      event_type: 'npi.lookup',
      details: { result_count: 12, filters_used: ['specialty', 'insurances'], grouped: true, zero_result: false, duration_ms: 420 },
    })])
    expect(await screen.findByText('Looked up an NPI')).toBeInTheDocument()
    expect(screen.getByText('Results')).toBeInTheDocument()
    expect(screen.queryByText('Took')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }))
    expect(screen.getByText('Took')).toBeInTheDocument()
    expect(screen.getByText('420 ms')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('reads an event it does not know yet as words too', async () => {
    setup([rowFor({ event_type: 'office.moved_town', user_id: 'u-known', details: { field: 'front_desk' } })])
    expect(await screen.findByText('Office moved town')).toBeInTheDocument()
    expect(screen.getByText('Front desk')).toBeInTheDocument()
  })
})

describe('LogsTab: the day with no leading zero, and one column on a phone', () => {
  it('prints the day as "4 Oct 2026, 10:10", never "04 Oct"', async () => {
    setup([rowFor({ created_at: new Date(2026, 9, 4, 10, 10).toISOString() })]) // local 10:10 in any TZ (CI runs UTC)
    const cell = await screen.findByText(/Oct 2026, /)
    expect(cell.textContent).toBe('4 Oct 2026, 10:10')
    expect(document.body.textContent).not.toMatch(/(^|\D)0\d Oct 2026/)
  })

  it('keeps a two-digit day as it is', async () => {
    setup([rowFor({ created_at: new Date(2026, 9, 16, 10, 10).toISOString() })])
    expect((await screen.findByText(/Oct 2026, /)).textContent).toBe('16 Oct 2026, 10:10')
  })

  it('puts Who, When and Details in one column under 30rem: the label above its value', async () => {
    setup([rowFor({ user_id: 'u-known', details: { office: 'Sample Family Practice' } })])
    const who = (await screen.findByRole('cell', { name: 'jstaff' }))
    for (const cell of [who, who.nextElementSibling!, who.nextElementSibling!.nextElementSibling!]) {
      expect(cell.className).toContain('max-[30rem]:flex-col!')
      expect(cell.className).toContain('max-[30rem]:items-start!')
      expect(cell.className).toContain('max-[30rem]:before:w-auto')
    }
  })

  it('sets a sub-label as the card labels are (12 semibold, 2 px over its value) and drops the separate "Details" label', async () => {
    setup([rowFor({ user_id: 'u-known', details: { office: 'Sample Family Practice' } })])
    const label = await screen.findByText('Office')
    expect(label.className).toContain('max-[30rem]:text-[length:var(--fs-12)]')
    expect(label.className).toContain('max-[30rem]:font-semibold')
    expect(label.className).toContain('max-[30rem]:mb-0.5')
    const details = label.closest('td')!
    expect(details.className).toContain('max-[30rem]:before:hidden')
    // Who and When keep their label; a row with no details keeps "Details" over its dash.
    expect(label.closest('tr')!.querySelectorAll('td')[1].className).not.toContain('before:hidden')
  })
})
