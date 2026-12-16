import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { NotificationsProvider } from './NotificationsProvider'
import { useNotifications } from './useNotifications'
import type { AppNotification } from './types'

afterEach(cleanup)

const toastSpy = vi.fn()

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: toastSpy, closeToast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ session: { access_token: 't' }, profile: { role: 'staff' } }),
}))

const { listNotifications } = vi.hoisted(() => ({ listNotifications: vi.fn() }))
vi.mock('./api', () => ({ api: { listNotifications, dismissNotification: vi.fn() } }))
// GET /tickets/summary rides the same poll; stubbed so no request leaves the test.
vi.mock('./ticketsApi', () => ({ ticketsApi: { summary: vi.fn(() => Promise.resolve(null)), seen: vi.fn(), dismissMany: vi.fn() } }))

function fieldNotice(overrides: Partial<AppNotification['payload']> = {}): AppNotification {
  return {
    id: 1,
    type: 'phi_removed',
    payload: {
      source: 'office_notes',
      field_label: 'Office notes',
      office_id: 5,
      office_name: 'Downtown Pediatrics',
      rules: ['mrn'],
      labels: ['Looks like a medical record number'],
      removed_at: '2026-09-22T03:30:00Z',
      ...overrides,
    },
    created_at: '2026-09-22T03:30:00Z',
    dismissed_at: null,
  }
}

describe('NotificationsProvider phi_removed notice', () => {
  it('renders a field removal without the matched text', async () => {
    listNotifications.mockResolvedValue([fieldNotice()])
    render(<NotificationsProvider>{null}</NotificationsProvider>)

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          intent: 'caution',
          title: 'Removed: it looked like patient information',
          body: 'Office notes on Downtown Pediatrics — Looks like a medical record number',
        }),
      ),
    )
    const body = toastSpy.mock.calls[0][0].body as string
    expect(body).not.toMatch(/\d{4,}/) // no id-shaped or record-shaped digits standing in for real text
  })

  it('names a ticket by its filing date, never its subject', async () => {
    listNotifications.mockResolvedValue([
      fieldNotice({ office_id: undefined, office_name: undefined, ticket_filed: '2026-09-20', field_label: 'Ticket message' }),
    ])
    render(<NotificationsProvider>{null}</NotificationsProvider>)

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: 'Ticket message on your ticket filed 2026-09-20 — Looks like a medical record number',
        }),
      ),
    )
  })

  it('names a ticket by its filing date and category, still never its subject', async () => {
    listNotifications.mockResolvedValue([
      fieldNotice({
        office_id: undefined,
        office_name: undefined,
        ticket_filed: '2026-09-20',
        field_label: 'Ticket message',
        // Not on AppNotification['payload'] -- read defensively (see
        // NotificationsProvider.tsx's ticketCategoryLabel), so this is cast
        // through the same Partial the other overrides use.
        ...({ category: 'data_problem' } as Partial<AppNotification['payload']>),
      }),
    ])
    render(<NotificationsProvider>{null}</NotificationsProvider>)

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: 'Ticket message on your ticket filed 2026-09-20 (Wrong or missing directory info) — Looks like a medical record number',
        }),
      ),
    )
  })

  it('falls back to the wire category value when it does not recognise one', async () => {
    listNotifications.mockResolvedValue([
      fieldNotice({
        office_id: undefined,
        office_name: undefined,
        ticket_filed: '2026-09-20',
        field_label: 'Ticket message',
        ...({ category: 'a_future_category' } as Partial<AppNotification['payload']>),
      }),
    ])
    render(<NotificationsProvider>{null}</NotificationsProvider>)

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: 'Ticket message on your ticket filed 2026-09-20 (a_future_category) — Looks like a medical record number',
        }),
      ),
    )
  })

  it('renders the volume-capped summary notice when field_label is absent', async () => {
    listNotifications.mockResolvedValue([
      { id: 2, type: 'phi_removed', payload: { count: 7 }, created_at: '2026-09-22T03:30:00Z', dismissed_at: null },
    ])
    render(<NotificationsProvider>{null}</NotificationsProvider>)

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Removed: it looked like patient information',
          body: '7 more items were removed.',
        }),
      ),
    )
  })
})

describe('NotificationsProvider in the sample', () => {
  afterEach(() => { vi.unstubAllEnvs(); toastSpy.mockClear() })

  it('pops nothing up while the bell keeps its count', async () => {
    vi.stubEnv('MODE', 'sample')
    listNotifications.mockResolvedValue([fieldNotice()])
    let unread = -1
    function Bell() {
      unread = useNotifications().unread
      return null
    }
    render(<NotificationsProvider><Bell /></NotificationsProvider>)
    await waitFor(() => expect(unread).toBe(1))
    expect(toastSpy).not.toHaveBeenCalled()
  })
})
