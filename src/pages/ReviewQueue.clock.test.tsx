import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

/*
 * A request sent today reads
 * its time in the app's one clock -- 24-hour, "07:12", as the top bar and
 * Logs print it -- never "7:12 AM". Every name here is synthetic.
 */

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
  useAuth: () => ({ profile: { display_name: 'Sample Viewer', role: 'staff' } }),
  hasRole: () => false,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(cleanup)

// Today at 07:12 and yesterday at 19:05, in the viewer's own zone.
const at = (daysAgo: number, h: number, m: number) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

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
  status: 'Rejected',
  submitted_by: 'Sample Viewer',
  processed_by: 'Sample Decider',
  processed_at: at(0, 7, 12),
  rejection_reason: '',
  created_at: at(1, 19, 5),
  ...over,
})

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset()
  api.listChangeRequests.mockResolvedValue([request()])
  api.myChangeRequests.mockResolvedValue([request()])
})

describe('the review reads its times in the 24-hour clock', () => {
  it('sent yesterday at 19:05, decided today at 07:12, with no AM or PM anywhere', async () => {
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findAllByText('Open weekdays')
    const sent = screen.getAllByText(/^Sent /).map((el) => el.textContent)
    expect(sent.length).toBeGreaterThan(0)
    for (const line of sent) expect(line).toBe('Sent yesterday at 19:05')
    expect(document.body.textContent).toContain('today at 07:12')
    expect(document.body.textContent).not.toMatch(/\d:\d\d\s?[AP]M/i)
  })

  it('a far date keeps whenText\'s own words and no clock', async () => {
    api.myChangeRequests.mockResolvedValue([request({ created_at: '2026-09-01T12:00:00Z', processed_at: null, processed_by: null, status: 'Pending' })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    await screen.findAllByText('Open weekdays')
    for (const el of screen.getAllByText(/^Sent /)) expect(el.textContent).toBe('Sent on 1 Sep 2026')
  })
})
