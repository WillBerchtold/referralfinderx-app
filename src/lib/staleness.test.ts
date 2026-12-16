import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { render } from '@testing-library/react'
import { StalenessDetail, stalenessOf, verificationPill } from './staleness'
import { ENGINE_VERIFIER } from './history'

/** The visible hint's words, as a reader sees them. */
const detail = (verifiedAt: string | null, verifiedBy: string | null) =>
  render(createElement('p', null, createElement(StalenessDetail, { verifiedAt, verifiedBy }))).container.textContent

// One badge, two kinds of trust behind it: the
// badge reads "Verified" either way; the hint says whether a person rang the
// office or the data hygiene engine filled it, and where the sources are.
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

  it('says an engine fill is a fill , with no pointer to sources', () => {
    const s = stalenessOf(today, ENGINE_VERIFIER)
    expect(s.label.startsWith('Verified ')).toBe(true)
    expect(detail(today, ENGINE_VERIFIER)).toBe('Filled by the ReferralFinderX data hygiene engine today.')
  })

  it('reads a person who shares a tool\'s name ("Corvale") as a person, not the engine', () => {
    expect(detail(today, 'Corvale')).toBe('Checked by Corvale today.')
    expect(detail(today, 'Corvale')).not.toEqual(detail(today, ENGINE_VERIFIER))
  })

  it('reads an older API\'s "Harvest pipeline" as the engine', () => {
    expect(detail(today, 'Harvest pipeline')).toEqual(detail(today, ENGINE_VERIFIER))
  })

  it('keeps the wording when the fill has aged into the reconfirm tier', () => {
    const fourMonthsAgo = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString()
    const s = stalenessOf(fourMonthsAgo, ENGINE_VERIFIER)
    expect(s.intent).toBe('pending')
    expect(s.label.startsWith('Reconfirm ')).toBe(true)
    expect(detail(fourMonthsAgo, ENGINE_VERIFIER)).toBe('Last filled by the ReferralFinderX data hygiene engine 4 months ago. Worth reconfirming.')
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
    expect(verificationPill(ago(89), ENGINE_VERIFIER)).toEqual({ intent: 'accepted', word: 'Verified' })
  })

  it('asks for a reconfirmation in the middle tier', () => {
    expect(verificationPill(ago(120), ENGINE_VERIFIER)).toEqual({ intent: 'pending', word: 'Reconfirm' })
  })

  it('calls a long-stale record unconfirmed', () => {
    expect(verificationPill(ago(400), 'Dana Whitmore')).toEqual({ intent: 'declined', word: 'Unconfirmed' })
  })

  it('is nothing at all when nobody has ever checked', () => {
    expect(verificationPill(null, null)).toBeNull()
    expect(verificationPill(null, 'Dana Whitmore')).toBeNull()
  })
})
