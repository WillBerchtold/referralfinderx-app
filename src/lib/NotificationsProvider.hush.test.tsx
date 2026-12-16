import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { NotificationsProvider } from './NotificationsProvider'
import { useNotifications } from './useNotifications'
import type { AppNotification } from './types'

// When the notification bell opens, the
// pop-up notices close. They are closed, not dismissed: the bell still lists
// them as unread, and the next poll does not put them back on the screen.

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  closeToast: vi.fn(),
  listNotifications: vi.fn(),
  dismissNotification: vi.fn(),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: h.toast, closeToast: h.closeToast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ session: { access_token: 't' }, profile: { role: 'staff' } }),
}))
vi.mock('./api', () => ({ api: { listNotifications: h.listNotifications, dismissNotification: h.dismissNotification } }))
vi.mock('./ticketsApi', () => ({ ticketsApi: { summary: vi.fn(() => Promise.resolve(null)), seen: vi.fn(), dismissMany: vi.fn() } }))

const note = (id: number): AppNotification => ({
  id,
  type: 'phi_removed',
  payload: {
    source: 'office_notes', field_label: 'Office notes', office_id: 5, office_name: 'Downtown Pediatrics',
    rules: ['mrn'], labels: ['Looks like a medical record number'], removed_at: '2026-09-22T03:30:00Z',
  },
  created_at: '2026-09-22T03:30:00Z',
  dismissed_at: null,
})

const grabbed: { api: ReturnType<typeof useNotifications> } = { api: undefined as never }
function Grab() {
  const value = useNotifications()
  useEffect(() => { grabbed.api = value })
  return null
}

beforeEach(() => {
  h.toast.mockReset()
  h.closeToast.mockReset()
  h.dismissNotification.mockReset()
  h.listNotifications.mockReset()
})
afterEach(cleanup)

describe('NotificationsProvider: the bell opening closes the pop-ups', () => {
  it('closes every notice on screen without dismissing it on the server', async () => {
    h.listNotifications.mockResolvedValue([note(1), note(2)])
    render(<NotificationsProvider><Grab /></NotificationsProvider>)
    await waitFor(() => expect(h.toast).toHaveBeenCalledTimes(2))
    const keys = h.toast.mock.calls.map((c) => c[0].dedupeKey)

    act(() => grabbed.api.hushToasts?.())

    expect(h.closeToast.mock.calls.map((c) => c[0]).sort()).toEqual([...keys].sort())
    expect(h.dismissNotification).not.toHaveBeenCalled()
  })

  it('does not put a closed notice back at the next poll, but shows one that is new', async () => {
    h.listNotifications.mockResolvedValue([note(1)])
    render(<NotificationsProvider><Grab /></NotificationsProvider>)
    await waitFor(() => expect(h.toast).toHaveBeenCalledTimes(1))

    act(() => grabbed.api.hushToasts?.())
    h.toast.mockClear()
    h.listNotifications.mockResolvedValue([note(1), note(2)])
    await act(async () => { grabbed.api.refresh() })

    await waitFor(() => expect(h.toast).toHaveBeenCalledTimes(1))
    expect(h.toast.mock.calls[0][0].dedupeKey).toBe('notification:2')
  })

  it('is harmless when nothing is on screen', async () => {
    h.listNotifications.mockResolvedValue([])
    render(<NotificationsProvider><Grab /></NotificationsProvider>)
    await waitFor(() => expect(h.listNotifications).toHaveBeenCalled())
    act(() => grabbed.api.hushToasts?.())
    expect(h.closeToast).not.toHaveBeenCalled()
  })
})
