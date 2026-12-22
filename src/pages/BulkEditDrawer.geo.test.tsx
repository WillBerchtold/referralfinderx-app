import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import BulkEditDrawer from './BulkEditDrawer'
import type { Office } from '../lib/types'
import { pickTown } from '../test/townPicks'

// Bulk edit's Where asks one Town from the list (no
// Region box); the request carries the town by id beside its text, and a
// town the API refuses is said as written under the field.

afterEach(cleanup)

const office = {
  id: 1, provider_name: 'Plumbrook Street Cardiology', specialty: 'Cardiology', subspecialty: '',
  location: 'Waukesha', region: 'Waukesha County', phone: '262-555-0100', fax: '',
  new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown', booking_delay: '', notes: '', website: '',
  is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
} as unknown as Office

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(async () => ({ rows: [office] })),
    listInsurancePlans: vi.fn(async () => []),
    listSpecialties: vi.fn(async () => []),
    listSubspecialties: vi.fn(async () => []),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    submitChangeRequest: submit,
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

beforeEach(() => {
  submit.mockReset()
  submit.mockResolvedValue({})
})

async function openDrawer() {
  render(<BulkEditDrawer open onClose={vi.fn()} anchor={office} onSubmitted={vi.fn()} />)
  await screen.findByLabelText('Notes')
  await screen.findByRole('combobox', { name: 'Town' })
}

describe('bulk edit sends the town by id', () => {
  it('one Town field and no Region box; nothing picked reads No change', async () => {
    await openDrawer()
    const { api } = await import('../lib/api') as unknown as { api: { listPlaces: ReturnType<typeof vi.fn> } }
    expect(api.listPlaces).toHaveBeenCalledWith({ scope: 'reference' })
    expect(screen.queryByRole('combobox', { name: 'Region' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Town' })).toHaveTextContent('No change')
    expect(screen.queryByText(/Region is your clinic/)).toBeNull()
  })

  it('a picked town travels as town and place, with its text, and no region', async () => {
    await openDrawer()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    expect(screen.getByText('Lane County')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submit).toHaveBeenCalled())
    const body = submit.mock.calls[0][0] as { change_type: string; payload: Record<string, unknown>; changes_summary: string }
    expect(body.change_type).toBe('bulk_update')
    expect(body.payload).toMatchObject({
      town: 'town:4103907000', place: 'place:4103907000:whiteaker', location: 'Whiteaker (Eugene)',
    })
    expect('region' in body.payload).toBe(false)
    // The summary names the field in words, never the id keys.
    expect(body.changes_summary).toBe('Town across 1 office')
  })

  it('the review shows the town change in words, never an id', async () => {
    await openDrawer()
    pickTown(0, 'Eugene')
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    expect(document.body.textContent).toContain('Eugene')
    expect(document.body.textContent).not.toMatch(/town:|place:/)
  })

  it('a refused town is said as written at the field', async () => {
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    submit.mockRejectedValue(new ApiError(400, 'That town is not on the list yet. Pick one from the list, or ask for it to be added.'))
    await openDrawer()
    pickTown(0, 'Eugene')
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
    expect(screen.getByRole('combobox', { name: 'Town' })).toHaveAttribute('aria-invalid', 'true')
  })
})
