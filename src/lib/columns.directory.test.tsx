import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { columnDef } from './columns'
import type { Office, OfficeGroup } from './types'

/**
 * `lib/columns.tsx`: the match chip in the Name cell, derived values in the Specialty, Location
 * and Region cells for seeded rows, and the Specialty cell's tier-0 tooltip.
 * Every name here is synthetic.
 */

afterEach(cleanup)

const office = (over: Partial<Office> = {}): Office => ({
  id: 1,
  provider_name: 'Sample Harbor Practice',
  specialty: 'Allergy',
  subspecialty: '',
  location: 'Harbor Town',
  region: 'South County',
  phone: '262-555-0100',
  fax: '',
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'unknown',
  booking_delay: '',
  notes: '',
  website: '',
  is_closed: false,
  closure: null,
  updated_at: null,
  verified_at: null,
  verified_by: null,
  insurance: {},
  insurance_verified: null,
  custom: {},
  created_at: '2026-01-01T00:00:00Z',
  specialty_match: null,
  derived: null,
  ...over,
})

const group = (sites: Office[], over: Partial<OfficeGroup> = {}): OfficeGroup => ({
  kind: 'group',
  provider_name: sites[0].provider_name,
  site_count: sites.length,
  specialties: [],
  regions: [],
  towns: [],
  subspecialty: '',
  phone: '',
  fax: '',
  booking_delay: '',
  website: '',
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'unknown',
  insurance: {},
  varies: [],
  verified_at: null,
  closed_count: 0,
  sites,
  ...over,
})

const ctx = { searched: 'Physical Therapy' }

describe('the match chip in the Name cell', () => {
  it.each([
    [{ tier: 1, reason: 'office_label', label: 'Physical Therapy', people: [], people_count: 0 }, 'Labelled Physical Therapy'],
    [{ tier: 1, reason: 'listed', label: 'PT', people: [], people_count: 0 }, 'Listed as PT'],
    [{ tier: 2, reason: 'person_label', label: 'Physical Therapy', people: ['Dr. Sample'], people_count: 3 }, 'Through Dr. Sample (and 2 others)'],
  ] as const)('reads %o as "%s"', (match, text) => {
    render(<>{columnDef('provider_name').render(office({ specialty_match: { ...match, people: [...match.people] } }), ctx)}</>)
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByText('Sample Harbor Practice')).toBeInTheDocument()
  })

  it('shows nothing for a main-specialty match', () => {
    const { container } = render(
      <>{columnDef('provider_name').render(office({ specialty_match: { tier: 0, reason: 'main', label: 'Physical Therapy', people: [], people_count: 0 } }), ctx)}</>,
    )
    expect(container.textContent).toBe('Sample Harbor Practice')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('shows nothing without a specialty search (no match on the row)', () => {
    const { container } = render(<>{columnDef('provider_name').render(office(), { searched: '' })}</>)
    expect(container.textContent).toBe('Sample Harbor Practice')
  })

  it('carries the long form, and names the reviewed list for "Listed as PT"', () => {
    render(<>{columnDef('provider_name').render(office({ specialty_match: { tier: 1, reason: 'listed', label: 'PT', people: [], people_count: 0 } }), ctx)}</>)
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip.textContent).toContain("which ReferralFinderX's reviewed list reads as Physical Therapy")
  })

  it('does not name the reviewed list when the label is the searched name', () => {
    render(<>{columnDef('provider_name').render(office({ specialty_match: { tier: 1, reason: 'office_label', label: 'Physical Therapy', people: [], people_count: 0 } }), ctx)}</>)
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip.textContent).not.toContain('reviewed list')
  })

  it('a grouped row shows the chip of its best site, and nothing once any site is a main match', () => {
    const listed = office({ id: 2, specialty_match: { tier: 1, reason: 'listed', label: 'PT', people: [], people_count: 0 } })
    const byPerson = office({ id: 3, specialty_match: { tier: 2, reason: 'person_label', label: 'Physical Therapy', people: ['Dr. Sample'], people_count: 1 } })
    render(<>{columnDef('provider_name').renderGroup(group([byPerson, listed]), ctx)}</>)
    expect(screen.getByText('Listed as PT')).toBeInTheDocument()
    cleanup()
    const main = office({ id: 4, specialty_match: { tier: 0, reason: 'main', label: 'Physical Therapy', people: [], people_count: 0 } })
    const { container } = render(<>{columnDef('provider_name').renderGroup(group([listed, main]), ctx)}</>)
    expect(container.textContent).not.toContain('Listed as')
  })
})

