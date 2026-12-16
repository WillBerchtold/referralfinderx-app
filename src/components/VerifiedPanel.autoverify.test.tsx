import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReviewQueue from '../pages/ReviewQueue'
import type { ChangeRequest } from '../lib/types'
import {
  BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, CHECKED_DAY, CHECKED_ISO, bannedHits, fakeClinicFetch, flat, readStrings,
} from '../test/autoverifyKit'

// The reviewer's check panel, every state with its exact strings, driven the way a reviewer meets it,
// through Updates and data (ReviewQueue) with the real api client on a
// faked fetch. The request body that really goes out is what is asserted:
// "Use the checked value" and "Keep this change" send `take`, never a value.
//
// The API contract these tests pin:
//   verification: { state: queued|checking|returned, checked_at, credit_date, late, fields[] }
//   field:        { field, status, value, typed, reported_month? }
//   status:       verified | differs | could_not_verify | clinic_reported
//     - the two choices are drawn only for status `verified` whose value differs
//       from `typed` (the server refuses take: verified on any other status);
//     - `differs` / `could_not_verify` read "Not confirmed yet", no choice;
//     - `clinic_reported` carries reported_month "YYYY-MM" (month only, never a day).
//   specialties:  one field per name, `specialty.0`, `specialty.1` ... (the live
//                 checkable_fields_for); `specialty.0` is the main one; no `main` key.
//   approve body: { take: { <field>: 'verified' | 'typed' } }, never a value.
// Every name here is fictional.

vi.mock('../components/HowDoI', () => import('../pages/howDoIStub'))
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('../lib/useMediaQuery', () => ({
  // Narrow: the review opens as a drawer.
  useMediaQuery: () => false,
  useElementRemWidth: () => 0,
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { display_name: 'Sample Reviewer', role: 'steward' } }),
  hasRole: () => true,
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

// --- fixtures ----------------------------------------------------------------------

const OFFICE = 'Hartlemere Lane Cardiology'
const CREDIT = `Verified by the ReferralFinderX data hygiene engine · ${CHECKED_DAY}`

type F = Record<string, unknown>
const field = (name: string, status: string, value: string, typed: string, extra: F = {}): F => ({
  field: name, status, value, typed, ...extra,
})
const verification = (fields: F[], over: F = {}) => ({
  state: 'returned', checked_at: CHECKED_ISO, credit_date: CHECKED_ISO, late: false, fields, ...over,
})
const request = (payload: Record<string, string>, ver: unknown, over: F = {}): ChangeRequest => ({
  id: 'cr-1',
  office_ids: [1],
  affected: [],
  offices: [{ id: 1, provider_name: OFFICE, location: 'Trevor (Salem Lakes)' }],
  new_values: [],
  change_type: 'update',
  office_id: 1,
  payload,
  changes_summary: 'Phone and fax',
  status: 'Pending',
  submitted_by: 'Lena Hartlowe',
  processed_by: null,
  processed_at: null,
  rejection_reason: '',
  created_at: '2026-10-16T17:31:00Z',
  verification: ver,
  ...over,
}) as unknown as ChangeRequest

const PHONE_OK = field('phone', 'verified', '262-555-0120', '262-555-0120')
const FAX_OK = field('fax', 'verified', '262-555-0199', '262-555-0199')
const FAX_DIFFERS = field('fax', 'verified', '262-555-0177', '262-555-0199')
const STREET_CHECKED = '1250 Orrisdale Road Extension, Medical Arts Building C, Suite 400'
const STREET_TYPED = '1250 Orrisdale Rd Ext, Bldg C, Ste 400'
const STREET_DIFFERS = field('address_line', 'verified', STREET_CHECKED, STREET_TYPED)
const TOWN_UNCONFIRMED = field('location', 'could_not_verify', '', 'Trevor (Salem Lakes)')

const MIXED = () => request(
  { phone: '262-555-0120', fax: '262-555-0199', address_line: STREET_TYPED, location: 'Trevor (Salem Lakes)' },
  verification([PHONE_OK, FAX_DIFFERS, STREET_DIFFERS, TOWN_UNCONFIRMED]),
)

const NEW_OFFICE_NAME = 'Quenby & Pellacourt Endocrinology'
const NEW_OFFICE = () => request(
  {
    provider_name: NEW_OFFICE_NAME, address_line: '88 Example Ave', location: 'Trevor (Salem Lakes)',
    phone: '262-555-0142', fax: '262-555-0148', specialty: 'Endocrinology',
  },
  verification([
    field('provider_name', 'verified', NEW_OFFICE_NAME, NEW_OFFICE_NAME),
    field('address_line', 'verified', '88 Example Avenue, Suite 210', '88 Example Ave'),
    field('location', 'verified', 'Trevor (Salem Lakes)', 'Trevor (Salem Lakes)'),
    field('phone', 'verified', '262-555-0142', '262-555-0142'),
    field('fax', 'verified', '262-555-0143', '262-555-0148'),
    field('specialty', 'verified', 'Endocrinology', 'Endocrinology'),
  ]),
  { change_type: 'add_office', office_id: null, offices: [], office_ids: [] },
)

// --- the harness ---------------------------------------------------------------------

async function open(req: ChangeRequest) {
  const wire = fakeClinicFetch({ list: [req], approved: { ...req, status: 'Approved' } })
  vi.stubGlobal('fetch', wire.fn)
  render(<ReviewQueue />)
  const card = await waitFor(() => {
    const c = document.querySelector('[data-request="cr-1"]')
    if (!c) throw new Error('the request card is not drawn yet')
    return c
  })
  fireEvent.click(card)
  const dialog = await screen.findByRole('dialog')
  return { wire, dialog, panel: () => within(dialog).getByLabelText('Verification') }
}

async function approve(dialog: HTMLElement, wire: ReturnType<typeof fakeClinicFetch>) {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(wire.approves()).toHaveLength(1))
  return wire.approves()[0].body as { take?: Record<string, string>; remap?: Record<string, string> }
}

