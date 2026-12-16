import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'

// The foot of a record carries what the directory knows about the record
// rather than about the office: the verification stamp, what its age means
// today, and then the record's own number and dates.
//
// The API sends `created_at` on OfficeOut, and this is
// the one date on the line that never moves again -- so it is printed as
// "Added {date}", with "Last changed {when}" from `updated_at` beside it.
// The record number the line
// used to lead with ("Nº 0042") is gone: it meant nothing to a reader.

const office = {
  id: 7,
  provider_name: 'Test Practice',
  insurance: {},
  status: 'active',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  created_at: '2024-03-05T00:00:00Z',
  updated_at: '2024-06-10T12:00:00Z',
}

vi.mock('../lib/api', () => ({
  // OfficeDirectorySection's parts read the tree context, whose default
  // names these loaders at import time.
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

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))

vi.mock('../ui/Toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner' } }),
  hasRole: () => true,
}))

// `globals: false`, so Testing Library's own auto-cleanup never registers.
afterEach(cleanup)

describe('OfficeDetailPanel footer', () => {
  it('prints Added from created_at and Last changed from updated_at, with no record number', async () => {
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)

    const line = await waitFor(() => screen.getByText(/^Added /))

    // Day first whatever the runner's locale. The only
    // slack left is the timezone: 05 Mar 00:00 UTC is still the 4th west of it.
    expect(line.textContent).toMatch(/^Added [45] Mar 2024 · Last changed 10 Jun 2024$/)
    expect(screen.queryByText(/Nº/)).toBeNull()
    expect(screen.queryByText(/Created|Edited/)).toBeNull()
  })

  it('says a record nobody has checked has not been verified', async () => {
    render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)

    // No pill beside the name, and no borrowed green: the claim is only ever
    // made where there is something to claim.
    expect(await screen.findByText('Not yet verified')).toBeInTheDocument()
    expect(screen.queryByText('Verified')).toBeNull()
  })
})

// jsdom draws no layout, so it has no scrollIntoView; the open list asks for
// its selected row to be scrolled to.
Element.prototype.scrollIntoView = vi.fn()

/** Opens a day list by its name and picks one row. */
async function choose(list: string, row: string) {
  fireEvent.click(await screen.findByRole('combobox', { name: list }))
  fireEvent.click(await screen.findByRole('option', { name: row }))
}

async function openClosingForm() {
  render(<OfficeDetailPanel officeId={7} onEditingChange={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'More actions' }))
  fireEvent.click(await screen.findByText(/Mark closed/))
}

describe('OfficeDetailPanel closing form: the chosen day', () => {
  // The browser's own date picker reads in the browser's locale (month first
  // for most of us), so the form asks for the day in three day-first lists
  // and says the chosen day back in the app's one form.
  it('asks for the day in day-first lists, never the browser date picker', async () => {
    await openClosingForm()

    // The field's label is "Closing day" (it can be a day ahead).
    await screen.findByRole('group', { name: /Closing day/ })
    expect(document.querySelector('input[type="date"]')).toBeNull()
    const names = screen.getAllByRole('combobox').map((el) => el.getAttribute('aria-label'))
    expect(names).toEqual(['Day', 'Month', 'Year'])
  })

  it('says the chosen day back, beside Clear and outside the group name, and names it as a day chosen', async () => {
    await openClosingForm()
    expect(screen.queryByTestId('close-date-echo')).toBeNull()

    await choose('Day', '16')
    await choose('Month', 'September')
    await choose('Year', '2025')

    const echo = screen.getByTestId('close-date-echo')
    expect(echo.textContent).toBe('Day chosen: 16 Sep 2025')
    // It is not part of the group's name (the name is exactly the label, which
    // the query below matches whole) and is attached to each list instead.
    // It shares one line with Clear, so a pick adds one line, not two.
    // The field's label is "Closing day" (it can be a day ahead).
    const group = screen.getByRole('group', { name: 'Closing day (optional)' })
    expect(group.getAttribute('aria-labelledby')).toBe('close-date-label')
    expect(screen.getByRole('button', { name: 'Clear' }).parentElement).toBe(echo.parentElement?.parentElement)
    for (const el of screen.getAllByRole('combobox')) {
      expect(el.getAttribute('aria-describedby')).toBe(echo.id)
    }
  })

  it('does not say a half-chosen day is wrong while the person is still picking, and holds the submit', async () => {
    await openClosingForm()
    fireEvent.change(await screen.findByPlaceholderText(/retired/), { target: { value: 'It retired' } })
    const submit = screen.getByRole('button', { name: 'Submit for review' })
    expect(submit).not.toBeDisabled()

    // Mid-pick: one list chosen, focus still inside the group. No message.
    await choose('Day', '31')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()

    // A day that is not on the calendar is not a half-picked day: said at once.
    await choose('Month', 'February')
    await choose('Year', '2025')
    expect(screen.getByTestId('close-date-problem').textContent).toBe('There is no 31 Feb 2025. Choose another day.')

    await choose('Day', '28')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    expect(submit).not.toBeDisabled()
  })

  it('says a half-chosen day on submit, and a submit with it sends nothing', async () => {
    const { api } = await import('../lib/api')
    const propose = vi.fn(() => Promise.resolve())
    ;(api as unknown as Record<string, unknown>).proposeClosure = propose
    await openClosingForm()
    fireEvent.change(await screen.findByPlaceholderText(/retired/), { target: { value: 'It retired' } })
    await choose('Day', '16')
    expect(screen.queryByTestId('close-date-problem')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    expect(screen.getByTestId('close-date-problem').textContent).toBe('Choose the day, the month and the year, or clear them.')
    expect(propose).not.toHaveBeenCalled()
  })

  it('clears all three lists with Clear, which is only there while one is set', async () => {
    await openClosingForm()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
    await choose('Day', '16')
    await choose('Month', 'September')
    await choose('Year', '2025')
    expect(screen.getByTestId('close-date-echo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByTestId('close-date-echo')).toBeNull()
    expect(screen.queryByTestId('close-date-problem')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
    for (const name of ['Day', 'Month', 'Year']) {
      // Empty again: the muted "Pick" under the cell's own label, which never went.
      expect(screen.getByRole('combobox', { name }).textContent).toBe('Pick')
    }
  })

  it('puts the Reason placeholder in a few words so it fits a narrow panel', async () => {
    await openClosingForm()
    const reason = await screen.findByPlaceholderText(/^For example, /)
    expect((reason as HTMLInputElement).placeholder.length).toBeLessThanOrEqual(22)
  })
})
