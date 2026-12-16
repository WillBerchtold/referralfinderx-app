import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

// The closing form takes a day
// up to a year ahead (Eastern), says a day still ahead keeps the office in
// the results, and the record of an open office with an approved closing
// still ahead says "Closing 15 Nov 2026" where a closed office says "Closed".

const base = {
  id: 7,
  provider_name: 'Test Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  is_closed: false,
  closure: null,
}
let current: Record<string, unknown> = { ...base }

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(current)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    proposeClosure: vi.fn(() => Promise.resolve({})),
    cancelScheduledClosure: vi.fn(() => Promise.resolve(undefined)),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))

// The record's history section, as the key it is given: attack fix 2 checks
// the record asks it to read again after a cancel.
vi.mock('../components/OfficeHistorySection', () => ({
  default: ({ reloadKey = 0 }: { reloadKey?: number }) => <p data-testid="history-reload">{reloadKey}</p>,
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
const toastSpy = vi.fn()
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: toastSpy }) }))
// The reader's role: a steward by default; the staff test lowers it.
let role = 'steward'
const RANK = ['viewer', 'staff', 'steward', 'master', 'owner']
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role } }),
  hasRole: (_p: unknown, need: string) => RANK.indexOf(role) >= RANK.indexOf(need),
}))

Element.prototype.scrollIntoView = vi.fn()

