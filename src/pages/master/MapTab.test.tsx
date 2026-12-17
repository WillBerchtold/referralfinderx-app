import { MemoryRouter } from 'react-router-dom'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapPlaces } from '../../lib/types'

/**
 * Master settings > Map: one switch, one sentence saying what is sent and to whom, then the progress, the count
 * ("212 of 230 offices are on the map") and the offices that could not be placed, by reason, each linked to its
 * page to fix. Nothing is sent before the switch is on: the page only asks the server what stands.
 */

const h = vi.hoisted(() => ({
  mapPlaces: vi.fn(), mapSwitch: vi.fn(), placeOffice: vi.fn(), keepOfficePlace: vi.fn(), officePlace: vi.fn(),
}))
// The drawer is tested on its own (src/map/PlaceOfficeDrawer.test.tsx): here it only says it opened, and for whom.
vi.mock('../../map/PlaceOfficeDrawer', () => ({
  default: ({ officeName, place }: { officeName: string; place: { office_id: number } }) =>
    <div role="dialog" aria-label={`Place ${officeName}`}>{`office ${place.office_id}`}</div>,
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/api')>()
  return { ...real, api: { ...h } }
})

import MapTab from './MapTab'
import { POLL_MS } from './mapPlaces'

const state = (over: Partial<MapPlaces> = {}): MapPlaces => ({
  map_on: false, lookups_on: false, lookups_allowed: true, offices: 230, placed: 0,
  sources: { census: 0, directory: 0, person: 0 }, waiting: 0, cannot_place: 0, reasons: [], problem: null, ...over,
})

const show = () => render(<MemoryRouter><MapTab /></MemoryRouter>)

beforeEach(() => {
  h.mapPlaces.mockResolvedValue(state())
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.values(h).forEach((fn) => fn.mockReset())
})

describe('Master settings > Map', () => {
  it('starts off, says what is sent and to whom, and sends nothing until it is turned on', async () => {
    show()
    const sw = await screen.findByRole('switch', { name: 'Show your offices on a map' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('When the map is on, the street addresses of your offices are sent to the U.S. Census Bureau to place them on the map. Office and doctor names are not sent.')).toBeInTheDocument()
    expect(screen.queryByText(/are on the map/)).not.toBeInTheDocument()
    expect(h.mapSwitch).not.toHaveBeenCalled()

    h.mapSwitch.mockResolvedValue(state({ map_on: true, lookups_on: true, waiting: 230 }))
    fireEvent.click(sw)
    await waitFor(() => expect(h.mapSwitch).toHaveBeenCalledWith(true))
    expect(await screen.findByText('Placing your offices from their addresses: 0 of 230 offices so far.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Show your offices on a map' })).toHaveAttribute('aria-checked', 'true')
  })

  it('asks again while offices are being placed, then says how many are on the map', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    h.mapPlaces.mockResolvedValueOnce(state({ map_on: true, lookups_on: true, placed: 40, waiting: 190 }))
    h.mapPlaces.mockResolvedValueOnce(state({ map_on: true, lookups_on: true, placed: 212, waiting: 0, cannot_place: 18 }))
    show()
    expect(await screen.findByText('Placing your offices from their addresses: 40 of 230 offices so far.')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS + 10) })
    expect(await screen.findByText('212 of 230 offices are on the map.')).toBeInTheDocument()
    expect(h.mapPlaces).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS * 3) })
    expect(h.mapPlaces).toHaveBeenCalledTimes(2)
  })

  it('lists the offices it could not place by reason, each linked to its page', async () => {
    h.mapPlaces.mockResolvedValue(state({
      map_on: true, lookups_on: true, placed: 212, cannot_place: 3,
      reasons: [
        { reason: 'po_box', label: 'A PO box, not a street address', count: 2,
          offices: [{ id: 11, name: 'Harbor Example Cardiology', town: 'Providence' }, { id: 12, name: 'Bay Example Eye', town: '' }] },
        { reason: 'no_match', label: 'The Census Bureau did not find this address', count: 1,
          offices: [{ id: 13, name: 'Atlantis Example Clinic', town: 'Atlantis' }] },
      ],
    }))
    show()
    expect(await screen.findByText('212 of 230 offices are on the map.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Not on the map (3)' })).toBeInTheDocument()
    const box = screen.getByRole('region', { name: 'A PO box, not a street address' })
    expect(within(box).getByRole('heading', { name: 'A PO box, not a street address (2)' })).toBeInTheDocument()
    expect(within(box).getByRole('link', { name: /Harbor Example Cardiology/ })).toHaveAttribute('href', '/offices/11')
    expect(within(box).getByText('No town')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Atlantis Example Clinic/ })).toHaveAttribute('href', '/offices/13')
  })

  it('says plainly when the address service is down, and that the offices stay listed', async () => {
    h.mapPlaces.mockResolvedValue(state({
      map_on: true, lookups_on: true, placed: 10, waiting: 220,
      problem: { kind: 'unreachable', sentence: 'The U.S. Census Bureau’s address service did not answer.', retry_at: '2026-12-17T15:10:00Z' },
    }))
    show()
    expect(await screen.findByText('The U.S. Census Bureau’s address service did not answer.')).toBeInTheDocument()
    expect(screen.getByText(/Your offices stay listed and searchable\. It tries again on its own at/)).toBeInTheDocument()
    expect(screen.getByText('10 of 230 offices are on the map.')).toBeInTheDocument()
  })

  it('says so when the server sends no addresses anywhere', async () => {
    h.mapPlaces.mockResolvedValue(state({ map_on: true, lookups_on: true, lookups_allowed: false, placed: 5 }))
    show()
    expect(await screen.findByText('This server sends no addresses')).toBeInTheDocument()
    expect(screen.getByText('5 of 230 offices are on the map.')).toBeInTheDocument()
  })

  it('offers the lookups when the map was turned on from the server without them', async () => {
    h.mapPlaces.mockResolvedValue(state({ map_on: true, lookups_on: false }))
    h.mapSwitch.mockResolvedValue(state({ map_on: true, lookups_on: true, waiting: 230 }))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Place offices from their addresses' }))
    await waitFor(() => expect(h.mapSwitch).toHaveBeenCalledWith(true))
  })

  it('turns off with the keyboard, and says when the switch did not go through', async () => {
    h.mapPlaces.mockResolvedValue(state({ map_on: true, lookups_on: true, placed: 230 }))
    h.mapSwitch.mockRejectedValue(new Error('The server did not answer.'))
    show()
    const sw = await screen.findByRole('switch', { name: 'Show your offices on a map' })
    sw.focus()
    fireEvent.click(sw)
    expect(await screen.findByText('The map was not switched')).toBeInTheDocument()
    expect(h.mapSwitch).toHaveBeenCalledWith(false)
  })

  describe('placing by hand', () => {
    const la = { id: 9, name: 'Library Example Clinic', town: 'Los Angeles', suggestion: '630 W 5th St, Los Angeles, CA 90013' }
    const box = { id: 10, name: 'Boxed Example', town: 'Madison', suggestion: null }
    const withRows = (over: Partial<MapPlaces> = {}) => state({
      map_on: true, lookups_on: true, placed: 228, cannot_place: 2, can_place: true,
      reasons: [
        { reason: 'zip_differs', label: 'The Census Bureau’s closest match has a different ZIP code', count: 1, offices: [la] },
        { reason: 'po_box', label: 'A PO box, not a street address', count: 1, offices: [box] },
      ],
      ...over,
    })

    it('shows the closest match and says why in words, with "Use this place" and "Place it myself"', async () => {
      h.mapPlaces.mockResolvedValue(withRows())
      show()
      const zip = await screen.findByRole('region', { name: 'The Census Bureau’s closest match has a different ZIP code' })
      expect(within(zip).getByText('Closest match: 630 W 5th St, Los Angeles, CA 90013')).toBeInTheDocument()
      expect(within(zip).getByRole('link', { name: 'Library Example Clinic' })).toHaveAttribute('href', '/offices/9')
      expect(within(zip).getByRole('button', { name: 'Use this place' })).toBeInTheDocument()
      expect(within(zip).getByRole('button', { name: 'Place it myself' })).toBeInTheDocument()
      // A PO box: nothing suggested, but a person may place it.
      const po = screen.getByRole('region', { name: 'A PO box, not a street address' })
      expect(within(po).queryByRole('button', { name: 'Use this place' })).not.toBeInTheDocument()
      expect(within(po).getByRole('button', { name: 'Place it myself' })).toBeInTheDocument()
      expect(within(po).queryByText(/Closest match/)).not.toBeInTheDocument()
    })

    it('"Use this place" takes the match and reads the list again', async () => {
      h.mapPlaces.mockResolvedValueOnce(withRows())
      h.mapPlaces.mockResolvedValue(withRows({ placed: 229, cannot_place: 1, reasons: [withRows().reasons[1]] }))
      h.placeOffice.mockResolvedValue({})
      show()
      fireEvent.click(await screen.findByRole('button', { name: 'Use this place' }))
      await waitFor(() => expect(h.placeOffice).toHaveBeenCalledWith(9, { use_suggestion: true }))
      expect(await screen.findByText('229 of 230 offices are on the map.')).toBeInTheDocument()
    })

    it('"Place it myself" reads the office’s place and opens the map for it', async () => {
      h.mapPlaces.mockResolvedValue(withRows())
      h.officePlace.mockResolvedValue({ office_id: 10 })
      show()
      const po = await screen.findByRole('region', { name: 'A PO box, not a street address' })
      fireEvent.click(within(po).getByRole('button', { name: 'Place it myself' }))
      await waitFor(() => expect(h.officePlace).toHaveBeenCalledWith(10))
      expect(await screen.findByRole('dialog', { name: 'Place Boxed Example' })).toHaveTextContent('office 10')
    })

    it('lists a hand-placed office whose address changed once, to keep or place again', async () => {
      h.mapPlaces.mockResolvedValueOnce(withRows({
        check: { label: 'Address changed: check its place', count: 1, offices: [{ id: 11, name: 'Moved Example', town: 'Madison', suggestion: null }] },
      }))
      h.mapPlaces.mockResolvedValue(withRows({ check: { label: 'Address changed: check its place', count: 0, offices: [] } }))
      h.keepOfficePlace.mockResolvedValue({})
      show()
      const check = await screen.findByRole('region', { name: 'Address changed: check its place' })
      expect(within(check).getByRole('heading', { name: 'Address changed: check its place (1)' })).toBeInTheDocument()
      fireEvent.click(within(check).getByRole('button', { name: 'Keep this place' }))
      await waitFor(() => expect(h.keepOfficePlace).toHaveBeenCalledWith(11))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Address changed: check its place' })).not.toBeInTheDocument())
    })

    it('offers no action to someone who may not place, and still says why', async () => {
      h.mapPlaces.mockResolvedValue(withRows({ can_place: false }))
      show()
      await screen.findByText('Closest match: 630 W 5th St, Los Angeles, CA 90013')
      expect(screen.queryByRole('button', { name: 'Use this place' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Place it myself' })).not.toBeInTheDocument()
    })
  })
})
