import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import OfficeHistorySection from '../components/OfficeHistorySection'
import { pickTown } from '../test/townPicks'

/*
 * The office record in plain words.
 *
 * - Answers read as words beside their dot: new patients Taking / Not taking /
 *   Not sure; Spanish Yes / No / Not sure; each plan Accepts / Doesn't
 *   accept / Not sure. The stored codes never reach the screen.
 * - "Suggest a change" (was "Request update") reaches every detail the
 *   server's `update` request carries except what the office read cannot
 *   show: town, region and the street address are on the form, and the
 *   answers are chosen as words.
 * - The set copy: "A reviewer will check it before it goes live.",
 *   "Choose from the list.", "Add a plan", "Visible to
 *   reviewers".
 */

const office = {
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

const submitChangeRequest = vi.fn((_body: unknown) => Promise.resolve({}))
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

describe('Suggest a change', () => {
  const open = async () => {
    render(<OfficeDetailPanel officeId={3} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  }

  // The town is a picker showing the office's town; there is no Region box.
  it('offers the answers as words, the town, region and street address, and the field hints', async () => {
    await open()
    const np = screen.getByRole('radiogroup', { name: 'New patients' })
    expect(within(np).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Taking', 'Not taking', 'Not sure'])
    const sp = screen.getByRole('radiogroup', { name: 'Spanish spoken' })
    expect(within(sp).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Yes', 'No', 'Not sure'])
    const plan = screen.getByRole('radiogroup', { name: 'Sample Plan A answer' })
    expect(within(plan).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Accepts', 'Doesn’t accept', 'Not sure'])
    expect(screen.getByRole('combobox', { name: 'Town' })).toHaveTextContent('Sample Town')
    expect(screen.queryByLabelText('Region')).toBeNull()
    expect(screen.getByLabelText('Street address')).toBeInTheDocument()
    expect(screen.getByText('Choose from the list.')).toBeInTheDocument()
    expect(await screen.findByLabelText('Add a plan')).toBeInTheDocument()
    expect(screen.getAllByText(/A reviewer will check it before it goes live\./).length).toBeGreaterThan(0)
  })

  it('edits every detail except the name', async () => {
    await open()
    expect(screen.queryByLabelText('Office name')).toBeNull()
    expect(screen.queryByText(/share this name/)).toBeNull()
    expect(screen.getByLabelText('Phone')).toBeInTheDocument()
    expect(screen.getByLabelText('Fax')).toBeInTheDocument()
  })

  // The town is picked from the list (sent by id beside its text); no Region is typed.
  it('sends the new fields and the answers as the stored codes, and shows them as words first', async () => {
    await open()
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'New patients' })).getByRole('radio', { name: 'Not taking' }))
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Sample Plan C answer' })).getByRole('radio', { name: 'Accepts' }))
    await waitFor(async () => expect((await import('../lib/api')).api.listPlaces).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    pickTown(0, 'Fort Atkinson')
    fireEvent.change(screen.getByLabelText('Street address'), { target: { value: '1 Sample Street' } })

    expect(document.querySelector('[data-change-count]')?.textContent).toBe('4 changes')
    fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
    const check = screen.getByText('Check your changes').closest('section')!
    expect(within(check).getByText('Not taking')).toBeInTheDocument()
    expect(within(check).getByText('Taking')).toBeInTheDocument()
    expect(within(check).getByText('Street address')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalled())
    const body = submitChangeRequest.mock.calls[0][0] as { change_type: string; payload: Record<string, unknown>; changes_summary: string }
    expect(body.change_type).toBe('update')
    expect(body.payload).toEqual({
      new_patients: 'declined',
      location: 'Fort Atkinson',
      town: 'town:5505573760',
      address_line: '1 Sample Street',
      'Sample Plan C': 'accepted',
    })
    expect(body.changes_summary).toBe('Street address, Town, New patients, Sample Plan C')
    expect(await screen.findByText('Change sent for review')).toBeInTheDocument()
  })
})

describe('History on the record', () => {
  it('says who can see it in plain words', async () => {
    render(<OfficeHistorySection officeId={3} />)
    const toggle = screen.getByRole('button', { name: /History/ })
    expect(toggle).toHaveTextContent('Visible to reviewers')
    expect(toggle).not.toHaveTextContent('Advanced+')
  })
})

// The drawer links a website
// only when it is an http(s) address, as the grid and the compact view do.
// Anything else is shown as text, never as an href.
describe('the practice website links only an http(s) address', () => {
  afterEach(() => { office.website = '' })

  it('links an https address', async () => {
    office.website = 'https://www.sample-harbor.example/'
    render(<OfficeDetailPanel officeId={3} />)
    const link = await screen.findByRole('link', { name: /Practice website/ })
    expect(link).toHaveAttribute('href', 'https://www.sample-harbor.example/')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('shows an address saved without https:// as text, not a link', async () => {
    office.website = 'www.sample-harbor.example'
    render(<OfficeDetailPanel officeId={3} />)
    expect(await screen.findByText('www.sample-harbor.example')).toBeInTheDocument()
    expect(screen.getByText('Practice website')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Practice website/ })).toBeNull()
    expect(document.querySelector('a[href="www.sample-harbor.example"]')).toBeNull()
  })
})
