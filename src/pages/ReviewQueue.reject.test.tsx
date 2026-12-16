import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

afterEach(cleanup)

const request: ChangeRequest = {
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Rivenmoor Cardiology', location: 'Waukesha' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload: { notes: 'Open weekdays 9-5' },
  changes_summary: 'Notes',
  status: 'Pending',
  submitted_by: 'Jordan',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
}

vi.mock('../lib/api', () => ({
  api: {
    listChangeRequests: vi.fn(() => Promise.resolve([request])),
    myChangeRequests: vi.fn(() => Promise.resolve([request])),
    getOffice: vi.fn(() => Promise.resolve({ provider_name: 'Rivenmoor Cardiology' })),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Jordan', role: 'owner' } }),
  hasRole: () => true,
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

async function openRequest() {
  render(<ReviewQueue />)
  fireEvent.click(await screen.findByText('Rivenmoor Cardiology'))
  return screen.findByRole('button', { name: 'Reject' })
}

describe('ReviewQueue rejection-reason standing line', () => {
  it('is present once a pending request is open', async () => {
    await openRequest()
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('ReviewQueue rejection-reason refuses before send', () => {
  it('does not call rejectChangeRequest and names the kind of match', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { rejectChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.rejectChangeRequest.mockClear()

    const reject = await openRequest()
    const reason = screen.getByLabelText('Reason for rejecting')
    fireEvent.change(reason, { target: { value: 'SYNTHETIC SSN 000-00-0000' } })

    fireEvent.click(reject)
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a Social Security number')
    })
    expect(api.rejectChangeRequest).not.toHaveBeenCalled()
  })

  it('lets rejecting with no reason, or a clean one, through', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { rejectChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.rejectChangeRequest.mockClear()
    api.rejectChangeRequest.mockResolvedValueOnce(request)

    const reject = await openRequest()
    fireEvent.click(reject)
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))

    await waitFor(() => expect(api.rejectChangeRequest).toHaveBeenCalledWith('cr-1', ''))
  })
})
