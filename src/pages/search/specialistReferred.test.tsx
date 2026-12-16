import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CompactOffice } from '../../lib/compactResults'
import { recordNoteLines, referralOf, specialistNoteLookup, specialistNotes, SpecialistNotesContext } from './specialistReferred'
import { SpecPlace } from './compact/faceParts'
import OfficeCard from './compact/OfficeCard'
import { PhoneFaceContext } from './compact/phoneFace'

/**
 * "Usually referred by a specialist (...)". The
 * API's field is read, never re-derived; the note shows in the result row's
 * specialty line, quietly, and stays in its hover words and read-out words.
 */

const NOTE = 'Usually referred by a specialist (ophthalmology or neurology)'
const NEURO = { value: 'Neuro-ophthalmology', count: 2, id: 41, specialist_referred: { referred_by: 'ophthalmology or neurology', note: NOTE } }
const RADIATION = {
  value: 'Radiation Oncology', count: 1, id: 42,
  specialist_referred: { referred_by: 'oncology or a cancer surgeon', note: 'Usually referred by a specialist (oncology or a cancer surgeon)' },
}
const CARDIO = { value: 'Cardiology', count: 9, id: 7, specialist_referred: null }

afterEach(() => cleanup())

describe('referralOf', () => {
  it('reads the API field as sent', () => {
    expect(referralOf(NEURO)).toEqual({ referred_by: 'ophthalmology or neurology', note: NOTE })
  })

  it('reads no note from null, an absent field, or a malformed one', () => {
    expect(referralOf(CARDIO)).toBeNull()
    expect(referralOf({ value: 'Cardiology' })).toBeNull()
    expect(referralOf({ specialist_referred: { referred_by: 'x' } })).toBeNull()
    expect(referralOf({ specialist_referred: { note: '   ' } })).toBeNull()
    expect(referralOf({ specialist_referred: 'Usually referred' })).toBeNull()
    expect(referralOf(null)).toBeNull()
  })
})

describe('specialistNoteLookup', () => {
  const lookup = specialistNoteLookup([CARDIO, NEURO], [RADIATION])

  it('matches a catalog row by its id first', () => {
    expect(lookup('Some other name', 41)).toBe(NOTE)
  })

  it('matches by name, ignoring case and the edges', () => {
    expect(lookup('neuro-ophthalmology')).toBe(NOTE)
    expect(lookup('  NEURO-OPHTHALMOLOGY ')).toBe(NOTE)
    expect(lookup('Radiation Oncology')).toBe(RADIATION.specialist_referred.note)
  })

  it('finds nothing for a specialty the API did not mark, or an empty catalog', () => {
    expect(lookup('Cardiology', 7)).toBeNull()
    expect(lookup('Neuro Ophthalmology')).toBeNull()
    expect(specialistNoteLookup([], null, undefined)('Neuro-ophthalmology')).toBeNull()
  })
})

describe('specialistNotes', () => {
  const lookup = specialistNoteLookup([NEURO])

  it("prefers the specialty object's own field, then the page's lookup, one line per note", () => {
    const own = { name: 'Electrophysiology', main: false, specialist_referred: { referred_by: 'cardiology', note: 'Usually referred by a specialist (cardiology)' } }
    const notes = specialistNotes([{ name: 'Cardiology', main: true }, own, { name: 'Neuro-ophthalmology', main: false }, { name: 'neuro-ophthalmology', main: false }], lookup)
    expect(notes).toEqual([
      { name: 'Electrophysiology', note: 'Usually referred by a specialist (cardiology)' },
      { name: 'Neuro-ophthalmology', note: NOTE },
    ])
  })
})

describe('the result row (SpecPlace)', () => {
  const renderRow = (names: { name: string; main: boolean }[]) =>
    render(
      <SpecialistNotesContext.Provider value={specialistNoteLookup([NEURO, CARDIO])}>
        <SpecPlace specialties={names} place="Waukesha" />
      </SpecialistNotesContext.Provider>,
    )

  it('draws the note as its own small muted line under the name, and keeps it in the hover and read-out words', () => {
    const { container } = renderRow([{ name: 'Neuro-ophthalmology', main: true }])
    const note = container.querySelector('[data-specialist-note]') as HTMLElement
    expect(note).not.toBeNull()
    expect(note.textContent).toBe(NOTE)
    // Quiet: no icon; small and muted.
    expect(note.querySelector('svg')).toBeNull()
    expect(note.className).toContain('text-[var(--ds-color-muted)]')
    expect(note.className).toContain('text-[length:var(--fs-13)]')
    // Its own line, after everything else in the cell: never inside the
    // specialty's one-line forms, which a fit hides (short) or clips (full).
    expect(note.className).toContain('basis-full')
    expect(note.className).toContain('order-last')
    expect(note.closest('.cr-sp')).toBeNull()
    expect(note.className).not.toMatch(/hidden/)
    expect(container.querySelector('.cr-sp-full')?.textContent).toBe('Neuro-ophthalmology')
    // Never in the short form: that form is the name and its count only.
    expect(container.querySelector('.cr-sp-short')?.textContent).toBe('Neuro-ophthalmology')
    expect(container.querySelector('.cr-sp')).toHaveAttribute('title', `Neuro-ophthalmology. ${NOTE}`)
    expect(screen.getByText(`, Neuro-ophthalmology, ${NOTE},`)).toHaveClass('sr-only')
    // A narrow list draws the sub line as a flex line: it may wrap for the note.
    expect(container.querySelector('.cr-c-sub')).toHaveClass('flex-wrap')
  })

  it('draws nothing more for a specialty the API did not mark', () => {
    const { container } = renderRow([{ name: 'Cardiology', main: true }])
    expect(container.querySelector('[data-specialist-note]')).toBeNull()
    expect(container.querySelector('.cr-sp')).toHaveAttribute('title', 'Cardiology')
  })

  it('outside Search (no lookup) a row reads exactly as before', () => {
    const { container } = render(<SpecPlace specialties={[{ name: 'Neuro-ophthalmology', main: true }]} place="Waukesha" />)
    expect(container.querySelector('[data-specialist-note]')).toBeNull()
  })
})

