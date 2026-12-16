import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import BulkEditDrawer from './BulkEditDrawer'
import type { Office } from '../lib/types'

afterEach(cleanup)

// A chosen Release 1 list replaces the list at every
// chosen office (`specialties` with `specialty = specialties[0]`).

const authState = vi.hoisted(() => ({ release1: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    profile: { role: 'owner', ...(authState.release1 ? { release1: true } : {}) },
  }),
}))

const office: Office = {
  id: 1,
  provider_name: 'Sample Cardiology',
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

const { submit, suggest } = vi.hoisted(() => ({
  submit: vi.fn(async () => ({})),
  suggest: vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []),
}))

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(async () => ({ rows: [office] })),
    listInsurancePlans: vi.fn(async () => []),
    // The standard list: a specialty is picked from it, never typed in.
    listSpecialties: vi.fn(async () => [{ value: 'Cardiology', count: 2 }, { value: 'Hematology', count: 1 }, { value: 'Oncology', count: 1 }, { value: 'Obstetrics and Gynecology', count: 1 }]),
    listSubspecialties: vi.fn(async () => []),
    listPlaces: vi.fn(async () => ({ options: [], legacy: {} })),
    suggestVocabulary: suggest,
    submitChangeRequest: submit,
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

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

beforeEach(() => {
  submit.mockClear()
  suggest.mockReset()
  suggest.mockImplementation(async () => [])
})

async function openDrawer() {
  render(<BulkEditDrawer open onClose={vi.fn()} anchor={office} onSubmitted={vi.fn()} />)
  await screen.findByLabelText('Notes')
}

async function reviewAndSend() {
  fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(submit).toHaveBeenCalled())
  const calls = submit.mock.calls as unknown as Array<[{ payload: { specialties?: string[]; specialty?: string; notes?: string } }?]>
  return calls.at(-1)?.[0]
}

describe('BulkEditDrawer specialties (Release 1)', () => {
  it('replaces the list at every chosen office', async () => {
    authState.release1 = true
    try {
      await openDrawer()
      expect(screen.getByText('Choose from the list. Specialties and subspecialties replace the list at every office you picked.')).toBeInTheDocument()
      const input = screen.getByLabelText('Specialties')
      fireEvent.change(input, { target: { value: 'Hematology' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Hematology' })
      fireEvent.change(input, { target: { value: 'Oncology' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Oncology' })
      const body = await reviewAndSend()
      expect(body?.payload.specialties).toEqual(['Hematology', 'Oncology'])
      expect(body?.payload.specialty).toBe('Hematology')
    } finally {
      authState.release1 = false
    }
  })
})

describe('BulkEditDrawer specialties (held)', () => {
  it('keeps today’s single specialty text', async () => {
    await openDrawer()
    expect(screen.getByText('Choose from the list. Tags replace the list at every office you picked.')).toBeInTheDocument()
    const input = screen.getByLabelText('Specialty')
    fireEvent.change(input, { target: { value: 'Hematology' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    const body = await reviewAndSend()
    expect(body?.payload.specialty).toBe('Hematology')
    expect(body?.payload.specialties).toBeUndefined()
  })
})

describe('BulkEditDrawer bulk known line', () => {
  const OBGYN = {
    key: 'specialty:obstetrics-and-gynecology',
    canonical: 'Obstetrics and Gynecology',
    kind: 'specialty',
    rule: 'canonical',
    matched: 'OBGYN',
    stands_for: [],
    note: '',
    look_alikes: [],
    exact: true,
  }

  it('OBGYN shows the name line with no notes button, and sends no notes', async () => {
    authState.release1 = true
    try {
      suggest.mockImplementation(async (_kind: unknown, q: unknown) =>
        String(q).toLowerCase() === 'obgyn' ? [OBGYN] : [],
      )
      await openDrawer()
      const input = screen.getByLabelText('Specialties')
      fireEvent.change(input, { target: { value: 'OBGYN' } })
      await screen.findByRole('option', { name: /Obstetrics and Gynecology/ }) // One name, one row (the standard name's own row)
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Obstetrics and Gynecology' })
      expect(screen.getByText(/We use the name/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add “OBGYN” to the notes' })).toBeNull()
      const body = await reviewAndSend()
      expect(body?.payload.specialties).toEqual(['Obstetrics and Gynecology'])
      expect(body?.payload.notes).toBeUndefined()
    } finally {
      authState.release1 = false
    }
  })
})

describe('BulkEditDrawer held age presets', () => {
  it('a held clinic keeps today’s single-specialty age presets', async () => {
    await openDrawer()
    const input = screen.getByLabelText('Specialty')
    fireEvent.change(input, { target: { value: 'Pediatric Cardiology' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Change the ages seen at every office you picked' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add ages' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Whole office' }))
    const group = screen.getByRole('group', { name: 'Add ages' })
    const items = within(group).getAllByRole('button')
    // The pool office is Cardiology, so the held `specialty={specialties[0]}`
    // preset order leads with All ages, not the picked name's child presets.
    expect(items[0]).toHaveTextContent('All ages')
  })
})
