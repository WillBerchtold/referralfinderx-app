import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { PlaceArea, PlaceOption } from '../../lib/types'

/**
 * "Your areas" -- the clinic's own named groups of towns,
 * read and written through /catalog/areas with towns as typed ids. Every
 * name here is synthetic.
 */

const toast = vi.fn()
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

const mocks = vi.hoisted(() => ({
  listAreas: vi.fn(),
  listPlaces: vi.fn(),
  createArea: vi.fn(),
  updateArea: vi.fn(),
  deleteArea: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api: mocks, ApiError: actual.ApiError }
})

import AreasTab from './AreasTab'
import { ApiError } from '../../lib/api'

const t = (geoid: string, label: string, state = 'WI') => ({ id: `town:${geoid}`, label, state, county_id: 'county:55101' })

const AREA_A: PlaceArea = {
  id: 'area:1', area_id: 1, name: 'North Valley',
  towns: [t('5505500001', 'Alpha'), t('5505500002', 'Bravo')],
}
const AREA_B: PlaceArea = { id: 'area:2', area_id: 2, name: 'Shore', towns: [t('5505500003', 'Charlie')] }

const opt = (geoid: string, label: string, state = 'WI'): PlaceOption =>
  ({ id: `town:${geoid}`, kind: 'town', label, state, count: 2 })
const OPTIONS: PlaceOption[] = [
  opt('5505500001', 'Alpha'), opt('5505500002', 'Bravo'), opt('5505500003', 'Charlie'), opt('5505500004', 'Delta'),
  { id: 'county:55101', kind: 'county', label: 'Racine County', state: 'WI', count: 6 },
  // A town the clinic keeps as typed: never part of an area.
  { id: 'own:9', kind: 'town', label: 'Echo Hollow', state: 'WI', count: 2, town_id: 9 },
]

const mount = () => render(<MemoryRouter><AreasTab /></MemoryRouter>)

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset()
  toast.mockReset()
  mocks.listAreas.mockResolvedValue([AREA_A, AREA_B])
  mocks.listPlaces.mockResolvedValue({ options: OPTIONS, legacy: {} })
})
afterEach(() => cleanup())

const pickTown = (typed: string) => {
  const box = screen.getByRole('combobox', { name: 'Type a town' })
  fireEvent.change(box, { target: { value: typed } })
  fireEvent.click(screen.getByRole('option', { name: new RegExp(`^${typed}`) }))
}