describe('the Specialty cell', () => {
  it('shows the derived specialty for a seeded row whose own text is blank', () => {
    render(<>{columnDef('specialty').render(office({ specialty: '', derived: { specialty: 'Physical Therapy', town: '', region: '' } }), ctx)}</>)
    expect(screen.getByText('Physical Therapy')).toBeInTheDocument()
  })

  it('keeps the clinic text when there is some', () => {
    render(<>{columnDef('specialty').render(office({ specialty: 'Allergy', derived: { specialty: 'Physical Therapy', town: '', region: '' } }), ctx)}</>)
    expect(screen.getByText('Allergy')).toBeInTheDocument()
    expect(screen.queryByText('Physical Therapy')).toBeNull()
  })

  it('carries the tier-0 tooltip when the main specialty was read through a listed name ("PT/OT")', () => {
    render(<>{columnDef('specialty').render(office({ specialty: 'PT/OT', specialty_match: { tier: 0, reason: 'main', label: 'PT/OT', people: [], people_count: 0 } }), ctx)}</>)
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip.textContent).toBe("PT/OT, which ReferralFinderX's reviewed list reads as Physical Therapy")
    // Still no chip.
    expect(screen.queryByText(/^Listed as/)).toBeNull()
  })

  it('has no tooltip for a tier-0 match on the searched name itself', () => {
    render(<>{columnDef('specialty').render(office({ specialty: 'Physical Therapy', specialty_match: { tier: 0, reason: 'main', label: 'Physical Therapy', people: [], people_count: 0 } }), ctx)}</>)
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull()
  })

  it('a grouped row with no specialties shows the distinct derived specialty of its sites', () => {
    const a = office({ id: 2, specialty: '', derived: { specialty: 'Physical Therapy', town: 'Harbor Town', region: '' } })
    const b = office({ id: 3, specialty: '', derived: { specialty: 'Physical Therapy', town: 'Mill Town', region: '' } })
    render(<>{columnDef('specialty').renderGroup(group([a, b]), ctx)}</>)
    expect(screen.getByText('Physical Therapy')).toBeInTheDocument()
  })
})

describe('the Location (Town) and Region cells', () => {
  it('shows the derived town for a seeded row whose own location is blank', () => {
    render(<>{columnDef('location').render(office({ location: '', derived: { specialty: '', town: 'Mill Town', region: 'Racine' } }), ctx)}</>)
    expect(screen.getByText('Mill Town')).toBeInTheDocument()
  })

  it('shows a location the clinic has written (a touched location) as written', () => {
    render(<>{columnDef('location').render(office({ location: 'Harbor Town', derived: { specialty: '', town: 'Mill Town', region: 'Racine' } }), ctx)}</>)
    expect(screen.getByText('Harbor Town')).toBeInTheDocument()
    expect(screen.queryByText('Mill Town')).toBeNull()
  })

  it('a grouped row with no regions shows the derived regions of its sites', () => {
    const a = office({ id: 2, region: '', derived: { specialty: '', town: 'Mill Town', region: 'Racine' } })
    const b = office({ id: 3, region: '', derived: { specialty: '', town: 'Harbor Town', region: 'South County' } })
    render(<>{columnDef('location').renderGroup(group([a, b]), ctx)}</>)
    expect(screen.getByText('Racine · South County')).toBeInTheDocument()
  })
})

/**
 * The Website cell links
 * only an http(s) URL, through the same `isHttpUrl` gate the directory record
 * pages use (`lib/directory.ts`) -- anything else renders as plain text, never
 * as an href.
 */
describe('the Website cell', () => {
  it('renders an https value as a link', () => {
    render(<>{columnDef('website').render(office({ website: 'https://example.com' }))}</>)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveTextContent('example.com')
  })

  it('renders an http value as a link', () => {
    render(<>{columnDef('website').render(office({ website: 'http://example.com' }))}</>)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', 'http://example.com')
  })

  it('renders a javascript: value as plain text, never an anchor', () => {
    render(<>{columnDef('website').render(office({ website: 'javascript:alert(1)' }))}</>)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument()
  })

  it('renders a data: value as plain text, never an anchor', () => {
    render(<>{columnDef('website').render(office({ website: 'data:text/html,<script>1</script>' }))}</>)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('data:text/html,<script>1</script>')).toBeInTheDocument()
  })

  it('renders a relative path as plain text, never an anchor', () => {
    render(<>{columnDef('website').render(office({ website: '/etc/passwd' }))}</>)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('/etc/passwd')).toBeInTheDocument()
  })

  it('shows an em dash when the office has no website', () => {
    render(<>{columnDef('website').render(office({ website: '' }))}</>)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
