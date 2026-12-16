import { afterEach, describe, it, expect } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import VerifiedPanel from './VerifiedPanel'
import { ledgerKey, sameValue, takenValues, typedOf, typedWords } from '../lib/verifyTake'
import type { ChangeRequestVerification, VerificationField } from '../lib/types'

// A typed answer prints in
// words and matches a reported value that says the same; `specialty.<i>` reads
// what the request typed from its payload; every panel grid names its one
// column; a tick box's name reads the value as the row shows it ("&", never
// "&amp;"). Every name here is synthetic.

afterEach(cleanup)

const returned = (fields: VerificationField[]): ChangeRequestVerification => ({
  state: 'returned', checked_at: '2026-10-15T14:05:00Z', credit_date: '2026-10-15', late: false, fields,
} as ChangeRequestVerification)

describe('typedWords / sameValue', () => {
  it('prints a stored answer in words, never the token', () => {
    expect(typedWords('new_patients', 'declined')).toBe('Not taking new patients')
    expect(typedWords('new_patients', 'accepted')).toBe('Taking new patients')
    expect(typedWords('spanish', 'accepted')).toBe('Speaks Spanish')
    expect(typedWords('insurance.Sample Plan', 'declined')).toBe('Doesn’t accept')
    expect(typedWords('phone', 'accepted')).toBe('accepted')
  })
  it('compares a reported value in words with the typed token', () => {
    expect(sameValue('new_patients', 'Not taking new patients', 'declined')).toBe(true)
    expect(sameValue('new_patients', 'Not taking new patients', 'accepted')).toBe(false)
    expect(sameValue('insurance.Sample Plan', "Doesn't accept Sample Plan", 'declined')).toBe(true)
  })
})

describe('specialty.<i> and the request payload', () => {
  const f = (i: number): VerificationField => ({ field: `specialty.${i}`, status: 'verified', value: 'Endocrinology' } as VerificationField)
  it('reads the single specialty, or the list item', () => {
    expect(typedOf(f(0), { specialty: 'Cardiology' })).toBe('Cardiology')
    expect(typedOf(f(1), { specialties: ['Cardiology', 'Neurology'] })).toBe('Neurology')
    expect(typedOf(f(1), { specialty: 'Cardiology' })).toBeNull()
  })
  it('a taken differing specialty lands on the ledger row the payload has', () => {
    expect(ledgerKey('specialty.0', { specialty: 'Cardiology' })).toBe('specialty')
    expect(ledgerKey('specialty.2', { specialties: ['a', 'b', 'c'] })).toBe('specialties.2')
    const v = returned([f(0)])
    expect(takenValues('add_office', v, {}, { specialty: 'Cardiology' })).toEqual({ specialty: 'Endocrinology' })
  })
  it('a new office says what the request typed under a found specialty that differs', () => {
    render(<VerifiedPanel verification={returned([f(0)])} typed={{ specialty: 'Cardiology' }} changeType="add_office" onTake={() => {}} />)
    expect(screen.getByText(/This request says/)).toHaveTextContent('This request says Cardiology')
  })
})

describe('the panel\'s values and grids', () => {
  it('a reported value that agrees with the change says "Matches this change."; one that does not says what it says', () => {
    const { unmount } = render(
      <VerifiedPanel
        verification={returned([{ field: 'new_patients', status: 'clinic_reported', value: 'Not taking new patients', reported_month: '2026-09' } as VerificationField])}
        typed={{ new_patients: 'declined' }}
      />,
    )
    expect(screen.getByText('Matches this change.')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/declined|accepted/)
    unmount()
    render(
      <VerifiedPanel
        verification={returned([{ field: 'new_patients', status: 'clinic_reported', value: 'Not taking new patients', reported_month: '2026-09' } as VerificationField])}
        typed={{ new_patients: 'accepted' }}
      />,
    )
    expect(screen.queryByText('Matches this change.')).toBeNull()
    expect(screen.getByText('This change says Taking new patients.')).toBeInTheDocument()
  })

  it('a not-confirmed answer prints the typed answer in words', () => {
    render(<VerifiedPanel verification={returned([{ field: 'spanish', status: 'could_not_verify', value: '' } as VerificationField])} typed={{ spanish: 'accepted' }} />)
    expect(screen.getByText('This change says Speaks Spanish.')).toBeInTheDocument()
  })

  it('every grid in the panel names its one column', () => {
    render(
      <VerifiedPanel
        verification={returned([
          { field: 'provider_name', status: 'verified', value: 'Quenby &amp; Pellacourt Endocrinology' } as VerificationField,
          { field: 'fax', status: 'verified', value: '262-555-0143' } as VerificationField,
          { field: 'clinicians', status: 'verified', value: 'Sample Person' } as VerificationField,
        ])}
        typed={{ provider_name: 'Quenby & Pellacourt Endocrinology', fax: '262-555-0148' }}
        changeType="add_office"
        onTake={() => {}}
      />,
    )
    const grids = [...document.querySelectorAll<HTMLElement>('section[aria-label="Verification"], section[aria-label="Verification"] *')]
      .filter((el) => /(^|\s)grid(\s|$)/.test(el.className))
    expect(grids.length).toBeGreaterThan(0)
    for (const g of grids) {
      if (g.tagName === 'LI') continue // a row: its own `ROW` grid
      expect(g.className).toMatch(/grid-cols-\[minmax\(0,1fr\)\]/)
    }
  })

  it('a tick box is named with the value as the row shows it ("&")', () => {
    render(
      <VerifiedPanel
        verification={returned([{ field: 'provider_name', status: 'verified', value: 'Quenby &amp; Pellacourt Endocrinology' } as VerificationField])}
        typed={{ provider_name: 'Quenby & Pellacourt Endocrinology' }}
        changeType="add_office"
        onTake={() => {}}
      />,
    )
    expect(screen.getByRole('checkbox', { name: 'Use Office name: Quenby & Pellacourt Endocrinology' })).toBeInTheDocument()
    const row = document.querySelector('[data-verify-field="provider_name"]') as HTMLElement
    expect(within(row).getByText('Quenby & Pellacourt Endocrinology', { selector: '.av-f-value' })).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('&amp;amp;')
    // same name typed: no "This request says"
    expect(screen.queryByText(/This request says/)).toBeNull()
  })
})
