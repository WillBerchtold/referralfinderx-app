import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import type { Office } from '../lib/types'
import { pickTown } from '../test/townPicks'

// One control: the ages editor replaces the `['pedi', 'Pediatric']` status select in the new-office
// wizard, the review step's status list shows "Ages seen" instead, and the
// wizard sends no `pedi`. `age_ranges` is sent only when changed; no form offers or sends `pedi`.
// Every name here is synthetic.

afterEach(cleanup)

const { submitChangeRequest } = vi.hoisted(() => ({ submitChangeRequest: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Sample Specialty', count: 1 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest,
  },
  ApiError: class ApiError extends Error {
    status: number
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

async function openToContactStep(from?: Office) {
  render(<OfficeWizard open onClose={vi.fn()} seed={from ? { from } : undefined} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Sample Hartlemere Clinic' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  // A seeded office already carries its specialty; picking it again would unpick it.
  if (!from) {
    fireEvent.change(specialty, { target: { value: 'Sample Specialty' } })
    fireEvent.keyDown(specialty, { key: 'Enter' })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findAllByRole('combobox', { name: 'Town' })
  pickTown(0, 'Sample Town')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByLabelText('Notes')
}

function addWholeOfficePreset(label: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Add ages' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Whole office' }))
  fireEvent.click(screen.getByText(label))
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
}

function toReviewAndSubmit() {
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Contact -> Insurance
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Insurance -> Review
}

describe('OfficeWizard: Ages seen', () => {
  it('offers the ages editor where the Pediatric select was, and no Pediatric control', async () => {
    await openToContactStep()
    expect(screen.getByText('Ages seen')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add ages' })).toBeInTheDocument()
    expect(screen.queryByText('Pediatric')).toBeNull()
  })

  it('sends the ranges added, and never pedi', async () => {
    submitChangeRequest.mockReset()
    submitChangeRequest.mockResolvedValueOnce({})
    await openToContactStep()
    addWholeOfficePreset('Adults 18 and over')
    toReviewAndSubmit()
    // The review step lists "Ages seen" in place of the Pediatric pill.
    const review = screen.getByText('Ages seen').closest('div')!
    expect(within(review).getByText('Adults 18 and over')).toBeInTheDocument()
    expect(screen.queryByText(/Pediatric:/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const { payload, change_type } = submitChangeRequest.mock.calls[0][0]
    expect(change_type).toBe('add_office')
    expect(payload).not.toHaveProperty('pedi')
    expect(payload.age_ranges).toEqual([{ min_age_months: 216, under_age_months: null, tag_id: null }])
    expect(payload).not.toHaveProperty('age_ranges_cleared')
  })

  it('sends no age_ranges key when no ages were set', async () => {
    submitChangeRequest.mockReset()
    submitChangeRequest.mockResolvedValueOnce({})
    await openToContactStep()
    toReviewAndSubmit()
    expect(screen.getByText('Ages not recorded')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const { payload } = submitChangeRequest.mock.calls[0][0]
    expect(payload).not.toHaveProperty('age_ranges')
    expect(payload).not.toHaveProperty('pedi')
  })

  it('"Clear all ages" on a new office only empties the list: a new office has nothing to clear', async () => {
    submitChangeRequest.mockReset()
    submitChangeRequest.mockResolvedValueOnce({})
    await openToContactStep()
    addWholeOfficePreset('All ages')
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    const question = screen.getByText(/Clear all ages\? The office will read/).closest('div')!
    fireEvent.click(within(question).getByRole('button', { name: 'Clear all ages' }))
    toReviewAndSubmit()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const { payload } = submitChangeRequest.mock.calls[0][0]
    expect(payload).not.toHaveProperty('age_ranges')
    expect(payload).not.toHaveProperty('age_ranges_cleared')
  })

  it('a new location copies the office-wide ranges of the office it came from, never its Pedi mark', async () => {
    submitChangeRequest.mockReset()
    submitChangeRequest.mockResolvedValueOnce({})
    const from = {
      id: 9, provider_name: 'Sample Hartlemere Clinic', specialty: 'Sample Specialty', subspecialty: '',
      location: 'Old Town', region: '', phone: '', fax: '', new_patients: 'unknown', pedi: 'accepted',
      spanish: 'unknown', booking_delay: '', notes: '', website: '', is_closed: false, closure: null,
      updated_at: null, verified_at: null, verified_by: null, insurance: {}, custom: {}, created_at: '',
      age_ranges: [
        { min_age_months: 0, under_age_months: 216, program: null, origin: '', text: 'Children under 18' },
        { min_age_months: 216, under_age_months: null, program: 'Sample Program', origin: '', text: 'Adults 18 and over' },
      ],
    } as Office
    await openToContactStep(from)
    expect(screen.getByText('Children under 18')).toBeInTheDocument()
    // A program row names a tag the new office does not hold yet.
    expect(screen.queryByText('Adults 18 and over (Sample Program)')).toBeNull()
    toReviewAndSubmit()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const { payload } = submitChangeRequest.mock.calls[0][0]
    expect(payload.age_ranges).toEqual([{ min_age_months: 0, under_age_months: 216, tag_id: null }])
    expect(payload).not.toHaveProperty('pedi')
  })
})
