import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { resetFromListPlansForTests } from '../lib/fromListPlans'

/*
 * In the record's Insurance section, an insurer
 * line from the standard list with no answer for this office is listed apart
 * under "Not yet checked"; a typed plan with no answer is not listed, as
 * before. Synthetic names only.
 */

const office = {
  id: 3,
  provider_name: 'Sample Hartlemere Clinic',
  specialty: 'Sample Specialty',
  subspecialty: '',
  location: 'Sample Town',
  region: '',
  phone: '(262) 555-0100',
  fax: '',
  website: '',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted', 'Sample Plan B': 'declined' },
  insurance_verified: { method: 'ReferralFinderX data hygiene engine', verified_at: '2026-10-07' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: null,
  verified_by: null,
  created_at: '2024-03-05T00:00:00Z',
  updated_at: null,
}

const { getOffice, listInsurancePlans } = vi.hoisted(() => ({
  getOffice: vi.fn((_id: number): Promise<unknown> => Promise.resolve(null)),
  listInsurancePlans: vi.fn((): Promise<unknown> => Promise.resolve([])),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice,
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans,
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(() => Promise.resolve({})),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
  ApiError: class ApiError extends Error {},
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: unknown }) => children,
}))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))

vi.mock('../ui/Toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff' } }),
  hasRole: () => true,
}))

afterEach(() => {
  cleanup()
  getOffice.mockReset()
  resetFromListPlansForTests()
})

const PLANS = [
  { id: 1, name: 'Sample Plan A', sort_order: 1, from_list: true, hidden: false },
  { id: 2, name: 'Sample Health — Medicaid', sort_order: 2, from_list: true, hidden: false },
  { id: 3, name: 'Old Typed Plan', sort_order: 3, from_list: false, hidden: false },
  { id: 4, name: 'Hidden Health — Medicare', sort_order: 4, from_list: true, hidden: true },
]

beforeEach(() => {
  listInsurancePlans.mockReset()
  listInsurancePlans.mockImplementation(() => Promise.resolve(PLANS.map((p) => ({ ...p }))))
})

/** The record draws in stages; wait for the whole of it. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

const apart = () => document.querySelector('[data-insurance="not-checked"]')

describe('"Not yet checked" on the office record', () => {
  it('lists from-list lines with no answer apart, never a typed plan or a hidden line', async () => {
    getOffice.mockResolvedValue({ ...office })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    await waitFor(() => expect(apart()).not.toBeNull())
    const box = apart()!
    expect(box.textContent).toContain('Not yet checked')
    expect(box.textContent).toContain('Sample Health — Medicaid')
    expect(box.textContent).not.toContain('Sample Plan A') // it has an answer
    expect(box.textContent).not.toContain('Old Typed Plan')
    expect(box.textContent).not.toContain('Hidden Health')
    // Answered plans keep their words.
    expect(screen.getByText('Accepts')).toBeInTheDocument()
    expect(screen.getByText('Doesn’t accept')).toBeInTheDocument()
  })

  it('lists the lines as a compact grid of one plan per cell, with no dot between them', async () => {
    getOffice.mockResolvedValue({ ...office })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    await waitFor(() => expect(apart()).not.toBeNull())
    const list = apart()!.querySelector('ul') as HTMLElement
    expect(list.querySelectorAll('li')).toHaveLength(1)
    expect(list.className).toContain('grid-cols-[repeat(auto-fill,minmax(')
    expect(list.className).not.toContain('flex-wrap')
    expect(apart()!.textContent).not.toContain('·')
    expect(list.querySelector('[aria-hidden="true"]')).toBeNull()
  })

  it('an office with no answers at all lists the from-list lines instead of "No plans"', async () => {
    getOffice.mockResolvedValue({ ...office, insurance: {}, insurance_verified: null })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    await waitFor(() => expect(apart()).not.toBeNull())
    expect(screen.queryByText('No plans on this office yet.')).toBeNull()
    expect(apart()!.textContent).toContain('Sample Plan A')
  })

  it('with no from-list lines nothing changes: "No plans on this office yet."', async () => {
    listInsurancePlans.mockImplementation(() => Promise.resolve([{ id: 3, name: 'Old Typed Plan', sort_order: 3, from_list: false, hidden: false }]))
    getOffice.mockResolvedValue({ ...office, insurance: {}, insurance_verified: null })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    expect(await screen.findByText('No plans on this office yet.')).toBeInTheDocument()
    expect(apart()).toBeNull()
  })

  it('an older server without from_list: nothing is listed apart', async () => {
    listInsurancePlans.mockImplementation(() => Promise.resolve([{ id: 1, name: 'Sample Health — Medicaid', sort_order: 1 }]))
    getOffice.mockResolvedValue({ ...office })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    await new Promise((r) => setTimeout(r, 0))
    expect(apart()).toBeNull()
  })
})
