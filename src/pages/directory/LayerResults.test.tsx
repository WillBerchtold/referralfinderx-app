import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import LayerResults from './LayerResults'
import { layerKindWord, type LayerMatch } from '../../lib/directory'

afterEach(cleanup)

const practiceResult = (over: Partial<LayerMatch> = {}): LayerMatch => ({
  layer: 'practice',
  id: 1,
  name: 'Corvane Allergy Partners',
  kind: 'practice',
  group: { id: 5, name: 'Corvane Health' },
  place: null,
  match: { tier: 3, reason: 'practice_label', label: 'Allergy', people: [], people_count: 0 },
  offices: [
    {
      id: 100,
      name: 'Corvane Health, 5 Brindle Road, Twin Lakes',
      practice: null,
      specialty: '',
      phone: '262-555-0100',
      fax: '',
      website: '',
      new_patients: '',
      is_closed: false,
      verified_at: null,
      match: null,
      context: true,
      location: 'Twin Lakes',
      address_line: '5 Brindle Road',
      own_address: false,
      people: [],
      people_count: 0,
    },
  ],
  offices_total: 2,
  offices_in_results: 0,
  ...over,
})

const withRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('LayerResults', () => {
  it('renders nothing with no layer result', () => {
    const { container } = withRouter(<LayerResults results={[]} searched="Allergy" />)
    expect(container.firstChild).toBeNull()
  })

  it('heads the block "Also offered by this group"', () => {
    withRouter(<LayerResults results={[practiceResult()]} searched="Allergy" />)
    expect(screen.getByRole('heading', { name: 'Also offered by this group' })).toBeInTheDocument()
    expect(screen.queryByText(/without a named office/i)).toBeNull()
  })

  it('says "these groups" when the results come from more than one group', () => {
    const other = practiceResult({ id: 2, group: { id: 6, name: 'Hartlemere Health' } })
    withRouter(<LayerResults results={[practiceResult(), other]} searched="Allergy" />)
    expect(screen.getByRole('heading', { name: 'Also offered by these groups' })).toBeInTheDocument()
  })

  it('prints the name, kicker, sentence and context offices', () => {
    withRouter(<LayerResults results={[practiceResult()]} searched="Allergy" />)
    expect(screen.getByText('Corvane Allergy Partners')).toBeInTheDocument()
    expect(screen.getByText('Practice · Corvane Health')).toBeInTheDocument()
    expect(screen.getByText('Offered by this practice; no specific office listed.')).toBeInTheDocument()
    expect(screen.getByText('Corvane Health, 5 Brindle Road, Twin Lakes')).toBeInTheDocument()
  })

  it('links a place or group result to its own record page, but not a practice', () => {
    withRouter(<LayerResults results={[practiceResult()]} searched="Allergy" />)
    expect(screen.queryByRole('link', { name: 'Corvane Allergy Partners' })).toBeNull()

    const groupResult = practiceResult({ layer: 'group', id: 5, name: 'Corvane Health', group: null })
    withRouter(<LayerResults results={[groupResult]} searched="Allergy" />)
    expect(screen.getByRole('link', { name: 'Corvane Health' })).toHaveAttribute('href', '/directory/group/5')
  })

  it('reads "{n} of its offices are in the results" only when some are', () => {
    withRouter(<LayerResults results={[practiceResult({ offices_in_results: 2 })]} searched="Allergy" />)
    expect(screen.getByText('2 of its offices are in the results')).toBeInTheDocument()
  })

  it('shows the first 3 results and expands the rest on "Show all"', () => {
    const results = [1, 2, 3, 4, 5].map((id) => practiceResult({ id, name: `Practice ${id}` }))
    withRouter(<LayerResults results={results} searched="Allergy" />)
    expect(screen.getByText('Practice 3')).toBeInTheDocument()
    expect(screen.queryByText('Practice 4')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }))
    expect(screen.getByText('Practice 4')).toBeInTheDocument()
  })

  it('collapses to one muted summary line on a later page', () => {
    withRouter(<LayerResults results={[practiceResult(), practiceResult({ id: 2 })]} searched="Allergy" firstPage={false} />)
    expect(screen.getByText('Also offered by this group: 2 on page 1.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Also offered by this group' })).toBeNull()
  })
})

describe('layerKindWord', () => {
  it('reads "practices" for practice-only results', () => {
    expect(layerKindWord([practiceResult()])).toBe('practices')
  })
  it('reads "places" and "groups" for a single-kind set of each', () => {
    expect(layerKindWord([practiceResult({ layer: 'place' })])).toBe('places')
    expect(layerKindWord([practiceResult({ layer: 'group' })])).toBe('groups')
  })
  it('reads "other results" for a mix', () => {
    expect(layerKindWord([practiceResult({ layer: 'place' }), practiceResult({ layer: 'group', id: 2 })])).toBe('other results')
  })
})
