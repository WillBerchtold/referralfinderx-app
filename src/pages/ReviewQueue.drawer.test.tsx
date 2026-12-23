import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// The review drawer: a refused Approve, and the request's own list in words.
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

describe('a decision in the drawer', () => {
  const REFUSED = 'The server could not approve this request.'

  it('a refused Approve says why inside the drawer', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    api.approveChangeRequest.mockReset().mockRejectedValue(new FakeApiError(409, REFUSED))
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert.textContent).toContain(REFUSED)
    // Beside the decision buttons, not on the page behind the drawer.
    const decision = dialog.querySelector('[data-tour="request-decision"]') as HTMLElement
    expect(decision.parentElement?.contains(alert)).toBe(true)
    expect(screen.getAllByText(REFUSED)).toHaveLength(1)
  })

  it('fields an earlier API may still send on a request change nothing on the screen', async () => {
    const sent = {
      ...request(),
      state_line: 'Checked by the data hygiene engine. Waiting for a reviewer.',
      verification: { state: 'queued', checked_at: null, fields: [{ field: 'phone', status: 'verified', value: '262-555-0172' }] },
    }
    api.listChangeRequests.mockResolvedValue([sent])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/engine|hygiene|262-555-0172/i)
  })
})

// The request's own list prints a stored answer in words, never the token.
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
})
