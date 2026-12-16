import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { pickTown } from '../test/townPicks'
import { AskOrReportContext } from '../lib/tickets'

// Suggest a change files the office's town from the
// list. The picked town travels by id beside its text, its county shows read
// only, nothing else is asked about the area, and a town the API refuses is
// said as written at the Town field.

afterEach(cleanup)

const office: Record<string, unknown> = {
  id: 3,
  provider_name: 'Sample Hartlemere Clinic',
  specialty: 'Sample Specialty',
  subspecialty: '',
  location: 'Sample Town',
  region: '',
  phone: '(262) 555-0100',
  fax: '',
  website: '',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted', 'Sample Plan B': 'declined', 'Sample Plan C': 'unknown' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: null,
  verified_by: null,
  created_at: '2024-03-05T00:00:00Z',
  updated_at: null,
}

const submitChangeRequest = vi.fn((_body: unknown): Promise<unknown> => Promise.resolve({}))
const officeHistory = vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null }))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ name: 'Sample Plan A' }, { name: 'Sample Plan D' }])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    submitChangeRequest: (body: unknown) => submitChangeRequest(body),
    officeHistory: () => officeHistory(),
  },
  ApiError: class ApiError extends Error {},
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: unknown }) => children,
}))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))

vi.mock('../ui/Toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff' } }),
  hasRole: () => true,
}))

beforeEach(() => submitChangeRequest.mockClear())
afterEach(cleanup)

/** The record draws in stages (the foot last, a couple of frames after the
 *  office lands); wait for the whole of it before asserting on any part. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

describe('the office record reads its answers as words', () => {
  it('prints Taking, No and each plan as Accepts / Doesn’t accept / Not sure, never the stored codes', async () => {
    render(<OfficeDetailPanel officeId={3} />)
    expect(await screen.findByText('Taking')).toBeInTheDocument()
    await drawn()
    expect(screen.getByText('No')).toBeInTheDocument()
    expect(screen.getByText('Accepts')).toBeInTheDocument()
    expect(screen.getByText('Doesn’t accept')).toBeInTheDocument()
    expect(screen.getByText('Not sure')).toBeInTheDocument()
    expect(screen.queryByText(/^(accepted|declined|unknown)$/)).toBeNull()
    // The insurance line counts in words too.
    expect(screen.getByText('accepts 1 of 3 plans')).toBeInTheDocument()
    // One name for the Spanish answer everywhere.
    expect(screen.getByText('Spanish spoken', { selector: 'dt' })).toBeInTheDocument()
    expect(screen.queryByText('Spanish', { selector: 'dt' })).toBeNull()
  })

  it('says which ways to reach them are missing instead of printing dashes', async () => {
    render(<OfficeDetailPanel officeId={3} />)
    expect(await screen.findByText('No fax or website on file.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy phone 262-555-0100' })).toBeInTheDocument()
  })
})

beforeEach(() => {
  office.town = null
  office.place = null
  submitChangeRequest.mockReset()
  submitChangeRequest.mockImplementation(() => Promise.resolve({}))
})

async function openForm(askOpen?: (seed?: unknown) => void) {
  render(askOpen
    ? <AskOrReportContext.Provider value={{ open: askOpen }}><OfficeDetailPanel officeId={3} /></AskOrReportContext.Provider>
    : <OfficeDetailPanel officeId={3} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  const { api } = await import('../lib/api') as unknown as { api: { listPlaces: ReturnType<typeof vi.fn> } }
  await waitFor(() => expect(api.listPlaces).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 0))
}

async function send() {
  fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
}

describe('Suggest a change files the town by id', () => {
  it('the town list is read only once the form opens', async () => {
    const { api } = await import('../lib/api') as unknown as { api: { listPlaces: ReturnType<typeof vi.fn> } }
    api.listPlaces.mockClear()
    render(<OfficeDetailPanel officeId={3} />)
    await screen.findByRole('button', { name: 'Suggest a change' })
    expect(api.listPlaces).not.toHaveBeenCalled()
  })

  it('picking Whiteaker sends its town and place by id, says Changed, and shows the county', async () => {
    await openForm()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    expect(screen.getByText('Lane County')).toBeInTheDocument()
    expect(screen.getByText('Was Sample Town')).toBeInTheDocument()
    await send()
    const body = submitChangeRequest.mock.calls[0][0] as { payload: Record<string, unknown>; changes_summary: string }
    expect(body.payload).toEqual({
      location: 'Whiteaker (Eugene)', town: 'town:4103907000', place: 'place:4103907000:whiteaker',
    })
    expect(body.changes_summary).toBe('Town')
  })

  // This form is Basic's too, and the request route is Advanced and up, so a Basic account is
  // pointed to Ask or report.
  it('says how to get a missing town added: Basic is pointed to Ask or report', async () => {
    const askOpen = vi.fn()
    await openForm(askOpen)
    expect(screen.getByText(/Not on the list\?/)).toHaveTextContent('Not on the list? Tell us in Ask or report.')
    expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(askOpen).toHaveBeenCalledWith({ category: 'data_problem' })
  })

  it('a refused town is said as written at the Town field, back on the form', async () => {
    submitChangeRequest.mockRejectedValueOnce(Object.assign(new Error('Choose the town from the list.'), { status: 400 }))
    await openForm()
    pickTown(0, 'Eugene')
    await send()
    const line = await screen.findByText('Choose the town from the list.')
    expect(line.closest('[role=alert]')).not.toBeNull()
    expect(screen.getByRole('combobox', { name: 'Town' })).toHaveAttribute('aria-invalid', 'true')
    // A new pick takes the line away.
    pickTown(0, 'Fort Atkinson')
    expect(screen.queryByText('Choose the town from the list.')).toBeNull()

  })
})

describe('Suggest a change compares against the office\u2019s own town', () => {
  it('reads the official town list for the form', async () => {
    await openForm()
    const { api } = await import('../lib/api') as unknown as { api: { listPlaces: ReturnType<typeof vi.fn> } }
    expect(api.listPlaces).toHaveBeenCalledWith({ scope: 'reference' })
  })

  it('an office with no town yet: picking the town its words already name files it (a change)', async () => {
    await openForm()
    pickTown(0, 'Sample Town')
    expect(screen.getByText('Was Sample Town, not yet from the town list')).toBeInTheDocument()
    await send()
    const body = submitChangeRequest.mock.calls[0][0] as { payload: Record<string, unknown> }
    expect(body.payload).toEqual({ location: 'Sample Town', town: 'town:5505900002' })
  })

  it('an office already filed under that town: picking it again is no change', async () => {
    office.town = 'town:5505900002'
    await openForm()
    pickTown(0, 'Sample Town')
    expect(document.querySelector('[data-change-count]')?.textContent ?? '').not.toMatch(/[1-9] change/)
    expect(screen.queryByText(/Was Sample Town/)).toBeNull()
  })

  it('an office filed under Eugene moving to Whiteaker is a change (the other name differs)', async () => {
    office.town = 'town:4103907000'
    office.location = 'Eugene'
    try {
      await openForm()
      pickTown(0, 'Whit', 'Whiteaker (Eugene)')
      await send()
      const body = submitChangeRequest.mock.calls[0][0] as { payload: Record<string, unknown> }
      expect(body.payload).toEqual({ location: 'Whiteaker (Eugene)', town: 'town:4103907000', place: 'place:4103907000:whiteaker' })
    } finally {
      office.location = 'Sample Town'
    }
  })
})
