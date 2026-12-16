import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import VerifiedPanel from './VerifiedPanel'
import type { ChangeRequestVerification } from '../lib/types'
import { BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, bannedHits, flat, readStrings } from '../test/autoverifyKit'

// The reviewer's Verification box for a job the engine had nothing to compare
// (`verification.unchecked: true`, sent by the API with `late: false` and no
// reason code).
//
// Contract assumed:
//   verification: { state, checked_at: null, credit_date: null, late: false,
//                   unchecked: true, fields: [] }
//   `state` is whatever the API stores for it (for example "needs_person"); the
//   panel keys on `unchecked`, never on the state word.
//
// The sender's line (StateLine in ReviewQueue) is in ReviewQueue.uncheckedSites.test.tsx.
// Every name here is fictional.

afterEach(cleanup)

const NOT_CHECKED = 'Not checked'
const NOT_CHECKED_HINT = 'There was nothing the engine could compare this with yet. You can approve it as it is.'
const LATE = 'Not checked yet'
const LATE_HINT = 'The check did not come back in time. You can approve it as it is.'

type V = ChangeRequestVerification & Record<string, unknown>
const unchecked = (over: Record<string, unknown> = {}): V => ({
  state: 'needs_person', checked_at: null, credit_date: null, late: false, unchecked: true, fields: [], ...over,
}) as V

const panel = () => screen.getByLabelText('Verification')

describe('the Verification box for an unchecked job', () => {
  it('says "Not checked" and the new sentence, in the live .av-wait without is-late', () => {
    render(<VerifiedPanel verification={unchecked()} />)
    const wait = within(panel()).getByText(NOT_CHECKED)
    expect(wait.closest('.av-wait')).not.toBeNull()
    expect(panel().querySelector('.av-wait.is-late')).toBeNull()
    expect(flat(panel().querySelector('p.hint'))).toBe(NOT_CHECKED_HINT)
    expect(within(panel()).queryByText(LATE)).toBeNull()
    expect(within(panel()).queryByText('Being checked')).toBeNull()
  })

  it('the state hook cl-unchecked is on the line and the icon is the muted info-circle, not the clock', () => {
    render(<VerifiedPanel verification={unchecked()} />)
    const wait = panel().querySelector('.av-wait') as HTMLElement
    expect(wait.classList.contains('cl-unchecked')).toBe(true)
    const use = wait.querySelector('.av-ico use') as Element
    expect(use.getAttribute('href')).toBe('#i-info-circle')
  })

  it('the same words whatever state word the API stores for it', () => {
    for (const state of ['needs_person', 'unchecked']) {
      const { unmount } = render(<VerifiedPanel verification={unchecked({ state })} />)
      expect(within(panel()).getByText(NOT_CHECKED), state).toBeInTheDocument()
      expect(flat(panel().querySelector('p.hint')), state).toBe(NOT_CHECKED_HINT)
      unmount()
    }
  })

  it('late still shows the late words, the clock icon and is-late (real lateness is kept)', () => {
    render(<VerifiedPanel verification={{ state: 'checking', checked_at: null, credit_date: null, late: true, fields: [] }} />)
    const wait = within(panel()).getByText(LATE).closest('.av-wait') as HTMLElement
    expect(wait.classList.contains('is-late')).toBe(true)
    expect(wait.classList.contains('cl-unchecked')).toBe(false)
    expect(flat(panel().querySelector('p.hint'))).toBe(LATE_HINT)
    expect(within(panel()).queryByText(NOT_CHECKED)).toBeNull()
    expect(wait.querySelector('.av-ico use')?.getAttribute('href')).toBe('#i-clock')
  })

  it('a job with unchecked true is never shown late, even if a server also sent late true', () => {
    render(<VerifiedPanel verification={unchecked({ late: true })} />)
    expect(within(panel()).getByText(NOT_CHECKED)).toBeInTheDocument()
    expect(within(panel()).queryByText(LATE)).toBeNull()
    expect(panel().querySelector('.is-late')).toBeNull()
  })

  it('a checked job (fields back) is untouched by the new state: no "Not checked" box', () => {
    render(<VerifiedPanel verification={{
      state: 'returned', checked_at: '2026-10-16T18:05:00Z', credit_date: '2026-10-16', late: false,
      fields: [{ field: 'phone', status: 'verified', value: '262-555-0120', typed: '262-555-0120' }],
    } as ChangeRequestVerification} />)
    expect(screen.queryByText(NOT_CHECKED)).toBeNull()
    expect(within(panel()).getByText('262-555-0120')).toBeInTheDocument()
  })
})

