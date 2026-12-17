import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { OfficePlace as Place } from '../lib/types'

/**
 * An office's place on its own page: why it is not on the map, the Census Bureau's closest match, and the actions
 * for those who may change its address directly: "Use this place", "Place it myself", "Remove from the map",
 * "Undo", and "Keep this place" after an address change. Others read the same words with no action. A clinic whose
 * map is off answers 404: nothing shows.
 */

const h = vi.hoisted(() => ({
  officePlace: vi.fn(), placeOffice: vi.fn(), removeOfficePlace: vi.fn(), undoOfficePlace: vi.fn(),
  keepOfficePlace: vi.fn(),
}))
vi.mock('../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/api')>()
  return { ...real, api: { ...h } }
})
vi.mock('../map/PlaceOfficeDrawer', () => ({
  default: ({ officeName }: { officeName: string }) => <div role="dialog" aria-label={`Place ${officeName}`} />,
}))

import OfficePlace from './OfficePlace'

const near = { address: '630 W 5th St, Los Angeles, CA 90013', lat: 34.05, lon: -118.25 }
const place = (over: Partial<Place> = {}): Place => ({
  office_id: 9, status: 'unplaced', source: '', reason: 'zip_differs',
  reason_label: 'The Census Bureau’s closest match has a different ZIP code', check_place: false,
  check_label: 'Address changed: check its place', point: null, suggestion: near,
  start: { lat: 34.05, lon: -118.25, near: 'street' }, can_place: true, can_undo: false, ...over,
})

const show = () => render(<OfficePlace officeId={9} officeName="Library Example Clinic" />)

afterEach(() => { cleanup(); Object.values(h).forEach((fn) => fn.mockReset()) })

describe('an office’s place on its page', () => {
  it('says why it is not on the map, shows the closest match, and takes it', async () => {
    h.officePlace.mockResolvedValue(place())
    h.placeOffice.mockResolvedValue(place({ status: 'placed', source: 'person', point: { lat: 34.05, lon: -118.25 },
      suggestion: null, reason: '', reason_label: '', can_undo: true }))
    show()
    expect(await screen.findByText('Not on the map. The Census Bureau’s closest match has a different ZIP code.')).toBeInTheDocument()
    expect(screen.getByText('Closest match: 630 W 5th St, Los Angeles, CA 90013')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }))
    await waitFor(() => expect(h.placeOffice).toHaveBeenCalledWith(9, { use_suggestion: true }))
    expect(await screen.findByText('On the map, placed by hand.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove from the map' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move it myself' })).toBeInTheDocument()
  })

  it('a town only: "Place it myself", nothing suggested', async () => {
    h.officePlace.mockResolvedValue(place({ reason: 'no_street', reason_label: 'No street address', suggestion: null,
      start: { lat: 43.07, lon: -89.4, near: 'town' } }))
    show()
    expect(await screen.findByText('Not on the map. No street address.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use this place' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Place it myself' }))
    expect(screen.getByRole('dialog', { name: 'Place Library Example Clinic' })).toBeInTheDocument()
  })

  it('removes it from the map, and undoes that', async () => {
    const placed = place({ status: 'placed', source: 'person', point: { lat: 34.05, lon: -118.25 }, suggestion: null,
      reason: '', reason_label: '' })
    h.officePlace.mockResolvedValue(placed)
    h.removeOfficePlace.mockResolvedValue(place({ reason: 'removed', reason_label: 'Taken off the map by hand',
      suggestion: null, can_undo: true }))
    h.undoOfficePlace.mockResolvedValue(placed)
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the map' }))
    expect(await screen.findByText('Not on the map. Taken off the map by hand.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('On the map, placed by hand.')).toBeInTheDocument()
    expect(h.undoOfficePlace).toHaveBeenCalledWith(9)
  })

  it('after an address change: "Address changed: check its place", and keeps it', async () => {
    const placed = { status: 'placed' as const, source: 'person' as const, point: { lat: 34.05, lon: -118.25 },
      suggestion: null, reason: '' as const, reason_label: '' }
    h.officePlace.mockResolvedValue(place({ ...placed, check_place: true }))
    h.keepOfficePlace.mockResolvedValue(place({ ...placed, check_place: false }))
    show()
    expect(await screen.findByText('Address changed: check its place')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep this place' }))
    expect(await screen.findByText('On the map, placed by hand.')).toBeInTheDocument()
  })

  it('after the address changed there is nothing to undo, so no Undo', async () => {
    h.officePlace.mockResolvedValue(place({ status: 'placed', source: 'census', point: { lat: 43.07, lon: -89.4 },
      suggestion: null, reason: '', reason_label: '', can_undo: false }))
    show()
    expect(await screen.findByText('On the map.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove from the map' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('a street line that cannot be read: says so, and offers "Place it myself" only', async () => {
    h.officePlace.mockResolvedValue(place({ reason: 'unreadable',
      reason_label: 'We could not read this as a street address', suggestion: null,
      start: { lat: 41.82, lon: -71.41, near: 'town' } }))
    show()
    expect(await screen.findByText('Not on the map. We could not read this as a street address.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use this place' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Place it myself' })).toBeInTheDocument()
  })

  it('someone who may not change the address reads why, with no action', async () => {
    h.officePlace.mockResolvedValue(place({ can_place: false }))
    show()
    expect(await screen.findByText('Closest match: 630 W 5th St, Los Angeles, CA 90013')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('a refused change says why', async () => {
    h.officePlace.mockResolvedValue(place())
    h.placeOffice.mockRejectedValue(new Error('There is no closest match to use for this office any more.'))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this place' }))
    expect(await screen.findByText('There is no closest match to use for this office any more.')).toBeInTheDocument()
  })

  it('shows nothing while the clinic’s map is off', async () => {
    h.officePlace.mockRejectedValue(new Error('Not Found'))
    const { container } = show()
    await waitFor(() => expect(h.officePlace).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
