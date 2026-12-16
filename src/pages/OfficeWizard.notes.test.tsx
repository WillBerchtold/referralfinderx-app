import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 1 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    suggestVocabulary: vi.fn(() => Promise.resolve([])),
    similarOffices: vi.fn(() => Promise.resolve([])),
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
const authState = vi.hoisted(() => ({ release1: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner', ...(authState.release1 ? { release1: true } : {}) } }),
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

/**
 * Drives the wizard from step 0 through to the Notes field (step 3, "Contact")
 * with the minimum each earlier step requires -- a name and a specialty --
 * without touching the wizard's own validation of those steps.
 */
async function openToNotesStep() {
  render(<OfficeWizard open onClose={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Rivenmoor Cardiology' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))

  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  fireEvent.change(specialty, { target: { value: 'Cardiology' } })
  fireEvent.keyDown(specialty, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Specialty -> Locations

  // The default single site has an empty town, which the wizard filters out
  // of `sites` -- a town is required to advance past this step.
  await screen.findAllByRole('combobox', { name: 'Town' })
  pickTown(0, 'Riverside')
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Locations -> Contact

  return screen.findByLabelText('Notes')
}

describe('OfficeWizard Notes field standing line', () => {
  it('is present at the Contact step before anything is typed', async () => {
    await openToNotesStep()
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('OfficeWizard words added to the notes flash in the box', () => {
  it('marks the appended words when the Contact step opens', async () => {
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
    try {
      render(<OfficeWizard open onClose={vi.fn()} />)

      fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Rivenmoor Cardiology' } })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))

      const specialty = await screen.findByLabelText('Specialties')
      fireEvent.change(specialty, { target: { value: 'OBGYN' } })
      await screen.findByRole('option', { name: /Obstetrics and Gynecology/ }) // One name, one row (the standard name's own row)
      fireEvent.keyDown(specialty, { key: 'Enter' })
      const add = await screen.findByRole('button', { name: 'Add “OBGYN” to the notes' })
      fireEvent.click(add)
      expect(screen.getByText(/“OBGYN” added to the notes/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Specialty -> Locations

      await screen.findAllByRole('combobox', { name: 'Town' })

      pickTown(0, 'Riverside')
      fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Locations -> Contact

      // The box opens with the appended words marked (a layer over the box),
      // with no focus move and no text selection: the next key typed cannot
      // erase them.
      const notes = await screen.findByLabelText('Notes') as HTMLTextAreaElement
      expect(notes.value.endsWith('OBGYN')).toBe(true)
      expect(document.activeElement).not.toBe(notes)
      expect(notes.selectionStart).toBe(notes.selectionEnd)
      const layer = document.querySelector('[data-notes-mark]')
      expect(layer).not.toBeNull()
      expect(layer?.getAttribute('aria-hidden')).toBe('true')
      expect(layer?.querySelector('mark')?.textContent).toBe('OBGYN')
    } finally {
      authState.release1 = false
    }
  })
})

describe('OfficeWizard Notes field refuses before send', () => {
  it('does not call submitChangeRequest and names the kind of match', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.submitChangeRequest.mockClear()

    const notes = await openToNotesStep()
    fireEvent.change(notes, { target: { value: 'SYNTHETIC member ID TEST0000' } })

    fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Contact -> Insurance
    fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Insurance -> Review
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a member or subscriber ID')
    })
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
    // The refusal is on the Notes field, so submit jumps back to where it is.
    expect(screen.getByLabelText('Notes')).toBeInTheDocument()
  })

  it('lets a clean note through', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.submitChangeRequest.mockClear()
    api.submitChangeRequest.mockResolvedValueOnce({})

    const notes = await openToNotesStep()
    fireEvent.change(notes, { target: { value: 'Open weekdays 9-5' } })

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  })
})
