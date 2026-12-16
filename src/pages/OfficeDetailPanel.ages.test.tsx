import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'

// `OfficeDetailPanel` has the ages editor in the update form and the Ages
// read line. One range per line in the detail panel, a program row with
// " ({program})"; only clinicians' ranges read "Clinicians: ..." with a person
// glyph whose tooltip names them. The editor replaces the Pediatric select in
// the update-request form; "Clear all ages" sends `[]` with
// `age_ranges_cleared: true` and adds the Pedi-hint line only when the office
// is read through its mark; removing chips down to none sends `[]` without
// the flag. `age_ranges` is sent only when changed; no form
// offers or sends `pedi`. Every name here is synthetic.

afterEach(() => cleanup())

const { getOffice, getDirectoryOffice, submitChangeRequest } = vi.hoisted(() => ({
  getOffice: vi.fn(),
  getDirectoryOffice: vi.fn(),
  submitChangeRequest: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
  directoryApiLoaders: {},
  api: {
    getOffice,
    getDirectoryOffice,
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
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
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff' } }),
  hasRole: () => true,
}))

const range = (
  m: number, u: number | null, text: string, program: string | null = null, tagId: number | null = null,
) =>
  ({
    min_age_months: m, under_age_months: u, program,
    tag_id: tagId, tag_type: program ? 'service' : null, origin: '', text,
  })

const base: Office = {
  id: 7, provider_name: 'Sample Hartlemere Clinic', specialty: 'Sample Specialty', subspecialty: '',
  location: 'Sample Town', region: '', phone: '', fax: '', new_patients: 'unknown', pedi: 'unknown',
  spanish: 'unknown', booking_delay: '', notes: '', website: '', is_closed: false, closure: null,
  updated_at: null, verified_at: null, verified_by: null, insurance: {}, insurance_verified: null, custom: {}, created_at: '',
  age_ranges: [], clinician_age_ranges: [], ages_text: 'Ages not recorded',
}

beforeEach(() => {
  getOffice.mockReset()
  getDirectoryOffice.mockReset()
  getDirectoryOffice.mockRejectedValue(new Error('not linked'))
  submitChangeRequest.mockReset()
  submitChangeRequest.mockResolvedValue({})
})

async function openRecord(office: Office) {
  getOffice.mockResolvedValue(office)
  render(<OfficeDetailPanel officeId={office.id} />)
  await screen.findByText('Ages seen')
}

async function openEditor(office: Office) {
  await openRecord(office)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  await screen.findByRole('button', { name: 'Add ages' })
}

function addWholeOfficePreset(label: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Add ages' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Whole office' }))
  fireEvent.click(screen.getByText(label))
  // The confirm step's own Add, not the personal-notes Add below it.
  const confirm = screen.getByText(/^Reads as:/).parentElement!
  fireEvent.click(within(confirm).getByRole('button', { name: 'Add' }))
}

