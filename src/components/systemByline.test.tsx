import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DirectoryHistory from '../pages/DirectoryHistory'
import OfficeHistorySection from './OfficeHistorySection'
import { isSystemEvent, keepsOwnSummary } from '../lib/history'
import type { HistoryEvent, OfficeHistory } from '../lib/types'
vi.mock('../components/HowDoI', () => import('../pages/howDoIStub'))

// A row of a kind only the system writes (an office the directory source
// added, ages set from the clinic's own records) must not read "Submitted by
// someone no longer listed" -- the deleted-account wording. It names the app
// once and keeps its own label and summary, whichever name the API's version
// sends. Every name here is synthetic.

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

const NAME = 'ReferralFinderX (automatic)'
const EARLIER = 'ReferralFinderX data hygiene engine'
const SEED_SUMMARY = 'Ages corrected from Birth through 18 to All ages. The Pedi mark meant the office sees children too.'
const OLD_WORDS = /engine|hygiene|harvest|pipeline/i

const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  id: 'evt-1', change_type: 'update', outcome: 'approved',
  submitted_at: '2026-10-14T00:00:00Z', decided_at: '2026-10-14T00:00:00Z',
  submitted_by: 'Sample Author', decided_by: 'Sample Decider',
  summary: '', offices: [{ id: 7, provider_name: 'Sample Hartlemere Clinic', location: 'Sample Town' }],
  office_count: 1, changes: [], sites: [], closure: null, rejection_reason: '',
  ...over,
})

const seedRow = (over: Partial<HistoryEvent> = {}) => event({
  id: 'seed-1', change_type: 'clinic_seed', outcome: 'applied',
  submitted_by: '', decided_by: null, summary: SEED_SUMMARY,
  changes: [{ field: 'age_ranges', kind: 'ages', after: 'All ages', current: 'All ages', still_applies: true }],
  ...over,
})
const sourceRow = (by: string) => () => event({
  id: 'source-1', change_type: 'directory_seed', outcome: 'applied', submitted_by: by, decided_by: by, summary: SOURCE_SUMMARY,
})
const SOURCE_SUMMARY = 'Added from the directory source'
/** Each row as an API of some version sends it, with its label and summary. */
const ROWS: [string, () => HistoryEvent, string, string][] = [
  ['ages with no name', seedRow, "Set from the clinic's own records", SEED_SUMMARY],
  ['ages under the earlier name', () => seedRow({ submitted_by: EARLIER, decided_by: EARLIER }), "Set from the clinic's own records", SEED_SUMMARY],
  ['a source office with no name', sourceRow(''), 'Office from your directory source', SOURCE_SUMMARY],
  ['a source office under the earlier name', sourceRow(EARLIER), 'Office from your directory source', SOURCE_SUMMARY],
  ['a source office under the name', sourceRow(NAME), 'Office from your directory source', SOURCE_SUMMARY],
]
const deletedAccount = () => event({ id: 'gone-1', submitted_by: '', decided_by: 'Sample Decider' })

beforeEach(() => {
  screenWidth.wide = true
  api.directoryHistory.mockReset()
  api.officeHistory.mockReset()
})

describe('isSystemEvent', () => {
  it('reads a system-only kind with no submitter as the app\'s own', () => {
    expect(isSystemEvent({ change_type: 'clinic_seed', submitted_by: '' })).toBe(true)
    expect(isSystemEvent({ change_type: 'clinic_seed', submitted_by: null as unknown as string })).toBe(true)
    expect(isSystemEvent({ change_type: 'clinic_seed', submitted_by: EARLIER })).toBe(true)
    expect(isSystemEvent({ change_type: 'harvest_apply', submitted_by: '' })).toBe(true)
  })
  it('keeps a person on a seed they submitted, and a deleted account as nobody', () => {
    expect(isSystemEvent({ change_type: 'clinic_seed', submitted_by: 'Sample Author' })).toBe(false)
    expect(isSystemEvent({ change_type: 'update', submitted_by: '' })).toBe(false)
    expect(isSystemEvent({ change_type: 'direct_edit', submitted_by: '' })).toBe(false)
  })
  it('a row with its own summary keeps it, unless the API sent the general sentence', () => {
    expect(keepsOwnSummary({ change_type: 'clinic_seed', summary: SEED_SUMMARY })).toBe(true)
    expect(keepsOwnSummary({ change_type: 'directory_seed', summary: SOURCE_SUMMARY })).toBe(true)
    expect(keepsOwnSummary({ change_type: 'clinic_seed', summary: `Applied by the ${EARLIER}. Not a user-submitted request.` })).toBe(false)
    expect(keepsOwnSummary({ change_type: 'clinic_seed', summary: `Applied by ${NAME}. Not a user-submitted request.` })).toBe(false)
    expect(keepsOwnSummary({ change_type: 'harvest_apply', summary: SEED_SUMMARY })).toBe(false)
  })
})

describe.each(ROWS)(
  'Directory history, %s', (_what, seed, label, summary) => {
    async function open(events: HistoryEvent[]) {
      api.directoryHistory.mockResolvedValue({ total: events.length, events })
      render(<MemoryRouter><DirectoryHistory /></MemoryRouter>)
      await screen.findAllByText('Sample Hartlemere Clinic')
      return screen.getByRole('list', { name: /Reviewed changes/ })
    }

    it.each([true, false])('names the app once, keeps its label and summary (wide %s)', async (wide) => {
      screenWidth.wide = wide
      const list = await open([seed()])
      expect(list.textContent).not.toMatch(/no longer listed|Submitted by|Decided by/)
      expect(within(list).getByText(`Applied by ${NAME}`)).toBeInTheDocument()
      expect(within(list).getByText(label)).toBeInTheDocument()
      fireEvent.click(within(list).getByRole('button', { name: /Show details/ }))
      expect(within(list).getByText(summary)).toBeInTheDocument()
      expect(list.textContent?.split(NAME)).toHaveLength(2)
      expect(list.textContent).not.toMatch(OLD_WORDS)
    })

    it("a deleted account's own request beside it still reads as nobody listed", async () => {
      const list = await open([seed(), deletedAccount()])
      expect(list.textContent).toMatch(/Submitted by someone no longer listed/)
      expect(list.textContent?.match(/no longer listed/g)).toHaveLength(1)
    })
  })

describe.each(ROWS)(
  'the office History section, %s', (_what, seed, _label, summary) => {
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
      return (await screen.findByText(summary)).closest('ol, ul') as HTMLElement
    }

    it('names the app once and keeps the summary', async () => {
      const list = await open([seed()])
      expect(list.textContent).not.toMatch(/no longer listed|Submitted by/)
      expect(within(list).getByText(`Applied by ${NAME}.`)).toBeInTheDocument()
      expect(list.textContent?.split(NAME)).toHaveLength(2)
      expect(list.textContent).not.toMatch(OLD_WORDS)
    })

    it("a deleted account's own request still reads as nobody listed", async () => {
      const list = await open([seed(), deletedAccount()])
      expect(list.textContent?.match(/Submitted by someone no longer listed/g)).toHaveLength(1)
    })
  })
