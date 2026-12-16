import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

/*
 * Insurance attribution (seed-007): the office record's Insurance section
 * carries one quiet line naming who verified the answers and when -- or no
 * line at all. The citation behind it (a quote planted here) never reaches
 * the screen.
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

const { getOffice } = vi.hoisted(() => ({
  getOffice: vi.fn((_id: number): Promise<unknown> => Promise.resolve(null)),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice,
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([{ name: 'Sample Plan A' }])),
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
})

/** The record draws in stages; wait for the whole of it. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

/** The line is several text runs; match the whole of it. */
const lineIs = (el: Element | null) =>
  el?.textContent === 'Insurance verified 7 Oct 2026 by the ReferralFinderX data hygiene engine'
const theLine = () => screen.queryAllByText((_c, el) => lineIs(el)).filter((el) => el.tagName === 'P')

describe('insurance attribution on the office record', () => {
  it('says who verified the answers and when, once, in the hint style', async () => {
    getOffice.mockResolvedValue({ ...office })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    const lines = theLine()
    expect(lines).toHaveLength(1)
    expect(lines[0].classList.contains('hint')).toBe(true)
  })

  it('shows no line when the office has no insurance date', async () => {
    getOffice.mockResolvedValue({ ...office, insurance_verified: null })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    expect(theLine()).toHaveLength(0)
    expect(screen.queryByText(/Insurance verified/)).toBeNull()
  })

  it('prints a string that is not a date as it arrived', async () => {
    getOffice.mockResolvedValue({
      ...office,
      insurance_verified: { method: 'ReferralFinderX data hygiene engine', verified_at: '2026--07' },
    })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    const lines = screen.queryAllByText((_c, el) =>
      el?.textContent === 'Insurance verified 2026--07 by the ReferralFinderX data hygiene engine',
    ).filter((el) => el.tagName === 'P')
    expect(lines).toHaveLength(1)
    expect(screen.queryByText(/Dec/)).toBeNull()
  })

  it('lists an undated plan apart, under plain words, outside the line', async () => {
    getOffice.mockResolvedValue({
      ...office,
      insurance_verified: { method: 'ReferralFinderX data hygiene engine', verified_at: '2026-10-07', unconfirmed: ['Sample Plan B'] },
    })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    expect(theLine()).toHaveLength(1)
    const apart = document.querySelector('[data-insurance="unconfirmed"]')
    expect(apart?.textContent).toContain('Not yet confirmed')
    expect(apart?.textContent).toContain('Sample Plan B')
    expect(apart?.textContent).not.toContain('Sample Plan A')
    // The verified list keeps only the dated plan.
    const lists = document.querySelectorAll('ul')
    const first = [...lists].find((ul) => ul.textContent?.includes('Sample Plan A'))
    expect(first?.textContent).not.toContain('Sample Plan B')
  })

  it('never prints the citation behind the line', async () => {
    getOffice.mockResolvedValue({ ...office, quote: 'QUOTE-SENTINEL-web Accepts Sample Plan A' })
    render(<OfficeDetailPanel officeId={3} />)
    await drawn()
    expect(theLine()).toHaveLength(1)
    expect(screen.queryByText(/QUOTE-SENTINEL-web/)).toBeNull()
  })
})
