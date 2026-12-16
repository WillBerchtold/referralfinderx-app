import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import DirectoryHistory from './DirectoryHistory'
import type { HistoryEvent } from '../lib/types'
import { howDoIIds } from '../test/howDoIIds'
// The screen places "How do I…?"; this test mounts no account or toast host for it.
vi.mock('../components/HowDoI', () => import('./howDoIStub'))

// Directory history as cards, with its set copy -- no eyebrow, the one-line intro, the office filter as "Showing {x} only ·
// Show all", and a plain error line. Every name here is synthetic.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({ api: { directoryHistory: vi.fn() } }))
vi.mock('../lib/api', () => ({ api }))

const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id: 'evt-1',
  change_type: 'update',
  outcome: 'approved',
  submitted_at: '2026-09-01T00:00:00Z',
  decided_at: '2026-09-02T00:00:00Z',
  submitted_by: 'Sample Author',
  decided_by: 'Sample Decider',
  summary: '',
  offices: [{ id: 7, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  office_count: 1,
  changes: [],
  sites: [],
  closure: null,
  rejection_reason: '',
  ...over,
})

function Where() {
  const { search } = useLocation()
  return <output data-testid="search">{search}</output>
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/history" element={<><DirectoryHistory /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => { api.directoryHistory.mockReset() })

describe('Directory history page', () => {
  it('opens on the one-line intro, with no eyebrow and no heading', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(screen.getByText('Every approved or rejected change, newest first.')).toBeInTheDocument()
    expect(screen.queryByText(/Privileged|Advanced work/)).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Directory history' })).toBeNull()
  })

  it('places one "How do I…?" on the screen, for the directory-history aid', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(howDoIIds()).toEqual([['directory-history']])
  })

  it('an office filter reads "Showing {office} only", and Show all clears it', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history?office=7')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(api.directoryHistory).toHaveBeenLastCalledWith(expect.objectContaining({ office_id: 7 }))
    expect(screen.getByText('Showing Sample Hartlemere Clinic only')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByTestId('search').textContent).toBe('')
  })

  it('a failed load says so in plain words, with a way to try again', async () => {
    api.directoryHistory.mockRejectedValue(new Error('HTTP 500: upstream pool timeout'))
    renderAt('/history')
    expect(await screen.findByText('Couldn’t load the directory history. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(/pool timeout/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('a card opens and closes its details', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    const toggle = screen.getByRole('button', { name: /Show details/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: /Hide details/ })).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById('history-detail-evt-1')).not.toBeNull()
  })

  // One page of cards shows no pager ("1–5 of 5"
  // with two dead arrows); more than a page does.
  it('shows the pager only when there is more than one page', async () => {
    api.directoryHistory.mockResolvedValue({ total: 5, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
    cleanup()
    api.directoryHistory.mockResolvedValue({ total: 40, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
  })

  // The office's name is a 44 target on a
  // phone (390, 360 and 390 at 125 % text measured in the browser): its box
  // grows round the words, centred, from 30rem down; a desk keeps the line.
  it("makes the office name's link a 44 target on a phone", async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    const link = (await screen.findByText('Sample Hartlemere Clinic')).closest('a') as HTMLElement
    expect(link).toHaveAttribute('href', '/offices/7')
    expect(link.className.split(' ')).toEqual(expect.arrayContaining(['max-[30rem]:min-h-11', 'inline-flex', 'items-center']))
    // Only a phone grows it: no unprefixed minimum height.
    expect(link.className).not.toMatch(/(^| )min-h-/)
  })

  // A bulk card's reach sits on the place line under
  // the practice name, like every other card's place -- not at the head of
  // the Submitted/Decided line.
  it('a bulk card puts its reach on the place line, not the names line', async () => {
    const site = (id: number) => ({ id, provider_name: 'Sample Hartlemere Clinic', location: `Town ${id}` })
    api.directoryHistory.mockResolvedValue({
      total: 1,
      events: [event({ change_type: 'bulk_update', offices: [1, 2, 3].map(site), office_count: 3 })],
    })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    const reach = screen.getByText('Across three offices')
    expect(reach.parentElement?.textContent).toMatch(/^Sample Hartlemere Clinic\s*Across three offices$/)
    const names = screen.getByText(/Submitted by/).closest('p') as HTMLElement
    expect(names.textContent).not.toMatch(/Across/)
  })
})

// The Change type filter writes a plain word in the address
// bar (`?type=automatic`), never the payload's own name, and still reads an
// old link's `?type=harvest_apply`.
const pickChangeType = (label: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: 'Change type' }))
  fireEvent.click(screen.getByRole('option', { name: label }))
}

describe('Directory history change type in the address bar', () => {
  // jsdom has no scrollIntoView; the open list scrolls its active row with it.
  beforeEach(() => { Element.prototype.scrollIntoView ??= vi.fn() })
  it('writes a plain slug and asks the server for the change type it names', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history')
    await screen.findByText('Sample Hartlemere Clinic')
    pickChangeType('Automatic update')
    expect(screen.getByTestId('search').textContent).toBe('?type=automatic')
    expect(screen.getByTestId('search').textContent).not.toMatch(/harvest/)
    await vi.waitFor(() =>
      expect(api.directoryHistory).toHaveBeenLastCalledWith(expect.objectContaining({ change_type: 'harvest_apply' })))
    pickChangeType('Bulk update')
    expect(screen.getByTestId('search').textContent).toBe('?type=bulk-update')
    pickChangeType('All')
    expect(screen.getByTestId('search').textContent).toBe('')
  })

  it.each([['automatic'], ['harvest_apply']])('reads ?type=%s as the automatic updates', async (slug) => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt(`/history?type=${slug}`)
    await screen.findByText('Sample Hartlemere Clinic')
    expect(api.directoryHistory).toHaveBeenLastCalledWith(expect.objectContaining({ change_type: 'harvest_apply' }))
    expect(screen.getByRole('combobox', { name: 'Change type' })).toHaveTextContent('Automatic update')
  })

  it('an unknown ?type= falls back to every change', async () => {
    api.directoryHistory.mockResolvedValue({ total: 1, events: [event()] })
    renderAt('/history?type=nonsense')
    await screen.findByText('Sample Hartlemere Clinic')
    expect(api.directoryHistory).toHaveBeenLastCalledWith(expect.objectContaining({ change_type: undefined }))
  })
})
