import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import QualityTab from './QualityTab'
import type { QualityWorklists } from '../../lib/types'

// The Data quality tab as two panels -- the worklists
// with the ruled intro, opening on the first list that has anything on it,
// one plain empty sentence per list; the report with its own heading row and
// Check again as that row's action, its section headings at 700. Every name
// here is synthetic.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({
  api: { qualityReport: vi.fn(), qualityWorklists: vi.fn(), updateMe: vi.fn() },
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api, ApiError: actual.ApiError }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'u1', role: 'steward', ui_prefs: {} }, session: null, refreshProfile: () => Promise.resolve() }),
  hasRole: () => true,
}))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn(), closeToast: vi.fn() }) }))

const empty = (): QualityWorklists => ({
  no_town: { total: 0, items: [] },
  town_unmatched: { total: 0, items: [] },
  no_insurance: { total: 0, items: [] },
  ages_to_confirm: { total: 0, items: [] },
  labels_to_decide: { total: 0, items: [] },
})

const report = {
  near_duplicate_specialties: [['Sample Therapy', 'Sample Therapies', 0.9]],
  near_duplicate_subspecialties: [],
  offices_without_town: [],
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  api.qualityReport.mockResolvedValue(report)
  api.updateMe.mockResolvedValue({})
})

const renderAt = (entry = '/catalog?tab=quality') =>
  render(<MemoryRouter initialEntries={[entry]}><QualityTab /></MemoryRouter>)

describe('Data quality: opening list, intro, panels and errors', () => {
  it('opens on the first list with anything on it, not an empty one', async () => {
    api.qualityWorklists.mockImplementation((sec: string) => Promise.resolve({
      ...empty(),
      no_insurance: {
        total: 4,
        items: sec === 'no_insurance'
          ? [{ office_id: 9, provider_name: 'Sample Bare Clinic', location: 'Sample Town', specialty: 'Cardiology', updated_at: '2026-08-01T00:00:00Z' }]
          : [],
      },
    }))
    renderAt()
    expect(await screen.findByText('Sample Bare Clinic')).toBeInTheDocument()
    expect(api.qualityWorklists).toHaveBeenLastCalledWith('no_insurance', 25, 0)
    const card = screen.getAllByRole('button', { name: /No insurance recorded/ }).find((b) => b.hasAttribute('aria-pressed'))
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Nothing on this worklist')).toBeNull()
  })

  it('a list the link names opens even when it is empty, with its own plain sentence', async () => {
    api.qualityWorklists.mockResolvedValue({ ...empty(), no_insurance: { total: 4, items: [] } })
    renderAt('/catalog?tab=quality&list=no_town')
    expect(await screen.findByText('Every open office has a town on file.')).toBeInTheDocument()
    expect(api.qualityWorklists).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/for this list/)).toBeNull()
  })

  it('reads the intro in plain words', async () => {
    api.qualityWorklists.mockResolvedValue(empty())
    renderAt()
    expect(await screen.findByText(/use Suggest a change on the office; Advanced can edit it directly\./)).toBeInTheDocument()
    expect(screen.queryByText(/ReferralFinderX is still checking|update form/)).toBeNull()
  })

  it('puts the worklists and the report in panels, Check again in the report heading row', async () => {
    api.qualityWorklists.mockResolvedValue(empty())
    const { container } = renderAt()
    const heading = await screen.findByRole('heading', { name: 'Quality report' })
    expect(container.querySelectorAll('.panel')).toHaveLength(2)
    // The panel's heading row is an ActionRow: the
    // heading sits on its text side, Check again on its actions side.
    const row = heading.parentElement?.parentElement as HTMLElement
    expect(row.className).toContain('flex-wrap')
    expect(within(row).getByRole('button', { name: 'Check again' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Worklists' })).toBeInTheDocument()
    const sub = await screen.findByRole('heading', { name: 'Possible duplicate specialties' })
    expect(sub.className).toMatch(/font-bold/)
    expect(sub.className).toMatch(/--fs-14/)
  })

  it('a report that fails leaves the worklists in place, and says so in plain words', async () => {
    api.qualityWorklists.mockResolvedValue(empty())
    api.qualityReport.mockRejectedValue(new TypeError('Failed to fetch'))
    renderAt()
    expect(await screen.findByText("Couldn't run the quality report. Try again.")).toBeInTheDocument()
    expect(screen.queryByText('Failed to fetch')).toBeNull()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Worklists' })).toBeInTheDocument())
  })
})
