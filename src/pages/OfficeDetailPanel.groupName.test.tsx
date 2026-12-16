import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'

// A group name of one character, or over 120, never
// drops out silently: the box says "Type the group's full name, or leave it blank." (the form's own FormField
// error line), and the value stays out of the request as before. Every name here is fictional.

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

const LINE = 'Type the group’s full name, or leave it blank.'

async function openForm() {
  render(<OfficeDetailPanel officeId={OFFICE_ID} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
}
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const name = () => screen.getByLabelText('Group name') as HTMLInputElement
const review = () => fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
async function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { payload: Record<string, unknown> }
}

describe('the group name line', () => {
  for (const [label, text] of [['one character', 'B'], ['121 characters', 'B'.repeat(121)]] as const) {
    it(`${label} shows the line under the box once the box is left, as the form's own error (is-error, aria-invalid, described by it)`, async () => {
      await openForm()
      expect(screen.queryByText(LINE)).toBeNull()
      type(name(), text)
      fireEvent.blur(name())
      const line = screen.getByText(LINE)
      expect(line).toBeInTheDocument()
      expect(name().getAttribute('aria-invalid')).toBe('true')
      const errorLine = document.getElementById('ed-group_name-error')
      expect(errorLine?.textContent).toContain(LINE)
      expect(errorLine?.contains(line)).toBe(true)
      expect((name().getAttribute('aria-describedby') ?? '').split(' ')).toContain('ed-group_name-error')
      expect(document.getElementById('ed-group_name')?.classList.contains('cl-err')).toBe(true)
    })

    it(`${label} stays out of the request (Review stops on the form; once cleared, nothing of it is sent)`, async () => {
      await openForm()
      type(name(), text)
      type(screen.getByLabelText('Phone'), '(262) 555-0199')
      review()
      expect(screen.queryByRole('button', { name: 'Submit for review' })).toBeNull()
      expect(api.submitChangeRequest).not.toHaveBeenCalled()
      type(name(), '')
      review()
      const { payload } = await submit()
      expect('group_name' in payload).toBe(false)
      expect(payload.phone).toBe('(262) 555-0199')
    })

    it(`${label} and Review changes stays on the form with the line shown and focus on the box (never a silent drop)`, async () => {
      await openForm()
      type(name(), text)
      type(screen.getByLabelText('Phone'), '(262) 555-0199')
      review()
      expect(screen.getByText(LINE)).toBeInTheDocument()
      expect(name().getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(name())
      expect(screen.queryByText('Check your changes')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Submit for review' })).toBeNull()
      expect(api.submitChangeRequest).not.toHaveBeenCalled()
    })
  }

  it('Review changes with a refused name shows the line without Back (the box was never left), and a fixed name then goes through', async () => {
    await openForm()
    type(name(), 'B')
    type(screen.getByLabelText('Phone'), '(262) 555-0199')
    review()
    expect(screen.getByText(LINE)).toBeInTheDocument()
    expect(document.activeElement).toBe(name())
    type(name(), 'Brindlecove Pulmonary Network')
    expect(screen.queryByText(LINE)).toBeNull()
    review()
    const { payload } = await submit()
    expect(payload.group_name).toBe('Brindlecove Pulmonary Network')
  })

  it('the office website comes first: a bad website and a refused name land focus on the website box, both lines shown', async () => {
    await openForm()
    type(screen.getByLabelText('Website'), 'not a web address')
    type(name(), 'B')
    review()
    expect(screen.getByText(LINE)).toBeInTheDocument()
    expect(document.activeElement?.id).toBe('office-website')
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
  })

  it('the line goes as soon as the name is fine, and a blank box or a good name never shows it', async () => {
    await openForm()
    type(name(), 'B')
    fireEvent.blur(name())
    expect(screen.getByText(LINE)).toBeInTheDocument()
    type(name(), 'Brindlecove Pulmonary Network')
    expect(screen.queryByText(LINE)).toBeNull()
    expect(name().getAttribute('aria-invalid')).not.toBe('true')
    type(name(), '')
    fireEvent.blur(name())
    expect(screen.queryByText(LINE)).toBeNull()
    type(name(), 'AB')
    fireEvent.blur(name())
    expect(screen.queryByText(LINE)).toBeNull()
  })

  it('spaces alone are a blank box, not a refused name', async () => {
    await openForm()
    type(name(), '   ')
    fireEvent.blur(name())
    expect(screen.queryByText(LINE)).toBeNull()
  })

  it('the line is not drawn when the block is hidden (leads_on false)', async () => {
    who.leadsOn = false
    await openForm()
    expect(screen.queryByText(LINE)).toBeNull()
  })
})
