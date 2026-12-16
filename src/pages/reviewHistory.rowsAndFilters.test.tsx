import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import ReviewQueue from './ReviewQueue'
import DirectoryHistory from './DirectoryHistory'
import { FaxLineContext, type FaxLineSay } from '../components/faxLine'
import type { ChangeRequest, HistoryEvent, Role } from '../lib/types'

// The request list in dense
// two-line rows, paged 25 at a time; the review's head dates as the row does;
// a small Refresh beside the view control; Basic's empty page in one noun with
// the way to make a suggestion; Directory history's filters as a two-column
// grid on a phone and its details toggle on the row's edge. Every name here
// is synthetic.

afterEach(cleanup)

const { api, who } = vi.hoisted(() => ({
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
    directoryHistory: vi.fn(),
  },
  who: { role: 'owner' as Role },
}))
const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }
vi.mock('../lib/api', () => ({ api, ApiError: class ApiError extends Error {} }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Reviewer', role: who.role } }),
  hasRole: (profile: { role: Role } | null, min: Role) => !!profile && RANK[profile.role] >= RANK[min],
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
  payload: { fax: '262-555-0100' },
  changes_summary: 'Fax',
  status: 'Pending',
  submitted_by: 'Sample Author',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T12:00:00Z',
  ...over,
})

const many = (n: number) => Array.from({ length: n }, (_, i) => request({
  id: `cr-${i}`,
  office_id: 100 + i,
  office_ids: [100 + i],
  offices: [{ id: 100 + i, provider_name: `Sample Office ${i}`, location: 'Sample Town' }],
}))

const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id: 'evt-1',
  change_type: 'update',
  outcome: 'approved',
  submitted_at: '2026-09-01T00:00:00Z',
  decided_at: '2026-09-02T00:00:00Z',
  submitted_by: 'Sample Author',
  decided_by: 'Sample Decider',
  summary: '',
  offices: [{ id: 7, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  office_count: 1,
  changes: [],
  sites: [],
  closure: null,
  rejection_reason: '',
  ...over,
})

function renderPage(node: ReactNode) {
  const said: (FaxLineSay | null)[] = []
  render(
    <MemoryRouter>
      <FaxLineContext.Provider value={(say) => { said.push(say) }}>{node}</FaxLineContext.Provider>
    </MemoryRouter>,
  )
  return said
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  who.role = 'owner'
})

describe('Updates and data rows, paging and refresh', () => {
  it('a row is two lines: the status, the practice and the day first, then the kind and the sender', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    renderPage(<ReviewQueue />)
    const row = (await screen.findByText('Sample Hartlemere Clinic')).closest('[data-request]') as HTMLElement
    const parts = [...row.children] as HTMLElement[]
    // status, day, practice share the first row of the card's grid; the
    // facts line is the second.
    expect(parts).toHaveLength(4)
    expect(parts.slice(0, 3).map((p) => p.className.split(' ').find((c) => c.startsWith('row-start-'))))
      .toEqual(['row-start-1', 'row-start-1', 'row-start-1'])
    expect(parts[3].className.split(' ')).toContain('row-start-2')
    expect(parts[3]).toHaveTextContent(/A field update, one detail/)
    expect(parts[3]).toHaveTextContent(/Submitted by Sample Author/)
  })

  it('pages the list 25 at a time with the shared pager, and only when there is more than a page', async () => {
    api.listChangeRequests.mockResolvedValue(many(25))
    renderPage(<ReviewQueue />)
    await screen.findByText('Sample Office 0')
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
    cleanup()

    api.listChangeRequests.mockResolvedValue(many(26))
    renderPage(<ReviewQueue />)
    await screen.findByText('Sample Office 0')
    const list = () => screen.getByRole('list', { name: 'Submitted change requests' })
    expect(list().querySelectorAll('[data-request]')).toHaveLength(25)
    expect(document.querySelector('.pager')).toHaveTextContent(/1–25 of 26 requests/)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(list().querySelectorAll('[data-request]')).toHaveLength(1)
    expect(within(list()).getByText('Sample Office 25')).toBeInTheDocument()
    // A new view starts on its first page.
    fireEvent.click(screen.getByRole('radio', { name: 'Pending' }))
    expect(list().querySelectorAll('[data-request]')).toHaveLength(25)
  })

  it("the open request's head dates it as the row does, year and all", async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    renderPage(<ReviewQueue />)
    const row = (await screen.findByText('Sample Hartlemere Clinic')).closest('[data-request]') as HTMLElement
    const rowDate = (row.querySelector('.num') as HTMLElement).textContent as string
    expect(rowDate).toMatch(/ 2026$/)
    fireEvent.click(row)
    const sent = await screen.findByText(/^Sent on /)
    expect(sent).toHaveTextContent(`Sent on ${rowDate}`)
  })

  it('Refresh is the small button, no taller than the view control beside it', async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    renderPage(<ReviewQueue />)
    await screen.findByText('Sample Hartlemere Clinic')
    expect(screen.getByRole('button', { name: /Refresh/ }).className.split(' ')).toContain('btn-sm')
  })
})

describe('Updates and data for someone who only suggests (Basic)', () => {
  beforeEach(() => { who.role = 'staff' })

  it('with nothing sent: no zero in the intro, one noun, and the way to suggest a change', async () => {
    api.myChangeRequests.mockResolvedValue([])
    const said = renderPage(<ReviewQueue />)
    const intro = await screen.findByText('A reviewer checks each change you suggest before the directory changes.')
    expect(intro.textContent).not.toMatch(/\d/)
    expect(screen.getByText('Nothing suggested yet')).toBeInTheDocument()
    expect(screen.getByText(/Open an office in Search, then press Suggest a change\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Search' })).toHaveAttribute('href', '/')
    expect(screen.queryByText(/request/i)).toBeNull()
    // The count is said once, in the fax header line, in the same noun.
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({
      words: 'You suggested', count: { n: 0, noun: 'changes' },
    })))
  })

  it('with changes sent: the intro counts them in the same noun', async () => {
    api.myChangeRequests.mockResolvedValue([request(), request({ id: 'cr-2', status: 'Approved' })])
    renderPage(<ReviewQueue />)
    expect(await screen.findByText('2 changes you suggested. A reviewer checks each one before the directory changes.'))
      .toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Go to Search' })).toBeNull()
  })
})

describe('Directory history filters and details on a phone', () => {
  it('on a phone the filters are a two-column grid: the words, then the lists', async () => {
    api.directoryHistory.mockResolvedValue({ events: [event()], total: 1 })
    renderPage(<DirectoryHistory />)
    await screen.findByText('Sample Hartlemere Clinic')
    const label = screen.getByText('Change type', { selector: 'label' })
    const pair = label.parentElement as HTMLElement
    const row = pair.parentElement as HTMLElement
    expect(pair.className.split(' ')).toEqual(expect.arrayContaining(['contents', 'sm:inline-flex']))
    expect(row.className.split(' ')).toEqual(expect.arrayContaining(['grid', 'grid-cols-[auto_minmax(0,1fr)]', 'sm:flex']))
    // Refresh sits under the lists, never on Outcome's line.
    expect(screen.getByRole('button', { name: /Refresh/ }).className.split(' ')).toContain('col-start-2')
  })

  it("the details toggle keeps to the row's padding: no negative right margin", async () => {
    api.directoryHistory.mockResolvedValue({ events: [event()], total: 1 })
    renderPage(<DirectoryHistory />)
    const toggle = await screen.findByRole('button', { name: /Show details/ })
    expect(toggle.className).not.toMatch(/-mr-/)
  })
})
