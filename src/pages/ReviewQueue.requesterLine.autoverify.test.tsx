import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import {
  BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, CHECKED_ISO, bannedHits, fakeClinicFetch, flat, readStrings,
} from '../test/autoverifyKit'

// The sender's line on Updates and data. A Basic user sees one line
// on every one of their request cards and atop the open request, in four
// states; the words come from the API's `state_line`, signed "Data hygiene
// engine" in every state but the approved one. The sender does not see the
// reviewer's Verification box.
//
// Contract pinned by the API's tests:
//   ChangeRequest.state_line: string
//   verification.late: boolean; verification.state: queued | checking | returned
// The modifier classes: is-checked, is-late, is-done.
// Every name here is fictional.

vi.mock('../components/HowDoI', () => import('./howDoIStub'))
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('../lib/useMediaQuery', () => ({
  useMediaQuery: () => false,
  useElementRemWidth: () => 0,
}))
vi.mock('../auth/AuthProvider', () => ({
  // Basic: a sender, not a reviewer.
  useAuth: () => ({ profile: { display_name: 'Lena Hartlowe', role: 'staff' } }),
  hasRole: () => false,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const LINE_RECEIVED = 'Received. We aim to check it within 1 business day.'
const LINE_CHECKED = 'Checked by the data hygiene engine. Waiting for a reviewer.'
const LINE_LATE = 'Taking longer than usual.'
const LINE_APPROVED = 'Your update request was approved.'
const SIGN = 'Data hygiene engine'

const verification = (over: Record<string, unknown>) => ({
  state: 'returned', checked_at: CHECKED_ISO, credit_date: CHECKED_ISO, late: false,
  fields: [{ field: 'phone', status: 'verified', value: '262-555-0120', typed: '262-555-0120' }],
  ...over,
})

const request = (id: string, stateLine: string, ver: unknown, over: Record<string, unknown> = {}): ChangeRequest => ({
  id,
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: 'Hartlemere Lane Cardiology', location: 'Trevor (Salem Lakes)' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload: { phone: '262-555-0120', fax: '262-555-0199' },
  changes_summary: 'Phone and fax',
  status: 'Pending',
  submitted_by: 'Lena Hartlowe',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-10-16T17:31:00Z',
  state_line: stateLine,
  verification: ver,
  ...over,
}) as unknown as ChangeRequest

const STATES = [
  { id: 'cr-1', name: 'received', say: LINE_RECEIVED, modifier: null, signed: true,
    req: () => request('cr-1', LINE_RECEIVED, verification({ state: 'queued', checked_at: null, credit_date: null, fields: [] })) },
  { id: 'cr-2', name: 'checked', say: LINE_CHECKED, modifier: 'is-checked', signed: true,
    req: () => request('cr-2', LINE_CHECKED, verification({})) },
  { id: 'cr-3', name: 'late', say: LINE_LATE, modifier: 'is-late', signed: true,
    req: () => request('cr-3', LINE_LATE, verification({ state: 'checking', checked_at: null, credit_date: null, late: true, fields: [] })) },
  { id: 'cr-4', name: 'approved', say: LINE_APPROVED, modifier: 'is-done', signed: false,
    req: () => request('cr-4', LINE_APPROVED, verification({}), { status: 'Approved', processed_by: 'Sample Reviewer', processed_at: '2026-10-16T19:00:00Z' }) },
] as const

async function list() {
  const wire = fakeClinicFetch({ mine: STATES.map((s) => s.req()) })
  vi.stubGlobal('fetch', wire.fn)
  render(<ReviewQueue />)
  await waitFor(() => {
    if (!document.querySelector('[data-request="cr-1"]')) throw new Error('the cards are not drawn yet')
  })
  return wire
}
const card = (id: string) => document.querySelector(`[data-request="${id}"]`) as HTMLElement
const cardLine = (id: string) => card(id).querySelector('[data-state-line]') as HTMLElement | null

async function openRequest(id: string) {
  await list()
  fireEvent.click(card(id))
  return screen.findByRole('dialog')
}

describe('the sender\'s line on the cards', () => {
  it('every card carries one line, its own row across the card, in the API\'s words', async () => {
    await list()
    for (const s of STATES) {
      const line = cardLine(s.id)
      expect(line, s.name).not.toBeNull()
      expect(card(s.id).querySelectorAll('[data-state-line]'), s.name).toHaveLength(1)
      expect(line!.classList.contains('av-line'), s.name).toBe(true)
      expect(line!.classList.contains('av-card-line'), s.name).toBe(true)
      expect(flat(line!.querySelector('.av-say')), s.name).toBe(s.say)
    }
  })

  it('signed "Data hygiene engine" on a card after the sentence in every state but approved', async () => {
    await list()
    for (const s of STATES) {
      const line = cardLine(s.id)!
      if (s.signed) {
        expect(flat(line), s.name).toBe(`${s.say} · ${SIGN}`)
        expect(flat(line.querySelector('.av-sign')), s.name).toBe(`· ${SIGN}`)
      } else {
        expect(flat(line), s.name).toBe(s.say)
        expect(line.querySelector('.av-sign'), s.name).toBeNull()
      }
    }
  })

  it('the icon wears the state: checked, late, done; received wears none', async () => {
    await list()
    for (const s of STATES) {
      const line = cardLine(s.id)!
      for (const mod of ['is-checked', 'is-late', 'is-done']) {
        expect(line.classList.contains(mod), `${s.name} ${mod}`).toBe(mod === s.modifier)
      }
      expect(line.querySelector('.av-ico'), s.name).not.toBeNull()
    }
  })
})

describe('the sender\'s line atop the open request', () => {
  it('a quiet well, role status, above the fields; signed on its own second line; none on approved', async () => {
    for (const s of STATES) {
      const dialog = await openRequest(s.id)
      const line = dialog.querySelector('[data-state-line]') as HTMLElement | null
      expect(line, s.name).not.toBeNull()
      expect(dialog.querySelectorAll('[data-state-line]'), s.name).toHaveLength(1)
      expect(line!.classList.contains('av-line')).toBe(true)
      expect(line!.classList.contains('av-head-line')).toBe(true)
      expect(line!.getAttribute('role'), s.name).toBe('status')
      expect(flat(line!.querySelector('.av-say')), s.name).toBe(s.say)
      if (s.signed) {
        expect(flat(line!.querySelector('.av-sign')), s.name).toBe(SIGN)
      } else {
        expect(line!.querySelector('.av-sign'), s.name).toBeNull()
      }
      const ledger = dialog.querySelector('[data-callout="request-fields"]') as HTMLElement
      expect(line!.compareDocumentPosition(ledger) & Node.DOCUMENT_POSITION_FOLLOWING, s.name).toBeTruthy()
      cleanup()
      vi.unstubAllGlobals()
    }
  })

  it('the sender sees the line, not the reviewer\'s Verification box', async () => {
    for (const s of STATES) {
      const dialog = await openRequest(s.id)
      expect(dialog.querySelector('[data-callout="verify-panel"]'), s.name).toBeNull()
      expect(within(dialog).queryByLabelText('Verification'), s.name).toBeNull()
      expect(within(dialog).queryByText(/Verified by the ReferralFinderX/), s.name).toBeNull()
      expect(within(dialog).queryByRole('button', { name: 'Approve' }), s.name).toBeNull()
      cleanup()
      vi.unstubAllGlobals()
    }
  })
})

describe('the sender\'s words', () => {
  it('the four lines and their signature pass the sealed-word test, cards and open request', async () => {
    const strings: string[] = []
    for (const s of STATES) {
      const dialog = await openRequest(s.id)
      strings.push(...readStrings(cardLine(s.id)!), ...readStrings(dialog.querySelector('[data-state-line]') as HTMLElement))
      cleanup()
      vi.unstubAllGlobals()
    }
    // Not vacuous: all four sentences and the signature really rendered.
    for (const say of [LINE_RECEIVED, LINE_CHECKED, LINE_LATE, LINE_APPROVED, SIGN]) expect(strings).toContain(say)
    expect(bannedHits(strings, [BANNED_CLINIC_WORDS, BANNED_EVERYWHERE])).toEqual([])
  })
})
