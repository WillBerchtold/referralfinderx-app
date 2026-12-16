import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DirectoryHistory from '../pages/DirectoryHistory'
import OfficeHistorySection from './OfficeHistorySection'
import { isEngineEvent } from '../lib/history'
import type { HistoryEvent, OfficeHistory } from '../lib/types'
vi.mock('../components/HowDoI', () => import('../pages/howDoIStub'))

// The offices a clinic's own list adds to its own directory each get one
// history row of the new system change type `clinic_list` (written by the match, no submitter). In the app that
// row reads "Added from your list on {day}": never as the ReferralFinderX data hygiene engine's work (the API
// lists `clinic_list` with `clinic_seed` in SYSTEM_CHANGE_TYPES, which `isEngineEvent` would turn into the engine),
// and never as the deleted-account wording "someone no longer listed". The pattern is the engine byline's
// (src/components/engineByline.test.tsx). Every name here is synthetic.

afterEach(cleanup)

const { api, screenWidth } = vi.hoisted(() => ({
  api: { directoryHistory: vi.fn(), officeHistory: vi.fn() },
  screenWidth: { wide: true },
}))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/useMediaQuery', () => ({
  useMediaQuery: () => screenWidth.wide,
  useElementRemWidth: () => 0,
}))

const ENGINE = 'ReferralFinderX data hygiene engine'
// noon UTC: the same calendar day in every time zone the suite may run in
const WHEN = '2026-10-17T12:00:00Z'
const LINE = 'Added from your list on 17 Oct 2026'
// No credit to anyone but the engine, no old engine name, no batch, no page.
const SEALED = /collected by|checked by|harvest|pipeline|trial|batch|https?:|www\./i

const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id: 'evt-1', change_type: 'update', outcome: 'approved',
  submitted_at: '2026-10-14T00:00:00Z', decided_at: '2026-10-14T00:00:00Z',
  submitted_by: 'Sample Author', decided_by: 'Sample Decider',
  summary: '', offices: [{ id: 7, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  office_count: 1, changes: [], sites: [], closure: null, rejection_reason: '',
  ...over,
})

/** The row the match writes: the new type, applied at once, no submitter and no decider. */
const listRow = (over: Partial<HistoryEvent> = {}) => event({
  id: 'list-1', change_type: 'clinic_list' as unknown as HistoryEvent['change_type'], outcome: 'applied',
  submitted_at: WHEN, decided_at: WHEN, submitted_by: '', decided_by: null, ...over,
})
const deletedAccount = () => event({ id: 'gone-1', submitted_by: '', decided_by: 'Sample Decider' })

beforeEach(() => {
  screenWidth.wide = true
  api.directoryHistory.mockReset()
  api.officeHistory.mockReset()
})

describe('isEngineEvent', () => {
  it('a clinic_list row with no submitter is not the engine\'s', () => {
    expect(isEngineEvent({ change_type: 'clinic_list' as HistoryEvent['change_type'], submitted_by: '' })).toBe(false)
    expect(isEngineEvent({ change_type: 'clinic_list' as HistoryEvent['change_type'], submitted_by: null as unknown as string })).toBe(false)
  })
})

describe('Directory history, a clinic_list row', () => {
  async function open(events: HistoryEvent[]) {
    api.directoryHistory.mockResolvedValue({ total: events.length, events })
    render(<MemoryRouter><DirectoryHistory /></MemoryRouter>)
    await screen.findAllByText('Sample Hartlemere Clinic')
    return screen.getByRole('list', { name: /Reviewed changes/ })
  }

  it.each([true, false])('reads "Added from your list on {day}", never the engine, never "no longer listed" (wide %s)', async (wide) => {
    screenWidth.wide = wide
    const list = await open([listRow()])
    expect(list.textContent).toContain(LINE)
    expect(list.textContent).not.toMatch(/no longer listed|Submitted by|Decided by/)
    expect(list.textContent).not.toContain(ENGINE)
    expect(list.textContent).not.toMatch(/Applied by the/)
    expect(list.textContent).not.toMatch(SEALED)
  })

  it('opening the entry\'s details keeps the same words', async () => {
    const list = await open([listRow()])
    const more = within(list).queryByRole('button', { name: /Show details/ })
    if (more) fireEvent.click(more)
    expect(list.textContent).toContain(LINE)
    expect(list.textContent).not.toContain(ENGINE)
    expect(list.textContent).not.toMatch(/no longer listed/)
  })

  it('a deleted account\'s own request beside it still reads as nobody listed, once', async () => {
    const list = await open([listRow(), deletedAccount()])
    expect(list.textContent).toContain(LINE)
    expect(list.textContent?.match(/no longer listed/g)).toHaveLength(1)
  })
})

describe('the office History section, a clinic_list row', () => {
  const page = (events: HistoryEvent[]): OfficeHistory => ({
    total: events.length, events,
    office: { id: 7, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' },
    is_closed: false, verification: { verified_at: null, verified_by: '' }, closure: null,
  } as unknown as OfficeHistory)

  async function open(events: HistoryEvent[]) {
    api.officeHistory.mockResolvedValue(page(events))
    render(<MemoryRouter><OfficeHistorySection officeId={7} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    await screen.findByText(/Every reviewed change this office/)
    return (await screen.findByText(new RegExp(LINE), undefined, { timeout: 2000 })).closest('ol, ul') as HTMLElement
  }

  it('reads "Added from your list on {day}" once, and names no engine and no account', async () => {
    const list = await open([listRow()])
    expect(list.textContent).toContain(LINE)
    expect(list.textContent).not.toMatch(/no longer listed|Submitted by/)
    expect(list.textContent).not.toContain(ENGINE)
    expect(list.textContent?.match(/Added from your list/g)).toHaveLength(1)
    expect(list.textContent).not.toMatch(SEALED)
  })

  it('a deleted account\'s own request beside it still reads as nobody listed, once', async () => {
    const list = await open([listRow(), deletedAccount()])
    expect(list.textContent?.match(/Submitted by someone no longer listed/g)).toHaveLength(1)
  })
})
