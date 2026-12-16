import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

/*
 * A close request whose day is still ahead
 * (Eastern) reads "Closes 15 Nov 2026" where the closed day shows; a day
 * today or before reads "Closed on", day first. Every name here is synthetic.
 */

const { api } = vi.hoisted(() => ({
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Viewer', role: 'staff' } }),
  hasRole: () => false,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const request = (closedOn: string, decided?: { status: 'Approved' | 'Rejected'; processed_at: string }): ChangeRequest => ({
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  new_values: [],
  change_type: 'close_office',
  office_id: 1,
  payload: { reason: 'Moving into the hospital', closed_on: closedOn },
  changes_summary: 'Close office: Moving into the hospital',
  status: 'Pending',
  submitted_by: 'Sample Viewer',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-10-27T14:00:00Z',
  ...(decided ? { ...decided, processed_by: 'Sample Decider' } : null),
})

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  // 11 PM on 28 Oct in New York: already the 29th in UTC.
  vi.setSystemTime(new Date('2026-10-29T03:00:00Z'))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function closedDayRow(closedOn: string, decided?: { status: 'Approved' | 'Rejected'; processed_at: string }) {
  api.myChangeRequests.mockResolvedValue([request(closedOn, decided)])
  render(<ReviewQueue />)
  fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
  await screen.findAllByText('Moving into the hospital')
  const rows = document.querySelectorAll('[data-closed-day]')
  expect(rows).toHaveLength(1)
  const row = rows[0] as HTMLElement
  return { term: row.querySelector('dt')?.textContent, value: row.querySelector('dd')?.textContent }
}

describe('a close request\'s day in the review', () => {
  it('reads "Closes 15 Nov 2026" for a day still ahead', async () => {
    expect(await closedDayRow('2026-11-15')).toEqual({ term: 'Closes', value: '15 Nov 2026' })
  })

  it('reads "Closed on" for today, Eastern, and "Closes" for the day after (already the UTC day)', async () => {
    expect(await closedDayRow('2026-10-29')).toEqual({ term: 'Closes', value: '29 Oct 2026' })
    cleanup()
    expect(await closedDayRow('2026-10-28')).toEqual({ term: 'Closed on', value: '28 Oct 2026' })
  })

  it('reads a past day day first, never the raw stored form', async () => {
    expect(await closedDayRow('2026-09-16')).toEqual({ term: 'Closed on', value: '16 Sep 2026' })
  })

  it('an approved request whose day was ahead reads "Closing day", never "Closes" (it may have been cancelled)', async () => {
    expect(await closedDayRow('2026-11-15', { status: 'Approved', processed_at: '2026-10-28T14:00:00Z' }))
      .toEqual({ term: 'Closing day', value: '15 Nov 2026' })
  })

  it('a pending request with a day ahead says it sets a closing day, with that day', async () => {
    await closedDayRow('2026-11-18')
    expect(screen.getByText('This sets a closing day')).toBeInTheDocument()
    expect(document.body.textContent).toContain(
      'The office stays in ordinary search results until 18 Nov 2026, then leaves them on its own. Nothing is deleted: its notes, insurance and history stay, and it can still be found with “Include closed”.',
    )
    expect(screen.queryByText('This marks the office closed')).toBeNull()
    expect(document.body.textContent).not.toContain('Approving removes it from ordinary search results.')
  })

  it('today (Eastern), a past day and no day keep the notice as it was', async () => {
    const before = 'Approving removes it from ordinary search results. Nothing is deleted: its notes, insurance and history stay, and it can still be found with “Include closed”.'
    for (const day of ['2026-10-28', '2026-09-16']) {
      await closedDayRow(day)
      expect(screen.getByText('This marks the office closed')).toBeInTheDocument()
      expect(document.body.textContent).toContain(before)
      expect(screen.queryByText('This sets a closing day')).toBeNull()
      cleanup()
    }
    api.myChangeRequests.mockResolvedValue([{ ...request('2026-11-18'), payload: { reason: 'Moving into the hospital' } }])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findAllByText('Moving into the hospital')
    expect(screen.getByText('This marks the office closed')).toBeInTheDocument()
    expect(document.body.textContent).toContain(before)
  })

  it('a decided request whose day was after its decision day (Eastern) says it sets a closing day too', async () => {
    // Decided 28 Oct at 11 PM in New York (already the 29th in UTC) for 18 Nov.
    await closedDayRow('2026-11-18', { status: 'Approved', processed_at: '2026-10-29T03:00:00Z' })
    expect(screen.getByText('This sets a closing day')).toBeInTheDocument()
    expect(document.body.textContent).toContain('The office stays in ordinary search results until 18 Nov 2026, then leaves them on its own.')
    expect(screen.queryByText('This marks the office closed')).toBeNull()
    cleanup()
    // Decided that same evening for the 29th: still a day after the decision day (28 Oct, Eastern).
    await closedDayRow('2026-10-29', { status: 'Approved', processed_at: '2026-10-29T03:00:00Z' })
    expect(screen.getByText('This sets a closing day')).toBeInTheDocument()
  })

  it('a rejected request with a day ahead set nothing and keeps the notice as it was', async () => {
    await closedDayRow('2026-11-18', { status: 'Rejected', processed_at: '2026-10-29T03:00:00Z' })
    expect(screen.getByText('This marks the office closed')).toBeInTheDocument()
    expect(screen.queryByText('This sets a closing day')).toBeNull()
  })

  it('a decided request whose day was on or before its decision day keeps the notice as it was', async () => {
    await closedDayRow('2026-10-28', { status: 'Approved', processed_at: '2026-10-29T03:00:00Z' })
    expect(screen.getByText('This marks the office closed')).toBeInTheDocument()
    expect(screen.queryByText('This sets a closing day')).toBeNull()
  })
})