/**
 * The note is shown, not hidden, on the
 * desk card (Cards at 1920) and the phone card (390) as on the List row: its
 * own muted 13 line under the specialty line, never only in the hover words
 * or the screen reader's.
 */
describe('the cards (desk Cards and the phone card)', () => {
  const office: CompactOffice = {
    id: 31, source: 'place', label: 'Nantlemere Neuro-Eye Institute', fullName: 'Nantlemere Neuro-Eye Institute',
    town: 'Waukesha', rowTown: 'Waukesha', cardWhere: 'Waukesha', phone: '262-555-0155', phoneHref: 'tel:+12625550155',
    fax: '920-555-0155', np: { tone: 'ok', word: 'Taking' }, ages: null, spanish: false, peopleCount: 0, faces: [],
    groupName: '', specialties: [{ name: 'Neuro-ophthalmology', main: true }], rowPlace: 'Waukesha', verifiedAt: null,
    verifiedBy: null, insurance: null, spanishAnswer: null, tagNames: [], node: null, place: null, row: null, facts: null,
  }
  const renderCard = (phone: boolean, o: CompactOffice = office) =>
    render(
      <MemoryRouter>
        <SpecialistNotesContext.Provider value={specialistNoteLookup([NEURO, CARDIO])}>
          <PhoneFaceContext.Provider value={phone}>
            <OfficeCard office={o} open={false} onToggle={() => {}} onCopy={() => {}} details={null} />
          </PhoneFaceContext.Provider>
        </SpecialistNotesContext.Provider>
      </MemoryRouter>,
    )
  const expectShownLine = (container: HTMLElement, spt: string) => {
    const note = container.querySelector('[data-specialist-note]') as HTMLElement
    expect(note).not.toBeNull()
    expect(note.textContent).toBe(NOTE)
    // Shown: no sr-only box round it, no hiding class, no hover-only state.
    expect(note.closest('.sr-only')).toBeNull()
    expect(note.className).not.toMatch(/\b(sr-only|hidden|invisible|opacity-0)\b/)
    expect(note.hidden).toBe(false)
    // Its own line under the specialty line, not inside its one-line box.
    expect(note.closest(spt)).toBeNull()
    expect(note.previousElementSibling).toHaveClass(spt.slice(1))
    expect(note.className).toContain('block')
    // Quietly: 13, the muted ink, no icon.
    expect(note.className).toContain('text-[length:var(--fs-13)]')
    expect(note.className).toContain('text-[var(--ds-color-muted)]')
    expect(note.querySelector('svg')).toBeNull()
    // Read out once (the face's own sr-only words), so the line is hidden from the reader.
    expect(note).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector(`${spt} .sr-only`)?.textContent).toBe(`, ${NOTE}`)
  }

  it('the desk card (Cards, 1920) draws the note as its own muted line under the specialty line', () => {
    const { container } = renderCard(false)
    expect(container.querySelector('.cr-ocard')).not.toBeNull()
    expectShownLine(container, '.cr-k-spt')
  })

  it('the phone card (390) draws it too, in the name column under the subtitle', () => {
    const { container } = renderCard(true)
    expect(container.querySelector('.cr-pc')).not.toBeNull()
    expectShownLine(container, '.cr-pc-spt')
    expect(container.querySelector('[data-specialist-note]')).toHaveClass('col-start-2')
  })

  it('a card for a specialty the API did not mark draws no extra line', () => {
    const cardio = { ...office, specialties: [{ name: 'Cardiology', main: true }] }
    expect(renderCard(false, cardio).container.querySelector('[data-specialist-note]')).toBeNull()
    cleanup()
    expect(renderCard(true, cardio).container.querySelector('[data-specialist-note]')).toBeNull()
  })
})

describe('recordNoteLines (the record heads)', () => {
  const lookup = specialistNoteLookup([NEURO, CARDIO])
  it('says the bare note for a record that reads one name', () => {
    expect(recordNoteLines({ specialty: 'Neuro-ophthalmology' }, lookup)).toEqual([NOTE])
  })
  it('names the specialty or tag when the record reads more than one, and matches a tag', () => {
    expect(recordNoteLines({ specialties: [{ name: 'Ophthalmology', main: true }], subspecialty: 'Neuro-ophthalmology, Glaucoma' }, lookup))
      .toEqual([`Neuro-ophthalmology: ${NOTE}`])
  })
  it('says nothing for a record with no marked name', () => {
    expect(recordNoteLines({ specialty: 'Cardiology', subspecialty: '' }, lookup)).toEqual([])
  })
})
