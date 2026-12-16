import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import BulkEditDrawer from './BulkEditDrawer'
import type { Office } from '../lib/types'

afterEach(cleanup)

const office: Office = {
  id: 1,
  provider_name: 'Rivenmoor Cardiology',
  specialty: 'Cardiology',
  subspecialty: '',
  location: 'Waukesha',
  region: 'Waukesha County',
  phone: '262-555-0100',
  fax: '',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: false,
  closure: null,
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(() => Promise.resolve({ rows: [office] })),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))

// Held clinic: no `release1` on the profile, so every screen renders the
// default markup.
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

async function openToConfirm() {
  render(<BulkEditDrawer open onClose={vi.fn()} anchor={office} onSubmitted={vi.fn()} />)
  const notes = await screen.findByLabelText('Notes')
  return notes
}

describe('BulkEditDrawer notes standing line', () => {
  it('is present before anything is typed', async () => {
    await openToConfirm()
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('BulkEditDrawer notes refuses before send', () => {
  it('does not call submitChangeRequest and names the kind of match', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.submitChangeRequest.mockClear()

    const notes = await openToConfirm()
    fireEvent.change(notes, { target: { value: 'SYNTHETIC patient Zzsynthetic' } })

    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a patient name')
    })
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
  })

  it('lets a clean note through', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.submitChangeRequest.mockClear()
    api.submitChangeRequest.mockResolvedValueOnce({})

    const notes = await openToConfirm()
    fireEvent.change(notes, { target: { value: 'Open weekdays 9-5' } })

    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  })
})
