import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, render, waitFor, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OfficeDetailPanel from './OfficeDetailPanel'

/**
 * The record draws in stages, and the answers that land while
 * it draws (the personal notes, the form's catalogs, the directory block)
 * ride in the next stage's update instead of each redrawing the record. An
 * answer for an office the panel has since left is dropped. Every name here
 * is synthetic.
 */

const officeOf = (id: number, name: string) => ({
  id,
  provider_name: name,
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
})

const { getOffice, getNotes } = vi.hoisted(() => ({
  getOffice: vi.fn((_id: number): Promise<unknown> => Promise.resolve(null)),
  getNotes: vi.fn((_id: number): Promise<unknown> => Promise.resolve([])),
}))

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
  directoryApiLoaders: {},
  api: {
    getOffice,
    getNotes,
    getDirectoryOffice: vi.fn(() => Promise.resolve(null)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    addNote: vi.fn(),
    submitChangeRequest: vi.fn(),
    proposeClosure: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff' } }),
  hasRole: () => true,
}))

afterEach(() => {
  cleanup()
  getOffice.mockReset()
  getNotes.mockReset()
})

/** The record draws in stages (the foot last, a couple of frames after the
 *  office lands); wait for the whole of it. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

describe('OfficeDetailPanel: answers while the record draws', () => {
  it('drops the answer for an office it has since left', async () => {
    let answerFirst: (o: unknown) => void = () => {}
    getOffice.mockImplementation((id: number) => id === 1
      ? new Promise((resolve) => { answerFirst = resolve })
      : Promise.resolve(officeOf(2, 'Sample Second Practice')))
    getNotes.mockResolvedValue([])
    const { rerender } = render(<MemoryRouter><OfficeDetailPanel officeId={1} /></MemoryRouter>)
    rerender(<MemoryRouter><OfficeDetailPanel officeId={2} /></MemoryRouter>)
    await waitFor(() => expect(screen.getAllByText('Sample Second Practice').length).toBeGreaterThan(0))
    await drawn()
    // The first office's answer arrives late: it must not replace the second.
    await act(async () => { answerFirst(officeOf(1, 'Sample First Practice')) })
    expect(screen.queryByText('Sample First Practice')).toBeNull()
    expect(screen.getAllByText('Sample Second Practice').length).toBeGreaterThan(0)
  })

  it('shows a personal note that lands before the office, once the record is drawn', async () => {
    getNotes.mockResolvedValue([{ id: 7, text: 'Sample note about parking', created_at: '2026-09-01T10:00:00Z', updated_at: null }])
    let answer: (o: unknown) => void = () => {}
    getOffice.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    render(<MemoryRouter><OfficeDetailPanel officeId={3} /></MemoryRouter>)
    await waitFor(() => expect(getNotes).toHaveBeenCalledWith(3))
    await act(async () => { answer(officeOf(3, 'Sample Third Practice')) })
    await drawn()
    expect(await screen.findByText('Sample note about parking')).toBeInTheDocument()
  })

  it('shows a personal note that lands after the record is drawn', async () => {
    let answerNotes: (n: unknown) => void = () => {}
    getNotes.mockImplementation(() => new Promise((resolve) => { answerNotes = resolve }))
    getOffice.mockResolvedValue(officeOf(4, 'Sample Fourth Practice'))
    render(<MemoryRouter><OfficeDetailPanel officeId={4} /></MemoryRouter>)
    await drawn()
    await act(async () => {
      answerNotes([{ id: 8, text: 'Sample late note', created_at: '2026-09-02T10:00:00Z', updated_at: null }])
    })
    expect(await screen.findByText('Sample late note')).toBeInTheDocument()
  })
})
