import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import HistoryUndoTab from './HistoryUndoTab'

// Undo history rows name the tab a change was
// made on, by its one name ("Custom fields", "Towns and counties"), and date
// every row the same way ("Saved 25 Sep 2026", day first with the year), never
// a weekday or "Taken".

afterEach(cleanup)

const { api } = vi.hoisted(() => ({ api: { listSnapshots: vi.fn(), restoreSnapshot: vi.fn() } }))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api, ApiError: actual.ApiError }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'u1', role: 'owner' } }),
  hasRole: () => true,
}))

const year = new Date().getFullYear()
const snap = (id: string, action: string, day: string) => ({
  id, action, description: '', created_by: null, created_at: `${year}-${day}T12:00:00Z`,
})

describe('Undo history rows', () => {
  it('names the tab and dates every row one way', async () => {
    api.listSnapshots.mockResolvedValue([
      snap('a', 'custom_column_removed', '09-25'),
      snap('b', 'location_mapping_added', '09-18'),
      snap('c', 'rename_insurance_plan', '09-12'),
      snap('d', 'merge_subspecialties', '09-05'),
      snap('e', 'specialty_merged', '09-04'),
      snap('f', 'pre_restore_safety', '09-03'),
    ])
    render(<HistoryUndoTab />)
    expect(await screen.findByText('Removed in Custom fields')).toBeInTheDocument()
    expect(screen.getByText('Added in Towns and counties')).toBeInTheDocument()
    expect(screen.getByText('Renamed in Insurance')).toBeInTheDocument()
    expect(screen.getByText('Merged in Tags')).toBeInTheDocument()
    expect(screen.getByText('Merged in Specialties')).toBeInTheDocument()
    expect(screen.getByText('Before an undo')).toBeInTheDocument()
    expect(screen.queryByText(/column|mapping|Taken/)).toBeNull()
    const dates = screen.getAllByText(/^Saved (?!points)/).map((el) => el.textContent)
    expect(dates).toHaveLength(6)
    expect(dates[0]).toBe(`Saved 25 Sep ${year}`)
    for (const d of dates) expect(d).toMatch(/^Saved \d{1,2} [A-Z][a-z]{2} \d{4}$/)
    for (const d of dates) expect(d).not.toMatch(/day\b|today|yesterday/i)
  })

  it('says a custom column is a field in the row description too', async () => {
    api.listSnapshots.mockResolvedValue([
      { ...snap('a', 'custom_column_removed', '09-25'), description: 'Removed the “Parking” column' },
    ])
    render(<HistoryUndoTab />)
    expect(await screen.findByText('Removed the “Parking” field')).toBeInTheDocument()
    expect(screen.queryByText(/column/)).toBeNull()
  })

  it('a network failure reads as a plain line, not the browser error', async () => {
    api.listSnapshots.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<HistoryUndoTab />)
    expect(await screen.findByText("Couldn't load the saved points. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('Failed to fetch')).toBeNull()
  })
})