const row = (panel: HTMLElement, name: string) =>
  panel.querySelector(`[data-verify-field="${name}"]`) as HTMLElement
const credits = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('p.hint')).filter((p) => flat(p).startsWith('Verified by the ReferralFinderX'))

// --- being checked ----------------------------------------------------

describe('review panel: being checked', () => {
  const pending = () => request({ phone: '262-555-0120', fax: '262-555-0199' },
    verification([], { state: 'queued', checked_at: null, credit_date: null }))

  it('says Being checked and gives the one allowed turnaround in the same hint', async () => {
    const { panel } = await open(pending())
    expect(within(panel()).getByText('Being checked')).toBeInTheDocument()
    expect(flat(panel().querySelector('p.hint')))
      .toBe('You can approve once the check is back. We aim to check it within 1 business day.')
  })

  it('Approve is not drawn while the check is out (never a dead button); Reject stays', async () => {
    for (const state of ['queued', 'checking']) {
      const { dialog } = await open(request({ phone: '262-555-0120' },
        verification([], { state, checked_at: null, credit_date: null })))
      expect(within(dialog).queryByRole('button', { name: 'Approve' })).toBeNull()
      expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
      cleanup()
    }
  })

  it('a check still inside its window is not "Not checked yet"', async () => {
    const { panel } = await open(pending())
    expect(within(panel()).queryByText('Not checked yet')).toBeNull()
    expect(panel().querySelector('.av-wait.is-late')).toBeNull()
    expect(flat(panel())).toContain('We aim to check it within 1 business day.')
  })
})

// --- checked, all verified -----------------------------------------------------------

