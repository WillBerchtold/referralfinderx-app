import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import QualityTab from './QualityTab'

// The report's town section reads "Offices without a town"
// (the API's offices_without_town), expected to be empty. Names are synthetic.

afterEach(cleanup)

const { api } = vi.hoisted(() => ({ api: { qualityReport: vi.fn(), qualityWorklists: vi.fn(), updateMe: vi.fn() } }))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api, ApiError: actual.ApiError }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'u1', role: 'steward', ui_prefs: {} }, session: null, refreshProfile: () => Promise.resolve() }),
  hasRole: () => true,
}))
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn(), closeToast: vi.fn() }) }))

const lists = {
  no_town: { total: 0, items: [] },
  town_unmatched: { total: 0, items: [] },
  no_insurance: { total: 0, items: [] },
  ages_to_confirm: { total: 0, items: [] },
  labels_to_decide: { total: 0, items: [] },
}
const base = { near_duplicate_specialties: [], near_duplicate_subspecialties: [] }

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  api.qualityWorklists.mockResolvedValue(lists)
})
const renderTab = () => render(<MemoryRouter><QualityTab /></MemoryRouter>)

describe('Quality report, Offices without a town', () => {
  it('none: the section says None found with a count of 0', async () => {
    api.qualityReport.mockResolvedValue({ ...base, offices_without_town: [] })
    renderTab()
    const head = await screen.findByRole('heading', { name: /Offices without a town/ })
    expect(head).toHaveTextContent('(0)')
    expect(head.closest('section')).toHaveTextContent('None found.')
    expect(screen.queryByText(/unmapped|Offices whose town has no county/i)).toBeNull()
  })

  it('some: each office links to its record', async () => {
    api.qualityReport.mockResolvedValue({
      ...base,
      offices_without_town: [{ office_id: 12, provider_name: 'Sample Clinic', location: 'Samplton' }],
    })
    renderTab()
    const link = await screen.findByRole('link', { name: 'Sample Clinic' })
    expect(link).toHaveAttribute('href', '/offices/12')
    expect(screen.getByRole('heading', { name: /Offices without a town/ })).toHaveTextContent('(1)')
  })
})
