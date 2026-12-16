import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

/*
 * A viewer who cannot decide (Basic,
 * Lite: the page lists only their own suggestions) opens a pending request
 * and sees what it changes, never "First of one waiting." over an empty
 * decision area. A reviewer still sees both. Every name here is synthetic.
 */

const { api, who } = vi.hoisted(() => ({
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
  who: { reviewer: false },
}))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Viewer', role: who.reviewer ? 'steward' : 'staff' } }),
  hasRole: () => who.reviewer,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(cleanup)

const request = (over: Partial<ChangeRequest> = {}): ChangeRequest => ({
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload: { notes: 'Open weekdays' },
  changes_summary: 'Notes',
  status: 'Pending',
  submitted_by: 'Sample Viewer',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
  ...over,
})

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset()
  api.listChangeRequests.mockResolvedValue([request()])
  api.myChangeRequests.mockResolvedValue([request()])
})

describe('a pending request, by who is looking', () => {
  it('a viewer who cannot decide sees no queue place and no empty decision area', async () => {
    who.reviewer = false
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    // The request itself opens: what it changes is there.
    await screen.findAllByText('Open weekdays')
    expect(screen.queryByText(/waiting\.$/)).toBeNull()
    expect(screen.queryByText(/^First of/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(document.querySelector('[data-tour="request-decision"]')).toBeNull()
    // No rule-topped box left empty where the decision would be, and no
    // foot line with nothing in it.
    const empties = [...document.querySelectorAll('.border-t')].filter((el) => el.textContent?.trim() === '')
    expect(empties).toEqual([])
  })

  it('a reviewer still sees the decision area and the queue place', async () => {
    who.reviewer = true
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    expect(screen.getByText('First of one waiting.')).toBeInTheDocument()
  })

  it('a decided request keeps its names and its foot for the viewer too', async () => {
    who.reviewer = false
    api.myChangeRequests.mockResolvedValue([
      request({ status: 'Rejected', processed_by: 'Sample Decider', processed_at: '2026-09-02T00:00:00Z', rejection_reason: 'the office says otherwise' }),
    ])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByText('Rejected because the office says otherwise')
    expect(screen.getByText('Rejected. Nothing in the directory changed.')).toBeInTheDocument()
  })
})
