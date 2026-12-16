import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Physical Therapy', count: 1 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    similarOffices: vi.fn(),
    submitChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))

// Held clinic: no `release1` on the profile, so every screen renders the
// default markup.
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))

vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const MESSAGE = "Couldn't check for duplicates right now — try again in a moment."

type Mocked = { api: { similarOffices: ReturnType<typeof vi.fn> } }
async function similarOffices() {
  const { api } = (await import('../lib/api')) as unknown as Mocked
  return api.similarOffices
}

function typeName(value: string) {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value } })
}

beforeEach(async () => { (await similarOffices()).mockReset() })
afterEach(cleanup)

describe('OfficeWizard duplicate check', () => {
  it('says so when the check is refused with a 429', async () => {
    const { ApiError } = (await import('../lib/api')) as unknown as {
      ApiError: new (status: number, message: string) => Error
    }
    ;(await similarOffices()).mockRejectedValue(new ApiError(429, 'Too many requests'))
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText('Offices with a similar name')).not.toBeInTheDocument()
  })

  it('says so when the network fails', async () => {
    ;(await similarOffices()).mockRejectedValue(new TypeError('Failed to fetch'))
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
  })

  it('shows nothing for a clean answer with no matches', async () => {
    const fn = await similarOffices()
    fn.mockResolvedValue([])
    typeName('Rivenmoor Cardiology')
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(/Checking for offices/)).not.toBeInTheDocument())
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument()
    expect(screen.queryByText('Offices with a similar name')).not.toBeInTheDocument()
    expect(screen.queryByText('This may already be in the directory')).not.toBeInTheDocument()
  })

  it('shows the matches for a good answer', async () => {
    ;(await similarOffices()).mockResolvedValue([
      { id: 7, provider_name: 'Rivenmoor Cardiology Group', location: 'Waukesha', is_closed: false, similarity: 0.95, reason: 'name_contains' },
    ])
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText('Rivenmoor Cardiology Group')).toBeInTheDocument()
    expect(screen.getByText('Name contains yours')).toBeInTheDocument()
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument()
  })

  it('checks again from the message and clears it on a good answer', async () => {
    const fn = await similarOffices()
    fn.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fn.mockResolvedValueOnce([])
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(/Checking for offices/)).not.toBeInTheDocument())
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument()
  })

  it('clears the message when the name drops under 3 characters', async () => {
    ;(await similarOffices()).mockRejectedValue(new TypeError('Failed to fetch'))
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Ri' } })
    await waitFor(() => expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument())
  })

  it('reads an unknown reason as Similar name', async () => {
    ;(await similarOffices()).mockResolvedValue([
      { id: 9, provider_name: 'Rivenmoor Cardiology', location: 'Waukesha', is_closed: false, similarity: 0.5, reason: 'mystery' },
    ])
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText('Similar name')).toBeInTheDocument()
  })

  /**
   * With no strong match (every similarity under 0.9) the step 1
   * alert is the green "Offices with a similar name", never the amber "This
   * may already be in the directory". The branch exists in `DupAlert` and
   * the test data had simply never produced it.
   */
  const SIMILAR_ONLY = [
    { id: 31, provider_name: 'Rivenmoor Cardiac Care', location: 'Jefferson', is_closed: false, similarity: 0.64, reason: 'similar_name' },
    { id: 32, provider_name: 'Rivenmoor Cardiology Partners', location: 'Sheboygan', is_closed: false, similarity: 0.72, reason: 'name_contains' },
  ]

  it('shows the green similar-name alert when no strong match exists', async () => {
    ;(await similarOffices()).mockResolvedValue(SIMILAR_ONLY)
    typeName('Rivenmoor Cardiology')
    expect(await screen.findByText('Offices with a similar name')).toBeInTheDocument()
    expect(screen.getByText('Not necessarily a problem, but worth a look.')).toBeInTheDocument()
    expect(screen.getByText('Rivenmoor Cardiac Care')).toBeInTheDocument()
    expect(screen.getByText('Rivenmoor Cardiology Partners')).toBeInTheDocument()
    expect(screen.queryByText('This may already be in the directory')).toBeNull()
  })

  it('reads each reason in plain words, never a percentage', async () => {
    ;(await similarOffices()).mockResolvedValue([
      { id: 1, provider_name: 'Rivenmoor Cardiology', location: 'Waukesha', is_closed: false, similarity: 0.97, reason: 'same_name' },
      { id: 2, provider_name: 'Rivenmoor Cardiology', location: 'Caledonia', is_closed: false, similarity: 0.95, reason: 'same_name_different_suite' },
      { id: 3, provider_name: 'Hartlemere Spine Center', location: 'Caledonia', is_closed: false, similarity: 0.92, reason: 'same_address' },
      { id: 4, provider_name: 'Rivenmoor Cardiology Partners', location: 'Sheboygan', is_closed: false, similarity: 0.72, reason: 'name_contains' },
      { id: 5, provider_name: 'Rivenmoor Cardiac Care', location: 'Jefferson', is_closed: false, similarity: 0.64, reason: 'similar_name' },
    ])
    typeName('Rivenmoor Cardiology')
    for (const words of ['Same name', 'Same name, different suite', 'Same address', 'Name contains yours', 'Similar name']) {
      expect(await screen.findByText(words)).toBeInTheDocument()
    }
    // A strong match is present, so the amber title reads, not the green one.
    expect(screen.getByText('This may already be in the directory')).toBeInTheDocument()
    expect(screen.queryByText('Offices with a similar name')).toBeNull()
    expect(document.body.textContent).not.toMatch(/% alike/)
    expect(screen.getByText('Same name')).toHaveClass('why', 'strong')
    expect(screen.getByText('Same name, different suite')).toHaveClass('why', 'strong')
    expect(screen.getByText('Same address')).toHaveClass('why', 'strong')
    expect(screen.getByText('Name contains yours')).toHaveClass('why')
    expect(screen.getByText('Name contains yours')).not.toHaveClass('strong')
    expect(screen.getByText('Similar name')).not.toHaveClass('strong')
  })

  it('lists the reason under the office name, never beside it', async () => {
    ;(await similarOffices()).mockResolvedValue([
      { id: 1, provider_name: 'Rivenmoor Cardiology', location: 'Waukesha', is_closed: false, similarity: 0.97, reason: 'same_name' },
    ])
    typeName('Rivenmoor Cardiology')
    const pill = await screen.findByText('Same name')
    const row = pill.closest('li')!
    // Stacked, not space-between: the pill follows the name block.
    expect(row.className).not.toMatch(/justify-between/)
    expect(pill.previousElementSibling?.textContent).toContain('Rivenmoor Cardiology')
  })
})

