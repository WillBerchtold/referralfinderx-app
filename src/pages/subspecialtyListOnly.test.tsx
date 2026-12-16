import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import OfficeWizard from './OfficeWizard'
import BulkEditDrawer from './BulkEditDrawer'
import { AskOrReportContext } from '../lib/tickets'
import type { Office } from '../lib/types'

// On the older pickers (an account without the new ones), the subspecialty
// fields of Add an office and bulk edit take names from the list only, and a name off it gets the ask for the
// viewer's level: a request for Advanced and Master, Ask or report below.

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const { role, requestAddition, open } = vi.hoisted(() => ({
  role: { current: 'steward' as string },
  requestAddition: vi.fn(),
  open: vi.fn(),
}))

const office = {
  id: 1, provider_name: 'Plumbrook Street Cardiology', specialty: 'Cardiology', subspecialty: '',
  location: 'Waukesha', region: 'Waukesha County', phone: '262-555-0100', fax: '',
  new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown', booking_delay: '', notes: '', website: '',
  is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: '2026-01-01T00:00:00Z',
} as unknown as Office

vi.mock('../lib/api', () => ({
  api: {
    listOffices: vi.fn(async () => ({ rows: [office] })),
    listSpecialties: vi.fn(async () => [{ value: 'Pediatrics', count: 3 }]),
    listSubspecialties: vi.fn(async () => [{ value: 'Sports Medicine', count: 1 }]),
    listInsurancePlans: vi.fn(async () => []),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listLocations: vi.fn(async () => []),
    similarOffices: vi.fn(async () => []),
    submitChangeRequest: vi.fn(async () => ({})),
    suggestVocabulary: vi.fn(async () => []),
    requestAddition,
  },
  ApiError: class ApiError extends Error {},
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: role.current } }) }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

beforeEach(() => {
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
  open.mockReset()
})

const shell = (node: ReactNode) => render(<AskOrReportContext.Provider value={{ open }}>{node}</AskOrReportContext.Provider>)

async function wizardSubspecialty() {
  shell(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Plumbrook Street Pediatrics' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  return screen.findByRole('combobox', { name: /Tags/ })
}

async function bulkSubspecialty() {
  shell(<BulkEditDrawer open onClose={vi.fn()} anchor={office} onSubmitted={vi.fn()} />)
  await screen.findByLabelText('Notes')
  return screen.findByRole('combobox', { name: 'Tags' })
}

describe.each([
  ['Add an office', wizardSubspecialty],
  ['bulk edit', bulkSubspecialty],
] as const)('%s: the subspecialty field takes list names only', (_where, openField) => {
  it('a typed name off the list is never offered as new', async () => {
    role.current = 'steward'
    const input = await openField()
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Lymphedema clinic' } })
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Lymphedema clinic/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: 'Remove Lymphedema clinic' })).toBeNull()
  })

  it('Advanced: Ask us to add it files a subspecialty request', async () => {
    role.current = 'steward'
    const input = await openField()
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Lymphedema clinic' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    await waitFor(() =>
      // The request also carries the technical details note.
      expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Tag: Lymphedema clinic', tech_details: expect.any(Object) }))
  })

  it('Basic: points to Ask or report and sends nothing', async () => {
    role.current = 'staff'
    const input = await openField()
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Lymphedema clinic' } })
    const empty = await screen.findByText(/No matches for/)
    expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
    fireEvent.click(within(empty).getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'data_problem' })
    expect(requestAddition).not.toHaveBeenCalled()
  })
})
