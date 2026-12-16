import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor, screen, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

/**
 * For every role, "More actions"
 * offers "Open full page" from the Search drawer, and not on the full page
 * itself (`/offices/:id`), where it would only navigate to where it already is.
 */

const office = {
  id: 1,
  provider_name: 'Test Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
}

const who = vi.hoisted(() => ({ role: 'lite' as string }))
const navigate = vi.hoisted(() => vi.fn())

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
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
const RANK = ['lite', 'basic', 'staff', 'steward', 'master', 'owner']
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: who.role } }),
  hasRole: (_p: unknown, min: string) => RANK.indexOf(who.role) >= RANK.indexOf(min),
}))

afterEach(() => {
  cleanup()
  who.role = 'lite'
  navigate.mockClear()
})

async function openMenu(fullPage: boolean) {
  render(fullPage ? <OfficeDetailPanel officeId={1} fullPage /> : <OfficeDetailPanel officeId={1} />)
  await waitFor(() => expect(screen.getByText('Test Practice')).toBeTruthy())
  await waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  return screen.getByRole('menu', { name: 'More actions' })
}

describe('"Open full page" in More actions', () => {
  for (const role of ['lite', 'staff', 'master']) {
    it(`${role}: offered from the drawer, and opens /offices/:id`, async () => {
      who.role = role
      const menu = await openMenu(false)
      fireEvent.click(within(menu).getByText('Open full page'))
      expect(navigate).toHaveBeenCalledWith('/offices/1')
    })
  }

  for (const role of ['staff', 'master']) {
    it(`${role}: not offered on the full page; the rest of the menu stays`, async () => {
      who.role = role
      const menu = await openMenu(true)
      expect(within(menu).queryByText('Open full page')).toBeNull()
      expect(within(menu).getByText('Copy summary')).toBeInTheDocument()
      expect(within(menu).getByText(/Mark closed/)).toBeInTheDocument()
    })
  }
})

/**
 * On the full page, when Copy summary would be
 * the menu's only entry (Lite), it is a plain button instead
 * of a one-item menu behind "…".
 */
describe('Copy summary alone on the full page', () => {
  async function fullPage() {
    render(<OfficeDetailPanel officeId={1} fullPage />)
    await waitFor(() => expect(screen.getByText('Test Practice')).toBeTruthy())
    await waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())
  }

  it('lite: a plain Copy summary button, no "More actions" menu, and it copies', async () => {
    who.role = 'lite'
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await fullPage()
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(screen.queryByText('Open full page')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Copy summary' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain('Test Practice')
  })

  it('control: the drawer keeps the menu for lite (Copy summary + Open full page)', async () => {
    const menu = await openMenu(false)
    expect(within(menu).getByText('Copy summary')).toBeInTheDocument()
    expect(within(menu).getByText('Open full page')).toBeInTheDocument()
    // The only Copy summary is the menu's own entry, not a button beside it.
    expect(screen.queryAllByRole('button', { name: 'Copy summary' })).toHaveLength(0)
    expect(within(menu).getAllByRole('menuitem', { name: 'Copy summary' })).toHaveLength(1)
  })
})

/**
 * Copy summary puts the phone and
 * the fax on the clipboard as every screen prints them, "262-555-0125", never
 * as stored, "(262) 555-0125".
 */
describe('Copy summary prints phone and fax as the screen does', () => {
  it('copies "Phone 262-555-0125" and "Fax 920-555-0125", with no "(262)"', async () => {
    Object.assign(office, { phone: '(262) 555-0125', fax: '(920) 555-0125' })
    try {
      const writeText = vi.fn(() => Promise.resolve())
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      render(<OfficeDetailPanel officeId={1} fullPage />)
      await waitFor(() => expect(screen.getByText('Test Practice')).toBeTruthy())
      await waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())
      fireEvent.click(screen.getByRole('button', { name: 'Copy summary' }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const lines = String((writeText.mock.calls[0] as unknown[])[0]).split('\n')
      expect(lines).toContain('Phone 262-555-0125')
      expect(lines).toContain('Fax 920-555-0125')
      expect(lines.join('\n')).not.toContain('(262)')
      expect(lines.join('\n')).not.toContain('(920)')
    } finally {
      delete (office as Record<string, unknown>).phone
      delete (office as Record<string, unknown>).fax
    }
  })

  it('leaves out a number the office does not have', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<OfficeDetailPanel officeId={1} fullPage />)
    await waitFor(() => expect(screen.getByText('Test Practice')).toBeTruthy())
    await waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Copy summary' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = String((writeText.mock.calls[0] as unknown[])[0])
    expect(text).not.toMatch(/^(Phone|Fax)\b/m)
  })
})
