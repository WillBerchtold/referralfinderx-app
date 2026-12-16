import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import RecordHeader, { recordMetaLine } from './RecordHeader'
import type { Office } from '../lib/types'

/**
 * The drawer's subtitle line: from two
 * specialties it names the list, as drawn — never specialty + subspecialty.
 */
const office = (over: Partial<Office>): Office =>
  ({
    id: 1,
    provider_name: 'Hollowmere Cancer Center',
    specialty: 'Hematology',
    subspecialty: 'Medical Oncology',
    location: 'Waukesha',
    region: 'Waukesha',
    ...over,
  }) as Office

describe('recordMetaLine', () => {
  it('names the specialties list from two, as drawn', () => {
    expect(
      recordMetaLine(
        office({
          specialties: [
            { name: 'Hematology', main: true },
            { name: 'Oncology', main: false },
          ],
        }),
      ),
    ).toBe('Hematology · Oncology · Waukesha')
  })

  it('reads one specialty beside its subspecialty, as today', () => {
    expect(recordMetaLine(office({}))).toBe('Hematology · Medical Oncology · Waukesha')
  })

  it('an office with only its text reads as today', () => {
    expect(recordMetaLine(office({ specialty: 'Cardiology', subspecialty: '' }))).toBe(
      'Cardiology · Waukesha',
    )
  })

  // A county that only repeats the town is dropped
  // ("Waukesha, Waukesha" reads as a stutter); a different one stays.
  it('drops the region when it equals the town, whatever the case or spacing', () => {
    expect(recordMetaLine(office({ subspecialty: '', region: 'Waukesha' }))).toBe('Hematology · Waukesha')
    expect(recordMetaLine(office({ subspecialty: '', region: ' WAUKESHA ' }))).toBe('Hematology · Waukesha')
    expect(recordMetaLine(office({ subspecialty: '', location: 'waukesha', region: 'Waukesha' }))).toBe('Hematology · waukesha')
  })

  it('keeps a region that differs from the town', () => {
    expect(recordMetaLine(office({ subspecialty: '', location: 'Caledonia', region: 'Racine' }))).toBe('Hematology · Caledonia, Racine')
    expect(recordMetaLine(office({ subspecialty: '', location: 'Brookfield', region: 'Waukesha' }))).toBe('Hematology · Brookfield, Waukesha')
  })
})

describe('RecordHeader meta line', () => {
  afterEach(cleanup)

  // At 390 with 125 % text the line must not break inside a name
  // ("Orthopedic / Rehab"). Each part is one unbroken piece, so the line
  // breaks only between parts. The dot leads the fact
  // after it (every part carries one, and the line's clip cuts the lead of
  // whichever part starts a line), so no line ends or starts on a dot.
  it('breaks only between parts, with each dot kept with the fact after it', () => {
    render(<RecordHeader office={office({ specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab', location: 'Caledonia', region: 'Racine' })} />)
    const parts = [...document.querySelectorAll('[data-record-meta] > span.inline-block')]
    expect(parts.map((el) => el.textContent)).toEqual(['·Physical Therapy', '·Orthopedic Rehab', '·Caledonia, Racine'])
    for (const el of parts) {
      expect(el).toHaveClass('max-w-full')
      expect(el.firstElementChild).toHaveAttribute('data-sep')
      expect(el.firstElementChild).toHaveAttribute('aria-hidden', 'true')
      expect(el.textContent?.endsWith('·')).toBe(false)
    }
    const line = screen.getByText('Caledonia, Racine').closest('p') as HTMLElement
    expect(line).toHaveClass('overflow-x-clip')
    expect(line.querySelector('[data-record-meta]')).toHaveClass('-ml-[0.55em]')
  })
})

describe('RecordHeader head', () => {
  afterEach(cleanup)

  it('renders the name at the level it is given: h2 by default, h1 on its own page', () => {
    const { unmount } = render(<RecordHeader office={office({})} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Hollowmere Cancer Center' })).toBeInTheDocument()
    unmount()
    render(<RecordHeader office={office({})} level={1} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Hollowmere Cancer Center' })).toBeInTheDocument()
  })

  it('sets what the office does in ink and the place in the muted ink, with no kicker over the name', () => {
    render(<RecordHeader office={office({ specialty: 'Physical Therapy', subspecialty: 'Orthopedic Rehab', location: 'Caledonia', region: 'Racine' })} />)
    const parts = [...document.querySelectorAll('[data-record-meta] > span.inline-block')]
    expect(parts.map((el) => el.classList.contains('font-medium'))).toEqual([true, true, false])
    expect(screen.queryByText('Office')).toBeNull()
  })

  it('drops a county that is only the town, for one place line', () => {
    expect(recordMetaLine(office({ subspecialty: '', location: 'Waukesha', region: 'Waukesha County' }))).toBe('Hematology · Waukesha')
    expect(recordMetaLine(office({ subspecialty: '', location: 'Caledonia', region: 'Racine County' }))).toBe('Hematology · Caledonia, Racine County')
  })
})
