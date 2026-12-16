import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import { howDoIIds } from '../test/howDoIIds'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

afterEach(cleanup)

/* The queue's load is one call. Fetching every office in the whole history
   by id, all at once, only to read its name drains the API's connection
   pool. Names come from the `offices` the list already sends with each
   row. */

const base: Omit<ChangeRequest, 'id' | 'office_id' | 'office_ids' | 'offices'> = {
  affected: [],
  new_values: [],
  change_type: 'update',
  payload: { notes: 'Open weekdays 9-5' },
  changes_summary: 'Notes',
  status: 'Pending',
  submitted_by: 'Jordan',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
}

const requests: ChangeRequest[] = [
  {
    ...base,
    id: 'cr-1',
    office_id: 1,
    office_ids: [1],
    offices: [{ id: 1, provider_name: 'Rivenmoor Cardiology', location: 'Waukesha' }],
  },
  {
    ...base,
    id: 'cr-2',
    office_id: 2,
    office_ids: [2],
    offices: [{ id: 2, provider_name: 'Hollowmere Pediatrics', location: 'Caledonia' }],
  },
  // An office the list could not name (removed since): the row keeps its
  // plain fallback rather than asking the server again.
  { ...base, id: 'cr-3', office_id: 7, office_ids: [7], offices: [] },
]

vi.mock('../lib/api', () => ({
  api: {
    listChangeRequests: vi.fn(() => Promise.resolve(requests)),
    myChangeRequests: vi.fn(() => Promise.resolve(requests)),
    // Never settles: if the page still waited on per-office fetches, the
    // spinner would never end and the rows would never paint.
    getOffice: vi.fn(() => new Promise(() => {})),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Jordan', role: 'owner' } }),
  hasRole: () => true,
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

describe('ReviewQueue load', () => {
  it('places one "How do I…?" on the screen, for the reviewing-requests aid', async () => {
    render(<ReviewQueue />)
    await screen.findByText('Rivenmoor Cardiology')
    expect(howDoIIds()).toEqual([['reviewing-requests']])
  })

  it('names rows from the list itself and never fetches an office', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { getOffice: ReturnType<typeof vi.fn>; listChangeRequests: ReturnType<typeof vi.fn> }
    }
    api.getOffice.mockClear()
    api.listChangeRequests.mockClear()

    render(<ReviewQueue />)

    expect(await screen.findByText('Rivenmoor Cardiology')).toBeInTheDocument()
    expect(screen.getByText('Hollowmere Pediatrics')).toBeInTheDocument()
    expect(screen.getByText('Office 7')).toBeInTheDocument()
    expect(api.listChangeRequests).toHaveBeenCalledTimes(1)
    expect(api.getOffice).not.toHaveBeenCalled()
  })

  // 700 requests are still the one list call, shown 25 to a page with the
  // shared pager -- every request is still a card, on its page.
  it('a production-sized queue (700 requests) is still the one list call, one card each, 25 to a page', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { getOffice: ReturnType<typeof vi.fn>; listChangeRequests: ReturnType<typeof vi.fn> }
    }
    const many: ChangeRequest[] = Array.from({ length: 700 }, (_, i) => ({
      ...base,
      id: `cr-big-${i}`,
      office_id: 1000 + i,
      office_ids: [1000 + i],
      offices: [{ id: 1000 + i, provider_name: `Sample Office ${i}`, location: 'Sample Town' }],
    }))
    api.getOffice.mockClear()
    api.listChangeRequests.mockClear()
    api.listChangeRequests.mockImplementationOnce(() => Promise.resolve(many))

    render(<ReviewQueue />)

    expect(await screen.findByText('Sample Office 0')).toBeInTheDocument()
    const list = () => screen.getByRole('list', { name: 'Submitted change requests' })
    expect(list().querySelectorAll('[data-request]').length).toBe(25)
    expect(screen.queryByText('Sample Office 25')).toBeNull()
    // Every page together holds every request once.
    const seen = new Set<string>()
    for (let page = 0; page < 28; page++) {
      list().querySelectorAll('[data-request]').forEach((el) => seen.add(el.getAttribute('data-request') as string))
      if (page < 27) fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    }
    expect(seen.size).toBe(700)
    expect(list().querySelectorAll('[data-request]').length).toBe(700 - 27 * 25)
    expect(screen.getByText('Sample Office 699')).toBeInTheDocument()
    expect(api.listChangeRequests).toHaveBeenCalledTimes(1)
    expect(api.getOffice).not.toHaveBeenCalled()
  })

  // A failed load says so in plain words, never the
  // server's raw error text.
  it('a failed load shows the plain message, not the error text', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { listChangeRequests: ReturnType<typeof vi.fn> }
    }
    api.listChangeRequests.mockImplementationOnce(() => Promise.reject(new Error('HTTP 500: upstream pool timeout')))
    render(<ReviewQueue />)
    expect(await screen.findByText('Couldn’t load the updates. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/pool timeout/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