beforeEach(() => {
  // 28 Oct 2026, 11 PM in New York: already the 29th in UTC, so a form that
  // counted from the UTC day would allow one day too many.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-29T03:00:00Z'))
  current = { ...base }
  role = 'steward'
  toastSpy.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function choose(list: string, row: string) {
  fireEvent.click(await screen.findByRole('combobox', { name: list }))
  fireEvent.click(await screen.findByRole('option', { name: row }))
}

async function openClosingForm() {
  render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
  fireEvent.click(await screen.findByText(/Mark closed/))
  await screen.findByRole('group', { name: /Closing day/ })
}

async function pick(day: string, month: string, year: string) {
  await choose('Day', day)
  await choose('Month', month)
  await choose('Year', year)
}

describe('closing form: a day up to a year ahead', () => {
  it('offers next year and allows exactly 365 days after today, Eastern', async () => {
    await openClosingForm()
    await pick('28', 'October', '2027')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    expect(screen.getByTestId('close-date-echo').textContent).toBe('Day chosen: 28 Oct 2027')
  })

  it('refuses day 366 in the API\'s own words', async () => {
    await openClosingForm()
    await pick('29', 'October', '2027')
    expect(screen.getByTestId('close-date-problem').textContent).toBe('Pick a closing day within a year from today.')
  })

  it('says a day still ahead keeps the office in the results, and sends that day', async () => {
    const { api } = await import('../lib/api')
    await openClosingForm()
    expect(screen.queryByTestId('close-date-ahead')).toBeNull()
    await pick('15', 'November', '2026')
    const line = screen.getByTestId('close-date-ahead')
    expect(line.textContent).toBe('It stays in the results until that day.')
    // One sentence: it takes the usual line's place, never both.
    expect(screen.queryByTestId('close-date-leaves')).toBeNull()
    expect(screen.queryByText('It leaves the search results and stays in the history.')).toBeNull()
    for (const el of screen.getAllByRole('combobox')) {
      expect(el.getAttribute('aria-describedby')).toContain('close-date-ahead')
    }
    fireEvent.change(screen.getByPlaceholderText(/retired/), { target: { value: 'Moving into the hospital' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(api.proposeClosure).toHaveBeenCalledWith(7, { reason: 'Moving into the hospital', closed_on: '2026-11-15' }))
  })

  it('keeps the usual line for no day, today (Eastern) or a past day', async () => {
    await openClosingForm()
    const usual = 'It leaves the search results and stays in the history.'
    expect(screen.getByTestId('close-date-leaves').textContent).toBe(usual)
    await pick('28', 'October', '2026')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    expect(screen.queryByTestId('close-date-ahead')).toBeNull()
    expect(screen.getByTestId('close-date-leaves').textContent).toBe(usual)
    await choose('Year', '2025')
    expect(screen.queryByTestId('close-date-ahead')).toBeNull()
    expect(screen.getByTestId('close-date-leaves').textContent).toBe(usual)
  })
})

describe('record: an approved closing still ahead', () => {
  it('says "Closing 15 Nov 2026" on an open office with closing_on', async () => {
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    expect(await screen.findByText('Closing 15 Nov 2026')).toBeInTheDocument()
    expect(screen.queryByText('This office is closed')).toBeNull()
  })

  it('says nothing when none is scheduled', async () => {
    current = { ...base, closing_on: null }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Not yet verified')
    expect(screen.queryByText(/^Closing /)).toBeNull()
  })
})

describe('record: a steward cancels a closing still ahead', () => {
  it('confirms in one line, calls the cancel, and the note goes', async () => {
    const { api } = await import('../lib/api')
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    expect(screen.getByText('Cancel the closing day?')).toBeInTheDocument()
    expect(api.cancelScheduledClosure).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    await waitFor(() => expect(api.cancelScheduledClosure).toHaveBeenCalledWith(7))
    await waitFor(() => expect(screen.queryByText('Closing 15 Nov 2026')).toBeNull())
    expect(toastSpy).toHaveBeenCalledWith({ intent: 'positive', title: 'Closing cancelled' })
  })

  it('"Keep it" backs out and sends nothing', async () => {
    const { api } = await import('../lib/api')
    ;(api.cancelScheduledClosure as ReturnType<typeof vi.fn>).mockClear()
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(api.cancelScheduledClosure).not.toHaveBeenCalled()
    expect(screen.getByText('Closing 15 Nov 2026')).toBeInTheDocument()
  })

  it('reads the history section again on success, so its "Closing ..." line goes at once', async () => {
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    expect((await screen.findByTestId('history-reload')).textContent).toBe('0')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    await waitFor(() => expect(screen.getByTestId('history-reload').textContent).toBe('1'))
  })

  it('on a 404 (the pass closed it meanwhile) reads the record again: the notice goes, the closed state shows', async () => {
    const { api, ApiError } = await import('../lib/api')
    const line = 'This office has no closing day to cancel.'
    ;(api.cancelScheduledClosure as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new ApiError(404, line))
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    const reads = (api.getOffice as ReturnType<typeof vi.fn>).mock.calls.length
    // Meanwhile the hourly pass closed it.
    current = {
      ...base, is_closed: true, closing_on: null,
      closure: { closed_on: '2026-11-15', reason: 'Moving', notes: '', successor_office_id: null, recorded_by: 'Sample Decider', recorded_at: null },
    }
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    await waitFor(() => expect((api.getOffice as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(reads))
    expect(await screen.findByText('This office is closed')).toBeInTheDocument()
    expect(screen.queryByText('Closing 15 Nov 2026')).toBeNull()
    expect(toastSpy).toHaveBeenCalledWith({ intent: 'negative', title: 'Could not cancel the closing', body: line })
    await waitFor(() => expect(screen.getByTestId('history-reload').textContent).toBe('1'))
  })

  it('shows the API\'s own line when the cancel is refused, and keeps the note', async () => {
    const { api } = await import('../lib/api')
    ;(api.cancelScheduledClosure as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Not found'))
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel closing' }))
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith({
      intent: 'negative', title: 'Could not cancel the closing', body: 'Not found',
    }))
    expect(screen.getByText('Closing 15 Nov 2026')).toBeInTheDocument()
  })

  it('offers no cancel to staff, who still see the note', async () => {
    role = 'staff'
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    expect(screen.queryByRole('button', { name: 'Cancel closing' })).toBeNull()
  })
})

describe('record: no "Mark closed" while a closing day is set', () => {
  it('leaves "Mark closed" out of More actions when closing_on is set', async () => {
    current = { ...base, closing_on: '2026-11-15' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    await screen.findByText('Closing 15 Nov 2026')
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    await screen.findByText(/Open full page/)
    expect(screen.queryByText(/Mark closed/)).toBeNull()
  })

  it('offers it as before when none is set', async () => {
    current = { ...base, closing_on: null }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    expect(await screen.findByText(/Mark closed/)).toBeInTheDocument()
  })
})
