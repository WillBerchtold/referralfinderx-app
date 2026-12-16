import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import NoteList from './NoteList'
import { ApiError } from '../lib/api'
import type { PersonalNote } from '../lib/types'

afterEach(cleanup)

const note: PersonalNote = {
  id: 1,
  text: 'call the front desk',
  created_at: '2026-09-01T00:00:00Z',
  updated_at: null,
}

/**
 * NoteList is the one place the personal-note edit box lives -- shared by
 * OfficeDetailPanel and Settings' NotesTab. A
 * guard proven here covers both hosts at once.
 */
describe('NoteList edit box: standing line', () => {
  it('is present as soon as a note is opened for editing, before anything is typed', () => {
    render(<NoteList notes={[note]} onSave={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit this note' }))
    expect(screen.getByText('Leave out patient names, birth dates and record numbers.')).toBeInTheDocument()
  })
})

describe('NoteList edit box: refuses before send', () => {
  it('does not call onSave when the edited text looks like a Social Security number', async () => {
    const onSave = vi.fn()
    render(<NoteList notes={[note]} onSave={onSave} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit this note' }))

    const textarea = screen.getByLabelText('Edit note')
    fireEvent.change(textarea, { target: { value: 'SYNTHETIC SSN 000-00-0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'This looks like a Social Security number',
      )
    })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('names the kind of match, never the matched text', async () => {
    render(<NoteList notes={[note]} onSave={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit this note' }))
    fireEvent.change(screen.getByLabelText('Edit note'), { target: { value: 'SYNTHETIC SSN 000-00-0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent('000-00-0000')
  })

  it('clears the refusal once the text changes, and lets clean text save', async () => {
    const onSave = vi.fn(() => Promise.resolve())
    render(<NoteList notes={[note]} onSave={onSave} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit this note' }))

    const textarea = screen.getByLabelText('Edit note')
    fireEvent.change(textarea, { target: { value: 'SYNTHETIC SSN 000-00-0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')

    fireEvent.change(textarea, { target: { value: 'a clean note about hours' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(1, 'a clean note about hours'))
  })

  it('renders a server-side refusal (phi_refused) the same way as a browser one', async () => {
    const err = new ApiError(422, 'Not saved. This looks like a medical record number. Remove patient identifiers and try again.')
    err.refusal = { field: 'text', rules: ['mrn'] }
    const onSave = vi.fn(() => Promise.reject(err))
    render(<NoteList notes={[note]} onSave={onSave} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit this note' }))
    fireEvent.change(screen.getByLabelText('Edit note'), { target: { value: 'looks clean to the browser' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('This looks like a medical record number'),
    )
  })
})
