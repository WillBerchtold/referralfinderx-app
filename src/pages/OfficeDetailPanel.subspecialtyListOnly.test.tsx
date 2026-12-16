import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { AskOrReportContext } from '../lib/tickets'

// Suggest a change's subspecialty field on the older picker (an
// account without release1) takes names from the list only, and a name off it gets the ask for the viewer's level:
// a request for Advanced and Master, Ask or report below.

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const { role, requestAddition, open } = vi.hoisted(() => ({
  role: { current: 'steward' as string },
  requestAddition: vi.fn(),
  open: vi.fn(),
}))

const office: Record<string, unknown> = {
  id: 3, provider_name: 'Sample Hartlemere Clinic', specialty: 'Pediatrics', subspecialty: '', location: 'Sample Town',
  region: '', phone: '(262) 555-0100', fax: '', website: '', booking_delay: '', notes: '', insurance: {}, custom: {},
  new_patients: 'accepted', pedi: 'unknown', spanish: 'declined', is_closed: false, closure: null, verified_at: null,
  verified_by: null, created_at: '2024-03-05T00:00:00Z', updated_at: null, town: null, place: null,
}

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Pediatrics', count: 3 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([{ value: 'Sports Medicine', count: 1 }])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    suggestVocabulary: vi.fn(async () => []),
    submitChangeRequest: vi.fn(() => Promise.resolve({})),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
    requestAddition,
  },
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), Link: ({ children }: { children: unknown }) => children }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: role.current } }), hasRole: () => true }))

beforeEach(() => {
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
  open.mockReset()
})

async function subspecialtyField() {
  render(<AskOrReportContext.Provider value={{ open }}><OfficeDetailPanel officeId={3} /></AskOrReportContext.Provider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  const input = await screen.findByRole('combobox', { name: /Tags/ })
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'Lymphedema clinic' } })
  return input
}

describe('Suggest a change: the subspecialty field takes list names only', () => {
  it('a typed name off the list is never offered as new', async () => {
    role.current = 'steward'
    const input = await subspecialtyField()
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Lymphedema clinic/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
  })

  it('Advanced: Ask us to add it files a subspecialty request', async () => {
    role.current = 'steward'
    await subspecialtyField()
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    await waitFor(() =>
      // The request also carries the technical details note.
      expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Tag: Lymphedema clinic', tech_details: expect.any(Object) }))
  })

  it('Basic: points to Ask or report and sends nothing', async () => {
    role.current = 'staff'
    await subspecialtyField()
    const empty = await screen.findByText(/No matches for/)
    expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
    fireEvent.click(within(empty).getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'data_problem' })
    expect(requestAddition).not.toHaveBeenCalled()
  })
})
