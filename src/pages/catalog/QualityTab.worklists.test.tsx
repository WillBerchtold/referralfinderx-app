import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import QualityTab from './QualityTab'
import type { AgesWorklistItem, QualityWorklists, WorklistItem } from '../../lib/types'

// The stewardship worklists, and the fourth list, "Ages to confirm": the
// specialty on each row, the specialty-aware presets, "Whole office" and the
// warning line. Every name here is synthetic.

afterEach(() => cleanup())

const agesItem = (over: Partial<AgesWorklistItem>): AgesWorklistItem => ({
  office_id: 1, provider_name: 'Sample Office', location: 'Sample Town', specialty: 'Sample Specialty',
  updated_at: '2026-09-01T00:00:00Z', ages_text: 'Ages not recorded',
  presets: ['all_ages', 'adults_18_and_over', 'adults_65_and_over', 'children_under_18', 'birth_through_21'],
  ...over,
})

// The fifth list,
// "Specialty names to review", one row per office still carrying a retired
// specialty name.
const labelsItems: WorklistItem[] = [
  {
    office_id: 21, provider_name: 'Sample Ear Nose Throat', location: 'Sample Town',
    specialty: 'Otolaryngology (ENT)', updated_at: '2026-09-01T00:00:00Z',
  },
  {
    office_id: 22, provider_name: 'Sample Family Medicine', location: 'Sample Town',
    specialty: 'Family Medicine', updated_at: '2026-09-01T00:00:00Z',
  },
]

const agesItems: AgesWorklistItem[] = [
  agesItem({
    office_id: 11, provider_name: 'Sample Kids Clinic', specialty: 'Pediatrics', ages_text: 'Sees children · ages not confirmed',
    presets: ['children_under_18', 'birth_through_21', 'all_ages', 'adults_18_and_over', 'adults_65_and_over'],
  }),
  agesItem({
    office_id: 12, provider_name: 'Sample Unclear Office', specialty: 'Family Medicine',
    ages_text: 'Sees children · ages not confirmed',
  }),
  agesItem({ office_id: 13, provider_name: 'Sample Quiet Office', specialty: 'Dermatology' }),
]

const worklists = (): QualityWorklists => ({
  no_town: {
    total: 76,
    items: [
      { office_id: 1, provider_name: 'Blank Town Clinic', location: '', specialty: 'Cardiology', updated_at: '2026-08-01T00:00:00Z' },
    ],
  },
  town_unmatched: { total: 6, items: [] },
  no_insurance: { total: 183, items: [] },
  ages_to_confirm: { total: 3, items: agesItems },
  labels_to_decide: { total: 2, items: labelsItems },
})

const { api, profile } = vi.hoisted(() => ({
  api: {
    qualityReport: vi.fn(),
    qualityWorklists: vi.fn(),
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(),
    updateOfficeAges: vi.fn(),
  },
  profile: { id: 'u1', role: 'steward' },
}))

vi.mock('../../lib/api', () => ({ api }))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ profile, session: { access_token: 't' }, refreshProfile: () => Promise.resolve() }),
  hasRole: () => true,
}))
const toast = vi.fn()
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast, closeToast: vi.fn() }) }))

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  toast.mockReset()
  profile.role = 'steward'
  api.qualityReport.mockResolvedValue({ near_duplicate_specialties: [], near_duplicate_subspecialties: [], offices_without_town: [] })
  api.qualityWorklists.mockImplementation(() => Promise.resolve(worklists()))
  api.updateOfficeAges.mockResolvedValue({})
  api.getDirectoryOffice.mockRejectedValue(new Error('not linked'))
})

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{`${loc.pathname}${loc.search}${loc.hash}`}</p>
}

function renderAt(entry = '/catalog?tab=quality') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/catalog" element={<><QualityTab /><Where /></>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

const agesList = () => screen.getByRole('list', { name: 'Offices whose ages to confirm' })

