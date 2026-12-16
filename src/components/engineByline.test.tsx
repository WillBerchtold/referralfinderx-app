import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DirectoryHistory from '../pages/DirectoryHistory'
import OfficeHistorySection from './OfficeHistorySection'
import { isEngineEvent, keepsOwnSummary } from '../lib/history'
import type { HistoryEvent, OfficeHistory } from '../lib/types'
vi.mock('../components/HowDoI', () => import('../pages/howDoIStub'))

// Clinic seed rows (`clinic_seed`, no submitter) must not read "Submitted by
// someone no longer listed" in a clinic's Directory history -- the
// deleted-account wording. Only the system writes a clinic seed, so one with
// no submitter is the data hygiene engine's. The label "Set from the clinic's
// own records" and the seed's own summary stay. A deleted account's own request still reads "someone no longer
// listed". Every name here is synthetic.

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
const SEED_SUMMARY = 'Ages corrected from Birth through 18 to All ages. The Pedi mark meant the office sees children too.'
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

// The seed row as the live API sent it before the fix (empty names) and as
// it sends it after (the engine on both ends): both must read the engine.
const seedBefore = (over: Partial<HistoryEvent> = {}) => event({
  id: 'seed-1', change_type: 'clinic_seed', outcome: 'applied',
  submitted_by: '', decided_by: null, summary: SEED_SUMMARY,
  changes: [{ field: 'age_ranges', kind: 'ages', after: 'All ages', current: 'All ages', still_applies: true }],
  ...over,
})
const seedAfter = () => seedBefore({ submitted_by: ENGINE, decided_by: ENGINE })
const deletedAccount = () => event({ id: 'gone-1', submitted_by: '', decided_by: 'Sample Decider' })

beforeEach(() => {
  screenWidth.wide = true
  api.directoryHistory.mockReset()
  api.officeHistory.mockReset()
})

describe('isEngineEvent', () => {
  it('reads a system-only kind with no submitter as the engine', () => {
    expect(isEngineEvent({ change_type: 'clinic_seed', submitted_by: '' })).toBe(true)
    expect(isEngineEvent({ change_type: 'clinic_seed', submitted_by: null as unknown as string })).toBe(true)
    expect(isEngineEvent({ change_type: 'clinic_seed', submitted_by: ENGINE })).toBe(true)
    expect(isEngineEvent({ change_type: 'harvest_apply', submitted_by: '' })).toBe(true)
  })
  it('keeps a person on a seed they submitted, and a deleted account as nobody', () => {
    expect(isEngineEvent({ change_type: 'clinic_seed', submitted_by: 'Sample Author' })).toBe(false)
    expect(isEngineEvent({ change_type: 'update', submitted_by: '' })).toBe(false)
    expect(isEngineEvent({ change_type: 'direct_edit', submitted_by: '' })).toBe(false)
  })
  it('a seed keeps its own summary; a sealed one and a fill do not', () => {
    expect(keepsOwnSummary({ change_type: 'clinic_seed', summary: SEED_SUMMARY })).toBe(true)
    expect(keepsOwnSummary({ change_type: 'clinic_seed', summary: `Applied by the ${ENGINE}. Not a user-submitted request.` })).toBe(false)
    expect(keepsOwnSummary({ change_type: 'harvest_apply', summary: SEED_SUMMARY })).toBe(false)
  })
})

describe.each([['before the API fix', seedBefore], ['after the API fix', seedAfter]])(
  'Directory history, a clinic seed %s', (_when, seed) => {
    async function open(events: HistoryEvent[]) {
      api.directoryHistory.mockResolvedValue({ total: events.length, events })
      render(<MemoryRouter><DirectoryHistory /></MemoryRouter>)
      await screen.findAllByText('Sample Hartlemere Clinic')
      return screen.getByRole('list', { name: /Reviewed changes/ })
    }

    it.each([true, false])('reads the engine, keeps its label and summary (wide %s)', async (wide) => {
      screenWidth.wide = wide
      const list = await open([seed()])
      expect(list.textContent).not.toMatch(/no longer listed|Submitted by|Decided by/)
      expect(within(list).getByText(`Applied by the ${ENGINE}`)).toBeInTheDocument()
      expect(within(list).getByText("Set from the clinic's own records")).toBeInTheDocument()
      fireEvent.click(within(list).getByRole('button', { name: /Show details/ }))
      expect(within(list).getByText(SEED_SUMMARY)).toBeInTheDocument()
      expect(list.textContent?.split(ENGINE)).toHaveLength(2)
      expect(list.textContent).not.toMatch(SEALED)
    })

    it("a deleted account's own request beside it still reads as nobody listed", async () => {
      const list = await open([seed(), deletedAccount()])
      expect(list.textContent).toMatch(/Submitted by someone no longer listed/)
      expect(list.textContent?.match(/no longer listed/g)).toHaveLength(1)
    })
  })

describe.each([['before the API fix', seedBefore], ['after the API fix', seedAfter]])(
  'the office History section, a clinic seed %s', (_when, seed) => {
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
      return (await screen.findByText(SEED_SUMMARY)).closest('ol, ul') as HTMLElement
    }

    it('names the engine once and keeps the summary', async () => {
      const list = await open([seed()])
      expect(list.textContent).not.toMatch(/no longer listed|Submitted by/)
      expect(within(list).getByText(`Applied by the ${ENGINE}.`)).toBeInTheDocument()
      expect(list.textContent?.split(ENGINE)).toHaveLength(2)
      expect(list.textContent).not.toMatch(SEALED)
    })

    it("a deleted account's own request still reads as nobody listed", async () => {
      const list = await open([seed(), deletedAccount()])
      expect(list.textContent?.match(/Submitted by someone no longer listed/g)).toHaveLength(1)
    })
  })
