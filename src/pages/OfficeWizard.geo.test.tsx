import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { pickTown } from '../test/townPicks'

// Add an office files each location by a town picked
// from the list. The town travels as its id (and the other name it goes by),
// the county comes with it and shows read only, there is no Region box, and a
// town the API refuses is said as written under the field. Names fictional
// except the reference's own towns.

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Pediatrics', count: 3 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listLocations: vi.fn(() => Promise.reject(new Error('the old town list is not read'))),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
    requestAddition: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: 'owner' } }) }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

type Sent = { change_type: string; payload: Record<string, unknown> }
const apiMock = async () => (await import('../lib/api')).api as unknown as Record<string, ReturnType<typeof vi.fn>>

beforeEach(async () => {
  const api = await apiMock()
  api.submitChangeRequest.mockReset()
  api.submitChangeRequest.mockResolvedValue({})
})

async function toLocations() {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Plumbrook Street Pediatrics' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  fireEvent.change(specialty, { target: { value: 'Pediatrics' } })
  fireEvent.keyDown(specialty, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findAllByRole('combobox', { name: 'Town' })
  // The list has landed.
  await waitFor(async () => expect((await apiMock()).listPlaces).toHaveBeenCalled())
}

async function submitFromLocations(): Promise<Sent> {
  const api = await apiMock()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return api.submitChangeRequest.mock.calls[0][0] as Sent
}

describe('Add an office files the town by id', () => {
  it('picking Whiteaker sends its town and its other name by id, and no region', async () => {
    await toLocations()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_office')
    expect(sent.payload.town).toBe('town:4103907000')
    expect(sent.payload.place).toBe('place:4103907000:whiteaker')
    expect(sent.payload.location).toBe('Whiteaker (Eugene)')
    expect('region' in sent.payload).toBe(false)
  })

  it('a town picked alone sends no place key', async () => {
    await toLocations()
    pickTown(0, 'Eugene')
    const sent = await submitFromLocations()
    expect(sent.payload.town).toBe('town:4103907000')
    expect('place' in sent.payload).toBe(false)
  })

  it('several locations each carry their own town in locations[]', async () => {
    await toLocations()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    pickTown(1, 'Fort Atkinson')
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_offices')
    const sites = sent.payload.locations as Record<string, unknown>[]
    expect(sites.map((s) => [s.town, s.place ?? null, 'region' in s])).toEqual([
      ['town:4103907000', 'place:4103907000:whiteaker', false],
      ['town:5505573760', null, false],
    ])
  })

  it('the same town picked twice stops Next with the plain line', async () => {
    await toLocations()
    pickTown(0, 'Fort Atkinson')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    pickTown(1, 'Fort Atkinson')
    expect(screen.getAllByText(/Already listed above/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('Next waits for a town from the list', async () => {
    await toLocations()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    pickTown(0, 'Eugene')
    expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled()
  })
})

describe('the official town list', () => {
  it('the form reads the reference list (the official towns of the clinic\u2019s states), never Search\u2019s', async () => {
    await toLocations()
    const api = await apiMock()
    expect(api.listPlaces).toHaveBeenCalledWith({ scope: 'reference' })
    expect(api.listPlaces.mock.calls.every((c) => (c[0] as { scope?: string } | undefined)?.scope === 'reference')).toBe(true)
  })
})

describe('the Town field', () => {
  it('has no Region box; the county shows read only once a town is picked', async () => {
    await toLocations()
    expect(screen.queryByRole('combobox', { name: 'Region' })).toBeNull()
    expect(screen.queryByText('Lane County')).toBeNull()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    const county = screen.getByText('Lane County')
    // Words, not a box: nothing to type into.
    expect(county.closest('input, select, textarea, button')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Town' })).toHaveTextContent('Whiteaker (Eugene)')
    // The review says the town and its county.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Whiteaker (Eugene)')).toBeInTheDocument()
    expect(screen.getByText(/· Lane County/)).toBeInTheDocument()
    expect(screen.queryByText(/No region yet/)).toBeNull()
  })

  it('offers towns and their other names only, never counties or areas', async () => {
    await toLocations()
    fireEvent.click(screen.getByRole('combobox', { name: 'Town' }))
    const list = screen.getByRole('listbox', { name: 'Towns' })
    expect(within(list).queryByRole('group', { name: 'Counties' })).toBeNull()
    expect(within(list).queryByRole('group', { name: 'Areas' })).toBeNull()
    expect(within(list).getByRole('group', { name: 'Towns' })).toBeInTheDocument()
    expect(within(list).queryByRole('option', { name: /County/ })).toBeNull()
  })

  it('works from the keyboard: arrow opens, type, arrow and Enter pick, focus comes back', async () => {
    await toLocations()
    const trigger = screen.getByRole('combobox', { name: 'Town' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const box = screen.getByRole('combobox', { name: 'Type a town' })
    await waitFor(() => expect(document.activeElement).toBe(box))
    fireEvent.change(box, { target: { value: 'Eugene' } })
    // Eugene, then Whiteaker under it: the second row.
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.queryByRole('combobox', { name: 'Type a town' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(trigger).toHaveTextContent('Whiteaker (Eugene)')
  })

  it('Escape closes the town list only, never the drawer', async () => {
    const onClose = vi.fn()
    render(<OfficeWizard open onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Plumbrook Street Pediatrics' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
    fireEvent.change(specialty, { target: { value: 'Pediatrics' } })
    fireEvent.keyDown(specialty, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(await screen.findByRole('combobox', { name: 'Town' }))
    const box = screen.getByRole('combobox', { name: 'Type a town' })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('combobox', { name: 'Type a town' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('opens in the form’s own flow, inside the location card (never cut by the drawer, fits a phone)', async () => {
    await toLocations()
    fireEvent.click(screen.getByRole('combobox', { name: 'Town' }))
    const card = document.querySelector('[data-wizard-site="0"]') as HTMLElement
    expect(card.querySelector('[data-town-panel]')).not.toBeNull()
  })

  it('says how to get a town added that is not on the list', async () => {
    await toLocations()
    expect(screen.getByText(/Not on the list\?/)).toHaveTextContent('Not on the list? Ask to add it.')
  })

  // The town request goes to POST /requests/addition (kind town), not the Ask or report drawer.
  it('sends the typed town as a request, without submitting the office, and says it was sent', async () => {
    const api = await apiMock()
    api.requestAddition.mockReset()
    api.requestAddition.mockResolvedValue({})
    await toLocations()
    fireEvent.click(screen.getByRole('button', { name: 'Ask to add it.' }))
    const box = screen.getByLabelText('Town name') as HTMLInputElement
    expect(box.maxLength).toBe(120)
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled()
    fireEvent.change(box, { target: { value: '  Made Up Town  ' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    // The request also carries the technical details note.
    await waitFor(() => expect(api.requestAddition).toHaveBeenCalledWith({ kind: 'town', text: 'Made Up Town', tech_details: expect.any(Object) }))
    expect(await screen.findByText('Sent to your clinic’s Masters.')).toBeInTheDocument()
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
  })
})

describe('the API’s town refusals are shown at the field', () => {
  it.each([
    ['Choose the town from the list.', 'Choose the town from the list.'],
    ['That town is not on the list yet. Pick one from the list, or ask for it to be added.',
      'That town is not on the list yet. Pick one from the list, or ask for it to be added.'],
    ['That place is not part of the town chosen.', 'That place is not part of the town chosen.'],
  ])('“%s”', async (said, words) => {
    const api = await apiMock()
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    api.submitChangeRequest.mockRejectedValue(new ApiError(400, said))
    await toLocations()
    pickTown(0, 'Whit', 'Whiteaker (Eugene)')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    // Back on Locations, the sentence under the Town field, the field marked.
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(words)
    const trigger = screen.getByRole('combobox', { name: 'Town' })
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger.getAttribute('aria-describedby')).toContain(alert.id)
    // A new pick clears it.
    pickTown(0, 'Eugene')
    expect(screen.queryByText(words, { selector: '[role=alert] span' })).toBeNull()
  })
})

describe('a refusal that names one location', () => {
  it('shows the sentence under that location only', async () => {
    const api = await apiMock()
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    api.submitChangeRequest.mockRejectedValue(new ApiError(400, 'locations.1.town: That town is not on the list yet. Pick one from the list, or ask for it to be added.'))
    await toLocations()
    pickTown(0, 'Eugene')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    pickTown(1, 'Fort Atkinson')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    const alerts = await screen.findAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toHaveTextContent('That town is not on the list yet. Pick one from the list, or ask for it to be added.')
    expect(alerts[0].textContent).not.toMatch(/locations\./)
    const card1 = document.querySelector('[data-wizard-site="1"]') as HTMLElement
    expect(card1.contains(alerts[0])).toBe(true)
    const [t0, t1] = screen.getAllByRole('combobox', { name: 'Town' })
    expect(t0).not.toHaveAttribute('aria-invalid')
    expect(t1).toHaveAttribute('aria-invalid', 'true')
  })

  it('a sentence naming no location stays under every picked town', async () => {
    const api = await apiMock()
    const { ApiError } = await import('../lib/api') as unknown as { ApiError: new (s: number, m: string) => Error }
    api.submitChangeRequest.mockRejectedValue(new ApiError(400, 'Choose the town from the list.'))
    await toLocations()
    pickTown(0, 'Eugene')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    pickTown(1, 'Fort Atkinson')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
  })
})
