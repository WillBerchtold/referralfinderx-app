import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import ReviewQueue from './ReviewQueue'
import DirectoryHistory from './DirectoryHistory'
import HistoryEventDetail from '../components/HistoryEventDetail'
import { PickField } from './formParts'
import { FaxLineContext, type FaxLineSay } from '../components/faxLine'
import type { ChangeRequest, HistoryEvent } from '../lib/types'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// The review queue and Directory history -- the request's fields as a ledger with its dotted
// leader, the fax header line saying the view and its count, an empty view
// that offers the way back, blank values in words, and the form cell for a
// picker. Every name here is synthetic.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({
  api: {
    listChangeRequests: vi.fn(),
    myChangeRequests: vi.fn(),
    getOffice: vi.fn(),
    rejectChangeRequest: vi.fn(),
    approveChangeRequest: vi.fn(),
    directoryHistory: vi.fn(),
  },
}))
vi.mock('../lib/api', () => ({ api, ApiError: class ApiError extends Error {} }))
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
  payload: { fax: '262-555-0100' },
  changes_summary: 'Fax',
  status: 'Pending',
  submitted_by: 'Sample Author',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-09-01T00:00:00Z',
  ...over,
})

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

/** Renders inside a stand-in shell that records what the page says in the
 *  fax header line. */
function withFaxLine(node: ReactNode) {
  const said: (FaxLineSay | null)[] = []
  render(<FaxLineContext.Provider value={(say) => { said.push(say) }}>{node}</FaxLineContext.Provider>)
  return said
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
})

describe('Updates and data: ledger lines and the fax header line', () => {
  it("a request's field reads as a ledger line: the field, a dotted leader, the value", async () => {
    api.listChangeRequests.mockResolvedValue([request()])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const label = await screen.findByText('Fax', { selector: 'dt' })
    const value = label.nextElementSibling as HTMLElement
    expect(value.tagName).toBe('DD')
    expect(value.querySelector('[data-leader]')).not.toBeNull()
    expect(value).toHaveTextContent('262-555-0100')
  })

  it('says the view and its count in the fax header line', async () => {
    api.listChangeRequests.mockResolvedValue([request(), request({ id: 'cr-2', status: 'Approved' })])
    const said = withFaxLine(<ReviewQueue />)
    await screen.findAllByText('Sample Hartlemere Clinic')
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({
      words: 'Every request', count: { n: 2, noun: 'requests' },
    })))
    fireEvent.click(screen.getByRole('radio', { name: 'Pending' }))
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({
      words: 'Waiting for a decision', count: { n: 1, noun: 'request' },
    })))
  })

  it('a load that failed says so in the fax header line, as a problem', async () => {
    api.listChangeRequests.mockRejectedValue(new Error('offline'))
    const said = withFaxLine(<ReviewQueue />)
    await screen.findByText('Couldn’t load the updates. Try again.')
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({ problem: true })))
  })

  it('an empty narrowed view offers the way back to every request, with its count', async () => {
    api.listChangeRequests.mockResolvedValue([request({ status: 'Approved' }), request({ id: 'cr-2', status: 'Rejected' })])
    render(<ReviewQueue />)
    await screen.findAllByText('Sample Hartlemere Clinic')
    fireEvent.click(screen.getByRole('radio', { name: 'Pending' }))
    expect(await screen.findByText('Nothing waiting')).toBeInTheDocument()
    expect(screen.queryByText('Pick a request')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show all 2' }))
    expect(await screen.findAllByText('Sample Hartlemere Clinic')).toHaveLength(2)
  })

  it('a field proposed blank says so in words, never a bare dash', async () => {
    api.listChangeRequests.mockResolvedValue([request({ payload: { fax: '' } })])
    render(<ReviewQueue />)
    fireEvent.click(await screen.findByText('Sample Hartlemere Clinic'))
    const label = await screen.findByText('Fax', { selector: 'dt' })
    expect(label.nextElementSibling).toHaveTextContent('Left blank')
  })
})

describe('Directory history: filters in words', () => {
  const renderAt = (url: string) => withFaxLine(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/history" element={<DirectoryHistory />} /></Routes>
    </MemoryRouter>,
  )

  it('the filters are a word and a select, the word naming the select', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    // The shared Select (its trigger is a button) is named by the word.
    expect(screen.getByLabelText('Change type')).toHaveTextContent('All')
    expect(screen.getByLabelText('Outcome')).toHaveTextContent('All')
  })

  it('says the filters in words and the count in the fax header line', async () => {
    api.directoryHistory.mockResolvedValue({ total: 3, events: [event()] })
    const said = renderAt('/history?outcome=rejected')
    await screen.findByText('Sample Hartlemere Clinic')
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({
      words: 'Rejected', count: { n: 3, noun: 'decisions' },
    })))
  })

  it('with no filter the line says every decision', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    const said = renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    await waitFor(() => expect(said.at(-1)).toEqual(expect.objectContaining({
      words: 'Every decision', count: { n: 1, noun: 'decision' },
    })))
  })
})

describe('HistoryEventDetail: blank values in words', () => {
  it('a value set to blank and a closure with no reason say so in words', () => {
    render(
      <MemoryRouter>
        <HistoryEventDetail event={event({
          changes: [{ kind: 'field', field: 'fax', after: '', still_applies: null, current: null }] as HistoryEvent['changes'],
          closure: { reason: '', closed_on: null, notes: '', successor_office_id: null } as HistoryEvent['closure'],
        })} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Left blank')).toBeInTheDocument()
    expect(screen.getByText('Not given')).toBeInTheDocument()
    expect(screen.queryByText('—')).toBeNull()
  })
})

describe('PickField', () => {
  it('draws the form cell: the label inside the box names the picker by its id', () => {
    render(
      <PickField label={<span className="label" id="pf-town">Town</span>} hint="Choose from the list when you can.">
        <div role="combobox" aria-labelledby="pf-town" aria-expanded="false" />
      </PickField>,
    )
    const picker = screen.getByRole('combobox', { name: 'Town' })
    expect(picker.closest('.field-cell')).not.toBeNull()
    expect(screen.getByText('Choose from the list when you can.').closest('.field-cell')).toBeNull()
  })
})
