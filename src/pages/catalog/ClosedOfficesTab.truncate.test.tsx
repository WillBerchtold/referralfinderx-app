import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ClosedOfficesTab from './ClosedOfficesTab'
import type { Office } from '../../lib/types'

/**
 * At 1280 a long Reason must not be cut without an ellipsis or run on into
 * Recorded by. Each Reason line ends in its own ellipsis with the full text on
 * hover, and the office name is never cut.
 */

afterEach(() => {
  cleanup()
  screenWidth.wide = true
})

const REASON = 'Practice merged into a larger group across the river'
const NOTES = 'Folded into Bracklewood Associates of the Paddock Lake Bay region'
const NAME = 'Pellmoor Acupuncture and Integrative Wellness Collaborative'

const office: Office = {
  id: 2,
  provider_name: NAME,
  specialty: 'Acupuncture',
  subspecialty: '',
  location: 'Waukesha',
  region: 'Waukesha County',
  phone: '262-555-0101',
  fax: '',
  new_patients: 'unknown',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: true,
  closure: {
    closed_on: '2026-06-15', reason: REASON, notes: NOTES,
    successor_office_id: null, recorded_by: 'Dana Whitmore', recorded_at: '2026-06-15T00:00:00Z',
  },
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
}

vi.mock('../../lib/api', () => ({
  api: {
    listClosedOffices: vi.fn(() => Promise.resolve([office])),
    proposeReopen: vi.fn(),
  },
}))

vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
// A desk-wide screen: the table, not the list pattern (lib/useTableFit),
// unless a test asks for a phone.
const screenWidth = vi.hoisted(() => ({ wide: true }))
vi.mock('../../lib/useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/useMediaQuery')>()),
  useMediaQuery: () => screenWidth.wide,
}))

describe('ClosedOfficesTab, a long Reason in the table', () => {
  it('ends each Reason line in an ellipsis inside its cell, with the full text on hover', async () => {
    render(<MemoryRouter><ClosedOfficesTab /></MemoryRouter>)
    await screen.findByRole('table')
    const reason = screen.getByText(REASON)
    const notes = screen.getByText(NOTES)
    for (const line of [reason, notes]) {
      // `truncate` = one line, clipped, with an ellipsis, inside the cell's
      // own padding (a block as wide as the cell's content box).
      expect(line.className.split(' ')).toEqual(expect.arrayContaining(['block', 'truncate']))
      expect(line.closest('td')).not.toBeNull()
    }
    // The whole text on hover, and every word still in the page for a
    // screen reader (the cut is only drawn).
    expect(reason).toHaveAttribute('title', REASON)
    expect(notes).toHaveAttribute('title', NOTES)
    expect(reason.textContent).toBe(REASON)
    expect(notes.textContent).toBe(NOTES)
  })

  it('shows the office name in full: it wraps, it is never cut', async () => {
    render(<MemoryRouter><ClosedOfficesTab /></MemoryRouter>)
    await screen.findByRole('table')
    const link = screen.getByRole('link', { name: NAME })
    expect(link.className).toContain('whitespace-normal')
    expect(link.className).not.toMatch(/\btruncate\b/)
  })
})

describe('ClosedOfficesTab, the list pattern', () => {
  it('puts the notes on a line of their own: no "·" left dangling after Recorded by', async () => {
    screenWidth.wide = false
    render(<MemoryRouter><ClosedOfficesTab /></MemoryRouter>)
    const notes = await screen.findByText(NOTES)
    expect(screen.queryByRole('table')).toBeNull()
    expect(notes.className.split(' ')).toEqual(expect.arrayContaining(['block', 'truncate']))
    expect(notes).toHaveAttribute('title', NOTES)
    const line = notes.parentElement as HTMLElement
    expect(line.textContent).toContain('Recorded by')
    expect(line.textContent).not.toContain('·')
  })
})
