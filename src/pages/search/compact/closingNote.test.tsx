import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CompactOffice } from '../../../lib/compactResults'
import OfficeRow from './OfficeRow'
import OfficeCard from './OfficeCard'
import { PhoneFaceContext } from './phoneFace'
import { closingWords } from './faceParts'

/**
 * An open office whose closing is scheduled for a later day says "Closing
 * 15 Nov" on its result face, in a small muted line (the specialist note's
 * style): no column, the name never cut for it.
 */

// 60 characters: the worst-case name the fixture carries beside the note.
const NAME = 'Pellmoor River Pediatric Pulmonology and Sleep Medicine Care'

const office: CompactOffice = {
  id: 40, source: 'row', label: NAME, fullName: NAME,
  town: 'Caledonia', rowTown: 'Caledonia', cardWhere: 'Caledonia', phone: '262-555-0157', phoneHref: 'tel:+12625550157',
  fax: '920-555-0157', np: { tone: 'no', word: 'Not taking' }, ages: null, spanish: false, peopleCount: null, faces: [],
  groupName: '', specialties: [{ name: 'Pulmonology', main: true }], rowPlace: 'Caledonia', verifiedAt: null,
  verifiedBy: null, insurance: null, spanishAnswer: null, tagNames: [], node: null, place: null, row: null, facts: null,
  closingOn: '2026-11-15',
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const renderFace = (face: 'row' | 'card' | 'phone', o: CompactOffice = office) =>
  render(
    <MemoryRouter>
      <PhoneFaceContext.Provider value={face === 'phone'}>
        {face === 'row'
          ? <OfficeRow office={o} open={false} onToggle={() => {}} onCopy={() => {}} details={null} />
          : <OfficeCard office={o} open={false} onToggle={() => {}} onCopy={() => {}} details={null} />}
      </PhoneFaceContext.Provider>
    </MemoryRouter>,
  )

const note = (c: HTMLElement) => c.querySelector('[data-closing-note]') as HTMLElement | null

describe('closingWords', () => {
  it('says the day and short month, the year only when not this year', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-28T15:00:00Z'))
    expect(closingWords('2026-11-15')).toBe('Closing 15 Nov')
    expect(closingWords('2027-01-04')).toBe('Closing 4 Jan 2027')
  })

  it('reads the stored day as a calendar day, never shifted through UTC', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-28T15:00:00Z'))
    // "2026-11-01" read as UTC midnight is 31 Oct west of Greenwich.
    expect(closingWords('2026-11-01')).toBe('Closing 1 Nov')
  })
})

describe('the note on each result face', () => {
  it('the List row: its own last line in the name cell, the name whole and first', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-28T15:00:00Z'))
    const { container } = renderFace('row')
    const line = note(container)!
    expect(line.textContent).toBe('Closing 15 Nov')
    const cell = container.querySelector('.cr-c-namebox') as HTMLElement
    expect(cell.contains(line)).toBe(true)
    expect(cell.className).toContain('has-[[data-closing-note]]:flex-wrap')
    expect(line.className).toContain('basis-full')
    expect(line.className).toContain('order-last')
    // The name keeps its full words and is never cut for the note.
    const heading = container.querySelector('.cr-c-name') as HTMLElement
    expect(heading).toHaveAttribute('title', NAME)
    expect(heading.textContent).toContain(NAME)
    expect(heading.contains(line)).toBe(false)
    // The row's small muted style, read out where it stands, no new column.
    expect(line.className).toContain('text-[length:var(--fs-13)]')
    expect(line.className).toContain('text-[var(--ds-color-muted)]')
    expect(line).not.toHaveAttribute('aria-hidden')
    expect(container.querySelectorAll('.cr-oline > *').length).toBe(renderedColumns())
  })

  it('the desk card: its own line, after the specialty line', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-28T15:00:00Z'))
    const { container } = renderFace('card')
    const line = note(container)!
    expect(line.textContent).toBe('Closing 15 Nov')
    expect(line.closest('.cr-k-spt')).toBeNull()
    expect(container.querySelector('.cr-k-name')?.contains(line)).toBe(false)
  })

  it('the phone card: under the subtitle, read out once with the name', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-28T15:00:00Z'))
    const { container } = renderFace('phone')
    const line = note(container)!
    expect(line.textContent).toBe('Closing 15 Nov')
    expect(line).toHaveClass('col-start-2')
    expect(line).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('link', { name: `${NAME}, Caledonia, Closing 15 Nov` })).toBeInTheDocument()
  })

  it('draws nothing for an office with no closing day, on any face', () => {
    const none = { ...office, closingOn: null }
    for (const face of ['row', 'card', 'phone'] as const) {
      expect(note(renderFace(face, none).container)).toBeNull()
      cleanup()
    }
  })
})

/** The row's columns without the note: the same count as a row with none. */
function renderedColumns(): number {
  const { container } = render(
    <MemoryRouter>
      <OfficeRow office={{ ...office, closingOn: null }} open={false} onToggle={() => {}} onCopy={() => {}} details={null} />
    </MemoryRouter>,
  )
  const n = container.querySelectorAll('.cr-oline > *').length
  return n
}