describe('OfficeWizard street check', () => {
  const STREET_ROWS = [
    { id: 11, provider_name: 'Orrisvale Physical Therapy', location: 'Caledonia', is_closed: false, similarity: 0.95, reason: 'same_name_different_suite' },
    { id: 12, provider_name: 'Hartlemere Spine Center', location: 'Caledonia', is_closed: false, similarity: 0.92, reason: 'same_address' },
  ]

  async function toLocations() {
    const fn = await similarOffices()
    fn.mockImplementation((_name: string, street = '') =>
      Promise.resolve(street ? STREET_ROWS : []),
    )
    render(<OfficeWizard open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Orrisvale Physical Therapy' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('Orrisvale Physical Therapy'))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const specialty = await screen.findByLabelText('Specialty')
    fireEvent.change(specialty, { target: { value: 'Physical Therapy' } })
    fireEvent.keyDown(specialty, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByLabelText('Street')
    return fn
  }

  async function fillSite(i: number, town: string, street: string) {
    pickTown(i, town)
    fireEvent.change(screen.getAllByLabelText('Street')[i], { target: { value: street } })
  }

  async function submit() {
    const { api } = (await import('../lib/api')) as unknown as {
      api: { submitChangeRequest: ReturnType<typeof vi.fn> }
    }
    const before = api.submitChangeRequest.mock.calls.length
    for (const next of ['Next', 'Next', 'Next']) {
      await waitFor(() => expect(screen.getByRole('button', { name: next })).not.toBeDisabled())
      fireEvent.click(screen.getByRole('button', { name: next }))
    }
    const send = screen.getByRole('button', { name: 'Submit for review' })
    await waitFor(() => expect(send).not.toBeDisabled())
    fireEvent.click(send)
    await waitFor(() => expect(api.submitChangeRequest.mock.calls.length).toBeGreaterThan(before))
    const calls = api.submitChangeRequest.mock.calls
    return calls[calls.length - 1][0]
  }

  it('re-asks with the street and shows that site’s alert', async () => {
    const fn = await toLocations()
    fireEvent.change(screen.getByLabelText('Street'), { target: { value: '84 Foxmarrow Lane, Suite 240' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith(
      'Orrisvale Physical Therapy', '84 Foxmarrow Lane, Suite 240',
    ))
    expect(await screen.findByText('Same name, different suite')).toBeInTheDocument()
    expect(screen.getByText('Same address')).toBeInTheDocument()
  })

  it('the site alert lists only street rows under the caution title', async () => {
    const fn = await similarOffices()
    fn.mockImplementation((_name: string, street = '') =>
      Promise.resolve(street ? [
        { id: 21, provider_name: 'Hartlemere Spine Center', location: 'Caledonia', is_closed: false, similarity: 0.3, reason: 'same_address', address_line: '84 Foxmarrow Lane, Suite 240' },
        { id: 22, provider_name: 'Orrisvale Physical Therapy', location: 'Waukesha', is_closed: false, similarity: 0.95, reason: 'same_name', address_line: '' },
      ] : []),
    )
    render(<OfficeWizard open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Orrisvale Physical Therapy' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('Orrisvale Physical Therapy'))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const specialty = await screen.findByLabelText('Specialty')
    fireEvent.change(specialty, { target: { value: 'Physical Therapy' } })
    fireEvent.keyDown(specialty, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByLabelText('Street')
    fireEvent.change(screen.getByLabelText('Street'), { target: { value: '84 Foxmarrow Lane, Suite 240' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith(
      'Orrisvale Physical Therapy', '84 Foxmarrow Lane, Suite 240',
    ))
    expect(await screen.findByText('This may already be in the directory')).toBeInTheDocument()
    expect(screen.getByText('Same address')).toBeInTheDocument()
    expect(screen.queryByText('Same name')).toBeNull()
    expect(screen.queryByText('Offices with a similar name')).toBeNull()
    expect(screen.getByText('· 84 Foxmarrow Lane, Suite 240, Caledonia')).toBeInTheDocument()
  })

  it('renders no empty alert wrapper when a site has only name rows', async () => {
    const fn = await similarOffices()
    fn.mockImplementation((_name: string, street = '') =>
      Promise.resolve(street ? [
        { id: 22, provider_name: 'Orrisvale Physical Therapy', location: 'Waukesha', is_closed: false, similarity: 0.95, reason: 'same_name', address_line: '' },
      ] : []),
    )
    render(<OfficeWizard open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Orrisvale Physical Therapy' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('Orrisvale Physical Therapy'))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const specialty = await screen.findByLabelText('Specialty')
    fireEvent.change(specialty, { target: { value: 'Physical Therapy' } })
    fireEvent.keyDown(specialty, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const street = await screen.findByLabelText('Street')
    fireEvent.change(street, { target: { value: '84 Foxmarrow Lane, Suite 240' } })
    await waitFor(() => expect(fn).toHaveBeenCalledWith(
      'Orrisvale Physical Therapy', '84 Foxmarrow Lane, Suite 240',
    ))
    // Let the answer land, then check nothing rendered under the site.
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByText('This may already be in the directory')).toBeNull()
    expect(street.closest('li')?.querySelector('[aria-live]')).toBeNull()
  })

  it('clearing the street clears the site alert', async () => {
    const fn = await toLocations()
    fireEvent.change(screen.getByLabelText('Street'), { target: { value: '84 Foxmarrow Lane, Suite 240' } })
    expect(await screen.findByText('Same address')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Street'), { target: { value: '' } })
    await waitFor(() => expect(screen.queryByText('Same address')).toBeNull())
    expect(fn).toHaveBeenCalled()
  })

  it('sends the street as address_line for one site', async () => {
    await toLocations()
    await fillSite(0, 'Caledonia', '84 Foxmarrow Lane, Suite 240')
    const body = await submit()
    expect(body.change_type).toBe('add_office')
    expect(body.payload.address_line).toBe('84 Foxmarrow Lane, Suite 240')
  })

  // Each site carries its town by id and no region.
  it('sends each site’s street for several sites', async () => {
    await toLocations()
    await fillSite(0, 'Caledonia', '84 Foxmarrow Lane, Suite 240')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    expect(await screen.findAllByLabelText('Town')).toHaveLength(2)
    await fillSite(1, 'New Berlin', '9 Example Way')
    const body = await submit()
    expect(body.change_type).toBe('add_offices')
    expect(body.payload.locations).toEqual([
      { town: 'town:5510174300', location: 'Caledonia', address_line: '84 Foxmarrow Lane, Suite 240' },
      { town: 'town:5513319180', location: 'New Berlin', address_line: '9 Example Way' },
    ])
  })
})
