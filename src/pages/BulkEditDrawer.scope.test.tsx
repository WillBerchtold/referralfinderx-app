import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import BulkEditDrawer from './BulkEditDrawer'
import type { BulkOffice, BulkScope } from './bulkScope'

// Bulk edit at every level of the tree: which offices first, a choice to
// include every office under the node (read only when chosen), untick before
// sending, the existing bulk_update request. Every name is synthetic.

afterEach(cleanup)

const { submitChangeRequest } = vi.hoisted(() => ({ submitChangeRequest: vi.fn() }))

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ name: 'Sample Plan' }])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(() => Promise.resolve({ options: [], legacy: {} })),
    submitChangeRequest,
  },
  ApiError: class ApiError extends Error {},
}))
// Held clinic: no `release1` on the profile, so every screen renders the
// default markup.
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const bo = (id: number, town: string, over: Partial<BulkOffice> = {}): BulkOffice => ({
  id, name: 'Sample Cardiology', town, specialty: 'Cardiology', specialties: ['Cardiology'], is_closed: false,
  known: { phone: `262-555-01${id}`, new_patients: 'accepted' }, ...over,
})

function scope(over: Partial<BulkScope> = {}): BulkScope {
  return {
    level: 'group', name: 'Sample Health', searched: 'Cardiology',
    matched: [bo(11, 'North Sample'), bo(12, 'South Sample')],
    all: null, total: 5,
    loadAll: vi.fn(async () => [bo(11, 'North Sample'), bo(12, 'South Sample'), bo(13, 'East Sample'), bo(14, 'West Sample'), bo(15, 'Mid Sample')]),
    ...over,
  }
}

beforeEach(() => {
  submitChangeRequest.mockReset()
  submitChangeRequest.mockResolvedValue({})
})

async function openWith(s: BulkScope) {
  render(<BulkEditDrawer open onClose={vi.fn()} scope={s} />)
  await screen.findByLabelText('Notes')
}

