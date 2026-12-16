import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

afterEach(cleanup)

// Release 1 sends `specialties` with `specialty = specialties[0]`; a held
// clinic sends the default payload and keeps the default picker.

const authState = vi.hoisted(() => ({ release1: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    profile: { role: 'owner', ...(authState.release1 ? { release1: true } : {}) },
  }),
  hasRole: () => true,
}))

const office = {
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
  custom: {},
  ages_text: '',
  age_ranges: [],
  created_at: '2026-01-01T00:00:00Z',
}

const { getOffice, submit } = vi.hoisted(() => ({
  getOffice: vi.fn(),
  submit: vi.fn(async () => ({})),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice,
    getDirectoryOffice: vi.fn(async () => null),
    listOffices: vi.fn(async () => ({ rows: [] })),
    getNotes: vi.fn(async () => []),
    listInsurancePlans: vi.fn(async () => []),
    // The standard list: a specialty is picked from it, never typed in.
    listSpecialties: vi.fn(async () => [{ value: 'Cardiology', count: 2 }, { value: 'Hematology', count: 1 }, { value: 'Oncology', count: 1 }, { value: 'Obstetrics and Gynecology', count: 1 }]),
    listSubspecialties: vi.fn(async () => []),
    suggestVocabulary: vi.fn(async () => []),
    addNote: vi.fn(),
    submitChangeRequest: submit,
    proposeClosure: vi.fn(),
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

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

beforeEach(() => {
  getOffice.mockResolvedValue({ ...office })
  submit.mockClear()
})

async function startEditing() {
  render(<OfficeDetailPanel officeId={1} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  await screen.findByLabelText('Notes')
}

describe('OfficeDetailPanel specialties (Release 1)', () => {
  it('sends specialties with specialty first', async () => {
    authState.release1 = true
    try {
      await startEditing()
      expect(screen.getByText('The main one first. Add another if the office does more than one.')).toBeInTheDocument()
      const input = screen.getByLabelText('Specialties')
      fireEvent.change(input, { target: { value: 'Oncology' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      await screen.findByRole('button', { name: 'Remove Oncology' })
      fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
      expect(screen.getByText('Cardiology; Oncology')).toBeInTheDocument()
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
})

describe('OfficeDetailPanel specialties (held)', () => {
  it('keeps today’s picker and payload', async () => {
    await startEditing()
    expect(screen.getByText('Choose from the list.')).toBeInTheDocument()
    expect(screen.queryByText('The main one first. Add another if the office does more than one.')).toBeNull()
    expect(screen.queryByText('Main')).toBeNull()
    const input = screen.getByLabelText('Specialty')
    fireEvent.change(input, { target: { value: 'Oncology' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('button', { name: /Review changes/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submit).toHaveBeenCalled())
    const calls = submit.mock.calls as unknown as Array<[{ payload: { specialties?: string[]; specialty?: string } }?]>
    const body = calls.at(-1)?.[0]
    expect(body?.payload.specialty).toBe('Oncology')
    expect(body?.payload.specialties).toBeUndefined()
  })
})

// "Add to the notes" in the panel marks the
// added words once React has written them, and never moves focus or scrolls.
describe('OfficeDetailPanel "Add to the notes" (Release 1)', () => {
  it('marks the added words, keeps focus and the confirmation in place', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { suggestVocabulary: ReturnType<typeof vi.fn> }
    }
    api.suggestVocabulary.mockResolvedValue([
      {
        key: 'specialty:ob-gyn', canonical: 'Obstetrics and Gynecology', kind: 'specialty',
        rule: 'known', matched: 'OBGYN', stands_for: [], note: '', look_alikes: [], exact: true,
      },
    ])
    authState.release1 = true
    const scroll = vi.fn()
    const realScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scroll
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus')
    try {
      await startEditing()
      const input = screen.getByLabelText('Specialties')
      fireEvent.change(input, { target: { value: 'OBGYN' } })
      await screen.findByRole('option', { name: /Obstetrics and Gynecology/ }) // One name, one row (the standard name's own row)
      fireEvent.keyDown(input, { key: 'Enter' })
      const add = await screen.findByRole('button', { name: 'Add “OBGYN” to the notes' })
      add.focus()
      focusSpy.mockClear()
      fireEvent.click(add)
      const notes = screen.getByLabelText('Notes') as HTMLTextAreaElement
      // The confirmation shows on the same line as the sentence, in place.
      const done = await screen.findByText(/“OBGYN” added to the notes/)
      expect(done.closest('.kn')?.textContent).toContain('We use the name')
      // The box holds the words and the mark is on them (drawn after the render).
      await waitFor(() => expect(notes.value).toBe('OBGYN'))
      const layer = document.querySelector('[data-notes-mark]')
      expect(layer?.querySelector('mark')?.textContent).toBe('OBGYN')
      // No focus move, no scroll, no text selection.
      expect(focusSpy).not.toHaveBeenCalled()
      expect(document.activeElement).not.toBe(notes)
      expect(scroll).not.toHaveBeenCalled()
      expect(notes.selectionStart).toBe(notes.selectionEnd)
      // About 3 s later the mark is gone and the words stay.
      await waitFor(() => expect(document.querySelector('[data-notes-mark]')).toBeNull(), { timeout: 4500 })
      expect(notes.value).toBe('OBGYN')
    } finally {
      authState.release1 = false
      Element.prototype.scrollIntoView = realScroll
      focusSpy.mockRestore()
    }
  }, 10000)
})

// The opened office's foot, "Suggest a change for this office",
// opens the form on a record the drawer already shows.
describe('OfficeDetailPanel editOnLoad on an already-open record', () => {
  it('opens the Suggest a change form when asked after the record has loaded', async () => {
    const { rerender } = render(<OfficeDetailPanel officeId={1} />)
    await screen.findByRole('button', { name: 'Suggest a change' })
    expect(screen.queryByLabelText('Notes')).toBeNull()
    rerender(<OfficeDetailPanel officeId={1} editOnLoad={1} />)
    expect(await screen.findByLabelText('Notes')).toBeInTheDocument()
  })
})
