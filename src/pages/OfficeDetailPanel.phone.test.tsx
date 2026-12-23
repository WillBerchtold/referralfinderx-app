import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'
import { resetRecordChecksForTests } from '../lib/recordChecks'

/*
 * On a phone an office record opens with
 * Copy fax and Call in a bar above the phone bar. The reach box is then the
 * numbers alone, so there is one Copy fax on the screen, not two. At desk
 * widths nothing changes. Every name and number here is synthetic.
 */

const office: Office = {
  id: 7,
  provider_name: 'Sample Hartlemere Clinic',
  specialty: 'Sample Specialty',
  subspecialty: '',
  location: 'Sample Town',
  region: 'Sample Town County',
  phone: '(262) 555-0100',
  fax: '(262) 555-0199',
  website: '',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: '2026-10-01T15:00:00Z',
  verified_by: 'Sample Checker',
  insurance_verified: null,
  created_at: '2025-01-10T09:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
} as unknown as Office

const { api, toast } = vi.hoisted(() => ({
  api: {
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(() => Promise.resolve({})),
    verifyOffice: vi.fn(),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
  toast: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api,
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff', display_name: 'Sample Person' } }),
  hasRole: (_p: unknown, min: string) => min !== 'steward',
}))

/** The tests have no matchMedia: answer the phone query true, every other false. */
function asPhone(on: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: on && query === '(max-width: 760px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  })
}

const writeText = vi.fn(() => Promise.resolve())

beforeEach(() => {
  api.getOffice.mockResolvedValue({ ...office })
  toast.mockClear()
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  resetRecordChecksForTests()
})
afterEach(() => {
  cleanup()
  // @ts-expect-error -- back to no matchMedia, as the tests start
  delete window.matchMedia
})

const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

describe('the phone record bar', () => {
  it('holds Copy fax (primary) and Call (a tel link), 48 tall, with the reach box left as numbers', async () => {
    asPhone(true)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const bar = document.querySelector('[data-record-bar]') as HTMLElement
    expect(bar).not.toBeNull()
    const copy = within(bar).getByRole('button', { name: 'Copy fax 262-555-0199' })
    expect(copy).toHaveClass('btn-primary')
    expect(copy).toHaveClass('btn-block')
    expect(copy).toHaveTextContent('Copy fax')
    const call = within(bar).getByRole('link', { name: 'Call 262-555-0100' })
    expect(call).toHaveAttribute('href', 'tel:+12625550100')
    expect(call).toHaveClass('btn-secondary', 'btn-block')
    // One Copy fax on the screen: the reach box has no buttons, only the numbers.
    expect(screen.getAllByRole('button', { name: /^Copy fax/ })).toHaveLength(1)
    const box = document.querySelector('[data-reach-box]') as HTMLElement
    expect(within(box).queryAllByRole('button')).toHaveLength(0)
    expect(box).toHaveTextContent('262-555-0199')
    expect(box).toHaveTextContent('262-555-0100')
    // The bar is the last thing the reader meets, pinned to the page's foot.
    expect(bar).toHaveClass('sticky', 'bottom-0')
  })

  it('copies the fax on one press and says Copied on its button for a moment', async () => {
    asPhone(true)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const bar = document.querySelector('[data-record-bar]') as HTMLElement
    fireEvent.click(within(bar).getByRole('button', { name: 'Copy fax 262-555-0199' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('262-555-0199'))
    await waitFor(() => expect(within(bar).getByRole('button', { name: 'Copied fax 262-555-0199' })).toHaveTextContent('Copied'))
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fax 262-555-0199 copied.' }))
    await act(async () => { await new Promise((r) => setTimeout(r, 1900)) })
    expect(within(bar).getByRole('button', { name: 'Copy fax 262-555-0199' })).toHaveTextContent('Copy fax')
  })

  it('keeps the closed office rule: Copy fax is a plain button', async () => {
    asPhone(true)
    api.getOffice.mockResolvedValue({ ...office, is_closed: true, closure: { closed_on: '2026-07-01', reason: 'Retired', notes: '', successor_office_id: null, recorded_by: null } })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const bar = document.querySelector('[data-record-bar]') as HTMLElement
    expect(within(bar).getByRole('button', { name: 'Copy fax 262-555-0199' })).toHaveClass('btn-secondary')
  })

  it('gives a lone fax, or a lone phone, the whole row, and no bar when there is neither', async () => {
    asPhone(true)
    api.getOffice.mockResolvedValue({ ...office, phone: '' })
    const first = render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    let bar = document.querySelector('[data-record-bar]') as HTMLElement
    expect(within(bar).queryByRole('link')).toBeNull()
    expect(bar.className).toContain('grid-cols-[minmax(0,1fr)]')
    first.unmount()

    api.getOffice.mockResolvedValue({ ...office, fax: '' })
    const second = render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    bar = document.querySelector('[data-record-bar]') as HTMLElement
    expect(within(bar).queryByRole('button')).toBeNull()
    expect(within(bar).getByRole('link', { name: 'Call 262-555-0100' })).toBeInTheDocument()
    second.unmount()

    api.getOffice.mockResolvedValue({ ...office, fax: '', phone: '' })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(document.querySelector('[data-record-bar]')).toBeNull()
  })

  it('is not drawn at desk widths, where the reach box keeps its own Copy fax', async () => {
    asPhone(false)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(document.querySelector('[data-record-bar]')).toBeNull()
    const box = document.querySelector('[data-reach-box]') as HTMLElement
    expect(within(box).getByRole('button', { name: 'Copy fax 262-555-0199' })).toHaveClass('btn-primary')
    expect(within(box).getByRole('button', { name: 'Copy phone 262-555-0100' })).toBeInTheDocument()
  })
})

/*
 * The facts box: on a phone the facts are a grid (New patients | Ages seen, Spanish |
 * Wait time), each cell's words from its top so two cells of one line start at
 * the same height; the ages hint "Sees children · ages not confirmed" is two
 * parts with the dot hung on the second, so a line can never end on it.
 */
describe('the phone facts grid', () => {
  const hint = { ...office, pedi: 'accepted', age_ranges: [], ages_text: 'Sees children · ages not confirmed', booking_delay: '3+ months' }
  const cells = () => [...document.querySelectorAll('[data-callout="record-body"] dl > div')] as HTMLElement[]
  const labels = () => cells().map((c) => c.querySelector('dt')?.textContent)

  it('puts New patients beside Ages seen, and every cell\'s words at its top', async () => {
    asPhone(true)
    api.getOffice.mockResolvedValue(hint)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(labels()).toEqual(['New patients', 'Ages seen', 'Spanish spoken', 'Wait time', 'Address'])
    for (const c of cells()) {
      expect(c).toHaveClass('content-start')
      expect(c).not.toHaveClass('content-center')
    }
    expect(cells()[0]).toHaveClass('border-r')
    expect(cells()[2]).toHaveClass('border-t', 'border-r')
    // The Address cell runs across both columns under a rule, after Wait time
    expect(cells()[4]).toHaveClass('col-span-2', 'border-t')
    expect(cells()[4]).not.toHaveClass('border-r')
  })

  it('keeps the desk box as it was: New patients | Spanish, then Ages seen and Wait time across', async () => {
    asPhone(false)
    api.getOffice.mockResolvedValue(hint)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(labels()).toEqual(['New patients', 'Spanish spoken', 'Ages seen', 'Wait time', 'Address'])
    for (const c of cells()) expect(c).toHaveClass('content-center')
  })

  it('draws the ages hint as two parts, the dot on the second and dropped where the room is short', async () => {
    asPhone(true)
    api.getOffice.mockResolvedValue(hint)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const ages = cells()[1].querySelector('dd') as HTMLElement
    expect(ages).toHaveTextContent('Sees children · ages not confirmed')
    const parts = [...ages.querySelectorAll(':scope span.inline-block')]
    expect(parts.map((p) => p.textContent)).toEqual(['Sees children', '· ages not confirmed'])
    const dot = parts[1].querySelector('span') as HTMLElement
    expect(dot).toHaveTextContent('·')
    expect(dot.className).toContain('@max-[21rem]:hidden')
    expect(parts[0].className).toContain('@max-[21rem]:block')
    expect(ages).toHaveClass('@container')
  })

  it('reads the two section titles to a screen reader and draws neither', async () => {
    asPhone(true)
    api.getOffice.mockResolvedValue(hint)
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    for (const t of ['How to reach them', 'What they told us']) {
      expect(screen.getByRole('heading', { name: t })).toHaveClass('sr-only')
    }
    expect(screen.getByRole('heading', { name: 'Insurance' })).not.toHaveClass('sr-only')
  })
})
