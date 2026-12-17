import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, waitFor, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { OfficeDirectoryData } from '../lib/directory'

/**
 * `OfficeDetailPanel` mounts `OfficeDirectorySection` directly under its
 * header, from `GET /directory/offices/{id}`. An unlinked office, or a
 * refused call, renders nothing and the record looks exactly as it does
 * without it. Every name here is synthetic.
 */

const office = {
  id: 1,
  provider_name: 'Sample Harbor Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
}

const linked: OfficeDirectoryData = {
  office_id: 1,
  group: { id: 10, name: 'Sample Health Group' },
  practice: { id: 1, name: 'Sample Heart Institute' },
  place: { id: 30, name: 'Sample Tower', town: 'Harbor Town' },
  people: [{ id: 5, display: 'Pat Sample, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false }],
  people_count: 1,
  contact_lines: [],
  tags: [],
}

const unlinked: OfficeDirectoryData = {
  office_id: 1, group: null, practice: null, place: null, people: [], people_count: 0, contact_lines: [], tags: [],
}

const { getNotes, getDirectoryOffice } = vi.hoisted(() => ({
  getNotes: vi.fn(() => Promise.resolve([])),
  getDirectoryOffice: vi.fn((_id: number): Promise<unknown> => Promise.resolve(null)),
}))

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes,
    getDirectoryOffice,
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
  getNotes.mockClear()
  getDirectoryOffice.mockReset()
  window.sessionStorage.clear()
})

const renderPanel = () =>
  render(
    <MemoryRouter>
      <OfficeDetailPanel officeId={1} />
    </MemoryRouter>,
  )

/** The record draws in stages (the foot last, a couple of frames after the
 *  office lands); wait for the whole of it before asserting on any part. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

describe('OfficeDetailPanel: the office directory section (one mount)', () => {
  it('mounts the section under the header for a linked office', async () => {
    getDirectoryOffice.mockResolvedValue(linked)
    renderPanel()
    expect(await screen.findByRole('link', { name: 'Sample Health Group' })).toHaveAttribute('href', '/directory/group/10')
    // The people render a frame after the "Part of" line (shell first).
    expect(await screen.findByRole('link', { name: 'Pat Sample, MD' })).toHaveAttribute('href', '/directory/person/5')
    expect(getDirectoryOffice).toHaveBeenCalledWith(1)
    // Directly under the header: before the record's own action row.
    const section = screen.getByRole('heading', { name: /^People\b/ })
    const actions = screen.getByRole('button', { name: /Suggest a change/ })
    expect(section.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('renders nothing for an unlinked office', async () => {
    getDirectoryOffice.mockResolvedValue(unlinked)
    renderPanel()
    await waitFor(() => expect(getDirectoryOffice).toHaveBeenCalled())
    await waitFor(() => expect(screen.getAllByText('Sample Harbor Practice').length).toBeGreaterThan(0))
    expect(screen.queryByRole('heading', { name: /^People\b/ })).toBeNull()
  })

  it('lists the doctors of an office with no group, as a spreadsheet load adds them', async () => {
    getDirectoryOffice.mockResolvedValue({ ...unlinked, people_count: 1,
      people: [{ id: 3, display: 'Rita Ames, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false }] })
    renderPanel()
    expect(await screen.findByRole('heading', { name: /^People\b/ })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'People at this office' }).textContent).toContain('Rita Ames')
  })

  it('renders nothing on a refused call, and the record still loads', async () => {
    getDirectoryOffice.mockRejectedValue(new Error('refused'))
    renderPanel()
    await waitFor(() => expect(getDirectoryOffice).toHaveBeenCalled())
    await waitFor(() => expect(screen.getAllByText('Sample Harbor Practice').length).toBeGreaterThan(0))
    expect(screen.queryByRole('heading', { name: /^People\b/ })).toBeNull()
  })

  it('the notes block renders beside the section', async () => {
    getDirectoryOffice.mockResolvedValue(linked)
    renderPanel()
    expect(await screen.findByRole('heading', { name: /^People\b/ })).toBeInTheDocument()
    await drawn()
    expect(screen.getByText('My notes')).toBeInTheDocument()
    expect(getNotes).toHaveBeenCalledWith(1)
  })
})
