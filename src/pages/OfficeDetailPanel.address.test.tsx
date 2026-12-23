import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

// The record's facts end with one Address cell across the whole box, on a
// phone and at a desk. GET /offices/:id sends `address_line`. Blank, the cell
// says "Not recorded" in the muted words every empty fact uses.

const base = {
  id: 7,
  provider_name: 'Test Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: 'About 2 weeks',
  created_at: '2024-03-05T00:00:00Z',
  updated_at: '2024-06-10T12:00:00Z',
}
let office: Record<string, unknown>

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api: {
    getOffice: vi.fn(() => Promise.resolve(office)),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
  },
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner' } }),
  hasRole: () => true,
}))

beforeEach(() => { office = { ...base } })
afterEach(cleanup)

const facts = async () => {
  const dt = await screen.findByText('Wait time')
  return dt.closest('dl') as HTMLElement
}

describe('the record\'s Address cell', () => {
  it('shows the street address on file as the last fact, in a cell across the whole box', async () => {
    office = { ...base, address_line: '125 Wrenmarrow Street, Suite 300' }
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
    const dl = await facts()
    const cells = [...dl.children] as HTMLElement[]
    const last = cells[cells.length - 1]
    expect(within(last).getByText('Address').tagName).toBe('DT')
    expect(last.querySelector('dd')).toHaveTextContent('125 Wrenmarrow Street, Suite 300')
    // across both columns, under a hairline: the desk's col-span-2 from 30rem, the phone grid's own
    expect(last.className).toMatch(/min-\[30rem\]:col-span-2/)
    // after Wait time, never before
    expect(cells.map((c) => c.querySelector('dt')?.textContent).slice(-2)).toEqual(['Wait time', 'Address'])
  })

  it('a blank or missing address says Not recorded, muted and regular', async () => {
    for (const address_line of [undefined, null, '', '   ']) {
      cleanup()
      office = { ...base, address_line }
      render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
      const dl = await facts()
      const dd = within(dl).getByText('Address').closest('div')!.querySelector('dd')!
      expect(dd).toHaveTextContent('Not recorded')
      expect(dd.querySelector('span')?.className).toMatch(/font-normal/)
      expect(dd.querySelector('span')?.className).toMatch(/--ds-color-muted/)
    }
  })
})