async function reviewAndSubmit() {
  fireEvent.click(screen.getByRole('button', { name: /^Review/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
  return submitChangeRequest.mock.calls[0][0]
}

describe('OfficeDetailPanel: the Ages read line', () => {
  it('lists one range per line, a program row with its program, and no Pediatric pill', async () => {
    await openRecord({
      ...base,
      age_ranges: [range(0, 216, 'Children under 18'), range(216, null, 'Adults 18 and over', 'Sample Program')],
      ages_text: 'Children under 18',
    })
    const line = screen.getByText('Ages seen').nextElementSibling as HTMLElement
    expect(within(line).getByText('Children under 18')).toBeInTheDocument()
    expect(within(line).getByText('Adults 18 and over (Sample Program)')).toBeInTheDocument()
    expect(screen.queryByText('Pediatric')).toBeNull()
  })

  it('reads the server sentence when the office has no rows, muted when nothing is recorded', async () => {
    await openRecord(base)
    expect(screen.getByText('Ages not recorded')).toHaveClass('text-[var(--muted)]')
  })

  it("keeps the legacy hint, and closes a program-only list with the server's tail", async () => {
    await openRecord({
      ...base,
      age_ranges: [range(36, 216, 'Ages 3 through 17', 'Sample Program')],
      ages_text: 'Ages 3 through 17 (Sample Program); other programs not recorded',
    })
    expect(screen.getByText('Ages 3 through 17 (Sample Program)')).toBeInTheDocument()
    expect(screen.getByText('Other programs not recorded')).toBeInTheDocument()
  })

  it("marks clinicians' ranges with a person glyph and names them in its tooltip", async () => {
    await openRecord({
      ...base,
      ages_text: 'Clinicians: Ages 16 and up',
      clinician_age_ranges: [{ provider_id: 3, full_name: 'Dr. Sample Person', ranges: [range(192, null, 'Ages 16 and up')] }],
    })
    expect(screen.getByText('Clinicians: Ages 16 and up')).toBeInTheDocument()
    expect(screen.getByLabelText("From clinicians' pages: Dr. Sample Person, Ages 16 and up")).toBeInTheDocument()
  })
})

describe('OfficeDetailPanel: the ages editor in the update form', () => {
  it('replaces the Pediatric select, and an untouched editor sends nothing', async () => {
    await openEditor({ ...base, pedi: 'accepted' })
    expect(screen.queryByText('Pediatric')).toBeNull()
    expect(screen.getByText('Nothing changed yet.')).toBeInTheDocument()
  })

  it('sends age_ranges when a range is added, and never pedi', async () => {
    await openEditor(base)
    addWholeOfficePreset('Adults 18 and over')
    const body = await reviewAndSubmit()
    expect(body.change_type).toBe('update')
    expect(body.payload).toEqual({
      age_ranges: [{ min_age_months: 216, under_age_months: null, tag_id: null }],
    })
    expect(body.changes_summary).toBe('Ages seen')
  })

  it('shows the change as words before it is proposed', async () => {
    await openEditor({ ...base, age_ranges: [range(0, 36, 'Children under 3')], ages_text: 'Children under 3' })
    addWholeOfficePreset('Adults 65 and over')
    fireEvent.click(screen.getByRole('button', { name: /^Review/ }))
    const row = (await screen.findByText('Check your changes')).closest('section')!
    expect(within(row).getByText('Ages seen')).toBeInTheDocument()
    expect(within(row).getByText('Children under 3')).toBeInTheDocument()
    expect(within(row).getByText('Children under 3 · Adults 65 and over')).toBeInTheDocument()
  })

  it('removing the last chip sends [] without the flag', async () => {
    await openEditor({ ...base, age_ranges: [range(0, 216, 'Children under 18')], ages_text: 'Children under 18' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Children under 18' }))
    const body = await reviewAndSubmit()
    expect(body.payload).toEqual({ age_ranges: [] })
  })

  it('"Clear all ages" sends [] with the flag, and never names the Pedi mark on screen', async () => {
    await openEditor({ ...base, pedi: 'accepted', ages_text: 'Sees children · ages not confirmed' })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    // The mark is no longer named on screen.
    expect(screen.queryByText(/Pedi/)).toBeNull()
    const question = screen.getByText(/Clear all ages\? The office will read/).closest('div')!
    fireEvent.click(within(question).getByRole('button', { name: 'Clear all ages' }))
    const body = await reviewAndSubmit()
    expect(body.payload).toEqual({ age_ranges: [], age_ranges_cleared: true })
  })

  it('leaves the Pedi-hint line out for an office not read through its mark', async () => {
    await openEditor({ ...base, age_ranges: [range(0, 216, 'Children under 18')], ages_text: 'Children under 18' })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    expect(screen.getByText(/Clear all ages\? The office will read/)).toBeInTheDocument()
    expect(screen.queryByText(/This also ends the hint/)).toBeNull()
  })

  it("keeps a program row's tag, matched through the office's own labels", async () => {
    getDirectoryOffice.mockResolvedValue({
      // No group, so the directory section itself stays silent; the office's
      // own labels are still what the editor matches its programs against.
      office_id: 7, group: null, practice: null, place: null,
      people: [], people_count: 0, contact_lines: [],
      tags: [{
        tag: { id: 42, type: 'program', name: 'Sample Program', abbreviation: '', display: 'Sample Program' },
        origins: [{ level: 'office', people: 0, names: [], source_url: '' }],
      }],
    })
    await openEditor({
      ...base,
      age_ranges: [range(36, 216, 'Ages 3 through 17', 'Sample Program', 42)],
      ages_text: 'Ages 3 through 17 (Sample Program); other programs not recorded',
    })
    await waitFor(() => expect(getDirectoryOffice).toHaveBeenCalled())
    await screen.findByRole('button', { name: 'Remove Ages 3 through 17 (Sample Program)' })
    addWholeOfficePreset('Adults 18 and over')
    const body = await reviewAndSubmit()
    expect(body.payload.age_ranges).toEqual([
      { min_age_months: 216, under_age_months: null, tag_id: null },
      { min_age_months: 36, under_age_months: 216, tag_id: 42 },
    ])
  })

  it('is read-only when a program cannot be matched to a label, so it is never sent as office-wide', async () => {
    await openRecord({
      ...base,
      age_ranges: [range(36, 216, 'Ages 3 through 17', 'Sample Program')],
      ages_text: 'Ages 3 through 17 (Sample Program); other programs not recorded',
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    expect(await screen.findByText(/can't be matched to its label/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add ages' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove Ages 3 through 17/ })).toBeNull()
  })

  it("matches a program row to its tag by id, never by name", async () => {
    // Two tags share the same name on this office's chain; only one has the
    // id the row itself carries. A name match would pick either -- the id
    // must pick 42, and 42 alone.
    getDirectoryOffice.mockResolvedValue({
      office_id: 7, group: null, practice: null, place: null,
      people: [], people_count: 0, contact_lines: [],
      tags: [
        {
          tag: { id: 99, type: 'service', name: 'Sample Program', abbreviation: '', display: 'Sample Program' },
          origins: [{ level: 'office', people: 0, names: [], source_url: '' }],
        },
        {
          tag: { id: 42, type: 'service', name: 'Sample Program', abbreviation: '', display: 'Sample Program' },
          origins: [{ level: 'office', people: 0, names: [], source_url: '' }],
        },
      ],
    })
    await openEditor({
      ...base,
      age_ranges: [range(36, 216, 'Ages 3 through 17', 'Sample Program', 42)],
      ages_text: 'Ages 3 through 17 (Sample Program); other programs not recorded',
    })
    await waitFor(() => expect(getDirectoryOffice).toHaveBeenCalled())
    addWholeOfficePreset('Adults 18 and over')
    const body = await reviewAndSubmit()
    expect(body.payload.age_ranges).toEqual([
      { min_age_months: 216, under_age_months: null, tag_id: null },
      { min_age_months: 36, under_age_months: 216, tag_id: 42 },
    ])
  })

  it('is read-only when a program row carries no tag_id, even when a same-named label exists on the chain', async () => {
    getDirectoryOffice.mockResolvedValue({
      office_id: 7, group: null, practice: null, place: null,
      people: [], people_count: 0, contact_lines: [],
      tags: [{
        tag: { id: 42, type: 'service', name: 'Sample Program', abbreviation: '', display: 'Sample Program' },
        origins: [{ level: 'office', people: 0, names: [], source_url: '' }],
      }],
    })
    await openRecord({
      ...base,
      age_ranges: [range(36, 216, 'Ages 3 through 17', 'Sample Program')],
      ages_text: 'Ages 3 through 17 (Sample Program); other programs not recorded',
    })
    await waitFor(() => expect(getDirectoryOffice).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    expect(await screen.findByText(/can't be matched to its label/)).toBeInTheDocument()
  })
})
