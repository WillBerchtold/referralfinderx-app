import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import { PageHeadingContext } from '../components/pageTitle'
import type { Office } from '../lib/types'
import { resetRecordChecksForTests } from '../lib/recordChecks'

/*
 * The record and its Suggest a change drawer:
 *
 * - the fax is the hero, first in the reach box, with Copy fax as the primary
 *   button; the phone sits under it with a plain Copy phone; Copy fax presses
 *   the "Copied" stamp into the fax cell, Copy phone says
 *   "Copied" on its button for a moment;
 * - insurance reads as a ledger, plan by plan, and a plan the search asked
 *   for says "in your search";
 * - the foot lists both checks when both exist: the record's own and the
 *   engine's check of the insurance answers;
 * - Suggest a change edits a copy, in its own drawer, never the record in
 *   place: a changed box says Changed and what was there, and Cancel drops
 *   the copy;
 * - on its own page the record's name is the page's h1 and its parts h2s.
 * Every name and number here is synthetic.
 */

const office: Office = {
  id: 7,
  provider_name: 'Sample Hartlemere Clinic',
  specialty: 'Sample Specialty',
  subspecialty: '',
  location: 'Sample Town',
  region: 'Sample Town County',
  phone: '(262) 555-0100',
  fax: '(262) 555-0199',
  website: '',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted', 'Sample Plan B': 'declined', 'Sample Plan C': 'unknown' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: '2026-10-01T15:00:00Z',
  verified_by: 'Sample Checker',
  insurance_verified: { method: 'ReferralFinderX data hygiene engine', verified_at: '2026-09-16' },
  created_at: '2025-01-10T09:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
} as unknown as Office

const { api, toast } = vi.hoisted(() => ({
  api: {
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(() => Promise.resolve({})),
    verifyOffice: vi.fn(),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
  toast: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api,
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
// The record's "How do I…?" is a router Link; this file stubs
// the router, so the link is left out here (OfficeDetailPanel.howDoI.test.tsx
// renders it for real).
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'staff', display_name: 'Sample Person' } }),
  hasRole: (_p: unknown, min: string) => min !== 'steward',
}))

beforeEach(() => {
  api.getOffice.mockResolvedValue({ ...office })
  toast.mockClear()
  resetRecordChecksForTests()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** The record draws in stages; wait for the whole of it. */
const drawn = () => waitFor(() => expect(document.querySelector('[data-callout="record-body"][data-drawn]')).not.toBeNull())

describe('the fax is the hero', () => {
  it('comes first in the reach box, with Copy fax as the primary button and the phone under it', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const box = document.querySelector('[data-reach-box]') as HTMLElement
    const lines = [...box.querySelectorAll('[data-reach]')].map((el) => el.getAttribute('data-reach'))
    // Then what is not on file, in words, inside the same box (no column
    // left holding one line beside it).
    expect(lines).toEqual(['fax', 'phone', 'missing'])
    expect(box.querySelector('[data-reach="missing"]')).toHaveTextContent('No website on file.')
    const copyFax = within(box).getByRole('button', { name: 'Copy fax 262-555-0199' })
    expect(copyFax).toHaveClass('btn-primary')
    expect(copyFax).toHaveTextContent('Copy fax')
    const copyPhone = within(box).getByRole('button', { name: 'Copy phone 262-555-0100' })
    expect(copyPhone).not.toHaveClass('btn-primary')
    // The phone dials; the fax is read and copied, never a tel: link.
    expect(within(box).getByText('262-555-0100').closest('a')).toHaveAttribute('href', 'tel:+12625550100')
    expect(within(box).getByText('262-555-0199').closest('a')).toBeNull()
  })

  it('presses the "Copied" stamp into the fax cell once the fax is on the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Copy fax 262-555-0199' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('262-555-0199'))
    const cell = document.querySelector('[data-reach="fax"]') as HTMLElement
    const stamp = await waitFor(() => {
      const el = cell.querySelector('[data-stamp="copied"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(stamp).toHaveTextContent('Copied')
    expect(stamp).toHaveAttribute('aria-hidden', 'true')
    // The button keeps its own words; the toast says what to do next.
    expect(within(cell).getByRole('button', { name: 'Copy fax 262-555-0199' })).toHaveTextContent('Copy fax')
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Fax 262-555-0199 copied.', body: 'Paste it into your fax cover sheet.',
    }))
    // The stamp lifts after its hold and its fade.
    await waitFor(() => expect(cell.querySelector('[data-stamp="copied"]')).toBeNull(), { timeout: 2500 })
  })

  it('Copy phone says "Copied" on its own button, with no stamp', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }))
    expect(await screen.findByRole('button', { name: 'Copied phone 262-555-0100' })).toHaveTextContent('Copied')
    expect(document.querySelector('[data-stamp="copied"]')).toBeNull()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Phone 262-555-0100 copied.' }))
  })

  it('on a closed office the box says Closed and Copy fax is a plain button', async () => {
    api.getOffice.mockResolvedValue({ ...office, is_closed: true })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const cell = document.querySelector('[data-reach="fax"]') as HTMLElement
    expect(cell.querySelector('[data-reach-closed]')).toHaveTextContent('Closed')
    const copyFax = within(cell).getByRole('button', { name: 'Copy fax 262-555-0199' })
    expect(copyFax).not.toHaveClass('btn-primary')
    expect(copyFax).toHaveClass('btn-secondary')
  })
})

