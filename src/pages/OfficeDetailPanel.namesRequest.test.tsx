import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { AskOrReportContext } from '../lib/tickets'

// In the office panel's Suggest a change, a Basic (staff) account on
// Release 1 lists two new subspecialty names and sends them as ONE request; the office's subspecialties in the
// suggestion stay as they were. Names are fictional.

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const { requestAddition, submit, open } = vi.hoisted(() => ({
  requestAddition: vi.fn(),
  submit: vi.fn(async () => ({})),
  open: vi.fn(),
}))

const office: Record<string, unknown> = {
  id: 3, provider_name: 'Sample Hartlemere Clinic', specialty: 'Pediatrics', subspecialty: 'Sports Medicine',
  location: 'Sample Town', region: '', phone: '(262) 555-0100', fax: '', website: '', booking_delay: '', notes: '',
  insurance: {}, custom: {}, new_patients: 'accepted', pedi: 'unknown', spanish: 'declined', is_closed: false,
  closure: null, verified_at: null, verified_by: null, created_at: '2024-03-05T00:00:00Z', updated_at: null,
  town: null, place: null, ages_text: '', age_ranges: [],
}

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve({ ...office })),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Pediatrics', count: 3 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([{ value: 'Sports Medicine', count: 1 }])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    suggestVocabulary: vi.fn(async () => []),
    submitChangeRequest: submit,
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
    requestAddition,
  },
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), Link: ({ children }: { children: unknown }) => children }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'staff', release1: true } }), hasRole: () => true }))

beforeEach(() => {
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({ ticket_id: 't1', ref: 'R-1', kind: 'specialty', names: 2 })
  submit.mockClear()
  open.mockReset()
})

async function listName(input: HTMLElement, name: string) {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: name } })
  const empty = await screen.findByText(/No matches for/)
  fireEvent.click(within(empty).getByRole('button', { name: 'Add to the request' }))
}

describe('Suggest a change, Basic, two new subspecialty names', () => {
  it('one request with both names; the suggestion keeps the office\'s subspecialties', async () => {
    render(<AskOrReportContext.Provider value={{ open }}><OfficeDetailPanel officeId={3} /></AskOrReportContext.Provider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
    const input = await screen.findByRole('combobox', { name: /Tags/ })
    await listName(input, 'Lymphedema clinic')
    await listName(input, 'Wound care center')
    const list = screen.getByRole('list', { name: 'Names to ask for' })
    expect(within(list).getAllByRole('listitem').map((li) => li.firstChild?.textContent)).toEqual(['Lymphedema clinic', 'Wound care center'])

    fireEvent.click(screen.getByRole('button', { name: 'Ask ReferralFinderX to add 2 names' }))
    expect(await screen.findByText('Sent to ReferralFinderX. One request for 2 names.')).toBeInTheDocument()
    expect(requestAddition).toHaveBeenCalledTimes(1)
    expect(requestAddition).toHaveBeenCalledWith({
      kind: 'specialty',
      names: [{ name: 'Lymphedema clinic', list: 'subspecialty' }, { name: 'Wound care center', list: 'subspecialty' }],
      tech_details: expect.any(Object),
    })

    // The field still holds only the office's own name; neither requested name became one of its subspecialties.
    expect(screen.getByRole('button', { name: 'Remove Sports Medicine' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove Wound care center' })).toBeNull()

    // A suggestion sent beside it (a notes change) carries no subspecialty change.
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Fax line is busy before noon.' } })
    fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
    expect(screen.queryByText(/Lymphedema clinic|Wound care center/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    const calls = submit.mock.calls as unknown as Array<[{ payload: Record<string, unknown>; changes_summary: string }]>
    const body = calls[0][0]
    expect(body.payload.notes).toBe('Fax line is busy before noon.')
    expect(body.payload).not.toHaveProperty('subspecialty')
    expect(body.payload).not.toHaveProperty('specialties')
    expect(requestAddition).toHaveBeenCalledTimes(1)
  }, 20000)
})
