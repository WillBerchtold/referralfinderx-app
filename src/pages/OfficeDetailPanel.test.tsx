import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, waitFor, screen, fireEvent } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

afterEach(() => cleanup())

// `setEditing` (src/pages/OfficeDetailPanel.tsx) wraps setEditingSelf and
// calls the parent's onEditingChange, so unlike a raw useState setter its
// identity is NOT stable across renders on its own -- it was flagged as a
// missing dependency of `useEffect(load, [officeId, canMaintain,
// siblingFilters])`. The fix wraps it in useCallback keyed on
// onEditingChange and adds it to that effect's dependency array, so `load`
// (which fetches the office) re-runs when onEditingChange -- and therefore
// setEditing's identity -- changes. This test asserts that re-fetch actually
// happens; it would fail against the naive "just silence the warning"
// alternative, where the effect would only ever run once per officeId.

const office = {
  id: 1,
  provider_name: 'Test Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
}

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    addNote: vi.fn(),
    submitChangeRequest: vi.fn(),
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

const toastSpy = vi.fn()

vi.mock('../ui/Toast', () => ({
  useToast: () => ({ toast: toastSpy }),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner' } }),
  hasRole: () => true,
}))

const onEditingChangeA = vi.fn()
const onEditingChangeB = vi.fn()

function Wrapper({ useSecondCallback }: { useSecondCallback: boolean }) {
  return (
    <OfficeDetailPanel
      officeId={1}
      onEditingChange={useSecondCallback ? onEditingChangeB : onEditingChangeA}
    />
  )
}

describe('OfficeDetailPanel load effect', () => {
  it('re-fetches the office when setEditing (via onEditingChange) changes identity', async () => {
    const { api } = await import('../lib/api') as unknown as { api: { getOffice: ReturnType<typeof vi.fn> } }

    const { rerender } = render(<Wrapper useSecondCallback={false} />)

    await waitFor(() => expect(api.getOffice).toHaveBeenCalledTimes(1))

    // Swap in a new onEditingChange callback -- this changes setEditing's
    // identity, which is now a real dependency of the load effect.
    rerender(<Wrapper useSecondCallback />)

    await waitFor(() => expect(api.getOffice).toHaveBeenCalledTimes(2))
  })
})

describe('OfficeDetailPanel addNote failure toast', () => {
  it('shows the server message when addNote rejects with an Error', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { addNote: ReturnType<typeof vi.fn> }
    }
    toastSpy.mockClear()
    api.addNote.mockRejectedValueOnce(new Error("A note can't be longer than 4000 characters"))

    render(<Wrapper useSecondCallback={false} />)

    const textarea = await screen.findByLabelText('Add a personal note')
    fireEvent.change(textarea, { target: { value: 'a new note' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({
        intent: 'negative',
        title: 'Could not save that note',
        body: "A note can't be longer than 4000 characters",
      })
    )
  })

  it('shows only the title when addNote rejects with a non-Error', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { addNote: ReturnType<typeof vi.fn> }
    }
    toastSpy.mockClear()
    api.addNote.mockRejectedValueOnce('nope')

    render(<Wrapper useSecondCallback={false} />)

    const textarea = await screen.findByLabelText('Add a personal note')
    fireEvent.change(textarea, { target: { value: 'a new note' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({
        intent: 'negative',
        title: 'Could not save that note',
        body: undefined,
      })
    )
  })
})

describe('OfficeDetailPanel personal-note PHI guard', () => {
  it('shows the standing line on the personal-note field before anything is typed', async () => {
    render(<Wrapper useSecondCallback={false} />)
    await screen.findByLabelText('Add a personal note')
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })

  it('refuses before send when the note looks like a date of birth, and never calls addNote', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { addNote: ReturnType<typeof vi.fn> }
    }
    api.addNote.mockClear()

    render(<Wrapper useSecondCallback={false} />)
    const input = await screen.findByLabelText('Add a personal note')
    fireEvent.change(input, { target: { value: 'SYNTHETIC DOB 01/01/1900' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a date of birth')
    })
    expect(api.addNote).not.toHaveBeenCalled()
  })
})