describe('AreasTab', () => {
  it('lists each area with its name, how many towns, and the towns as chips', async () => {
    mount()
    const row = (await screen.findByText('North Valley')).closest('li') as HTMLElement
    expect(within(row).getByText('2 towns')).toBeInTheDocument()
    expect(within(row).getByText('Alpha')).toBeInTheDocument()
    expect(within(row).getByText('Bravo')).toBeInTheDocument()
    const other = screen.getByText('Shore').closest('li') as HTMLElement
    expect(within(other).getByText('1 town')).toBeInTheDocument()
    expect(mocks.listAreas).toHaveBeenCalledWith({ fresh: true })
  })

  it('says it in one plain sentence when there are no areas', async () => {
    mocks.listAreas.mockResolvedValue([])
    mount()
    expect(await screen.findByText(/no areas yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('shows no internal words', async () => {
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/geoid|alias|mapping|MCD|CDP|ZCTA/i)
  })

  it('adds an area: a name and towns from the picker, sent as typed ids', async () => {
    mocks.createArea.mockResolvedValue({ id: 'area:3', area_id: 3, name: 'Inland', towns: [t('5505500004', 'Delta')] })
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: '  Inland ' } })
    pickTown('Delta')
    fireEvent.click(screen.getByRole('button', { name: 'Save area' }))
    await waitFor(() => expect(mocks.createArea).toHaveBeenCalledWith({ name: 'Inland', towns: ['town:5505500004'] }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'Area added' }))
    await waitFor(() => expect(mocks.listAreas).toHaveBeenCalledTimes(2))
    // The form closes after a save.
    expect(screen.queryByLabelText('Area name')).not.toBeInTheDocument()
  })

  it('offers Census towns only: not counties, nor a town the clinic keeps as typed', async () => {
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    const listbox = await screen.findByRole('listbox', { name: 'Towns in this area' })
    expect(within(listbox).queryByRole('option', { name: /Racine County/ })).not.toBeInTheDocument()
    expect(within(listbox).getAllByRole('option').map((o) => o.dataset.label)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('needs a name: Save stays off while it is blank or over 60 characters', async () => {
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    const save = screen.getByRole('button', { name: 'Save area' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: '   ' } })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: 'Inland' } })
    expect(save).toBeEnabled()
    expect(screen.getByLabelText('Area name')).toHaveAttribute('maxlength', '60')
  })

  it('a name another area already has: the API’s sentence shows inline and the form stays', async () => {
    mocks.createArea.mockRejectedValue(new ApiError(409, 'Another area in this clinic already has that name.'))
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: 'Shore' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save area' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Another area in this clinic already has that name.')
    expect(screen.getByLabelText('Area name')).toHaveValue('Shore')
    expect(toast).not.toHaveBeenCalled()
  })

  it('edits an area: rename and change its towns, sent as one update', async () => {
    mocks.updateArea.mockResolvedValue({ ...AREA_A, name: 'Northern Valley', towns: [t('5505500001', 'Alpha')] })
    mount()
    const row = (await screen.findByText('North Valley')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
    // Its towns come up as picked.
    const chosen = screen.getByRole('group', { name: 'Chosen' })
    expect(within(chosen).getByText('Bravo')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: 'Northern Valley' } })
    fireEvent.click(within(chosen).getByRole('button', { name: 'Remove Bravo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save area' }))
    await waitFor(() => expect(mocks.updateArea).toHaveBeenCalledWith(1, { name: 'Northern Valley', towns: ['town:5505500001'] }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'Area saved' }))
  })

  it('a town in the area that the picker does not list still shows as picked and is kept', async () => {
    const lone: PlaceArea = { ...AREA_B, towns: [t('5505599999', 'Echo')] }
    mocks.listAreas.mockResolvedValue([lone])
    mocks.updateArea.mockResolvedValue(lone)
    mount()
    const row = (await screen.findByText('Shore')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
    expect(within(screen.getByRole('group', { name: 'Chosen' })).getByText('Echo')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Area name'), { target: { value: 'Coast' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save area' }))
    await waitFor(() => expect(mocks.updateArea).toHaveBeenCalledWith(2, { name: 'Coast', towns: ['town:5505599999'] }))
  })

  it('cancel closes the form without saving', async () => {
    mount()
    await screen.findByText('North Valley')
    fireEvent.click(screen.getByRole('button', { name: 'Add an area' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText('Area name')).not.toBeInTheDocument()
    expect(mocks.createArea).not.toHaveBeenCalled()
  })

  it('deletes only after a confirm that names the area', async () => {
    mocks.deleteArea.mockResolvedValue(undefined)
    mount()
    const row = (await screen.findByText('Shore')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
    expect(mocks.deleteArea).not.toHaveBeenCalled()
    expect(within(row).getByText(/Delete Shore\?/)).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(mocks.deleteArea).toHaveBeenCalledWith(2))
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'Deleted Shore' }))
    await waitFor(() => expect(mocks.listAreas).toHaveBeenCalledTimes(2))
  })

  it('keeping the area at the confirm deletes nothing', async () => {
    mount()
    const row = (await screen.findByText('Shore')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(row).getByRole('button', { name: 'Keep' }))
    expect(mocks.deleteArea).not.toHaveBeenCalled()
  })

  it('a failed load says so with Try again', async () => {
    mocks.listAreas.mockRejectedValueOnce(new Error('boom'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your areas")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('North Valley')).toBeInTheDocument()
  })

  it('a failed delete says so in a toast and keeps the area listed', async () => {
    mocks.deleteArea.mockRejectedValue(new ApiError(403, 'Not allowed'))
    mount()
    const row = (await screen.findByText('Shore')).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ intent: 'negative', title: "Couldn't delete Shore", body: 'Not allowed' })))
    expect(screen.getByText('Shore')).toBeInTheDocument()
  })

  it('long town lists fold into "+N more" chips', async () => {
    const many: PlaceArea = {
      id: 'area:9', area_id: 9, name: 'Wide',
      towns: Array.from({ length: 15 }, (_, i) => t(`55055${String(i).padStart(5, '0')}`, `Town ${i + 1}`)),
    }
    mocks.listAreas.mockResolvedValue([many])
    mount()
    const row = (await screen.findByText('Wide')).closest('li') as HTMLElement
    expect(within(row).getByText('15 towns')).toBeInTheDocument()
    expect(within(row).getByText('+3 more')).toBeInTheDocument()
  })
})
