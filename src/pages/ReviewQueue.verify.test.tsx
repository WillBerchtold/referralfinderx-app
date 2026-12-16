import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// The queue mounts VerifiedPanel beside NewValueReview
// only when the request carries `verification` (i.e. a verify job exists).
// Every name here is synthetic.

afterEach(cleanup)

const { api, FakeApiError } = vi.hoisted(() => ({
  FakeApiError: class extends Error {
    status: number
    constructor(status: number, message: string) { super(message); this.status = status }
  },
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))
vi.mock('../lib/api', () => ({ api, ApiError: FakeApiError }))
vi.mock('../lib/useMediaQuery', () => ({
  // Narrow: the review opens as a drawer, where a notice can hide.
  useMediaQuery: () => false,
  useElementRemWidth: () => 0,
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Reviewer', role: 'owner' } }),
  hasRole: () => true,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const request = (over: Partial<ChangeRequest> = {}): ChangeRequest => ({
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload: { phone: '(262) 555-0100' },
  changes_summary: 'Phone',
  status: 'Pending',
  submitted_by: 'Sample Author',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
  ...over,
})

const checked = (): ChangeRequest => request({
  verification: {
    state: 'returned',
    checked_at: '2026-10-07T14:30:00Z',
    fields: [
      { field: 'phone', status: 'verified', value: '(262) 555-0100' },
      { field: 'fax', status: 'differs', value: '(262) 555-0199' },
    ],
  },
})

describe('verify panel mount', () => {
  it('mounts the panel when the request carries verification', async () => {
    api.listChangeRequests.mockResolvedValue([checked()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    expect(document.querySelector('[data-callout="verify-panel"]')).not.toBeNull()
    expect(screen.getByText(
      (_c, el) => el?.textContent === 'Verified by the ReferralFinderX data hygiene engine\u00a0· 7 Oct 2026',
    )).toBeInTheDocument()
    expect(screen.getByText('Not confirmed yet')).toBeInTheDocument()
    expect(screen.getByText('(262) 555-0199')).toBeInTheDocument()
  })

  it('mounts no panel when the request has no job', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    expect(document.querySelector('[data-callout="verify-panel"]')).toBeNull()
    expect(screen.queryByText(/Verified by the/)).toBeNull()
    expect(screen.queryByText('Not confirmed yet')).toBeNull()
  })

  it('the checked card carries no standalone RFX and no source_url', async () => {
    api.listChangeRequests.mockResolvedValue([checked()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    expect(document.body.textContent).not.toMatch(/\bRFX\b/)
    expect(document.body.textContent).not.toMatch(/source_url/)
  })
})

// A phone typed 262-555-0171 while the office's own page
// prints 262-555-0172.
describe('the check in the drawer', () => {
  const typo = (over: Partial<ChangeRequest> = {}): ChangeRequest => request({
    payload: { phone: '262-555-0171' },
    verification: {
      state: 'returned',
      checked_at: '2026-10-08T14:30:00Z',
      fields: [{ field: 'phone', status: 'verified', value: '262-555-0172' }],
    },
    ...over,
  })
  const BLOCKED = 'This request is still being checked, so it cannot be approved yet.'

  const open = async () => {
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    return screen.findByRole('dialog')
  }
  const approve = async (dialog: HTMLElement) => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  }

  it('says the two values differ, on the phone row', async () => {
    api.listChangeRequests.mockResolvedValue([typo()])
    render(<ReviewQueue />)
    const dialog = await open()
    // One line; the
    // checked value stays on top of the row.
    const says = 'This change says 262-555-0171.'
    expect(within(dialog).getByText((_c, el) => el?.tagName === 'SPAN' && el.textContent === says))
      .toBeInTheDocument()
    const row = dialog.querySelector('[data-verify-field="phone"]') as HTMLElement
    expect(row.textContent).toContain('262-555-0172')
  })

  // The choice goes out as `take`, never as a value in `remap` (the API's
  // contract); the ledger still reads
  // what Approve will write.
  it('"Use the checked value" takes the checked phone and Approve sends it', async () => {
    api.listChangeRequests.mockResolvedValue([typo()])
    api.approveChangeRequest.mockReset().mockResolvedValue(typo({ status: 'Approved' }))
    render(<ReviewQueue />)
    const dialog = await open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use the checked value' }))
    // The payload row reads what Approve will write.
    const fieldsWell = dialog.querySelector('[data-callout="request-fields"]') as HTMLElement
    expect(within(fieldsWell).getByText('262-555-0171').classList.contains('struck')).toBe(true)
    expect(fieldsWell.textContent).toContain('262-555-0172')
    await approve(dialog)
    await vi.waitFor(() => expect(api.approveChangeRequest).toHaveBeenCalledWith('cr-1', {}, { phone: 'verified' }))
  })

  it('Undo puts the typed value back, so Approve sends no remap and no take', async () => {
    api.listChangeRequests.mockResolvedValue([typo()])
    api.approveChangeRequest.mockReset().mockResolvedValue(typo({ status: 'Approved' }))
    render(<ReviewQueue />)
    const dialog = await open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use the checked value' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo: keep 262-555-0171' }))
    await approve(dialog)
    await vi.waitFor(() => expect(api.approveChangeRequest).toHaveBeenCalledWith('cr-1', {}, {}))
  })

  // While the check is out Approve is
  // not drawn (never a dead button); Reject stays. The refusal beside the
  // buttons is proved on a checked request the server still refuses.
  it('while queued: Being checked, Approve not drawn, Reject stays', async () => {
    api.listChangeRequests.mockResolvedValue([
      typo({ verification: { state: 'queued', checked_at: null, fields: [] } }),
    ])
    render(<ReviewQueue />)
    const dialog = await open()
    expect(within(dialog).getByText('Being checked')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('a refused Approve says why inside the drawer', async () => {
    api.listChangeRequests.mockResolvedValue([typo()])
    api.approveChangeRequest.mockReset().mockRejectedValue(new FakeApiError(409, BLOCKED))
    render(<ReviewQueue />)
    const dialog = await open()
    await approve(dialog)
    const alert = await within(dialog).findByRole('alert')
    expect(alert.textContent).toContain(BLOCKED)
    // Beside the decision buttons, not on the page behind the drawer.
    const decision = dialog.querySelector('[data-tour="request-decision"]') as HTMLElement
    expect(decision.parentElement?.contains(alert)).toBe(true)
    expect(screen.getAllByText(BLOCKED)).toHaveLength(1)
  })
})

// The request's own
// list prints a stored answer in words, never the token, and a taken found
// specialty reads struck -> found on the specialty row.
describe('the request list, in words', () => {
  it('a three-answer field prints its words ("Not taking new patients"), never "declined"', async () => {
    api.listChangeRequests.mockResolvedValue([request({ payload: { new_patients: 'declined', spanish: 'accepted' } })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const dialog = await screen.findByRole('dialog')
    const list = dialog.querySelector('[data-callout="request-fields"]') as HTMLElement
    expect(list.textContent).toContain('Not taking new patients')
    expect(list.textContent).toContain('Speaks Spanish')
    expect(list.textContent).not.toMatch(/declined|accepted/)
  })

  it('a new office whose found specialty differs: "This request says" and struck -> found in the list', async () => {
    api.listChangeRequests.mockResolvedValue([request({
      change_type: 'add_office', office_id: null, payload: { provider_name: 'Sample Hartlemere Clinic', specialty: 'Cardiology' },
      verification: {
        state: 'returned', checked_at: '2026-10-07T14:30:00Z',
        fields: [{ field: 'specialty.0', status: 'verified', value: 'Endocrinology' }],
      },
    } as Partial<ChangeRequest>)])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/This request says/)).toHaveTextContent('This request says Cardiology')
    const list = dialog.querySelector('[data-callout="request-fields"]') as HTMLElement
    const struck = list.querySelector('.struck') as HTMLElement
    expect(struck.textContent).toBe('Cardiology')
    expect(struck.parentElement?.textContent).toBe('Cardiology → Endocrinology')
  })
})
