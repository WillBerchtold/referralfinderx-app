import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PersonRecord from './PersonRecord'
import type { PersonRecordData } from '../../lib/directory'
import { historyDate } from '../../lib/history'

afterEach(cleanup)

const base: PersonRecordData = {
  id: 1,
  full_name: 'George T. Charnwell',
  first_name: 'George',
  last_name: 'Charnwell',
  credentials: 'MD, FACC',
  display: 'George T. Charnwell, MD, FACC',
  specialty: 'Cardiology',
  bio_url: '',
  npi: '9639391741',
  npi_citation: { host: 'npiregistry.cms.hhs.gov', retrieved_at: '2026-09-16T00:00:00Z', registry: true },
  verified_at: null,
  licenses: [],
  affiliations: [],
  works_at: [
    {
      office_id: 5,
      office_name: 'Bellmarsh University Health Cardiovascular Institute',
      is_closed: false,
      place: { id: 30, name: 'Brightmoor Building', town: 'Sheboygan' },
      group: { id: 10, name: 'Bellmarsh University Health' },
    },
  ],
  tags: [
    {
      tag: { id: 1, type: 'service', name: 'Consultative Cardiology', abbreviation: '', display: 'Consultative Cardiology' },
      source_url: 'https://example.com/their-page',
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

describe('PersonRecord', () => {
  it('prints the display name under the Person kicker, with the specialty as a chip', async () => {
    await withRouter(<PersonRecord data={base} />)
    expect(screen.getByRole('heading', { name: base.display })).toBeInTheDocument()
    expect(screen.getByText('Person')).toHaveClass('kicker')
    expect(screen.getByText('Cardiology')).toHaveClass('chip')
  })

  it('shows no specialty chip when none is recorded', async () => {
    await withRouter(<PersonRecord data={{ ...base, specialty: '' }} />)
    expect(screen.getByText('Person')).toBeInTheDocument()
    expect(screen.queryByText('Cardiology')).toBeNull()
  })

  it('reads the NPI as the number only, with no detail line', async () => {
    const { container } = await withRouter(<PersonRecord data={base} />)
    expect(screen.getByText('NPI')).toHaveClass('kicker')
    expect(screen.getByText('9639391741')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/Matched to the national NPI registry/)
    expect(container.textContent).not.toMatch(/source not recorded/)
  })

  it('renders cleanly from a clinic answer with no citation host and no label source', async () => {
    const clinic: PersonRecordData = {
      ...base,
      npi_citation: { retrieved_at: '2026-09-16T00:00:00Z', registry: true },
      tags: [{ tag: base.tags[0].tag }],
    }
    const { container } = await withRouter(<PersonRecord data={clinic} />)
    expect(screen.getByText('9639391741')).toBeInTheDocument()
    expect(screen.getByText('Consultative Cardiology')).toBeInTheDocument()
    // The only links are the record's own (works at): never an outside page.
    for (const a of container.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^\/(offices|directory)\//)
    expect(container.innerHTML).not.toMatch(/npiregistry|cms\.hhs|https?:|undefined|null/)
  })

  it('never prints the host or a label source an older API still sends', async () => {
    const { container } = await withRouter(<PersonRecord data={{
      ...base,
      npi_citation: { host: 'npi-mirror.example', retrieved_at: '2026-09-16T00:00:00Z', registry: false },
    }} />)
    expect(screen.getByText('9639391741')).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/npi-mirror|npiregistry|example\.com|their-page|https?:/)
    for (const a of container.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^\/(offices|directory)\//)
  })

  it('reads "No NPI on file yet" with no chip when there is no NPI', async () => {
    await withRouter(<PersonRecord data={{ ...base, npi: '', npi_citation: null }} />)
    expect(screen.getByText('No NPI on file yet')).toBeInTheDocument()
    expect(screen.queryByText(/^NPI /)).toBeNull()
  })

  it('copies the NPI to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    await withRouter(<PersonRecord data={base} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy NPI 9639391741' }))
    expect(writeText).toHaveBeenCalledWith('9639391741')
  })

  it('lists Works at with links to the place and the organization', async () => {
    await withRouter(<PersonRecord data={base} />)
    expect(screen.getByText('Works at')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Brightmoor Building, Sheboygan' })).toHaveAttribute('href', '/directory/place/30')
    expect(screen.getByRole('link', { name: 'Bellmarsh University Health' })).toHaveAttribute('href', '/directory/group/10')
  })

  it('names an unnamed place by its town, never by a street the route does not send', async () => {
    const w = { ...base.works_at[0], place: { id: 31, name: '', town: 'Menomonee Falls' } }
    await withRouter(<PersonRecord data={{ ...base, works_at: [w] }} />)
    expect(screen.getByRole('link', { name: 'Menomonee Falls' })).toHaveAttribute('href', '/directory/place/31')
  })

  it('prints a works-at line with no place or group without breaking', async () => {
    await withRouter(<PersonRecord data={{ ...base, works_at: [{ ...base.works_at[0], place: null, group: null }] }} />)
    expect(screen.getByText(base.works_at[0].office_name)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Bellmarsh University Health' })).toBeNull()
  })

  it('marks a closed office', async () => {
    await withRouter(<PersonRecord data={{ ...base, works_at: [{ ...base.works_at[0], is_closed: true }] }} />)
    expect(screen.getByText('Closed')).toBeInTheDocument()
  })

  it('lists Offers as labels only, with no link to their page', async () => {
    const { container } = await withRouter(<PersonRecord data={base} />)
    expect(screen.getByText('Offers')).toBeInTheDocument()
    const tag = screen.getByText('Consultative Cardiology')
    expect(tag.closest('li')?.querySelector('a')).toBeNull()
    expect(screen.queryByRole('link', { name: /^Their page/ })).toBeNull()
    // The label's source URL is on the data but nowhere in the document.
    expect(container.innerHTML).not.toContain('https://example.com/their-page')
  })

  it('links nowhere even when the profile carries its own page', async () => {
    const { container } = await withRouter(
      <PersonRecord data={{ ...base, bio_url: 'https://example.com/their-page' }} />,
    )
    expect(screen.queryByRole('link', { name: /^Their page/ })).toBeNull()
    expect(container.innerHTML).not.toContain('https://example.com/their-page')
  })

  it('omits Affiliations and Licenses when there are none', async () => {
    await withRouter(<PersonRecord data={base} />)
    expect(screen.queryByText('Affiliations')).toBeNull()
    expect(screen.queryByText('Licenses')).toBeNull()
  })

  it('reads an affiliation kind in plain words, never the stored code', async () => {
    await withRouter(
      <PersonRecord
        data={{
          ...base,
          affiliations: [{ kind: 'health_system', name: 'Sample Health', group_id: 10, facility_id: null }],
        }}
      />,
    )
    expect(screen.getByText('Health system')).toBeInTheDocument()
    expect(screen.queryByText('health_system')).toBeNull()
  })

  it('reads a licence line in the standard form', async () => {
    await withRouter(
      <PersonRecord
        data={{ ...base, licenses: [{ state: 'WI', number: 'MD12345', status: 'active', checked_at: '2026-09-01T00:00:00Z' }] }}
      />,
    )
    expect(screen.getByText(`WI · MD12345 · active · checked ${historyDate('2026-09-01T00:00:00Z')}`)).toBeInTheDocument()
    // American spelling, as the rest of the product.
    expect(screen.getByRole('heading', { name: /^Licenses/ })).toBeInTheDocument()
  })

  it("says the person's own check beside the empty outline, day first", async () => {
    const { container } = await withRouter(<PersonRecord data={{ ...base, verified_at: '2026-09-01T12:00:00Z' }} />)
    const line = container.querySelector('[data-record-checked]') as HTMLElement
    expect(line.textContent).toBe('Last checked 1 Sep 2026')
    expect(line.querySelector('[data-seal]')).toHaveAttribute('data-seal', 'off')
  })

  it('keeps the NPI tile inside the head, above its green rule', async () => {
    const { container } = await withRouter(<PersonRecord data={base} />)
    expect(container.querySelector('header')?.textContent).toContain('NPI')
  })

  it("links each works-at office to its own record, by the name the place record gives it", async () => {
    await withRouter(<PersonRecord data={base} />)
    // "Bellmarsh University Health Cardiovascular Institute" under the group
    // Bellmarsh University Health reads "Cardiovascular Institute".
    expect(screen.getByRole('link', { name: 'Cardiovascular Institute' })).toHaveAttribute(
      'href',
      `/offices/${base.works_at[0].office_id}`,
    )
  })
})

describe('PersonRecord specialties', () => {
  it('two specialties: one chip per name, main first', async () => {
    const { container } = await withRouter(
      <PersonRecord
        data={{
          ...base,
          specialty: 'Hematology',
          specialties: [
            { name: 'Oncology', main: false },
            { name: 'Hematology', main: true },
          ],
        }}
      />,
    )
    const chips = [...container.querySelectorAll('header .chip')].map((c) => c.textContent)
    expect(chips).toEqual(['Hematology', 'Oncology'])
  })

  it('only its specialty text: that chip, as today', async () => {
    const { container } = await withRouter(<PersonRecord data={base} />)
    expect([...container.querySelectorAll('header .chip')].map((c) => c.textContent)).toEqual(['Cardiology'])
  })
})