describe('insurance as a ledger', () => {
  it('lists each plan with a leader to its answer in words', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const line = screen.getByText('Sample Plan B').closest('li') as HTMLElement
    expect(line.querySelector('[aria-hidden="true"].border-dotted')).not.toBeNull()
    expect(within(line).getByText('Doesn’t accept')).toBeInTheDocument()
    expect(screen.queryByText('in your search')).toBeNull()
  })

  it('marks a plan the search asked for', async () => {
    render(<OfficeDetailPanel officeId={7} siblingFilters={{ insurances: ['Sample Plan A'] }} />)
    await drawn()
    const line = screen.getByText('in your search').closest('li') as HTMLElement
    expect(line).toHaveTextContent('Sample Plan A')
    expect(screen.getAllByText('in your search')).toHaveLength(1)
  })
})

describe('the foot lists both checks when both exist', () => {
  const foot = () => document.querySelector('[data-tour="record-freshness"]') as HTMLElement

  it("the team's check of the record and the engine's check of the plans, each with its seal", async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const record = foot().querySelector('[data-check="record"]') as HTMLElement
    const plans = foot().querySelector('[data-check="insurance"]') as HTMLElement
    expect(record).toHaveTextContent('Sample Checker')
    expect(record.querySelector('[data-seal="team"]')).not.toBeNull()
    expect(plans.textContent).toBe('Insurance verified 16 Sep 2026 by the ReferralFinderX data hygiene engine')
    expect(plans.querySelector('[data-seal="engine"]')).not.toBeNull()
    // The record's own check comes first.
    expect(record.compareDocumentPosition(plans) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('lists only the record check when the plans carry no engine date', async () => {
    api.getOffice.mockResolvedValue({ ...office, insurance_verified: null })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(foot().querySelector('[data-check="record"]')).not.toBeNull()
    expect(foot().querySelector('[data-check="insurance"]')).toBeNull()
  })
})

describe('Suggest a change edits a copy', () => {
  const open = async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest a change' }))
    return screen.findByRole('dialog')
  }

  it('opens in its own drawer and leaves the record as it is behind it', async () => {
    const drawer = await open()
    expect(within(drawer).getByRole('heading', { level: 2, name: 'Sample Hartlemere Clinic' })).toBeInTheDocument()
    // "Suggest a change" is the head's first line, above the name; the
    // meta line says what, where and how many offices it reaches.
    const head = within(drawer).getByText('Suggest a change', { selector: '[data-suggest-head]' })
    const name = within(drawer).getByRole('heading', { level: 2, name: 'Sample Hartlemere Clinic' })
    expect(head.parentElement).toBe(name.parentElement)
    expect(head).toHaveClass('order-first')
    expect(within(drawer).getByText('Sample Specialty · Sample Town · 1 office')).toBeInTheDocument()
    expect(within(drawer).queryByText('Suggest a change', { selector: 'h3' })).toBeNull()
    // The record is still drawn, untouched, outside the drawer.
    const record = document.querySelector('[data-callout="record-body"]') as HTMLElement
    expect(record.contains(drawer)).toBe(false)
    expect(within(record).getByText('262-555-0199')).toBeInTheDocument()
  })

  it('a changed box says Changed and what was there; an untouched one says neither', async () => {
    const drawer = await open()
    const fax = within(drawer).getByLabelText('Fax')
    expect(fax).toHaveValue('262-555-0199')
    expect(within(drawer).queryByText('Changed')).toBeNull()
    fireEvent.change(fax, { target: { value: '262-555-0198' } })
    const cell = fax.closest('[data-changed]') as HTMLElement
    expect(cell).not.toBeNull()
    expect(within(cell).getByText('Changed')).toBeInTheDocument()
    expect(within(cell).getByText('Was 262-555-0199')).toBeInTheDocument()
    expect(cell.querySelector('.field-cell')).toHaveClass('edited')
    // The label still names the control by its own words.
    expect(within(drawer).getByLabelText('Fax')).toBe(fax)
    expect(within(drawer).getByLabelText('Phone').closest('[data-changed]')).toBeNull()
    // A plan answer changed the same way.
    fireEvent.click(within(within(drawer).getByRole('radiogroup', { name: 'Sample Plan C answer' })).getByRole('radio', { name: 'Accepts' }))
    const plan = within(drawer).getByText('Sample Plan C').closest('[data-changed]') as HTMLElement
    expect(within(plan).getByText('Was Not sure')).toBeInTheDocument()
    // The foot counts the changes on its left; the button says Review changes.
    expect(drawer.querySelector('[data-change-count]')).toHaveTextContent('2 changes')
    expect(within(drawer).getByRole('button', { name: 'Review changes' })).toBeEnabled()
  })

  it('Cancel drops the copy: the next Suggest a change starts from the record', async () => {
    const drawer = await open()
    fireEvent.change(within(drawer).getByLabelText('Fax'), { target: { value: '262-555-0198' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Suggest a change' }))
    const again = await screen.findByRole('dialog')
    expect(within(again).getByLabelText('Fax')).toHaveValue('262-555-0199')
    expect(within(again).getByText('Nothing changed yet.')).toBeInTheDocument()
  })

  it('a failed send is said inside the drawer, where the edits still are', async () => {
    api.submitChangeRequest.mockRejectedValueOnce(new Error('Sample failure'))
    const drawer = await open()
    fireEvent.change(within(drawer).getByLabelText('Fax'), { target: { value: '262-555-0198' } })
    expect(drawer.querySelector('[data-change-count]')).toHaveTextContent('1 change')
    fireEvent.click(within(drawer).getByRole('button', { name: 'Review changes' }))
    await act(async () => { fireEvent.click(within(drawer).getByRole('button', { name: 'Submit for review' })) })
    expect(await within(drawer).findByText('Sample failure')).toBeInTheDocument()
    const record = document.querySelector('[data-callout="record-body"]') as HTMLElement
    expect(within(record).queryByText('Sample failure')).toBeNull()
  })
})

describe('the page-title contract', () => {
  it('on its own page the name is the h1 and the parts are h2s', async () => {
    render(
      <PageHeadingContext.Provider value={1}>
        <OfficeDetailPanel officeId={7} fullPage />
      </PageHeadingContext.Provider>,
    )
    await drawn()
    expect(screen.getByRole('heading', { level: 1, name: 'Sample Hartlemere Clinic' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 2, name: 'How to reach them' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Insurance' })).toBeInTheDocument()
  })

  it('under a page title (or outside the shell) the name is an h2 and the parts h3s', async () => {
    render(<OfficeDetailPanel officeId={7} fullPage />)
    await drawn()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'Sample Hartlemere Clinic' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'How to reach them' })).toBeInTheDocument()
  })

  it('a record in a drawer never takes the h1, whatever the page says', async () => {
    render(
      <PageHeadingContext.Provider value={1}>
        <OfficeDetailPanel officeId={7} showTitle={false} />
      </PageHeadingContext.Provider>,
    )
    await drawn()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('heading', { level: 3, name: 'How to reach them' })).toBeInTheDocument()
  })

  it('the place line drops a region that is only the town plus " County"', async () => {
    render(<OfficeDetailPanel officeId={7} fullPage />)
    await drawn()
    expect(screen.getByText('Sample Town')).toBeInTheDocument()
    expect(screen.queryByText(/Sample Town County/)).toBeNull()
  })
})

describe('the fax header line on the record page', () => {
  it("names the office on its own page, and says nothing from Search's drawer", async () => {
    const { FaxLineContext } = await import('../components/faxLine')
    const said: unknown[] = []
    const publish = (say: unknown) => { said.push(say) }
    const { unmount } = render(
      <FaxLineContext.Provider value={publish}>
        <OfficeDetailPanel officeId={7} fullPage />
      </FaxLineContext.Provider>,
    )
    await drawn()
    expect(said).toContainEqual(expect.objectContaining({ words: 'Sample Hartlemere Clinic' }))
    unmount()
    expect(said[said.length - 1]).toBeNull()
    said.length = 0
    render(
      <FaxLineContext.Provider value={publish}>
        <OfficeDetailPanel officeId={7} showTitle={false} />
      </FaxLineContext.Provider>,
    )
    await drawn()
    expect(said).toEqual([])
  })
})

describe('the head, the acts and the foot', () => {
  it('opens the head with the seal line above the name, never a green Verified pill', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const seal = document.querySelector('[data-record-seal]') as HTMLElement
    expect(seal).toHaveClass('order-first')
    expect(seal.textContent).toBe('Checked 1 Oct 2026 by your team: Sample Checker')
    expect(seal.querySelector('[data-seal="team"]')).not.toBeNull()
    const head = document.querySelector('[data-record-head]') as HTMLElement
    expect(within(head).queryByText('Verified')).toBeNull()
  })

  it('an unverified office says Not yet verified in the head, with the empty outline', async () => {
    api.getOffice.mockResolvedValue({ ...office, verified_at: null, verified_by: null })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const seal = document.querySelector('[data-record-seal]') as HTMLElement
    expect(seal.textContent).toBe('Not yet verified')
    expect(seal.querySelector('[data-seal="off"]')).not.toBeNull()
  })

  it('puts the acts in the foot, above the check lines, and More actions opens upwards', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const foot = document.querySelector('[data-record-foot]') as HTMLElement
    const acts = foot.querySelector('[data-tour="record-actions"]') as HTMLElement
    expect(within(acts).getByRole('button', { name: 'Suggest a change' })).toBeInTheDocument()
    const checks = foot.querySelector('[data-tour="record-freshness"]') as HTMLElement
    expect(acts.compareDocumentPosition(checks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Nothing of the acts is left under the head.
    const head = document.querySelector('[data-record-head]') as HTMLElement
    expect(head.parentElement?.querySelector('[data-tour="record-actions"]')).toBeNull()
    fireEvent.click(within(acts).getByRole('button', { name: 'More actions' }))
    const menu = await screen.findByRole('menu', { name: 'More actions' })
    expect(menu).toHaveClass('bottom-full')
  })

  it('sets both check lines the same: 13 muted, seal 6 from its words', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const checks = document.querySelector('[data-tour="record-freshness"]') as HTMLElement
    expect(checks.className).toContain('text-[length:var(--fs-13)]')
    expect(checks.className).toContain('[&_.vstamp--line]:text-[length:var(--fs-13)]!')
    expect(checks.className).toContain('[&_.vstamp]:gap-1.5!')
    expect(checks.className).toContain('gap-1')
  })

  it('Mark verified turns into "Checked today", presses the team tick into the head and thanks the person', async () => {
    const due = { ...office, verified_at: null, verified_by: null }
    api.getOffice.mockResolvedValue(due)
    api.verifyOffice.mockResolvedValue({ ...due, verified_at: '2026-10-14T15:00:00Z', verified_by: 'Sample Person' })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Mark verified' }))
    await waitFor(() => expect(api.verifyOffice).toHaveBeenCalledWith(7))
    const done = await waitFor(() => {
      const el = document.querySelector('[data-done-check]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(done).toHaveTextContent('Checked today')
    expect(screen.queryByRole('button', { name: /Mark verified|Re-verify/ })).toBeNull()
    const seal = document.querySelector('[data-record-seal]') as HTMLElement
    expect(seal.textContent).toBe('Checked 14 Oct 2026 by your team: Sample Person')
    expect(seal.querySelector('[data-seal="team"]')).toHaveClass('vseal--press')
    // "Verified" is the engine's word; a person's check is "checked".
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      intent: 'positive', title: 'Sample Hartlemere Clinic, Sample Town checked.', body: 'Thanks, Sample.',
    }))
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/verified/i) }))
  })

  it('a head drawn from the copy the check replaced (Search\'s drawer) says the new check', async () => {
    const { RecordPills } = await import('../components/RecordHeader')
    const due = { ...office, verified_at: null, verified_by: null }
    api.getOffice.mockResolvedValue(due)
    api.verifyOffice.mockResolvedValue({ ...due, verified_at: '2026-10-14T15:00:00Z', verified_by: 'Sample Person' })
    render(
      <>
        <div data-testid="drawer-head"><RecordPills office={due} /></div>
        <OfficeDetailPanel officeId={7} showTitle={false} />
      </>,
    )
    await drawn()
    expect(screen.getByTestId('drawer-head')).toHaveTextContent('Not yet verified')
    fireEvent.click(screen.getByRole('button', { name: 'Mark verified' }))
    await waitFor(() => expect(screen.getByTestId('drawer-head')).toHaveTextContent('Checked 14 Oct 2026 by your team: Sample Person'))
  })

  it('says "accepts N of M plans", and "none confirmed yet" when no plan has an answer', async () => {
    const { unmount } = render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(screen.getByText('accepts 1 of 3 plans')).toBeInTheDocument()
    unmount()
    api.getOffice.mockResolvedValue({ ...office, insurance: { 'Sample Plan A': 'unknown', 'Sample Plan B': 'unknown' } })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    expect(screen.getByText('2 plans · none confirmed yet')).toBeInTheDocument()
    expect(screen.queryByText(/accepts 0/)).toBeNull()
  })

  it('shows New patients and Spanish spoken with the standard\'s marks, not status dots', async () => {
    api.getOffice.mockResolvedValue({ ...office, spanish: 'accepted' })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const np = screen.getByText('Taking')
    expect(np).toHaveClass('text-[var(--ds-color-ok)]')
    expect(np.querySelector('svg')).not.toBeNull()
    const es = screen.getByText('Yes')
    expect(es).toHaveClass('text-[var(--ds-color-ink)]')
    expect(es.querySelector('svg')).not.toBeNull()
    expect(document.querySelector('[data-callout="record-body"] .pill')).toBeNull()
  })

  it('sets the office tags as a row under the reach box', async () => {
    api.getOffice.mockResolvedValue({ ...office, subspecialty: 'Sample Tag A, Sample Tag B' })
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    const box = document.querySelector('[data-reach-box]') as HTMLElement
    const tags = document.querySelector('[data-record-tags]') as HTMLElement
    expect(box.nextElementSibling).toBe(tags)
    expect([...tags.querySelectorAll('.tag .t')].map((t) => t.textContent)).toEqual(['Sample Tag A', 'Sample Tag B'])
    expect(screen.queryByText('Subspecialties', { selector: 'dt' })).toBeNull()
  })

  it('stacks each plan\'s answer under its name on a phone, and sizes Changed as its label', async () => {
    render(<OfficeDetailPanel officeId={7} />)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest a change' }))
    const drawer = await screen.findByRole('dialog')
    const row = within(drawer).getByText('Sample Plan C').closest('.flex') as HTMLElement
    expect(row.className).toContain('max-[30rem]:flex-col')
    fireEvent.change(within(drawer).getByLabelText('Fax'), { target: { value: '262-555-0198' } })
    const chg = within(drawer).getByText('Changed', { selector: '.chg' })
    expect(chg.className).toContain('text-[length:var(--fs-13)]')
    expect(chg.className).toContain('font-bold')
  })

  it('retypes the fax header line while Suggest a change is open, counts the changes, and hands the line back', async () => {
    const { FaxLineContext } = await import('../components/faxLine')
    type Say = { words?: string; count?: { n: number; noun: string } } | null
    // As the shell holds it: the page's words, and what is said over them.
    let page: Say = { words: 'Sample search words' }
    let over: Say = null
    let line: Say = page
    const publish = (next: Say, isOver?: boolean) => {
      if (isOver) over = next
      else page = next
      line = over ?? page
    }
    render(
      <FaxLineContext.Provider value={publish}>
        <OfficeDetailPanel officeId={7} showTitle={false} />
      </FaxLineContext.Provider>,
    )
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest a change' }))
    const drawer = await screen.findByRole('dialog')
    await waitFor(() => expect(line).toEqual({ words: 'Suggest a change: Sample Hartlemere Clinic, Sample Town', count: { n: 0, noun: 'changes' } }))
    fireEvent.change(within(drawer).getByLabelText('Fax'), { target: { value: '262-555-0198' } })
    await waitFor(() => expect(line?.count).toEqual({ n: 1, noun: 'change' }))
    fireEvent.click(within(drawer).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(line).toEqual({ words: 'Sample search words' }))
  })
})