describe('the panel shows no lead key: a lead is never an office field, and sources stay on the server', () => {
  const LEAKS = {
    group_name: 'LEAK-GROUP-NAME-5150',
    group_website: 'https://leak-group-5150.example/offices',
    same_group_office_id: 4242,
    found_master_id: 777,
    source_url: 'https://leak-source-5150.example/page',
    quote: 'LEAK-QUOTE-5150',
    leads: [{ kind: 'website', value: 'https://leak-lead-5150.example', quote: 'LEAK-LEAD-QUOTE-5150' }],
  }

  it('an unchecked job that carries lead keys and leads draws none of them', () => {
    render(<VerifiedPanel verification={unchecked(LEAKS)} typed={{ phone: '262-555-0120', group_name: 'LEAK-TYPED-GROUP-5150' }} />)
    const html = panel().outerHTML
    for (const leak of ['LEAK-GROUP-NAME-5150', 'leak-group-5150', '4242', 'leak-source-5150', 'LEAK-QUOTE-5150', 'leak-lead-5150', 'LEAK-LEAD-QUOTE-5150', 'LEAK-TYPED-GROUP-5150']) {
      expect(html, leak).not.toContain(leak)
    }
    expect(html).not.toMatch(/group_name|group_website|same_group_office_id|found_master_id/)
  })

  it('a stray lead-key entry in fields[] is not drawn as a row, a label or a take', () => {
    const strays = ['group_name', 'group_website', 'same_group_office_id'].map((field) => (
      { field, status: 'verified', value: 'LEAK-FIELD-5150', typed: 'LEAK-FIELD-5150' }))
    render(<VerifiedPanel
      verification={{
        state: 'returned', checked_at: '2026-10-16T18:05:00Z', credit_date: '2026-10-16', late: false,
        fields: [{ field: 'phone', status: 'verified', value: '262-555-0120', typed: '262-555-0120' }, ...strays],
      } as ChangeRequestVerification}
      typed={{ phone: '262-555-0120' }}
      onTake={() => {}}
    />)
    expect(within(panel()).getByText('262-555-0120')).toBeInTheDocument()
    expect(panel().outerHTML).not.toContain('LEAK-FIELD-5150')
    for (const field of ['group_name', 'group_website', 'same_group_office_id']) {
      expect(panel().querySelector(`[data-verify-field="${field}"]`), field).toBeNull()
    }
    expect(within(panel()).queryByText(/Group name|Group website|Another site of/)).toBeNull()
  })
})

describe('the unchecked panel words pass the sealed-word test', () => {
  it('every string of the unchecked box passes the clinic word test and the everywhere list', () => {
    render(<VerifiedPanel verification={unchecked()} />)
    const strings = readStrings(panel())
    // Not vacuous: the new words really rendered.
    expect(strings).toContain(NOT_CHECKED)
    expect(strings).toContain(NOT_CHECKED_HINT)
    // Engine-voice lines never say "page".
    expect(strings.join(' ')).not.toMatch(/\bpages?\b/i)
    expect(bannedHits(strings, [BANNED_CLINIC_WORDS, BANNED_EVERYWHERE])).toEqual([])
  })
})
