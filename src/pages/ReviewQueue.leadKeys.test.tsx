import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReviewQueue from './ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import { fakeClinicFetch } from '../test/autoverifyKit'

// The three lead keys are not office details: the
// reviewer's ledger lists none of them and the details count leaves them out.
// Fictional names, `.example` hosts.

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


const card = (id: string) => document.querySelector(`[data-request="${id}"]`) as HTMLElement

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


const withLeads = () => request('cr-9', null, verification({ unchecked: false, state: 'checked' }), {
  payload: {
    phone: '262-555-0120',
    group_name: 'Bracklewood Valley Therapy',
    group_website: 'https://bracklewoodvalleytherapy.example/offices',
    same_group_office_id: 4242,
  },
  changes_summary: 'Phone, group name',
})

describe('lead keys are not office details', () => {
  it('the reviewer\'s ledger lists the phone only', async () => {
    const { dialog } = await reviewer(withLeads())
    const ledger = dialog.querySelector('[data-callout="request-fields"]') as HTMLElement
    expect(ledger).not.toBeNull()
    expect(ledger.textContent).toContain('262-555-0120')
    expect(ledger.querySelectorAll('dt')).toHaveLength(1)
    expect(dialog.textContent).not.toMatch(/Group name|Group website|Another site|Bracklewood Valley Therapy|bracklewoodvalleytherapy|4242/)
  })

  it('the card counts two details for a phone and a fax, whatever lead keys ride beside them', async () => {
    who.reviewer = true
    const req = request('cr-9', null, verification({ unchecked: false, state: 'checked' }), {
      payload: {
        phone: '262-555-0120', fax: '262-555-0199',
        group_name: 'Bracklewood Valley Therapy',
        group_website: 'https://bracklewoodvalleytherapy.example/offices',
        same_group_office_id: 4242,
      },
    })
    const wire = fakeClinicFetch({ list: [req] })
    vi.stubGlobal('fetch', wire.fn)
    render(<ReviewQueue />)
    await waitFor(() => { if (!card('cr-9')) throw new Error('not drawn') })
    const said = (card('cr-9').textContent ?? '').replace(/\s+/g, ' ')
    expect(said).toMatch(/A field update, two details/)
    expect(within(card('cr-9')).queryByText(/Group/)).toBeNull()
  })
})
