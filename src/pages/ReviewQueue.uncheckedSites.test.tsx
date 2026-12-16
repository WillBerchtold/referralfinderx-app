import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import {
  BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, bannedHits, fakeClinicFetch, flat, readStrings,
} from '../test/autoverifyKit'

// The "nothing to check" state seen through Updates and data (ReviewQueue), for the sender's
// line (`state_line`, card and open request) and for the reviewer's panel with
// Approve.
//
// Contract assumed:
//   verification: { state: 'needs_person' (what the API stores), checked_at: null,
//                   credit_date: null, late: false, unchecked: true, fields: [] }
//   state_line (sender, /change-requests/mine): the API's sentence, printed as written.
// The icon wears the state: unchecked = muted info-circle, the hook class
// `cl-unchecked`, and NEITHER is-late nor is-checked.
// Every name here is fictional.

vi.mock('../components/HowDoI', () => import('./howDoIStub'))
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('../lib/useMediaQuery', () => ({
  useMediaQuery: () => false,
  useElementRemWidth: () => 0,
}))
const who = vi.hoisted(() => ({ reviewer: false }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    profile: who.reviewer
      ? { display_name: 'Sample Reviewer', role: 'steward' }
      : { display_name: 'Lena Hartlowe', role: 'staff' },
  }),
  hasRole: () => who.reviewer,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  who.reviewer = false
})

const LINE_UNCHECKED = 'Checked by the data hygiene engine. Nothing to compare it with yet. Waiting for a reviewer.'
const LINE_LATE = 'Taking longer than usual.'
const SIGN = 'Data hygiene engine'

const verification = (over: Record<string, unknown>) => ({
  state: 'needs_person', checked_at: null, credit_date: null, late: false, unchecked: true, fields: [], ...over,
})

