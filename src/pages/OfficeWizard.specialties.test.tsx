import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import type { Office } from '../lib/types'
import { pickTown } from '../test/townPicks'

afterEach(cleanup)
beforeEach(() => {
  suggest.mockClear()
  similar.mockClear()
  submit.mockClear()
})

// Release 1 sends `specialties` with `specialty = specialties[0]`; a held
// clinic sends the default payload and keeps the default picker.

const authState = vi.hoisted(() => ({ release1: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    profile: { role: 'owner', ...(authState.release1 ? { release1: true } : {}) },
  }),
}))

const { suggest, similar, submit } = vi.hoisted(() => ({
  suggest: vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []),
  similar: vi.fn(async () => []),
  submit: vi.fn(async () => ({})),
}))

vi.mock('../lib/api', () => ({
  api: {
    // The standard list: a specialty is picked from it, never typed in.
    listSpecialties: vi.fn(async () => [{ value: 'Cardiology', count: 2 }, { value: 'Hematology', count: 1 }, { value: 'Oncology', count: 1 }, { value: 'Obstetrics and Gynecology', count: 1 }]),
    // The subspecialty cell takes list names only too, so the tag these cases pick is on it.
    listSubspecialties: vi.fn(async () => [{ value: 'Eating Disorders', count: 1 }]),
    listInsurancePlans: vi.fn(async () => []),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(async () => ({ rows: [] })),
    similarOffices: similar,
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

const office: Office = {
  id: 3,
  provider_name: 'Sample Cardiology',
  specialty: 'Cardiology',
  subspecialty: '',
  location: 'Waukesha',
  region: 'Waukesha County',
  phone: '',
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

async function toSpecialtyStep() {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Sample Cardiology' } })
  await waitFor(() => expect(similar).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(screen.queryByLabelText('Office name')).toBeNull())
}

async function toReview() {
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findAllByRole('combobox', { name: 'Town' })
  pickTown(0, 'Waukesha')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByRole('button', { name: 'Submit for review' })
}

describe('OfficeWizard specialties (Release 1)', () => {
  it('sends specialties with specialty first, and reviews them as Specialties', async () => {
    authState.release1 = true
    try {
      await toSpecialtyStep()
      expect(screen.getByText('Specialties')).toBeInTheDocument()
      expect(screen.getByText('The main one first. Add another if the office does more than one.')).toBeInTheDocument()
      const input = screen.getByLabelText('Specialties')
      fireEvent.change(input, { target: { value: 'Cardiology' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Cardiology' })
      fireEvent.change(input, { target: { value: 'Oncology' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Oncology' })
      await toReview()
      expect(screen.getByText('Specialties')).toBeInTheDocument()
      expect(screen.getByText('Cardiology · Oncology')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
      await waitFor(() => expect(submit).toHaveBeenCalled())
      const calls = submit.mock.calls as unknown as Array<[{ payload: { specialties?: string[]; specialty?: string } }?]>
      const body = calls.at(-1)?.[0]
      expect(body?.payload.specialties).toEqual(['Cardiology', 'Oncology'])
      expect(body?.payload.specialty).toBe('Cardiology')
    } finally {
      authState.release1 = false
    }
  })

  it('loads a stored office with one specialty as the single name', async () => {
    authState.release1 = true
    try {
      render(<OfficeWizard open onClose={vi.fn()} seed={{ from: office }} />)
      fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Sample Cardiology Two' } })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await screen.findByRole('button', { name: 'Remove Cardiology' })
      expect(screen.queryByText('Main')).not.toBeInTheDocument()
    } finally {
      authState.release1 = false
    }
  })
})

describe('OfficeWizard Go to notes', () => {
  const EATING = {
    key: 'condition:eating-disorders',
    canonical: 'Eating Disorders',
    kind: 'condition',
    rule: 'canonical',
    matched: 'Eating Disorders',
    stands_for: [],
    note: 'Name the specific eating disorder in the office’s notes, not as another condition.',
    look_alikes: [],
    exact: true,
  }

  it('jumps to the Contact step and focuses the Notes box', async () => {
    authState.release1 = true
    suggest.mockImplementation(async (_kind: unknown, q: unknown) =>
      String(q).toLowerCase() === 'eating disorders' ? [EATING] : [],
    )
    try {
      await toSpecialtyStep()
      const specialty = screen.getByLabelText('Specialties')
      fireEvent.change(specialty, { target: { value: 'Cardiology' } })
      fireEvent.keyDown(specialty, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Cardiology' })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await screen.findAllByRole('combobox', { name: 'Town' })
      pickTown(0, 'Waukesha')
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      const tags = screen.getByLabelText(/Tags/)
      fireEvent.change(tags, { target: { value: 'Eating Disorders' } })
      fireEvent.keyDown(tags, { key: 'Enter' })
      const go = await screen.findByRole('button', { name: 'Go to notes' })
      fireEvent.click(go)
      const notes = await screen.findByLabelText('Notes')
      await waitFor(() => expect(document.activeElement).toBe(notes))
    } finally {
      authState.release1 = false
      suggest.mockImplementation(async () => [])
    }
  })
})

describe('OfficeWizard Go to notes never skips a failing step', () => {
  const EATING = {
    key: 'condition:eating-disorders',
    canonical: 'Eating Disorders',
    kind: 'condition',
    rule: 'canonical',
    matched: 'Eating Disorders',
    stands_for: [],
    note: 'Name the specific eating disorder in the office’s notes, not as another condition.',
    look_alikes: [],
    exact: true,
  }

  it('stays on the Specialty step when no specialty is chosen', async () => {
    authState.release1 = true
    suggest.mockImplementation(async (_kind: unknown, q: unknown) =>
      String(q).toLowerCase() === 'eating disorders' ? [EATING] : [],
    )
    try {
      await toSpecialtyStep()
      const specialty = screen.getByLabelText('Specialties')
      fireEvent.change(specialty, { target: { value: 'Cardiology' } })
      fireEvent.keyDown(specialty, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Cardiology' })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await screen.findAllByRole('combobox', { name: 'Town' })
      pickTown(0, 'Waukesha')
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      // Locations are filled; drop the only specialty, keep a subspecialty.
      fireEvent.click(await screen.findByRole('button', { name: 'Remove Cardiology' }))
      const tags = screen.getByLabelText(/Tags/)
      fireEvent.change(tags, { target: { value: 'Eating Disorders' } })
      fireEvent.keyDown(tags, { key: 'Enter' })
      fireEvent.click(await screen.findByRole('button', { name: 'Go to notes' }))
      // Never the Contact step: the Specialty step is still showing, and the
      // Notes box did not mount or take focus.
      await waitFor(() => expect(screen.getByLabelText('Specialties')).toBeInTheDocument())
      expect(screen.queryByLabelText('Notes')).toBeNull()
      expect(screen.queryByLabelText('Town')).toBeNull()
    } finally {
      authState.release1 = false
      suggest.mockImplementation(async () => [])
    }
  })
})

describe('OfficeWizard held street payload', () => {
  it('leaves address_line out entirely when no street is typed', async () => {
    await toSpecialtyStep()
    const input = screen.getByLabelText('Specialty')
    fireEvent.change(input, { target: { value: 'Cardiology' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await toReview()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submit).toHaveBeenCalled())
    const calls = submit.mock.calls as unknown as Array<[{ change_type: string; payload: Record<string, unknown> }]>
    const body = calls.at(-1)?.[0]
    expect(body?.change_type).toBe('add_office')
    expect(body?.payload).not.toHaveProperty('address_line')
  })
})

describe('OfficeWizard specialties (held)', () => {
  it('keeps today’s picker and payload', async () => {
    await toSpecialtyStep()
    expect(screen.getByLabelText('Specialty')).toBeInTheDocument()
    expect(screen.queryByText('Specialties')).toBeNull()
    expect(screen.queryByText('Main')).toBeNull()
    expect(screen.queryByText('The main one first. Add another if the office does more than one.')).toBeNull()
    const input = screen.getByLabelText('Specialty')
    fireEvent.change(input, { target: { value: 'Cardiology' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await toReview()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submit).toHaveBeenCalled())
    const calls = submit.mock.calls as unknown as Array<[{ payload: { specialties?: string[]; specialty?: string } }?]>
    const body = calls.at(-1)?.[0]
    expect(body?.payload.specialty).toBe('Cardiology')
    expect(body?.payload.specialties).toBeUndefined()
  })
})
