import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'
import { flat } from '../test/autoverifyKit'

// The group boxes send what the server takes
// (https:// added, 2 to 120 characters for the name, the server's refused
// characters kept out), a 422 on the group website reads the box's own error
// line, and the whole block shows only when the profile says `leads_on`.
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
const RAW = 'group_website must be a web address starting with http:// or https://'

async function openForm() {
  render(<OfficeDetailPanel officeId={OFFICE_ID} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
}
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const site = () => screen.getByLabelText('Group website') as HTMLInputElement
const name = () => screen.getByLabelText('Group name') as HTMLInputElement
const review = () => fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
async function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { payload: Record<string, unknown> }
}

describe('what the group website sends', () => {
  it('a host typed with no scheme gets https:// added', async () => {
    await openForm()
    type(site(), 'bracklewoodvalleytherapy.example')
    review()
    const { payload } = await submit()
    expect(payload.group_website).toBe('https://bracklewoodvalleytherapy.example')
  })

  it('a scheme already typed is kept as typed (http stays http)', async () => {
    await openForm()
    type(site(), 'http://bracklewoodvalleytherapy.example/offices')
    review()
    const { payload } = await submit()
    expect(payload.group_website).toBe('http://bracklewoodvalleytherapy.example/offices')
  })

  it('the server\'s refused characters are refused here too: the error line shows and nothing is sent', async () => {
    for (const bad of ["bracklewood.example/it's", 'bracklewood.example/a"b', 'bracklewood.example/<x>', 'bracklewood.example/a\\b', 'ftp://bracklewood.example', 'user@example.org']) {
      await openForm()
      type(site(), bad)
      review()
      expect(screen.getByText(BAD_URL), bad).toBeInTheDocument()
      expect(api.submitChangeRequest, bad).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('a one-letter group name is not sent (the server takes 2 to 120 characters)', async () => {
    await openForm()
    type(name(), 'B')
    type(screen.getByLabelText('Phone'), '(262) 555-0199')
    review()
    // Review stays on the form with the group-name line, like the website
    // boxes; the clinic clears the box, and the one letter is still never sent.
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
    type(name(), '')
    review()
    const { payload } = await submit()
    expect('group_name' in payload).toBe(false)
  })

  it('a two-letter group name is sent', async () => {
    await openForm()
    type(name(), ' AB ')
    review()
    const { payload } = await submit()
    expect(payload.group_name).toBe('AB')
  })
})

describe('a 422 on the group website', () => {
  it('shows the app\'s own bad-website line under the box, never the server sentence, and sends nothing more', async () => {
    api.submitChangeRequest.mockRejectedValue(Object.assign(new Error(RAW), { status: 422 }))
    await openForm()
    type(site(), 'bracklewoodvalleytherapy.example')
    review()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getByText(BAD_URL)).toBeInTheDocument())
    expect(document.body.textContent).not.toContain('group_website')
    expect(document.body.textContent).not.toContain('http:// or https://')
    expect(site().getAttribute('aria-invalid')).toBe('true')
    // Review changes again with the same text lands on the box and does not go back to the review.
    review()
    expect(screen.queryByRole('region', { name: 'Check your changes' })).toBeNull()
    // Editing the box clears the line.
    type(site(), 'bracklewoodvalleytherapy.example/offices')
    expect(screen.queryByText(BAD_URL)).toBeNull()
  })

  it('a 422 on the group name never prints the server sentence either', async () => {
    api.submitChangeRequest.mockRejectedValue(Object.assign(new Error('group_name must be plain text'), { status: 422 }))
    await openForm()
    type(name(), 'Bracklewood Valley Therapy')
    review()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getByText(/Could not submit that request/)).toBeInTheDocument())
    expect(document.body.textContent).not.toContain('group_name')
  })
})

describe('the group block follows the profile', () => {
  it('leads_on true shows the block', async () => {
    await openForm()
    expect(screen.getByRole('heading', { name: 'Part of a group' })).toBeInTheDocument()
  })

  for (const on of [false, undefined]) {
    it(`leads_on ${String(on)} hides the whole block and the form is unchanged`, async () => {
      who.leadsOn = on
      await openForm()
      expect(screen.queryByRole('heading', { name: 'Part of a group' })).toBeNull()
      expect(screen.queryByLabelText('Group name')).toBeNull()
      expect(screen.queryByLabelText('Group website')).toBeNull()
      expect(screen.queryByRole('combobox', { name: 'Another site of…' })).toBeNull()
      type(screen.getByLabelText('Phone'), '(262) 555-0199')
      review()
      const { payload } = await submit()
      expect(payload).toEqual({ phone: '(262) 555-0199' })
      expect(flat(document.body)).not.toMatch(/Part of a group/)
      expect(within(document.body).queryByText('If this office belongs to a practice or health system, tell us which.')).toBeNull()
    })
  }
})