describe('BulkEditDrawer from a node', () => {
  it('says which offices before any field, and what happens next', async () => {
    const s = scope()
    await openWith(s)
    const card = screen.getByRole('region', { name: 'Which offices' })
    expect(card).toHaveTextContent('Sample Health · Cardiology · 2 offices')
    expect(within(card).getByRole('radio', { name: 'The 2 offices that match your search' })).toBeChecked()
    expect(within(card).getByRole('radio', { name: /All 5 offices under Sample Health/ })).not.toBeChecked()
    expect(card).toHaveTextContent('A reviewer checks it before the directory changes.')
    // The card comes before the first field in the document.
    const phone = screen.getByLabelText('Phone')
    expect(card.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Nothing is read until "every office" is chosen.
    expect(s.loadAll).not.toHaveBeenCalled()
  })

  it('reads every office under the node once, only when chosen', async () => {
    const s = scope()
    await openWith(s)
    fireEvent.click(screen.getByRole('radio', { name: /All 5 offices under Sample Health/ }))
    await screen.findByRole('checkbox', { name: /West Sample/ })
    expect(s.loadAll).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('region', { name: 'Which offices' })).toHaveTextContent('Sample Health · Cardiology · 5 offices')
    // Back to the search's offices and out again: no second read.
    fireEvent.click(screen.getByRole('radio', { name: 'The 2 offices that match your search' }))
    fireEvent.click(screen.getByRole('radio', { name: /All 5 offices under Sample Health/ }))
    await screen.findByRole('checkbox', { name: /West Sample/ })
    expect(s.loadAll).toHaveBeenCalledTimes(1)
  })

  it('sends one bulk_update for the offices left ticked', async () => {
    await openWith(scope())
    fireEvent.click(screen.getByRole('checkbox', { name: /South Sample/ }))
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '262-555-0199' } })
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalledTimes(1))
    const body = submitChangeRequest.mock.calls[0][0]
    expect(body.change_type).toBe('bulk_update')
    expect(body.office_ids).toEqual([11])
    expect(body.payload).toEqual({ phone: '262-555-0199' })
    expect(body.changes_summary).toBe('Phone across 1 office')
  })

  it('offers the answers in words, with No change first', async () => {
    await openWith(scope())
    // Segmented, as the office's own Suggest a change asks them.
    // The office form's own words for each answer.
    const words: [string, string[]][] = [
      ['New patients', ['No change', 'Taking', 'Not taking', 'Not sure']],
      ['Spanish spoken', ['No change', 'Yes', 'No', 'Not sure']],
    ]
    for (const [name, want] of words) {
      const group = screen.getByRole('radiogroup', { name })
      expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(want)
      expect(within(group).getByRole('radio', { name: 'No change' })).toHaveAttribute('aria-checked', 'true')
    }
    // A plan is asked the same way as on the office's own form: segmented,
    // No change first and chosen, then Accepts / Doesn't accept / Not sure.
    const plan = screen.getByRole('radiogroup', { name: 'Sample Plan at every office you picked' })
    expect(within(plan).getAllByRole('radio').map((r) => r.textContent)).toEqual(['No change', 'Accepts', 'Doesn’t accept', 'Not sure'])
    expect(within(plan).getByRole('radio', { name: 'No change' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('combobox', { name: 'Sample Plan at every office you picked' })).toBeNull()
    expect(screen.queryByText('Keep as is')).toBeNull()
    expect(screen.queryByText('accepted')).toBeNull()
  })

  it('sends the answer chosen on a segmented control', async () => {
    await openWith(scope())
    const group = screen.getByRole('radiogroup', { name: 'New patients' })
    fireEvent.click(within(group).getByRole('radio', { name: 'Not taking' }))
    expect(within(group).getByRole('radio', { name: 'Not taking' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalledTimes(1))
    expect(submitChangeRequest.mock.calls[0][0].payload).toEqual({ new_patients: 'declined' })
  })

  it("sends a plan's answer chosen on its segmented control, and only that plan", async () => {
    await openWith(scope())
    const plan = screen.getByRole('radiogroup', { name: 'Sample Plan at every office you picked' })
    fireEvent.click(within(plan).getByRole('radio', { name: 'Accepts' }))
    expect(within(plan).getByRole('radio', { name: 'Accepts' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submitChangeRequest).toHaveBeenCalledTimes(1))
    expect(submitChangeRequest.mock.calls[0][0].payload).toEqual({ 'Sample Plan': 'accepted' })
  })

  it('warns when the picked offices have different answers', async () => {
    await openWith(scope({
      matched: [bo(11, 'North Sample'), bo(12, 'South Sample', { known: { phone: '262-555-0112', new_patients: 'declined' } })],
    }))
    const warning = screen.getByText('These offices have different answers').closest('div')!.parentElement!
    expect(warning).toHaveTextContent('Taking · Not taking')
  })

  it('a value not in hand shows as "set to", never as a guessed before', async () => {
    await openWith(scope({ matched: [bo(11, 'North Sample', { known: {} })] }))
    fireEvent.change(screen.getByLabelText('Fax'), { target: { value: '262-555-0181' } })
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    const row = (await screen.findByText('North Sample')).closest('li')!
    expect(within(row).getByText('set to')).toBeInTheDocument()
    expect(within(row).getByText('262-555-0181')).toBeInTheDocument()
  })

  it('holds back more than 50 offices', async () => {
    const many = Array.from({ length: 51 }, (_, i) => bo(100 + i, `Town ${i}`))
    await openWith(scope({ matched: many }))
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '262-555-0199' } })
    expect(screen.getByText('One suggestion can cover up to 50 offices. Untick some to go on.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled()
  })

  it('from a record, the whole node is the set, read once on open', async () => {
    const loadAll = vi.fn(async () => [bo(21, 'North Sample'), bo(22, 'South Sample')])
    await openWith(scope({ matched: null, total: null, searched: '', loadAll }))
    expect(loadAll).toHaveBeenCalledTimes(1)
    // No "search's offices or every office" choice: the answers' own
    // segmented radios are the only ones on the form.
    const card = screen.getByRole('region', { name: 'Which offices' })
    expect(within(card).queryByRole('radio')).toBeNull()
    expect(card).toHaveTextContent('Sample Health · 2 offices')
  })
})