const request = (id: string, stateLine: string | null, ver: unknown, over: Record<string, unknown> = {}): ChangeRequest => ({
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

const UNCHECKED = () => request('cr-1', LINE_UNCHECKED, verification({}))
const LATE = () => request('cr-2', LINE_LATE, verification({ state: 'checking', late: true, unchecked: false }))

const card = (id: string) => document.querySelector(`[data-request="${id}"]`) as HTMLElement
const cardLine = (id: string) => card(id).querySelector('[data-state-line]') as HTMLElement | null

async function sender(reqs: ChangeRequest[]) {
  const wire = fakeClinicFetch({ mine: reqs })
  vi.stubGlobal('fetch', wire.fn)
  render(<ReviewQueue />)
  await waitFor(() => {
    if (!card(reqs[0].id)) throw new Error('the cards are not drawn yet')
  })
  return wire
}

async function reviewer(req: ChangeRequest) {
  who.reviewer = true
  const wire = fakeClinicFetch({ list: [req], approved: { ...req, status: 'Approved' } })
  vi.stubGlobal('fetch', wire.fn)
  render(<ReviewQueue />)
  const c = await waitFor(() => {
    const el = card(req.id)
    if (!el) throw new Error('the request card is not drawn yet')
    return el
  })
  fireEvent.click(c)
  const dialog = await screen.findByRole('dialog')
  return { wire, dialog }
}

describe('the sender\'s line for an unchecked job', () => {
  it('the card line prints the API\'s sentence, signed, as one row', async () => {
    await sender([UNCHECKED()])
    const line = cardLine('cr-1')!
    expect(line).not.toBeNull()
    expect(line.classList.contains('av-line')).toBe(true)
    expect(line.classList.contains('av-card-line')).toBe(true)
    expect(flat(line.querySelector('.av-say'))).toBe(LINE_UNCHECKED)
    expect(flat(line)).toBe(`${LINE_UNCHECKED} · ${SIGN}`)
  })

  it('the icon wears the unchecked state: cl-unchecked and info-circle, never is-late or is-checked', async () => {
    await sender([UNCHECKED(), LATE()])
    const line = cardLine('cr-1')!
    expect(line.classList.contains('cl-unchecked')).toBe(true)
    expect(line.classList.contains('is-late')).toBe(false)
    expect(line.classList.contains('is-checked')).toBe(false)
    expect(line.querySelector('.av-ico use')?.getAttribute('href')).toBe('#i-info-circle')
  })

  it('late still reads late on the sender\'s card: the late sentence, is-late, the clock, no cl-unchecked', async () => {
    await sender([LATE(), UNCHECKED()])
    const line = cardLine('cr-2')!
    expect(flat(line.querySelector('.av-say'))).toBe(LINE_LATE)
    expect(line.classList.contains('is-late')).toBe(true)
    expect(line.classList.contains('cl-unchecked')).toBe(false)
    expect(line.querySelector('.av-ico use')?.getAttribute('href')).toBe('#i-clock')
  })

  it('atop the open request it is a quiet well (role status), signed on its own line, above the fields, with no reviewer box', async () => {
    await sender([UNCHECKED()])
    fireEvent.click(card('cr-1'))
    const dialog = await screen.findByRole('dialog')
    const line = dialog.querySelector('[data-state-line]') as HTMLElement
    expect(line.classList.contains('av-head-line')).toBe(true)
    expect(line.classList.contains('cl-unchecked')).toBe(true)
    expect(line.getAttribute('role')).toBe('status')
    expect(flat(line.querySelector('.av-say'))).toBe(LINE_UNCHECKED)
    expect(flat(line.querySelector('.av-sign'))).toBe(SIGN)
    expect(dialog.querySelector('[data-callout="verify-panel"]')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('the line and its signature pass the sealed-word test, card and open request', async () => {
    await sender([UNCHECKED()])
    const strings = readStrings(cardLine('cr-1')!)
    fireEvent.click(card('cr-1'))
    const dialog = await screen.findByRole('dialog')
    strings.push(...readStrings(dialog.querySelector('[data-state-line]') as HTMLElement))
    expect(strings).toContain(LINE_UNCHECKED)
    expect(strings).toContain(SIGN)
    expect(bannedHits(strings, [BANNED_CLINIC_WORDS, BANNED_EVERYWHERE])).toEqual([])
  })
})

describe('the reviewer\'s panel for an unchecked job', () => {
  it('the open request shows "Not checked" and the API\'s sentence, and Approve is open (not waiting on a check)', async () => {
    const { dialog } = await reviewer(request('cr-1', null, verification({})))
    const panel = within(dialog).getByLabelText('Verification')
    expect(within(panel).getByText('Not checked')).toBeInTheDocument()
    expect(flat(panel.querySelector('p.hint'))).toBe(
      'There was nothing the engine could compare this with yet. You can approve it as it is.')
    expect(panel.querySelector('.is-late')).toBeNull()
    expect(within(dialog).queryByText('Being checked')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })

  it('approving an unchecked request sends no take and no lead key (the approve body is unchanged)', async () => {
    const { dialog, wire } = await reviewer(request('cr-1', null, verification({})))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
    await waitFor(() => expect(wire.approves()).toHaveLength(1))
    const body = (wire.approves()[0].body ?? {}) as Record<string, unknown>
    expect(Object.keys(body).filter((k) => k !== 'take')).toEqual([])
    expect(Object.keys((body.take ?? {}) as object)).toEqual([])
    expect(JSON.stringify(body)).not.toMatch(/group_name|group_website|same_group_office_id|lead/)
  })

  it('the reviewer\'s panel shows no lead key from a request that carries them', async () => {
    const req = request('cr-1', null, verification({
      group_name: 'LEAK-GROUP-5150', found_master_id: 777, leads: [{ kind: 'group', value: 'LEAK-LEAD-5150' }],
    }), { payload: { phone: '262-555-0120', group_name: 'LEAK-GROUP-5150', group_website: 'https://leak-5150.example', same_group_office_id: 4242 } })
    const { dialog } = await reviewer(req)
    const panel = within(dialog).getByLabelText('Verification')
    expect(panel.outerHTML).not.toMatch(/LEAK-GROUP-5150|LEAK-LEAD-5150|leak-5150|4242|group_name|found_master_id/)
  })
})

describe('Approve waits while ANY site of an add_offices request is being checked', () => {
  const site = (index: number, over: Record<string, unknown>) => ({
    site_index: index, town: ['Trevor (Salem Lakes)', 'New Berlin', 'Caledonia'][index],
    verification: verification({ unchecked: false, ...over }),
  })
  const threeSites = (states: Array<Record<string, unknown>>) => {
    const sites = states.map((s, i) => site(i, s))
    return request('cr-9', null, { ...sites[0].verification, sites }, {
      change_type: 'add_offices',
      office_id: null,
      office_ids: [],
      offices: [],
      payload: {
        practice_name: 'Hartlemere Lane Cardiology',
        locations: [
          { town: 'Trevor (Salem Lakes)' }, { town: 'New Berlin' }, { town: 'Caledonia' },
        ],
      },
    })
  }
  const DONE = { state: 'returned', checked_at: '2026-10-19T12:00:00Z', credit_date: '2026-10-19', fields: [] }
  const CHECKING = { state: 'checking', fields: [] }

  it('site 0 and 1 are back, site 2 is checking: no Approve; Reject stays', async () => {
    const { dialog } = await reviewer(threeSites([DONE, DONE, CHECKING]))
    expect(within(dialog).queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('every site is back (or not checked): Approve is drawn', async () => {
    const { dialog } = await reviewer(threeSites([DONE, DONE, { state: 'needs_person', unchecked: true, fields: [] }]))
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})
