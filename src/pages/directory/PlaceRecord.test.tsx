import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PlaceRecord from './PlaceRecord'
import type { PlaceRecordData } from '../../lib/directory'

afterEach(cleanup)

const office = (over: Partial<PlaceRecordData['offices'][number]> = {}): PlaceRecordData['offices'][number] => ({
  id: 1,
  name: 'Bellmarsh University Health Cardiovascular Institute',
  practice: { id: 1, name: 'Cardiovascular Institute' },
  specialty: 'Cardiology',
  phone: '1-855-555-0179',
  fax: '262-555-0178',
  website: '',
  new_patients: '',
  is_closed: false,
  verified_at: null,
  contact_lines: [],
  people: [
    { id: 1, display: 'George T. Charnwell, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false },
  ],
  people_count: 1,
  tags: [],
  ...over,
})

const data: PlaceRecordData = {
  id: 30,
  name: 'Brightmoor Building',
  kind: 'building',
  address_line: '20 Pemberlow Avenue, Suite 240, Sheboygan, WI 53081',
  town: 'Sheboygan',
  state: 'WI',
  postal_code: '53081',
  website: '',
  verified_at: null,
  group: { id: 10, name: 'Bellmarsh University Health' },
  offices: [office()],
  tags: [
    {
      tag: { id: 1, type: 'procedure', name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' },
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

describe('PlaceRecord', () => {
  it('prints inherited labels with where they come from and no source address', async () => {
    const sent = 'https://brightmoor-building.example/services'
    const { container } = await withRouter(<PlaceRecord data={{
      ...data,
      tags: [
        {
          tag: { id: 1, type: 'procedure', name: 'Echocardiography', abbreviation: 'Echo', display: 'Echocardiography (Echo)' },
          // A current clinic answer: no address at all.
          origins: [{ level: 'place', people: 0, names: [] }, { level: 'person', people: 1, names: ['Jon K. Lambroven'] }],
        },
        {
          tag: { id: 2, type: 'service', name: 'Cardiac Rehabilitation', abbreviation: '', display: 'Cardiac Rehabilitation' },
          // An older API: the address is sent, and never shown.
          origins: [{ level: 'group', people: 0, names: [], source_url: sent }],
        },
      ],
    }} />)
    expect(screen.getByText('Listed for this place · From Jon K. Lambroven')).toBeInTheDocument()
    expect(screen.getByText('Listed for the organization')).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/brightmoor-building\.example|https?:\/\/|↗/)
    // The record's own links (offices, people) and its phone: never an outside page.
    for (const a of container.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^(\/|tel:)/)
  })

  it('draws its head in the first frame and its offices, people and labels from the next', async () => {
    // Opening a place from search: the heavy body never mounts in the
    // frame the record opens.
    render(<MemoryRouter><PlaceRecord data={data} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 2, name: 'Brightmoor Building' })).toBeInTheDocument()
    expect(screen.queryByText('Offices here')).toBeNull()
    expect(screen.queryByText('Offered here')).toBeNull()
    await act(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    expect(screen.getByText('Offices here')).toBeInTheDocument()
    expect(screen.getByText('Offered here')).toBeInTheDocument()
  })

  it('prints the place name and address', async () => {
    await withRouter(<PlaceRecord data={data} />)
    expect(screen.getByRole('heading', { name: 'Brightmoor Building' })).toBeInTheDocument()
    expect(screen.getByText(data.address_line)).toBeInTheDocument()
  })

  it('titles an unnamed place by its street, the rest of its address under it', async () => {
    await withRouter(<PlaceRecord data={{ ...data, name: '' }} />)
    expect(screen.getByRole('heading', { level: 2, name: '20 Pemberlow Avenue' })).toBeInTheDocument()
    expect(screen.getByText('Suite 240, Sheboygan, WI 53081')).toBeInTheDocument()
  })

  it('links the organization in the meta line', async () => {
    await withRouter(<PlaceRecord data={data} />)
    const link = screen.getByRole('link', { name: 'Bellmarsh University Health' })
    expect(link).toHaveAttribute('href', '/directory/group/10')
  })

  it('prints each open office with phone, fax and a people link', async () => {
    await withRouter(<PlaceRecord data={data} />)
    expect(screen.getByText('Cardiovascular Institute')).toBeInTheDocument()
    expect(screen.getByText('1-855-555-0179')).toBeInTheDocument()
    expect(screen.getByText('262-555-0178')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy phone 1-855-555-0179' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'George T. Charnwell, MD' })).toHaveAttribute('href', '/directory/person/1')
  })

  it('puts the fax tile before the phone tile: the fax is what a referral goes to', async () => {
    await withRouter(<PlaceRecord data={data} />)
    const fax = screen.getByRole('button', { name: 'Copy fax 262-555-0178' })
    const phone = screen.getByRole('button', { name: 'Copy phone 1-855-555-0179' })
    expect(fax.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says the oldest check of its open offices, with the empty outline and no seal', async () => {
    const { container } = await withRouter(<PlaceRecord data={{
      ...data,
      offices: [
        office({ id: 1, verified_at: '2026-10-09T10:00:00Z' }),
        office({ id: 2, verified_at: '2026-09-02T10:00:00Z' }),
        // A closed office's date never counts.
        office({ id: 3, is_closed: true, verified_at: '2026-01-02T10:00:00Z' }),
      ],
    }} />)
    const line = container.querySelector('[data-record-checked]') as HTMLElement
    expect(line.textContent).toBe('Oldest site checked 2 Sep 2026')
    expect(line.querySelector('[data-seal]')).toHaveAttribute('data-seal', 'off')
  })

  it('says not yet verified when any open office was never checked', async () => {
    const { container } = await withRouter(<PlaceRecord data={{
      ...data,
      offices: [office({ id: 1, verified_at: '2026-10-09T10:00:00Z' }), office({ id: 2, verified_at: null })],
    }} />)
    expect(container.querySelector('[data-record-checked]')?.textContent).toBe('Oldest site not yet verified')
  })

  it("falls back to the place's own date with no open office, and to nothing without one", async () => {
    const { container } = await withRouter(<PlaceRecord data={{
      ...data, verified_at: '2026-08-01T12:00:00Z', offices: [office({ id: 2, is_closed: true })],
    }} />)
    expect(container.querySelector('[data-record-checked]')?.textContent).toBe('Last checked 1 Aug 2026')
    cleanup()
    const bare = await withRouter(<PlaceRecord data={{ ...data, offices: [] }} />)
    expect(bare.container.querySelector('[data-record-checked]')).toBeNull()
  })

  it('collapses closed offices behind a fold', async () => {
    await withRouter(<PlaceRecord data={{ ...data, offices: [office({ id: 2, is_closed: true })] }} />)
    expect(screen.queryByText('Cardiovascular Institute')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Closed offices (1)' }))
    expect(screen.getByText('Cardiovascular Institute')).toBeInTheDocument()
  })

  it('prints OFFERED HERE, with where each label comes from', async () => {
    await withRouter(<PlaceRecord data={data} />)
    expect(screen.getByText('Offered here')).toBeInTheDocument()
    expect(screen.getByText('Echocardiography (Echo)')).toBeInTheDocument()
    expect(screen.getByText('From Jon K. Lambroven')).toBeInTheDocument()
  })

  it("links each office's name to its own record", async () => {
    await withRouter(<PlaceRecord data={data} />)
    expect(screen.getByRole('link', { name: 'Cardiovascular Institute' })).toHaveAttribute('href', '/offices/1')
  })

  it('reads the new-patients answer as dot and word', async () => {
    await withRouter(<PlaceRecord data={{ ...data, offices: [office({ new_patients: 'accepted' })] }} />)
    expect(screen.getByText('Taking new patients')).toHaveClass('status', 'ok')
  })

  it('says how many more people there are beyond the list', async () => {
    await withRouter(<PlaceRecord data={{ ...data, offices: [office({ people_count: 4 })] }} />)
    expect(screen.getByText(/more$/)).toHaveTextContent('and 3 more')
  })

  it('links the website only when it is http(s), with no opener', async () => {
    await withRouter(<PlaceRecord data={{ ...data, website: 'https://brightmoor.example/' }} />)
    expect(screen.getByRole('link', { name: /brightmoor\.example/ })).toHaveAttribute('rel', 'noopener')
    cleanup()
    await withRouter(<PlaceRecord data={{ ...data, website: 'ftp://brightmoor.example/' }} />)
    expect(screen.queryByRole('link', { name: /brightmoor\.example/ })).toBeNull()
  })
})

describe('PlaceRecord specialties', () => {
  it('an office filed under two specialties shows one chip per name, main first', async () => {
    const { container } = await withRouter(
      <PlaceRecord
        data={{
          ...data,
          offices: [office({
            specialty: 'Hematology',
            specialties: [
              { name: 'Oncology', main: false },
              { name: 'Hematology', main: true },
            ],
          })],
        }}
      />,
    )
    const chips = [...container.querySelectorAll('[data-office="1"] .chip')].map((c) => c.textContent)
    expect(chips).toEqual(['Hematology', 'Oncology'])
  })

  it('an office with only its specialty text shows that chip, as today', async () => {
    const { container } = await withRouter(<PlaceRecord data={data} />)
    expect([...container.querySelectorAll('[data-office="1"] .chip')].map((c) => c.textContent)).toEqual([
      'Cardiology',
    ])
  })

  it('a person filed under two specialties reads "Hematology · Oncology" under the name', async () => {
    const { container } = await withRouter(
      <PlaceRecord
        data={{
          ...data,
          offices: [office({
            people: [{
              id: 1,
              display: 'Elena Marshvale, MD',
              credentials: 'MD',
              specialty: 'Hematology',
              specialties: [
                { name: 'Hematology', main: true },
                { name: 'Oncology', main: false },
              ],
              carries_match: false,
            }],
            people_count: 1,
          })],
        }}
      />,
    )
    const line = container.querySelector('.spl')!
    expect(line).toHaveAttribute('title', 'Hematology (main), Oncology')
    expect(line.querySelector('.full')).toHaveTextContent('Hematology · Oncology')
  })

  it('a person with only their specialty text reads it, as today', async () => {
    const { container } = await withRouter(<PlaceRecord data={data} />)
    expect(container.querySelector('.spl')).toBeNull()
    const faces = screen.getByRole('list', { name: /People at/ })
    expect(faces).toHaveTextContent('Cardiology')
  })
})
