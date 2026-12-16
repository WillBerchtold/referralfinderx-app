import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { NotificationsProvider } from './NotificationsProvider'
import { useNotifications } from './useNotifications'
import type { AppNotification, CurrentUser } from './types'

/**
 * A toast's Open navigates and dismisses. Also the folding of several new tickets into one toast, quiet
 * rows, the For me count riding the same 60-second timer, and the `/me`
 * refetch on `team_access_changed`.
 */

afterEach(() => cleanup())

const T = '3f9c2a10-0000-4000-8000-000000000001'

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  closeToast: vi.fn(),
  listNotifications: vi.fn(),
  dismissNotification: vi.fn(() => Promise.resolve({})),
  qualityWorklists: vi.fn(() => new Promise(() => {})),
  updateMe: vi.fn(() => Promise.resolve({})),
  summary: vi.fn(),
  seen: vi.fn(() => Promise.resolve()),
  dismissMany: vi.fn(() => Promise.resolve([])),
  refreshProfile: vi.fn(() => Promise.resolve()),
  role: 'staff' as CurrentUser['role'],
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: h.toast, closeToast: h.closeToast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { access_token: 't' },
    profile: { id: 'u1', role: h.role, ui_prefs: {} },
    refreshProfile: h.refreshProfile,
  }),
  hasRole: () => false,
}))
vi.mock('./api', () => ({
  api: {
    listNotifications: h.listNotifications, dismissNotification: h.dismissNotification,
    qualityWorklists: h.qualityWorklists, updateMe: h.updateMe,
  },
}))
vi.mock('./ticketsApi', () => ({ ticketsApi: { summary: h.summary, seen: h.seen, dismissMany: h.dismissMany } }))

const row = (id: number, type: AppNotification['type'], payload: AppNotification['payload']): AppNotification => ({
  id, type, payload, created_at: '2026-09-25T00:00:00Z', dismissed_at: null,
})

function Where() {
  const loc = useLocation()
  const { forMe, unread } = useNotifications()
  return (
    <>
      <p data-testid="where">{`${loc.pathname}${loc.search}`}</p>
      <p data-testid="counts">{`${forMe}/${unread}`}</p>
    </>
  )
}

function renderInRouter() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <NotificationsProvider>
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </NotificationsProvider>
    </MemoryRouter>,
  )
}

const shown = () => h.toast.mock.calls.map((c) => c[0])
const byKey = (key: string) => shown().filter((t) => t.dedupeKey === key).at(-1)

beforeEach(() => {
  for (const f of [h.toast, h.closeToast, h.listNotifications, h.summary, h.refreshProfile]) f.mockReset()
  h.dismissNotification.mockClear()
  h.seen.mockClear()
  h.dismissMany.mockClear()
  h.refreshProfile.mockResolvedValue(undefined)
  h.role = 'staff'
  h.summary.mockResolvedValue({ for_me: 0, queues: [], triage_new: null, overdue: null })
})

describe('NotificationsProvider: ticket toasts open what they announce', () => {
  it('a ticket toast reads the sentence and its Open #42 navigates to the ticket and dismisses it', async () => {
    h.listNotifications.mockResolvedValue([row(9, 'ticket_reply', {
      ticket_id: T, number: 42, team_id: 'r', team_name: 'Referrals', actor_id: 'd', actor_name: 'Dev',
    })])
    renderInRouter()
    await waitFor(() => expect(byKey('notification:9')).toBeTruthy())
    const t = byKey('notification:9')
    expect(t.title).toBe('Dev (Referrals) replied on #42')
    expect(t.action.label).toBe('Open #42')
    act(() => t.action.onClick())
    expect(screen.getByTestId('where')).toHaveTextContent(`/tickets/${T}`)
    expect(h.closeToast).toHaveBeenCalledWith('notification:9')
    expect(h.dismissNotification).toHaveBeenCalledWith(9)
  })

  it('every other type with a link carries Open too', async () => {
    h.listNotifications.mockResolvedValue([row(5, 'change_request_approved', { offices: ['Sample Clinic'] })])
    renderInRouter()
    await waitFor(() => expect(byKey('notification:5')).toBeTruthy())
    const t = byKey('notification:5')
    expect(t.action.label).toBe('Open')
    act(() => t.action.onClick())
    expect(screen.getByTestId('where')).toHaveTextContent('/requests')
  })

  it('folds new tickets for one queue into "3 new in Referrals", which opens the queue and clears all three', async () => {
    h.listNotifications.mockResolvedValue([1, 2, 3].map((id) => row(id, 'ticket_new', {
      ticket_id: `t-${id}`, number: id, team_id: 'ref', team_name: 'Referrals', category: 'data_problem',
    })))
    renderInRouter()
    await waitFor(() => expect(byKey('fold:ref')).toBeTruthy())
    expect(byKey('notification:1')).toBeUndefined()
    const t = byKey('fold:ref')
    expect(t.title).toBe('3 new in Referrals')
    t.onClose()
    expect(h.dismissMany).toHaveBeenCalledWith([1, 2, 3])
    act(() => t.action.onClick())
    expect(screen.getByTestId('where')).toHaveTextContent('/tickets?view=team&team=ref')
  })

  it('a quiet row (a lead-less All staff) never pops up, but counts for the bell', async () => {
    h.listNotifications.mockResolvedValue([row(4, 'ticket_new', { ticket_id: T, number: 4, team_id: 'all', quiet: true })])
    h.summary.mockResolvedValue({ for_me: 3, queues: [], triage_new: null, overdue: null })
    renderInRouter()
    await waitFor(() => expect(screen.getByTestId('counts')).toHaveTextContent('3/1'))
    expect(shown().some((t) => String(t.dedupeKey).startsWith('notification:4'))).toBe(false)
  })

})

describe('NotificationsProvider: counts and access changes', () => {
  it('exposes the For me count from GET /tickets/summary on the same poll', async () => {
    h.listNotifications.mockResolvedValue([])
    h.summary.mockResolvedValue({ for_me: 5, queues: [], triage_new: null, overdue: null })
    renderInRouter()
    await waitFor(() => expect(screen.getByTestId('counts')).toHaveTextContent('5/0'))
  })

  it('refetches /me when a team_access_changed arrives after sign-in, not for one already there', async () => {
    h.listNotifications.mockResolvedValueOnce([row(1, 'team_access_changed', { team_id: 'a', reason: 'ceiling', current: 'staff' })])
    renderInRouter()
    await waitFor(() => expect(byKey('notification:1')).toBeTruthy())
    expect(h.refreshProfile).not.toHaveBeenCalled()
    h.listNotifications.mockResolvedValueOnce([
      row(1, 'team_access_changed', { team_id: 'a', reason: 'ceiling', current: 'staff' }),
      row(2, 'team_access_changed', { team_id: 'a', reason: 'removed', current: 'lite' }),
    ])
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await waitFor(() => expect(h.refreshProfile).toHaveBeenCalledTimes(1))
  })
})
