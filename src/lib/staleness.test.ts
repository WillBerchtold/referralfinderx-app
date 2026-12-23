import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { render } from '@testing-library/react'
import { StalenessDetail, stalenessOf, verificationPill } from './staleness'

/** The visible hint's words, as a reader sees them. */
const detail = (verifiedAt: string | null, verifiedBy: string | null) =>
  render(createElement('p', null, createElement(StalenessDetail, { verifiedAt, verifiedBy }))).container.textContent

// The badge reads "Verified"; the hint names the person who checked.
//
// The intent speaks the pill vocabulary -- accepted / pending /
// declined for the three verified tiers, unknown for a record nobody has
// asked about -- because a record's trust is a status it reports, not a
// notice about how to read it.
describe('stalenessOf', () => {
  const today = new Date().toISOString()

  it('names the person who checked', () => {
    const s = stalenessOf(today, 'Dana Whitmore')
    expect(s.intent).toBe('accepted')
    expect(s.label.startsWith('Verified ')).toBe(true)
    expect(detail(today, 'Dana Whitmore')).toBe('Checked by Dana Whitmore today.')
  })

  it('names nobody for a check no person made, under every name an API has sent', () => {
    for (const by of ['ReferralFinderX (automatic)', 'ReferralFinderX data hygiene engine', 'Harvest pipeline']) {
      expect(detail(today, by), by).toBe('Checked today.')
    }
  })

  it('asks for a reconfirmation once the check is four months old', () => {
    const fourMonthsAgo = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString()
    const s = stalenessOf(fourMonthsAgo, 'Dana Whitmore')
    expect(s.intent).toBe('pending')
    expect(s.label.startsWith('Reconfirm ')).toBe(true)
    expect(detail(fourMonthsAgo, 'Dana Whitmore')).toBe('Last checked by Dana Whitmore 4 months ago. Worth reconfirming.')
  })

  it('treats a year-old check as unconfirmed', () => {
    const lastYear = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString()
    const s = stalenessOf(lastYear, 'Dana Whitmore')
    expect(s.intent).toBe('declined')
    expect(s.label.startsWith('Unconfirmed ')).toBe(true)
  })

  it('says nobody when nobody is recorded', () => {
    expect(detail(today, null)).toBe('Checked today.')
    expect(stalenessOf(null, null).label).toBe('Never verified')
    expect(stalenessOf(null, null).intent).toBe('unknown')
  })
})

// The header pill is a claim about trust, so an unchecked record makes none:
// the footer's stamp says "Not yet verified" instead.
describe('verificationPill', () => {
  const today = new Date().toISOString()
  const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  it('is a single accepted word while the check is fresh', () => {
    expect(verificationPill(today, 'Dana Whitmore')).toEqual({ intent: 'accepted', word: 'Verified' })
    expect(verificationPill(ago(89), null)).toEqual({ intent: 'accepted', word: 'Verified' })
  })

  it('asks for a reconfirmation in the middle tier', () => {
    expect(verificationPill(ago(120), 'Dana Whitmore')).toEqual({ intent: 'pending', word: 'Reconfirm' })
  })

  it('calls a long-stale record unconfirmed', () => {
    expect(verificationPill(ago(400), 'Dana Whitmore')).toEqual({ intent: 'declined', word: 'Unconfirmed' })
  })

  it('is nothing at all when nobody has ever checked', () => {
    expect(verificationPill(null, null)).toBeNull()
    expect(verificationPill(null, 'Dana Whitmore')).toBeNull()
  })
})