describe('QualityTab worklists', () => {
  it('renders a count for all five worklists', async () => {
    renderAt()
    await waitFor(() => expect(screen.getAllByText('76').length).toBeGreaterThan(0))
    expect(screen.getByText('6')).toBeInTheDocument()
    expect(screen.getByText('183')).toBeInTheDocument()
    expect(screen.getAllByText('No town on file').length).toBeGreaterThan(0)
    expect(screen.getByText('Town not on the town list')).toBeInTheDocument()
    expect(screen.getByText('No insurance recorded')).toBeInTheDocument()
    expect(screen.getByText('Ages to confirm')).toBeInTheDocument()
    // The fifth card.
    expect(screen.getByText('Specialty names to review')).toBeInTheDocument()
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)
    // The default-selected worklist (no_town) shows its one row.
    expect(await screen.findByText('Blank Town Clinic')).toBeInTheDocument()
  })
})

describe('QualityTab: Ages to confirm', () => {
  it('opens on the list its link names, and asks the server for that section', async () => {
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Kids Clinic')
    expect(api.qualityWorklists).toHaveBeenCalledWith('ages_to_confirm', 25, 0)
    expect(screen.getByRole('button', { name: /Ages to confirm/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('lists each office with its specialty, its town and its own Ages text', async () => {
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Kids Clinic')
    const rows = within(agesList()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(within(rows[0]).getByText('Sample Kids Clinic')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Pediatrics')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Sees children · ages not confirmed')).toBeInTheDocument()
    // The town sits on the name line, so two offices sharing a name differ.
    expect(within(rows[0]).getByText('Sample Town')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Family Medicine')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Dermatology')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Ages not recorded')).toBeInTheDocument()
  })

  it('offers the presets in the specialty-aware order the row carries, as "Whole office" with the warning line', async () => {
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Kids Clinic')
    const [kids, , quiet] = within(agesList()).getAllByRole('listitem')
    const presetNames = (row: HTMLElement) =>
      within(within(row).getByRole('group', { name: /One-tap ages/ })).getAllByRole('button').map((b) => b.textContent)
    expect(presetNames(kids)).toEqual([
      'Children under 18', 'Birth through 21', 'All ages', 'Adults 18 and over', 'Adults 65 and over',
    ])
    expect(presetNames(quiet)).toEqual([
      'All ages', 'Adults 18 and over', 'Adults 65 and over', 'Children under 18', 'Birth through 21',
    ])
    expect(within(kids).getByText('Whole office')).toBeInTheDocument()
    expect(within(kids).getByText('Patients outside these ages will not find this office in search.')).toBeInTheDocument()
  })

  it('a row from an older server that still lists birth_through_18 draws no "Birth through 18" one-tap', async () => {
    api.qualityWorklists.mockImplementation(() => Promise.resolve({
      ...worklists(),
      ages_to_confirm: {
        total: 1,
        items: [agesItem({
          office_id: 11, provider_name: 'Sample Kids Clinic', specialty: 'Pediatrics',
          presets: ['children_under_18', 'birth_through_18', 'birth_through_21', 'all_ages', 'adults_18_and_over', 'adults_65_and_over'],
        })],
      },
    }))
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Kids Clinic')
    const [kids] = within(agesList()).getAllByRole('listitem')
    const oneTap = within(kids).getByRole('group', { name: /One-tap ages/ })
    expect(within(oneTap).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Children under 18', 'Birth through 21', 'All ages', 'Adults 18 and over', 'Adults 65 and over',
    ])
    expect(within(oneTap).queryByRole('button', { name: 'Birth through 18' })).not.toBeInTheDocument()
  })

  it('a preset calls the direct edit as a whole-office range, keeping the office\'s program rows', async () => {
    api.getOffice.mockResolvedValue({
      id: 13, provider_name: 'Sample Quiet Office', specialty: 'Dermatology',
      age_ranges: [{ min_age_months: 36, under_age_months: 216, program: 'Sample Child Program', origin: '', text: 'Ages 3 through 17' }],
    })
    api.getDirectoryOffice.mockResolvedValue({ office_id: 13, tags: [{ tag: { id: 70, name: 'Sample Child Program' } }] })
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Quiet Office')
    const quiet = within(agesList()).getAllByRole('listitem')[2]
    fireEvent.click(within(quiet).getByRole('button', { name: 'Adults 18 and over' }))
    await waitFor(() => expect(api.updateOfficeAges).toHaveBeenCalled())
    expect(api.updateOfficeAges).toHaveBeenCalledWith(13, {
      age_ranges: [
        { min_age_months: 216, under_age_months: null, tag_id: null },
        { min_age_months: 36, under_age_months: 216, tag_id: 70 },
      ],
    })
    // The list is read again, so the office leaves it.
    await waitFor(() => expect(api.qualityWorklists).toHaveBeenCalledTimes(2))
  })

  it('never writes a preset over a program row it cannot match: it sends the user to the full editor', async () => {
    api.getOffice.mockResolvedValue({
      id: 13, provider_name: 'Sample Quiet Office', specialty: 'Dermatology',
      age_ranges: [{ min_age_months: 36, under_age_months: 216, program: 'Unlisted Program', origin: '', text: 'Ages 3 through 17' }],
    })
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Quiet Office')
    const quiet = within(agesList()).getAllByRole('listitem')[2]
    fireEvent.click(within(quiet).getByRole('button', { name: 'All ages' }))
    expect(await within(quiet).findByRole('alert')).toHaveTextContent(/full editor/)
    expect(api.updateOfficeAges).not.toHaveBeenCalled()
  })

  it('choosing the Ages card puts the list in the address', async () => {
    renderAt()
    await screen.findByText('Blank Town Clinic')
    fireEvent.click(screen.getByRole('button', { name: /Ages to confirm/ }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('list=ages_to_confirm'))
    expect(screen.getByTestId('where')).toHaveTextContent('tab=quality')
  })
})

describe('QualityTab: Specialty names to review', () => {
  it('opens on the list its link names, and asks the server for that section', async () => {
    renderAt('/catalog?tab=quality&list=labels_to_decide')
    await screen.findByText('Sample Ear Nose Throat')
    expect(api.qualityWorklists).toHaveBeenCalledWith('labels_to_decide', 25, 0)
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('Specialty names to review')
  })

  it('lists each office with its specialty and the reason', async () => {
    renderAt('/catalog?tab=quality&list=labels_to_decide')
    await screen.findByText('Sample Ear Nose Throat')
    const list = screen.getByRole('list', { name: 'Offices on the specialty names to review worklist' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Otolaryngology (ENT)')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Specialty names to review')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Sample Family Medicine')).toBeInTheDocument()
  })

  it('shows nothing to decide when no office carries a retired name', async () => {
    api.qualityWorklists.mockImplementation(() => Promise.resolve({
      ...worklists(),
      labels_to_decide: { total: 0, items: [] },
    }))
    renderAt('/catalog?tab=quality&list=labels_to_decide')
    expect(await screen.findByText('Nothing to decide')).toBeInTheDocument()
  })
})

// An office name is a 44 px target on a
// phone (the touch size). jsdom has no layout, so the test reads the classes
// that carry it; in a browser it measures 44 at 390, 360, and 390 at 125 %.
describe('QualityTab: office name links on a phone', () => {
  it('every office link in a worklist row carries the phone touch height', async () => {
    renderAt('/catalog?tab=quality&list=ages_to_confirm')
    await screen.findByText('Sample Kids Clinic')
    const links = within(agesList()).getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/offices/'))
    expect(links.length).toBeGreaterThan(0)
    for (const a of links) {
      expect(a.className).toContain('max-[30rem]:min-h-[var(--ds-size-touch)]')
      expect(a.className).toContain('max-[30rem]:items-center')
    }
  })
})
