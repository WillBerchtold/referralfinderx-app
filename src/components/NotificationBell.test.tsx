import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { NotificationsContext, type NotificationsState } from '../lib/useNotifications'
import type { AppNotification } from '../lib/types'

/**
 * A bell in
 * the top bar with an unread count; the last 30 days, read and unread,
 * newest first, each row with its sentence, time and Open, plus Mark all
 * read, with the unseen ReferralFinderX answers at the top; paged by
 * `before_id`. No mark on any name.
 */

const h = vi.hoisted(() => ({
  bell: vi.fn(),
  dismissMany: vi.fn(() => Promise.resolve([])),
  dismissNotification: vi.fn(() => Promise.resolve({})),
  seen: vi.fn(() => Promise.resolve()),
}))
vi.mock('../lib/ticketsApi', () => ({
  ticketsApi: { bell: h.bell, dismissMany: h.dismissMany, seen: h.seen },
  BELL_PAGE: 100,
}))
vi.mock('../lib/api', () => ({ api: { dismissNotification: h.dismissNotification } }))

import NotificationBell from './NotificationBell'

afterEach(() => cleanup())

const T = '3f9c2a10-0000-4000-8000-000000000001'
const row = (id: number, over: Partial<AppNotification> = {}): AppNotification => ({
  id, type: 'ticket_reply', created_at: '2026-09-25T10:00:00Z', dismissed_at: null,
  payload: { ticket_id: T, number: id, team_id: 'r', team_name: 'Referrals', actor_id: 'd', actor_name: 'Dev' },
  ...over,
})

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{loc.pathname}</p>
}

function renderBell(state: Partial<NotificationsState> = {}) {
  const refresh = vi.fn()
  const value: NotificationsState = { forMe: 0, unread: 0, summary: null, refresh, ...state }
  render(
    <MemoryRouter initialEntries={['/']}>
      <NotificationsContext.Provider value={value}>
        <NotificationBell />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </NotificationsContext.Provider>
    </MemoryRouter>,
  )
  return { refresh }
}

beforeEach(() => {
  h.bell.mockReset()
  h.dismissMany.mockClear()
  h.dismissNotification.mockClear()
  h.seen.mockClear()
})

describe('NotificationBell', () => {
  it('closes the pop-up notices when it opens, and not when it closes', async () => {
    h.bell.mockResolvedValue([])
    const hushToasts = vi.fn()
    renderBell({ unread: 1, hushToasts })
    const bell = screen.getByRole('button', { name: 'Notifications, 1 unread' })
    fireEvent.click(bell)
    await waitFor(() => expect(hushToasts).toHaveBeenCalledTimes(1))
    fireEvent.click(bell)
    expect(hushToasts).toHaveBeenCalledTimes(1)
  })

  it('names its unread count, and says nothing is waiting at zero', () => {
    renderBell({ unread: 3 })
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeInTheDocument()
    cleanup()
    renderBell({ unread: 0 })
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('is the standard\'s bare icon button in the bar: 40 square, not boxed', () => {
    renderBell({ unread: 3 })
    const bell = screen.getByRole('button', { name: 'Notifications, 3 unread' })
    expect(bell).toHaveClass('iconbtn')
    expect(bell).not.toHaveClass('boxed')
    expect(bell).not.toHaveClass('sm')
    // The count is the pill on its corner.
    expect(bell.querySelector('.badge')).toHaveTextContent('3')
  })

  it('lists the last 30 days newest first', async () => {
    h.bell.mockResolvedValue([row(2), row(1, { dismissed_at: '2026-09-25T11:00:00Z' })])
    renderBell({ unread: 1 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    await within(panel).findByText('Dev (Referrals) replied on #2')
    expect(h.bell).toHaveBeenCalledWith(undefined)
    const items = within(panel).getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(items).toHaveLength(2)
    expect(items[0]).toContain('Dev (Referrals) replied on #2')
    expect(items[1]).toContain('Dev (Referrals) replied on #1')
    // Read rows say so in words, not by color alone.
    expect(items[1]).toContain('Read')
    // No mark anywhere in the bell.
    expect(panel.querySelector('[data-mark], .owner-crown, svg[aria-label*="crown" i]')).toBeNull()
  })

  it('Open on a row goes to the ticket and marks it read', async () => {
    h.bell.mockResolvedValue([row(2)])
    renderBell({ unread: 1 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    fireEvent.click(await within(panel).findByRole('button', { name: 'Open #2' }))
    expect(screen.getByTestId('where')).toHaveTextContent(`/tickets/${T}`)
    expect(h.dismissNotification).toHaveBeenCalledWith(2)
  })

  it('Mark all read clears every unread row on the page and polls again', async () => {
    h.bell.mockResolvedValue([row(3), row(2), row(1, { dismissed_at: '2026-09-25T11:00:00Z' })])
    const { refresh } = renderBell({ unread: 2 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    await within(panel).findByText('Dev (Referrals) replied on #3')
    fireEvent.click(within(panel).getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(h.dismissMany).toHaveBeenCalledWith([3, 2]))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('pages back through a busy 30 days with before_id', async () => {
    const page = Array.from({ length: 100 }, (_, i) => row(500 - i))
    h.bell.mockResolvedValueOnce(page).mockResolvedValueOnce([row(300)])
    renderBell({ unread: 0 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    fireEvent.click(await within(panel).findByRole('button', { name: 'Show older' }))
    await waitFor(() => expect(h.bell).toHaveBeenLastCalledWith(401))
    await within(panel).findByText('Dev (Referrals) replied on #300')
  })
})

/**
 * The bell is the round `.iconbtn` with its `.badge`, and its panel the
 * pop-over -- a `.pop-h` heading and a
 * `.pop-foot`. A failed read says one plain sentence, never the server's
 * own words.
 */
describe('NotificationBell: the pop-over', () => {
  it('draws the count as a badge, hidden from the accessible name it repeats', () => {
    h.bell.mockResolvedValue([])
    renderBell({ unread: 3 })
    const trigger = screen.getByRole('button', { name: 'Notifications, 3 unread' })
    expect(trigger).toHaveClass('iconbtn')
    const badge = trigger.querySelector('.badge')
    expect(badge).toHaveTextContent('3')
    expect(badge).toHaveAttribute('aria-hidden', 'true')
  })

  it('heads the panel with .pop-h and ends it with .pop-foot', async () => {
    h.bell.mockResolvedValue([row(2)])
    renderBell({ unread: 1 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(panel.querySelector('.pop-h')).toHaveTextContent('NotificationsLast 30 days')
    const foot = panel.querySelector('.pop-foot') as HTMLElement
    expect(foot).toHaveTextContent('Nothing about tickets is emailed or texted.')
    expect(within(foot).getByRole('button', { name: 'Mark all read' })).toBeInTheDocument()
  })

  it('says one plain sentence when the list cannot be read, never the error text', async () => {
    h.bell.mockRejectedValue(new Error('HTTP 502 upstream connect error'))
    renderBell({ unread: 0 })
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your notifications. Try again.")
    expect(screen.queryByText(/502/)).toBeNull()
  })
})
