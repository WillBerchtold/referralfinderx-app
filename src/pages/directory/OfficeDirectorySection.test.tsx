import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OfficeDirectorySection from './OfficeDirectorySection'
import type { OfficeDirectoryData } from '../../lib/directory'

afterEach(cleanup)

const data: OfficeDirectoryData = {
  office_id: 1,
  group: { id: 10, name: 'Bellmarsh University Health' },
  practice: { id: 20, name: 'Cardiovascular Institute' },
  place: { id: 30, name: 'Brightmoor Building', town: 'Sheboygan' },
  people: [
    { id: 1, display: 'George T. Charnwell, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false },
  ],
  people_count: 1,
  contact_lines: [],
  tags: [
    {
      tag: { id: 5, type: 'service', name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' },
      origins: [{ level: 'person', people: 1, names: ['Jon K. Lambroven'], source_url: '' }],
    },
  ],
}

/* A record's body (AfterShell) mounts from the frame after its head, as a
   transition: render, then let that frame run before asking for it. */
const withRouter = async (ui: React.ReactElement) => {
  const result = render(<MemoryRouter>{ui}</MemoryRouter>)
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  return result
}

describe('OfficeDirectorySection', () => {
  it('renders nothing for an unlinked office with no people', async () => {
    const { container } = await withRouter(
      <OfficeDirectorySection data={{ ...data, group: null, practice: null, place: null, people: [], people_count: 0 }} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('lists the people of an unlinked office (a clinic’s own office with its doctors), with no Part of line', async () => {
    await withRouter(<OfficeDirectorySection data={{ ...data, group: null, practice: null, place: null }} />)
    expect(screen.queryByRole('navigation', { name: 'Part of' })).toBeNull()
    expect(screen.getByRole('list', { name: 'People at this office' }).textContent).toContain('George T. Charnwell')
  })

  it('renders nothing while the call was refused (no data)', async () => {
    const { container } = await withRouter(<OfficeDirectorySection data={null} />)
    expect(container.firstChild).toBeNull()
  })

  it('names an unnamed place by its town alone', async () => {
    await withRouter(<OfficeDirectorySection data={{ ...data, place: { id: 31, name: '', town: 'Menomonee Falls' } }} />)
    expect(screen.getByRole('link', { name: 'Menomonee Falls' })).toHaveAttribute('href', '/directory/place/31')
  })

  it('prints the Part of breadcrumb, group and place as links', async () => {
    await withRouter(<OfficeDirectorySection data={data} />)
    const group = screen.getByRole('link', { name: 'Bellmarsh University Health' })
    expect(group).toHaveAttribute('href', '/directory/group/10')
    const place = screen.getByRole('link', { name: 'Brightmoor Building, Sheboygan' })
    expect(place).toHaveAttribute('href', '/directory/place/30')
    expect(screen.getByText('Cardiovascular Institute')).toBeInTheDocument()
  })

  it('lists people as links to their person page', async () => {
    await withRouter(<OfficeDirectorySection data={data} />)
    expect(screen.getByRole('heading', { name: 'People 1' })).toBeInTheDocument()
    const person = screen.getByRole('link', { name: 'George T. Charnwell, MD' })
    expect(person).toHaveAttribute('href', '/directory/person/1')
  })

  it('prints the offered-here tags grouped by type', async () => {
    await withRouter(<OfficeDirectorySection data={data} />)
    expect(screen.getByText('Offered here')).toBeInTheDocument()
    expect(screen.getByText('Service')).toBeInTheDocument()
    expect(screen.getByText('Echocardiography (Echo)')).toBeInTheDocument()
  })

  it('reads the Part of trail as a labelled navigation', async () => {
    await withRouter(<OfficeDirectorySection data={data} />)
    expect(screen.getByRole('navigation', { name: 'Part of' })).toHaveTextContent(
      'Bellmarsh University HealthCardiovascular InstituteBrightmoor Building, Sheboygan',
    )
  })

  /* The office record stages this block itself. */
  it('holds the people and labels until the host says, then draws them in that same render', () => {
    const { rerender } = render(
      <MemoryRouter><OfficeDirectorySection data={data} bodyShown={false} /></MemoryRouter>,
    )
    expect(screen.getByRole('navigation', { name: 'Part of' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'People 1' })).toBeNull()
    rerender(<MemoryRouter><OfficeDirectorySection data={data} bodyShown /></MemoryRouter>)
    // No frame of its own: present straight after the host's render.
    expect(screen.getByRole('heading', { name: 'People 1' })).toBeInTheDocument()
    expect(screen.getByText('Echocardiography (Echo)')).toBeInTheDocument()
  })
})
