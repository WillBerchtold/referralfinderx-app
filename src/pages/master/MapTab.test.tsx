import { MemoryRouter } from 'react-router-dom'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapPlaces } from '../../lib/types'

/**
 * Master settings > Map: one switch, one sentence saying what is sent and to whom, then the progress, the count
 * ("212 of 230 offices are on the map") and the offices that could not be placed, by reason, each linked to its
 * page to fix. Nothing is sent before the switch is on: the page only asks the server what stands.
 */

const h = vi.hoisted(() => ({ mapPlaces: vi.fn(), mapSwitch: vi.fn() }))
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
    expect(screen.getByText('When the map is on, the street addresses of your offices are sent to the U.S. Census Bureau to place them on the map. No names are sent.')).toBeInTheDocument()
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
})
