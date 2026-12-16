import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// Updates and data as cards, with its set copy -- no
// page heading under the top bar (the count is the intro line), "Your
// decision applies for everyone." under the decision, and a bulk request's
// office list shortened to its first rows with "Show all". Every name here
// is synthetic.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
  },
}))
vi.mock('../lib/api', () => ({ api }))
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
  payload: { notes: 'Open weekdays' },
  changes_summary: 'Notes',
  status: 'Pending',
  submitted_by: 'Sample Author',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
  ...over,
})

describe('Updates and data page', () => {
  it('has no page heading; the count is the intro line', async () => {
    api.listChangeRequests.mockResolvedValue([
      request(),
      request({ id: 'cr-2', status: 'Approved', processed_by: 'Sample Decider' }),
    ])
    render(<ReviewQueue />)
    await screen.findAllByText('Sample Hartlemere Clinic')
    expect(screen.queryByRole('heading', { name: /Updates and data|Request queue/ })).toBeNull()
    expect(document.querySelector('[data-callout="queue-count"]')?.textContent)
      .toBe('2 requests · 1 waiting for a decision.')
  })

  it('says the decision applies for everyone, under Approve and Reject', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    expect(screen.getByText('Your decision applies for everyone.')).toBeInTheDocument()
    expect(screen.queryByText('Whichever you choose stands for everyone.')).toBeNull()
  })

  it('keeps the Approve and Reject row 8 px further below the hint line (mt-5)', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findByRole('button', { name: 'Approve' })
    const row = document.querySelector('[data-tour="request-decision"]') as HTMLElement
    expect(row.className.split(' ')).toContain('mt-5')
    expect(row.className.split(' ')).not.toContain('mt-3')
  })

  it('a bulk request names its first eight offices as chips, and Show all names every one', async () => {
    const offices = Array.from({ length: 9 }, (_, i) => ({
      id: i + 1, provider_name: 'Sample Hartlemere Clinic', location: `Sample Town ${i + 1}`,
    }))
    api.listChangeRequests.mockResolvedValue([request({
      change_type: 'bulk_update', office_id: null, office_ids: offices.map((o) => o.id), offices,
    })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const lead = await screen.findByText(/^Across nine locations of Sample Hartlemere Clinic$/)
    const block = lead.parentElement as HTMLElement
    expect(within(block).getByText('Sample Town 8')).toBeInTheDocument()
    expect(within(block).queryByText('Sample Town 9')).toBeNull()
    fireEvent.click(within(block).getByRole('button', { name: 'Show all 9' }))
    expect(within(block).getByText('Sample Town 9')).toBeInTheDocument()
  })

  const newPractice = (locations: { location: string; region: string }[]) => request({
    change_type: 'add_offices', office_id: null, office_ids: [], offices: [],
    payload: { provider_name: 'Sample Stone Practice', locations },
  })

  it('a new practice with one site says one office, with no all-or-none hint', async () => {
    api.listChangeRequests.mockResolvedValue([newPractice([{ location: 'Sample Town', region: 'Sample County' }])])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Stone Practice'))
    const line = await screen.findByText('Creates one office named “Sample Stone Practice”')
    const block = line.parentElement as HTMLElement
    expect(within(block).getByText('Sample Town')).toBeInTheDocument()
    expect(screen.queryByText(/one offices|all named|both named/)).toBeNull()
    expect(screen.queryByText('Approving creates all of them, or none.')).toBeNull()
  })

  it('a new practice with several sites says all of them, or none', async () => {
    api.listChangeRequests.mockResolvedValue([newPractice([
      { location: 'Sample Town', region: 'Sample County' },
      { location: 'Sample Port', region: 'Sample County' },
      { location: 'Sample Vale', region: 'Sample County' },
    ])])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Stone Practice'))
    expect(await screen.findByText('Creates three offices, all named “Sample Stone Practice”')).toBeInTheDocument()
    expect(screen.getByText('Approving creates all of them, or none.')).toBeInTheDocument()
  })

  it("a site's region is left out when it only repeats the town", async () => {
    api.listChangeRequests.mockResolvedValue([newPractice([
      { location: 'Sample Harbor', region: 'Sample Harbor' },
      { location: 'Sample Port', region: 'Sample Port County' },
      { location: 'Sample Vale', region: 'Sample County' },
    ])])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Stone Practice'))
    const line = await screen.findByText(/^Creates three offices/)
    const chips = within(line.parentElement as HTMLElement).getAllByRole('listitem').map((li) => li.textContent)
    expect(chips).toEqual(['Sample Harbor', 'Sample Port', 'Sample ValeSample County'])
  })
})
