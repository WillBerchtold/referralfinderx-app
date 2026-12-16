import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import BulkEditDrawer from './BulkEditDrawer'
import type { Office } from '../lib/types'

// The one ages editor is used in the bulk edit (it replaces the old Pediatric
// status select). `age_ranges` is sent only when changed; no form offers or
// sends `pedi`. Every name here is synthetic.

afterEach(cleanup)

const { submitChangeRequest } = vi.hoisted(() => ({ submitChangeRequest: vi.fn() }))

const site = (id: number, town: string, agesText: string): Office => ({
  id, provider_name: 'Sample Hartlemere Clinic', specialty: 'Sample Specialty', subspecialty: '',
  location: town, region: '', phone: '262-555-0100', fax: '', new_patients: 'unknown', pedi: 'accepted',
  spanish: 'unknown', booking_delay: '', notes: '', website: '', is_closed: false, closure: null,
  updated_at: null, verified_at: null, verified_by: null, insurance: {}, insurance_verified: null, custom: {}, created_at: '',
  ages_text: agesText,
})

const sites = [site(1, 'North Sample', 'Children under 18'), site(2, 'South Sample', 'Ages not recorded')]

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(() => Promise.resolve({ rows: sites })),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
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

beforeEach(() => {
  submitChangeRequest.mockReset()
  submitChangeRequest.mockResolvedValue({})
})

async function open() {
  render(<BulkEditDrawer open onClose={vi.fn()} anchor={sites[0]} onSubmitted={vi.fn()} />)
  await screen.findByLabelText('Notes')
}

async function submitted() {
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
  return submitChangeRequest.mock.calls[0][0]
}

describe('BulkEditDrawer: Ages seen', () => {
  it('offers no Pediatric select, and keeps the ages as they are by default', async () => {
    await open()
    expect(screen.queryByText('Pediatric')).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Change the ages seen at every office you picked' })).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Add ages' })).toBeNull()
    // Another change alone sends no age key and no pedi.
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '262-555-0199' } })
    const body = await submitted()
    expect(body.payload).toEqual({ phone: '262-555-0199' })
  })

  it('sends the new ranges for every selected location, and shows what each gains', async () => {
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Change the ages seen at every office you picked' }))
    expect(screen.getByText('Replaces the ages at each office you picked, program ages included.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add ages' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Whole office' }))
    fireEvent.click(screen.getByText('Children under 18'))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    // The first site already reads the same; the second gains the range.
    const south = (await screen.findByText('South Sample')).closest('li')!
    expect(within(south).getByText('Ages seen')).toBeInTheDocument()
    expect(within(south).getByText('Children under 18')).toBeInTheDocument()
    const north = screen.getByText('North Sample').closest('li')!
    expect(within(north).getByText('Already matches, so no change.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const body = submitChangeRequest.mock.calls[0][0]
    expect(body.change_type).toBe('bulk_update')
    expect(body.payload).toEqual({ age_ranges: [{ min_age_months: 0, under_age_months: 216, tag_id: null }] })
    expect(body.changes_summary).toContain('Ages seen')
  })

  it('"Clear all ages" sends [] with the flag', async () => {
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Change the ages seen at every office you picked' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    const question = screen.getByText(/Clear all ages\? The office will read/).closest('div')!
    fireEvent.click(within(question).getByRole('button', { name: 'Clear all ages' }))
    const body = await submitted()
    expect(body.payload).toEqual({ age_ranges: [], age_ranges_cleared: true })
  })

  it('an empty editor with the box ticked is not a change', async () => {
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Change the ages seen at every office you picked' }))
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled()
  })
})
