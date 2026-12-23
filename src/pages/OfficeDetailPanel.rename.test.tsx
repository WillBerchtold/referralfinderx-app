import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'

// Suggest a change offers an Office
// name box only when the record says `name_editable` (the clinic's own office, not copied from a shared directory;
// GET /offices/:id). The name travels trimmed as `provider_name` on the update request, first in the review;
// an unchanged or blank box sends nothing. The server refuses it on any other office.
// Every name here is fictional.

const OFFICE_ID = 7
const SELF = { id: OFFICE_ID, provider_name: 'Hartlemere Lane Cardiology', location: 'Trevor (Salem Lakes)' }
const SIBLING = { id: 9, provider_name: 'Hartlemere Lane Cardiology', location: 'Muskego' }

const office = {
  id: OFFICE_ID,
  provider_name: 'HLC-02',
  specialty: 'Cardiology',
  subspecialty: '',
  location: SELF.location,
  region: 'Kenosha',
  phone: '(262) 555-0100',
  fax: '(262) 555-0199',
  website: 'https://hlcardio.example',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted', 'Sample Plan B': 'unknown' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: '2026-10-01T15:00:00Z',
  verified_by: 'Sample Checker',
  insurance_verified: null,
  created_at: '2025-01-10T09:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
} as unknown as Office

const who = vi.hoisted(() => ({ leadsOn: true as boolean | undefined }))
const { api, toast } = vi.hoisted(() => ({
  api: {
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
    verifyOffice: vi.fn(),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
  toast: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api,
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff', display_name: 'Sample Person', ...(who.leadsOn === undefined ? {} : { leads_on: who.leadsOn }) } }),
  hasRole: (_p: unknown, min: string) => min !== 'steward',
}))


beforeEach(() => {
  who.leadsOn = true
  api.getOffice.mockResolvedValue({ ...office })
  api.listOffices.mockResolvedValue({ rows: [SELF, SIBLING], total: 2 })
  api.submitChangeRequest.mockReset()
  api.submitChangeRequest.mockResolvedValue({ id: 1 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})


async function openForm() {
  render(<OfficeDetailPanel officeId={OFFICE_ID} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
}
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const review = () => fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
async function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { payload: Record<string, unknown> }
}
const nameBox = () => screen.queryByLabelText('Office name') as HTMLInputElement | null

describe('the Office name box in Suggest a change', () => {
  it('is offered for the clinic\'s own office that is not matched, holding the name on file', async () => {
    api.getOffice.mockResolvedValue({ ...office, name_editable: true })
    await openForm()
    expect(nameBox()).not.toBeNull()
    expect(nameBox()!.value).toBe('HLC-02')
    expect(screen.getByText('Shown in your directory only.')).toBeInTheDocument()
  })

  for (const flag of [false, undefined]) {
    it(`is not offered when the record says name_editable ${String(flag)} (matched, or not this clinic's to rename)`, async () => {
      api.getOffice.mockResolvedValue({ ...office, ...(flag === undefined ? {} : { name_editable: flag }) })
      await openForm()
      expect(nameBox()).toBeNull()
    })
  }

  it('sends the new name, trimmed, as provider_name on the update request', async () => {
    api.getOffice.mockResolvedValue({ ...office, name_editable: true })
    await openForm()
    type(nameBox()!, '  Hartlemere Lane Cardiology  ')
    review()
    const { payload } = await submit()
    expect(payload.provider_name).toBe('Hartlemere Lane Cardiology')
    expect((api.submitChangeRequest.mock.calls[0] as unknown[])[0]).toMatchObject({ change_type: 'update', office_id: OFFICE_ID })
  })

  for (const typed of ['', '   ', 'HLC-02', ' HLC-02 ']) {
    it(`"${typed}" is no change: nothing about the name is sent`, async () => {
      api.getOffice.mockResolvedValue({ ...office, name_editable: true })
      await openForm()
      type(nameBox()!, typed)
      type(screen.getByLabelText('Wait time') as HTMLInputElement, '2 weeks')
      review()
      const { payload } = await submit()
      expect(payload).not.toHaveProperty('provider_name')
      expect(payload.booking_delay).toBe('2 weeks')
    })
  }
})