describe('OfficeDetailPanel edit-form notes PHI guard', () => {
  it('refuses the update request before it is sent when Notes looks like a medical record number', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.submitChangeRequest.mockClear()

    render(<Wrapper useSecondCallback={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))

    const notes = screen.getByLabelText('Notes')
    fireEvent.change(notes, { target: { value: 'SYNTHETIC MRN TEST0000' } })

    fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a medical record number')
    })
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
  })

  it('shows the standing line under Notes while editing', async () => {
    render(<Wrapper useSecondCallback={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    expect(screen.getByLabelText('Notes')).toBeInTheDocument()
    // Two copies are on screen at once here -- this field's, and the
    // unrelated personal-note field's, which stays mounted while editing.
    expect(screen.getAllByText('Leave out patient names, birth dates and record numbers.').length).toBeGreaterThan(0)
  })
})

// The closure/reopen reason runs refuse() before proposeClosure and in the
// standing line; this pins that PHI guard with its own refusal test.
describe('OfficeDetailPanel closure-reason PHI guard', () => {
  async function openClosingForm() {
    render(<Wrapper useSecondCallback={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    fireEvent.click(await screen.findByText('Mark closed…'))
    // Not an exact match: this <label> wraps the Input *and* SensitiveWarning
    // (no Field/htmlFor here), so the accessible name the wrapping label
    // computes is "Reason" plus the standing line's own text, not "Reason"
    // alone. A leading-anchor substring still fails for the same reason a
    // full match does, so this matches "Reason" wherever it starts the label.
    return screen.findByLabelText(/^Reason/)
  }

  it('shows the standing line once the closing form is open', async () => {
    await openClosingForm()
    // Two copies are on screen at once here -- this field's, and the
    // unrelated personal-note field's, which stays mounted alongside it.
    expect(screen.getAllByText('Leave out patient names, birth dates and record numbers.').length).toBeGreaterThan(0)
  })

  it('refuses before send when the closure reason looks like a member ID, and never calls proposeClosure', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { proposeClosure: ReturnType<typeof vi.fn> }
    }
    api.proposeClosure.mockClear()

    const reason = await openClosingForm()
    fireEvent.change(reason, { target: { value: 'SYNTHETIC member ID TEST0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a member or subscriber ID')
    })
    expect(api.proposeClosure).not.toHaveBeenCalled()
  })

  it('lets a clean closure reason through', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { proposeClosure: ReturnType<typeof vi.fn> }
    }
    api.proposeClosure.mockClear()
    api.proposeClosure.mockResolvedValueOnce({})

    const reason = await openClosingForm()
    fireEvent.change(reason, { target: { value: 'Practice retired' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))

    await waitFor(() => expect(api.proposeClosure).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

// Suggest a change starts phone and fax from the number as
// every other screen prints it ("262-555-0120"), never the stored
// "(262) 555-0120"; the shown number is not a change, and what the person
// types is sent exactly as typed.
describe('OfficeDetailPanel Suggest a change phone and fax', () => {
  it('shows the shared display form, counts no change for it, and keeps what is typed', async () => {
    const { api } = await import('../lib/api') as unknown as {
      api: { getOffice: ReturnType<typeof vi.fn>; submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    api.getOffice.mockImplementation(() => Promise.resolve({ ...office, phone: '(262) 555-0120', fax: '(262) 555-0121' }))
    api.submitChangeRequest.mockReset()
    api.submitChangeRequest.mockResolvedValue({ id: 1 })
    try {
      render(<Wrapper useSecondCallback={false} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
      const phone = screen.getByLabelText('Phone') as HTMLInputElement
      const fax = screen.getByLabelText('Fax') as HTMLInputElement
      expect(phone.value).toBe('262-555-0120')
      expect(fax.value).toBe('262-555-0121')
      expect(screen.queryByRole('button', { name: /Review \d+ change/ })).toBeNull()

      fireEvent.change(phone, { target: { value: '(262) 555-0199' } })
      fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
      const review = screen.getByRole('region', { name: 'Check your changes' })
      expect(review).toHaveTextContent('262-555-0120')
      expect(review).toHaveTextContent('(262) 555-0199')
      expect(review).not.toHaveTextContent('(262) 555-0120')
      fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
      await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
      const sent = api.submitChangeRequest.mock.calls[0]
      expect(JSON.stringify(sent)).toContain('"phone":"(262) 555-0199"')
      expect(JSON.stringify(sent)).not.toContain('"fax"')
    } finally {
      api.getOffice.mockImplementation(() => Promise.resolve(office))
    }
  })
})
