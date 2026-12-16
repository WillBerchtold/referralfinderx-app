import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'

// The server's one website rule runs on every update `website`, so the
// office's own website box ("How to reach them") follows it like the group
// website: https:// added when no scheme was typed, a box that is no web
// address says so under the box on Review (nothing sent), and a 422 that names
// `website` reads that same line, never the server's sentence.
// Every name here is fictional.

const OFFICE_ID = 7
const SELF = { id: OFFICE_ID, provider_name: 'Hartlemere Lane Cardiology', location: 'Trevor (Salem Lakes)' }
const SIBLING = { id: 9, provider_name: 'Hartlemere Lane Cardiology', location: 'Muskego' }

const office = {
  id: OFFICE_ID,
  provider_name: SELF.provider_name,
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

const BAD_URL = 'This is not a web address. Type it like bracklewoodvalleytherapy.example, or leave it blank.'
const RAW = 'website must be a web address starting with http:// or https://'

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

const website = () => screen.getByLabelText('Website') as HTMLInputElement

describe('the office\'s own website box', () => {
  for (const leadsOn of [true, false]) {
    it(`a host typed with no scheme gets https:// added (leads_on ${leadsOn})`, async () => {
      who.leadsOn = leadsOn
      await openForm()
      type(website(), 'harbor-lane-new.example')
      review()
      const { payload } = await submit()
      expect(payload.website).toBe('https://harbor-lane-new.example')
    })
  }

  for (const bad of ['none', 'N/A', 'harbor lane', "harbor.example/it's", 'x'.repeat(301)]) {
    it(`"${bad.slice(0, 12)}" is flagged on Review under the box, and nothing is sent`, async () => {
      await openForm()
      type(website(), bad)
      review()
      expect(screen.getByText(BAD_URL)).toBeInTheDocument()
      expect(website().getAttribute('aria-invalid')).toBe('true')
      expect(screen.queryByRole('region', { name: 'Check your changes' })).toBeNull()
      expect(api.submitChangeRequest).not.toHaveBeenCalled()
      type(website(), 'harbor-lane-new.example')
      expect(screen.queryByText(BAD_URL)).toBeNull()
    })
  }

  it('a cleared website box still goes as blank (clears the website)', async () => {
    await openForm()
    type(website(), '')
    review()
    const { payload } = await submit()
    expect(payload.website).toBe('')
  })

  it('an untouched website box is never sent, even when what is on file is no web address', async () => {
    api.getOffice.mockResolvedValue({ ...office, website: 'none' })
    await openForm()
    type(screen.getByLabelText('Phone'), '(262) 555-0123')
    review()
    const { payload } = await submit()
    expect('website' in payload).toBe(false)
  })

  it('a 422 naming website shows the app\'s own line under the box, never the server sentence', async () => {
    api.submitChangeRequest.mockRejectedValue(Object.assign(new Error(RAW), { status: 422 }))
    await openForm()
    type(website(), 'harbor-lane-new.example')
    review()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getByText(BAD_URL)).toBeInTheDocument())
    expect(document.body.textContent).not.toContain('http:// or https://')
    expect(document.body.textContent).not.toContain('must be a web address')
    expect(website().getAttribute('aria-invalid')).toBe('true')
    review()
    expect(screen.queryByRole('region', { name: 'Check your changes' })).toBeNull()
    type(website(), 'harbor-lane-new.example/offices')
    expect(screen.queryByText(BAD_URL)).toBeNull()
  })

  it('a 422 naming the group website still lands on the group box, not the office website', async () => {
    api.submitChangeRequest.mockRejectedValue(Object.assign(new Error('group_website must be a web address starting with http:// or https://'), { status: 422 }))
    await openForm()
    type(website(), 'harbor-lane-new.example')
    type(screen.getByLabelText('Group website'), 'bracklewoodvalleytherapy.example')
    review()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getByText(BAD_URL)).toBeInTheDocument())
    expect(website().getAttribute('aria-invalid')).not.toBe('true')
    expect((screen.getByLabelText('Group website') as HTMLInputElement).getAttribute('aria-invalid')).toBe('true')
  })
})
