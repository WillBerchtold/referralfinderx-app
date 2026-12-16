import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OfficeHistorySection from './OfficeHistorySection'
import type { OfficeHistory } from '../lib/types'

// The record's history says an approved
// closing still ahead the way the record does, with who approved it.
// Every name here is fictional.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({ api: { officeHistory: vi.fn() } }))
vi.mock('../lib/api', () => ({ api }))

const page = (extra: Partial<OfficeHistory>): OfficeHistory => ({
  total: 0, events: [],
  office: { id: 7, provider_name: 'Mossmere Pond Heart Care', location: 'Sheboygan' },
  is_closed: false,
  verification: { verified_at: null, verified_by: null },
  closure: null,
  ...extra,
})

beforeEach(() => api.officeHistory.mockReset())

async function open() {
  render(<MemoryRouter><OfficeHistorySection officeId={7} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: /History/ }))
  await screen.findByText(/Nothing has been changed on this office yet/)
}

describe('the history section and a scheduled closing', () => {
  it('says "Closing 15 Nov 2026. Approved by ..." for a closing still ahead', async () => {
    api.officeHistory.mockResolvedValue(page({
      scheduled_closure: { closing_on: '2026-11-15', approved_by: 'Sample Decider', approved_at: '2026-10-28T13:40:00Z' },
    }))
    await open()
    const line = document.querySelector('[data-history-closing]')
    expect(line?.textContent).toBe('Closing 15 Nov 2026. Approved by Sample Decider.')
  })

  it('says nothing when none is scheduled, or when the API sends no field', async () => {
    api.officeHistory.mockResolvedValue(page({ scheduled_closure: null }))
    await open()
    expect(document.querySelector('[data-history-closing]')).toBeNull()
    cleanup()
    api.officeHistory.mockResolvedValue(page({}))
    await open()
    expect(document.querySelector('[data-history-closing]')).toBeNull()
  })

  it('reads a cancelled closing day in the trail as "Closing day cancelled", with no "Closing" line above', async () => {
    api.officeHistory.mockResolvedValue(page({
      total: 1,
      events: [{
        id: 'e1', change_type: 'close_office', outcome: 'approved', submitted_at: '2026-10-05T14:00:00Z',
        decided_at: '2026-10-06T13:40:00Z', submitted_by: 'Sample Author', decided_by: 'Sample Decider',
        summary: 'Close office: moving',
        offices: [{ id: 7, provider_name: 'Mossmere Pond Heart Care', location: 'Sheboygan' }], office_count: 1,
        changes: [], sites: [], rejection_reason: '',
        closure: {
          closed_on: '2026-10-31', reason: 'Moving', notes: '', successor_office_id: null,
          takes_effect_on: '2026-10-31', applied_by: null, schedule_ended: 'cancelled',
        },
      }],
      scheduled_closure: null,
    }))
    render(<MemoryRouter><OfficeHistorySection officeId={7} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    await screen.findByText('Sample Author')
    const row = document.querySelector('[data-closed-day]')
    expect(row?.textContent).toBe('Closing day cancelled31 Oct 2026')
    expect(document.querySelector('[data-history-closing]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Closes /)
  })

  it('reads the trail again when the record bumps reloadKey, so a cancelled closing\'s line goes at once', async () => {
    api.officeHistory.mockResolvedValueOnce(page({
      scheduled_closure: { closing_on: '2026-11-15', approved_by: 'Sample Decider', approved_at: '2026-10-28T13:40:00Z' },
    })).mockResolvedValueOnce(page({ scheduled_closure: null }))
    const view = render(<MemoryRouter><OfficeHistorySection officeId={7} reloadKey={0} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    await screen.findByText(/^Closing 15 Nov 2026/)
    view.rerender(<MemoryRouter><OfficeHistorySection officeId={7} reloadKey={1} /></MemoryRouter>)
    await waitFor(() => expect(document.querySelector('[data-history-closing]')).toBeNull())
    expect(api.officeHistory).toHaveBeenCalledTimes(2)
    // Still open: the reader keeps their place.
    expect(screen.getByRole('button', { name: /History/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('does not read a trail nobody has opened when reloadKey moves', () => {
    api.officeHistory.mockResolvedValue(page({}))
    const view = render(<MemoryRouter><OfficeHistorySection officeId={7} reloadKey={0} /></MemoryRouter>)
    view.rerender(<MemoryRouter><OfficeHistorySection officeId={7} reloadKey={1} /></MemoryRouter>)
    expect(api.officeHistory).not.toHaveBeenCalled()
  })
})
