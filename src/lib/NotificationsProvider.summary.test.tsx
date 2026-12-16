import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NotificationsProvider } from './NotificationsProvider'
import { useNotifications } from './useNotifications'

/**
 * `GET /tickets/summary` is slow (several seconds), and the shell would ask
 * for it on every 60-second poll, on every window focus and on every
 * explicit refresh() -- alt-tabbing back five times in a minute would send
 * five. A tab sends at most one per 60 s: calls
 * in the window reuse the last answer, and calls while one is in flight
 * share it. The notification list itself is still read every time.
 */

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})


const h = vi.hoisted(() => ({
  toast: vi.fn(),
  closeToast: vi.fn(),
  listNotifications: vi.fn(),
  summary: vi.fn(),
  seen: vi.fn(() => Promise.resolve()),
  refreshProfile: vi.fn(() => Promise.resolve()),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: h.toast, closeToast: h.closeToast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { access_token: 't' },
    profile: { id: 'u1', role: 'staff', ui_prefs: {} },
    refreshProfile: h.refreshProfile,
  }),
  hasRole: () => false,
}))
vi.mock('./api', () => ({
  api: {
    listNotifications: h.listNotifications, dismissNotification: vi.fn(() => Promise.resolve({})),
    qualityWorklists: vi.fn(() => new Promise(() => {})), updateMe: vi.fn(() => Promise.resolve({})),
  },
}))
vi.mock('./ticketsApi', () => ({ ticketsApi: { summary: h.summary, seen: h.seen, dismissMany: vi.fn() } }))

function Counts() {
  const { forMe, refresh } = useNotifications()
  return (
    <>
      <p data-testid="for-me">{forMe}</p>
      <button type="button" onClick={refresh}>refresh</button>
    </>
  )
}

function renderProvider() {
  return render(
    <MemoryRouter>
      <NotificationsProvider>
        <Counts />
      </NotificationsProvider>
    </MemoryRouter>,
  )
}

const summaryOf = (forMe: number) =>
  ({ for_me: forMe, queues: [], triage_new: null, overdue: null })

/** Lets every pending promise chain settle under fake timers. */
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve() })

beforeEach(() => {
  for (const f of [h.toast, h.closeToast, h.listNotifications, h.summary, h.refreshProfile]) f.mockReset()
  h.seen.mockClear()
  h.refreshProfile.mockResolvedValue(undefined)
  h.listNotifications.mockResolvedValue([])
  h.summary.mockResolvedValue(summaryOf(2))
})

describe('NotificationsProvider: GET /tickets/summary at most once per 60 s per tab', () => {
  it('reuses the last answer for focus events and explicit refreshes inside the minute', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    renderProvider()
    await settle()
    expect(h.summary).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('for-me')).toHaveTextContent('2')

    // Five returns to the tab and two explicit refreshes, all inside the minute.
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(5_000)
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await settle()
    }
    await act(async () => { screen.getByText('refresh').click() })
    await settle()
    await act(async () => { screen.getByText('refresh').click() })
    await settle()

    expect(h.summary).toHaveBeenCalledTimes(1)
    // The notification list is still read every time.
    expect(h.listNotifications.mock.calls.length).toBeGreaterThanOrEqual(8)
    expect(screen.getByTestId('for-me')).toHaveTextContent('2')
  })

  it('asks again once 60 s have passed, on the poll', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    renderProvider()
    await settle()
    expect(h.summary).toHaveBeenCalledTimes(1)

    h.summary.mockResolvedValue(summaryOf(4))
    await act(async () => { vi.advanceTimersByTime(60_000) })
    await settle()
    expect(h.summary).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.getByTestId('for-me')).toHaveTextContent('4'))

    await act(async () => { vi.advanceTimersByTime(60_000) })
    await settle()
    expect(h.summary).toHaveBeenCalledTimes(3)
  })

  it('marks the timer poll as background and a first read, a focus or a refresh as not', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    renderProvider()
    await settle()
    expect(h.listNotifications).toHaveBeenLastCalledWith({ background: false })
    expect(h.summary).toHaveBeenLastCalledWith({ background: false })

    await act(async () => { vi.advanceTimersByTime(60_000) })
    await settle()
    expect(h.listNotifications).toHaveBeenLastCalledWith({ background: true })
    expect(h.summary).toHaveBeenLastCalledWith({ background: true })

    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    expect(h.listNotifications).toHaveBeenLastCalledWith({ background: false })
    await act(async () => { screen.getByText('refresh').click() })
    await settle()
    expect(h.listNotifications).toHaveBeenLastCalledWith({ background: false })
  })

  it('shares one request while it is still on its way', async () => {
    let answer: (v: unknown) => void = () => {}
    h.summary.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    renderProvider()
    await waitFor(() => expect(h.summary).toHaveBeenCalledTimes(1))
    // A focus while the slow read is out: the provider's own guard and the
    // shared request both keep it to one.
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await act(async () => { answer(summaryOf(7)) })
    await waitFor(() => expect(screen.getByTestId('for-me')).toHaveTextContent('7'))
    expect(h.summary).toHaveBeenCalledTimes(1)
  })
})
