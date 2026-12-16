import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ClosedOfficesTab from './ClosedOfficesTab'
import type { Office } from '../../lib/types'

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
  is_closed: true,
  closure: {
    closed_on: '2026-08-01', reason: 'Practice retired', notes: '',
    successor_office_id: null, recorded_by: 'Jordan', recorded_at: '2026-08-01T00:00:00Z',
  },
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('../../lib/api', () => ({
  api: {
    listClosedOffices: vi.fn(() => Promise.resolve([office])),
    proposeReopen: vi.fn(),
  },
}))

vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

async function openReopenForm() {
  render(<MemoryRouter><ClosedOfficesTab /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Reopen' }))
  return screen.getByRole('textbox', { name: /Reason for reopening/ })
}

describe('ClosedOfficesTab reopen-reason standing line', () => {
  it('is present once the reopen form is open', async () => {
    await openReopenForm()
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('ClosedOfficesTab reopen-reason refuses before send', () => {
  it('does not call proposeReopen and names the kind of match', async () => {
    const { api } = await import('../../lib/api') as unknown as {
      api: { proposeReopen: ReturnType<typeof vi.fn> }
    }
    api.proposeReopen.mockClear()

    const reason = await openReopenForm()
    fireEvent.change(reason, { target: { value: 'SYNTHETIC MRN TEST0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a medical record number')
    })
    expect(api.proposeReopen).not.toHaveBeenCalled()
  })

  it('lets a clean reason through', async () => {
    const { api } = await import('../../lib/api') as unknown as {
      api: { proposeReopen: ReturnType<typeof vi.fn> }
    }
    api.proposeReopen.mockClear()
    api.proposeReopen.mockResolvedValueOnce({})

    const reason = await openReopenForm()
    fireEvent.change(reason, { target: { value: 'Reopened under new ownership' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))

    await waitFor(() => expect(api.proposeReopen).toHaveBeenCalledWith(1, 'Reopened under new ownership'))
  })
})

// The office name link is a 44 px target on
// a phone, wrapping inside it (jsdom has no layout: the classes carry it).
describe('ClosedOfficesTab office name link on a phone', () => {
  it('carries the phone touch height', async () => {
    render(<MemoryRouter><ClosedOfficesTab /></MemoryRouter>)
    const link = await screen.findByRole('link', { name: 'Rivenmoor Cardiology' })
    expect(link.className).toContain('max-[30rem]:min-h-[var(--ds-size-touch)]')
    expect(link.className).toContain('max-[30rem]:items-center')
  })
})