describe('review panel: checked, all verified', () => {
  it('each value with the engine credit and the day it was checked, Matches this change, Approve open', async () => {
    const req = request({ phone: '262-555-0120', fax: '262-555-0199' }, verification([PHONE_OK, FAX_OK], {
      // The credit prints credit_date, not the time the job returned.
      checked_at: '2026-10-15T14:00:00Z', credit_date: CHECKED_ISO,
    }))
    const { dialog, panel } = await open(req)
    expect(credits(panel())).toHaveLength(2)
    for (const p of credits(panel())) expect(flat(p)).toBe(CREDIT)
    expect(within(panel()).getAllByText('Matches this change.')).toHaveLength(2)
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})

// --- a differing value, the two choices ---------------------------------------------

describe('review panel: mixed, a value that differs', () => {
  it('the checked value and its credit stay on top; one line says what the change says', async () => {
    const { panel } = await open(MIXED())
    const fax = row(panel(), 'fax')
    expect(flat(fax)).toContain('262-555-0177')
    expect(credits(fax)).toHaveLength(1)
    expect(within(fax).getAllByText((_c, el) => el?.tagName === 'SPAN' && flat(el) === 'This change says 262-555-0199.').length)
      .toBeGreaterThan(0)
    // The live sentence that printed the checked value twice is gone.
    expect(within(fax).queryByText(/The data hygiene engine has/)).toBeNull()
  })

  it('two choices in one group named "{field}: which value": Use the checked value, then Keep this change', async () => {
    const { panel } = await open(MIXED())
    const group = within(row(panel(), 'fax')).getByRole('group', { name: 'Fax: which value' })
    expect(group.classList.contains('av-acts')).toBe(true)
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Use the checked value', 'Keep this change'])
    const address = within(row(panel(), 'address_line')).getByRole('group', { name: 'Address: which value' })
    expect(within(address).getAllByRole('button')).toHaveLength(2)
  })

  it('"Use the checked value" sends take: verified for that field, never the value', async () => {
    const { wire, dialog, panel } = await open(MIXED())
    fireEvent.click(within(within(row(panel(), 'fax')).getByRole('group', { name: 'Fax: which value' }))
      .getByRole('button', { name: 'Use the checked value' }))
    // The choice is shown: the sentence, and Undo in place of the two buttons.
    expect(within(row(panel(), 'fax')).getByText('Approving writes the checked value.')).toBeInTheDocument()
    expect(within(row(panel(), 'fax')).queryByRole('button', { name: 'Use the checked value' })).toBeNull()
    const body = await approve(dialog, wire)
    expect(body.take).toEqual({ fax: 'verified' })
    expect(JSON.stringify(body)).not.toContain('262-555-0177')
    expect(body.remap ?? {}).toEqual({})
  })

  it('"Keep this change" says Approving keeps this change, offers Undo, and sends take: typed', async () => {
    const { wire, dialog, panel } = await open(MIXED())
    fireEvent.click(within(row(panel(), 'address_line')).getByRole('button', { name: 'Keep this change' }))
    const address = row(panel(), 'address_line')
    expect(within(address).getByText('Approving keeps this change.')).toBeInTheDocument()
    expect(within(address).getByRole('button', { name: /^Undo/ })).toBeInTheDocument()
    expect(within(address).queryByRole('button', { name: 'Keep this change' })).toBeNull()
    const body = await approve(dialog, wire)
    expect(body.take).toEqual({ address_line: 'typed' })
    expect(JSON.stringify(body)).not.toContain(STREET_CHECKED)
  })

  it('each field has its own choice, and Approve sends all of them', async () => {
    const { wire, dialog, panel } = await open(MIXED())
    fireEvent.click(within(row(panel(), 'fax')).getByRole('button', { name: 'Use the checked value' }))
    fireEvent.click(within(row(panel(), 'address_line')).getByRole('button', { name: 'Keep this change' }))
    const body = await approve(dialog, wire)
    expect(body.take).toEqual({ fax: 'verified', address_line: 'typed' })
  })

  it('Undo puts both choices back and Approve sends no take for that field', async () => {
    const { wire, dialog, panel } = await open(MIXED())
    fireEvent.click(within(row(panel(), 'fax')).getByRole('button', { name: 'Use the checked value' }))
    fireEvent.click(within(row(panel(), 'fax')).getByRole('button', { name: /^Undo/ }))
    const fax = row(panel(), 'fax')
    expect(within(fax).getAllByRole('button').map((b) => b.textContent)).toEqual(['Use the checked value', 'Keep this change'])
    expect(within(fax).queryByText('Approving writes the checked value.')).toBeNull()
    const body = await approve(dialog, wire)
    expect(body.take?.fax).toBeUndefined()
  })

  it('a field that is not confirmed says so, shows what the change says, and offers no choice', async () => {
    const { panel } = await open(MIXED())
    const town = row(panel(), 'location')
    expect(within(town).getByText('Not confirmed yet')).toBeInTheDocument()
    expect(within(town).getByText('This change says Trevor (Salem Lakes).')).toBeInTheDocument()
    expect(within(town).queryAllByRole('button')).toHaveLength(0)
    // Town is not a value another clinic can report.
    expect(within(town).queryByText('No other clinic has reported this yet.')).toBeNull()
  })

  it('a `differs` verdict (the server refuses take: verified on it) is Not confirmed yet too: no choice, no take sent', async () => {
    const { wire, dialog, panel } = await open(request({ phone: '262-555-0120' },
      verification([field('phone', 'differs', '262-555-0177', '262-555-0120')])))
    const phone = row(panel(), 'phone')
    expect(within(phone).getByText('Not confirmed yet')).toBeInTheDocument()
    expect(within(phone).getByText('This change says 262-555-0120.')).toBeInTheDocument()
    expect(within(phone).queryAllByRole('button')).toHaveLength(0)
    expect(credits(phone)).toHaveLength(0)
    const body = await approve(dialog, wire)
    expect(body.take?.phone).toBeUndefined()
  })
})

// --- a new office ----------------------------------------------------------------------

describe('review panel: new office, found in the directory', () => {
  it('"Found in the directory", the picked-by-default sentence, and one ticked box per found value', async () => {
    const { panel } = await open(NEW_OFFICE())
    expect(within(panel()).getByText('Found in the directory')).toBeInTheDocument()
    expect(within(panel()).getByText(
      'These values were checked and are picked. Untick any you do not want on the new office.',
    )).toBeInTheDocument()
    const boxes = within(panel()).getAllByRole('checkbox')
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual([
      `Use Office name: ${NEW_OFFICE_NAME}`,
      'Use Address: 88 Example Avenue, Suite 210',
      'Use Town: Trevor (Salem Lakes)',
      'Use Phone: 262-555-0142',
      'Use Fax: 262-555-0143',
      'Use Specialty: Endocrinology',
    ])
    for (const box of boxes) expect(box).toBeChecked()
    expect(panel().querySelector('ul.av-found')).not.toBeNull()
  })

  it('a found value that differs shows what this request says under it', async () => {
    const { panel } = await open(NEW_OFFICE())
    const text = flat(panel())
    expect(text).toContain('This request says 88 Example Ave')
    expect(text).toContain('This request says 262-555-0148')
    // A found value that matches the request adds no such line.
    expect(text.match(/This request says/g)).toHaveLength(2)
    expect(credits(panel())).toHaveLength(1)
  })

  it('ticks change what is sent: all picked sends take verified for every found value; unticking one sends typed for it', async () => {
    const first = await open(NEW_OFFICE())
    const all = await approve(first.dialog, first.wire)
    expect(all.take).toEqual({
      provider_name: 'verified', address_line: 'verified', location: 'verified',
      phone: 'verified', fax: 'verified', specialty: 'verified',
    })
    cleanup()

    const second = await open(NEW_OFFICE())
    fireEvent.click(within(second.panel()).getByRole('checkbox', { name: 'Use Fax: 262-555-0143' }))
    expect(within(second.panel()).getByRole('checkbox', { name: 'Use Fax: 262-555-0143' })).not.toBeChecked()
    const some = await approve(second.dialog, second.wire)
    expect(some.take).toEqual({
      provider_name: 'verified', address_line: 'verified', location: 'verified',
      phone: 'verified', fax: 'typed', specialty: 'verified',
    })
    expect(JSON.stringify(some)).not.toContain('262-555-0143')
  })
})

// --- values a clinic reports --------------------------------------------------------------

describe('review panel: values a clinic reports', () => {
  const REPORTED = () => request(
    { phone: '262-555-0160', new_patients: 'Not taking new patients', booking_delay: '2 weeks' },
    verification([
      field('phone', 'verified', '262-555-0160', '262-555-0160'),
      field('new_patients', 'clinic_reported', 'Not taking new patients', 'Not taking new patients', {
        reported_month: '2026-09',
        // Never drawn: the API sends no org identity, and a stray one must not reach the screen.
        org_name: 'Bravo Family Clinic',
      }),
      field('booking_delay', 'could_not_verify', '', '2 weeks'),
    ]),
  )

  it('"Reported by a clinic · {month year}" beside the engine credit, never the clinic\'s name', async () => {
    const { panel } = await open(REPORTED())
    const reported = row(panel(), 'new_patients')
    expect(within(reported).getByText('Not taking new patients')).toBeInTheDocument()
    expect(flat(reported.querySelector('p.hint'))).toBe('Reported by a clinic · Sep 2026')
    expect(credits(reported)).toHaveLength(0)
    expect(credits(row(panel(), 'phone'))).toHaveLength(1)
    expect(flat(panel())).not.toContain('Bravo')
  })

  it('a value no other clinic has reported says so; a value that is not a clinic report does not', async () => {
    const { panel } = await open(REPORTED())
    const delay = row(panel(), 'booking_delay')
    expect(within(delay).getByText('Not confirmed yet')).toBeInTheDocument()
    expect(within(delay).getByText('This change says 2 weeks.')).toBeInTheDocument()
    expect(within(delay).getByText('No other clinic has reported this yet.')).toBeInTheDocument()
    expect(within(row(panel(), 'phone')).queryByText('No other clinic has reported this yet.')).toBeNull()
  })
})

// --- not checked yet -----------------------------------------------------------------------------

describe('review panel: not checked yet, after the window', () => {
  it('says Not checked yet and that it can be approved as it is; Approve is open again', async () => {
    const { dialog, panel } = await open(request({ phone: '262-555-0120' },
      verification([], { state: 'checking', checked_at: null, credit_date: null, late: true })))
    const wait = within(panel()).getByText('Not checked yet')
    expect(wait.closest('.av-wait')).not.toBeNull()
    expect(panel().querySelector('.av-wait.is-late')).not.toBeNull()
    expect(flat(panel().querySelector('p.hint'))).toBe('The check did not come back in time. You can approve it as it is.')
    expect(within(panel()).queryByText('Being checked')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})

// --- specialties ------------------------------------------------------------------------------------

describe('review panel: specialties as one group', () => {
  // The API files a specialties list as one field per name, the main one first
  // (`specialty.0`); the panel draws them as one Specialties row.
  const SPECS = () => request(
    { specialties: ['Cardiology', 'Interventional Cardiology', 'Endocrinology'] } as unknown as Record<string, string>,
    verification([
      field('specialty.0', 'verified', 'Cardiology', 'Cardiology'),
      field('specialty.1', 'verified', 'Interventional Cardiology', 'Interventional Cardiology'),
      field('specialty.2', 'could_not_verify', 'Endocrinology', 'Endocrinology'),
    ]),
  )

  it('one Specialties row; the main one carries Main; each says Verified or Not confirmed yet; one credit line', async () => {
    const { panel } = await open(SPECS())
    expect(panel().querySelectorAll('[data-verify-field="specialties"]')).toHaveLength(1)
    expect(panel().querySelector('[data-verify-field^="specialty."]')).toBeNull()
    const group = row(panel(), 'specialties')
    expect(within(group).getByText('Specialties')).toBeInTheDocument()
    const items = Array.from(group.querySelectorAll('ul.av-specs > li'))
    expect(items.map((li) => li.querySelector('.av-s-name')?.textContent)).toEqual([
      'Cardiology', 'Interventional Cardiology', 'Endocrinology',
    ])
    expect(group.querySelectorAll('.av-main')).toHaveLength(1)
    expect(items[0].querySelector('.av-main')?.textContent).toBe('Main')
    expect(items.map((li) => flat(li.querySelector('.av-s-state')))).toEqual(['Verified', 'Verified', 'Not confirmed yet'])
    expect(items[0].querySelector('.av-s-state.is-ok')).not.toBeNull()
    expect(credits(panel())).toHaveLength(1)
  })
})

// --- the banned-word test and the panel's strings -------------------------------------------

describe('review panel: the words', () => {
  /** Each state of the panel, with the click that brings up its last strings. */
  const STATES: Array<{ name: string; req: () => ChangeRequest; after?: (panel: HTMLElement) => void }> = [
    { name: 'being checked', req: () => request({ phone: '262-555-0120' }, verification([], { state: 'queued', checked_at: null, credit_date: null })) },
    { name: 'all verified', req: () => request({ phone: '262-555-0120', fax: '262-555-0199' }, verification([PHONE_OK, FAX_OK])) },
    {
      name: 'mixed',
      req: MIXED,
      after: (panel) => {
        fireEvent.click(within(row(panel, 'fax')).getByRole('button', { name: 'Use the checked value' }))
        fireEvent.click(within(row(panel, 'address_line')).getByRole('button', { name: 'Keep this change' }))
      },
    },
    { name: 'new office', req: NEW_OFFICE },
    {
      name: 'reported',
      req: () => request({ new_patients: 'Not taking new patients', booking_delay: '2 weeks' }, verification([
        field('new_patients', 'clinic_reported', 'Not taking new patients', 'Not taking new patients', { reported_month: '2026-09' }),
        field('booking_delay', 'could_not_verify', '', '2 weeks'),
      ])),
    },
    { name: 'not checked yet', req: () => request({ phone: '262-555-0120' }, verification([], { state: 'checking', checked_at: null, credit_date: null, late: true })) },
    {
      name: 'specialties',
      req: () => request({ specialties: ['Cardiology', 'Endocrinology'] } as unknown as Record<string, string>, verification([
        field('specialty.0', 'verified', 'Cardiology', 'Cardiology'),
        field('specialty.1', 'could_not_verify', 'Endocrinology', 'Endocrinology'),
      ])),
    },
  ]

  async function collect() {
    const perNode: string[] = []
    const whole: string[] = []
    for (const state of STATES) {
      const { panel } = await open(state.req())
      // Before the clicks (the two-choice groups and their names) and after
      // (the chosen sentences and Undo): both are on the screen at some point.
      perNode.push(...readStrings(panel()))
      whole.push(flat(panel()))
      if (state.after) {
        state.after(panel())
        perNode.push(...readStrings(panel()))
        whole.push(flat(panel()))
      }
      cleanup()
    }
    return { perNode, whole: whole.join(' | ') }
  }

  it('every new panel string is on the screen exactly as written', async () => {
    const { perNode, whole } = await collect()
    // Screen-reader names are not text content: read them from the names.
    for (const s of ['Fax: which value', 'Use Fax: 262-555-0143']) expect(perNode, s).toContain(s)
    for (const s of [
      'You can approve once the check is back. We aim to check it within 1 business day.',
      'This change says 262-555-0199.',
      'Keep this change',
      'Approving keeps this change.',
      'Found in the directory',
      'These values were checked and are picked. Untick any you do not want on the new office.',
      'This request says 88 Example Ave',
      'Reported by a clinic · Sep 2026',
      'No other clinic has reported this yet.',
      'Not checked yet',
      'The check did not come back in time. You can approve it as it is.',
      'Main',
      'Verified',
    ]) expect(whole, s).toContain(s)
  })

  it('the sealed-word test over every state\'s strings, names and labels: no banned word, no RFX, no internal label', async () => {
    const { perNode } = await collect()
    // Not vacuous: the new states really rendered.
    expect(perNode).toContain('Found in the directory')
    expect(perNode).toContain('Not checked yet')
    expect(perNode).toContain('Fax: which value')
    expect(bannedHits(perNode, [BANNED_CLINIC_WORDS, BANNED_EVERYWHERE])).toEqual([])
  })
})
