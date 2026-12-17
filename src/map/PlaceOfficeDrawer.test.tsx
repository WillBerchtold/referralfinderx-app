import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { OfficePlace } from '../lib/types'

/**
 * "Place it myself": the drawer around the map. It opens at the office's street when the Census Bureau knows one
 * (the pin already there), else at its town (no pin until the person puts one down); with no street map on the
 * server it still works and says so; a browser that cannot draw the map is told so and cannot save; a save sends
 * the pin and hands back the office's new place.
 */

const h = vi.hoisted(() => ({ placeOffice: vi.fn(), tiles: '', webgl: true }))
vi.mock('../lib/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/api')>()
  return { ...real, api: { placeOffice: h.placeOffice } }
})
vi.mock('./config', () => ({ mapTilesUrl: () => h.tiles }))
vi.mock('../lib/useSettings', () => ({ useSettings: () => ({ theme: 'light' }) }))
vi.mock('./webgl', () => ({ webglSupported: () => h.webgl }))
// The map itself is tested in PlacePinPanel.test.tsx: here a button stands for a click on it.
vi.mock('./PlacePinPanel', () => ({
  default: ({ onPin, start, label }: { onPin: (p: { lat: number; lon: number }) => void; start: unknown; label: string }) => (
    <div role="application" aria-label={label} data-start={JSON.stringify(start)}>
      <button type="button" onClick={() => onPin({ lat: 43.08, lon: -89.39 })}>Click the map</button>
    </div>
  ),
}))

import PlaceOfficeDrawer from './PlaceOfficeDrawer'

const place = (over: Partial<OfficePlace> = {}): OfficePlace => ({
  office_id: 7, status: 'unplaced', source: '', reason: 'po_box', reason_label: 'A PO box, not a street address',
  check_place: false, check_label: 'Address changed: check its place', point: null, suggestion: null,
  start: { lat: 43.07, lon: -89.4, near: 'town' }, can_place: true, can_undo: false, ...over,
})

function open(p: OfficePlace = place()) {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(<PlaceOfficeDrawer open officeName="Boxed Example" place={p} onClose={onClose} onSaved={onSaved} />)
  return { onSaved, onClose }
}

beforeEach(() => { h.tiles = ''; h.webgl = true })
afterEach(() => { cleanup(); h.placeOffice.mockReset() })

describe('Place it myself', () => {
  it('at a town: no pin until the person puts one down, then saves it as theirs', async () => {
    h.tiles = '/map/sample.pmtiles'
    const saved = place({ status: 'placed', source: 'person', point: { lat: 43.08, lon: -89.39 } })
    h.placeOffice.mockResolvedValue(saved)
    const { onSaved } = open()
    expect(screen.getByText('No pin yet.')).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save this place' })
    expect(save).toBeDisabled()
    expect(screen.queryByText('No street map is set up on this server')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Click the map' }))
    expect(screen.getByText('The pin is at 43.08000, -89.39000.')).toBeInTheDocument()
    fireEvent.click(save)
    await waitFor(() => expect(h.placeOffice).toHaveBeenCalledWith(7, { lat: 43.08, lon: -89.39 }))
    expect(onSaved).toHaveBeenCalledWith(saved)
  })

  it('at the closest match’s street: the pin starts there', async () => {
    open(place({ suggestion: { address: '630 W 5th St, Los Angeles, CA 90013', lat: 34.05, lon: -118.25 },
      start: { lat: 34.05, lon: -118.25, near: 'street' } }))
    expect(screen.getByText('The pin is at 34.05000, -118.25000.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save this place' })).toBeEnabled()
  })

  it('with no street map on the server, still works on plain ground and says so', async () => {
    open()
    expect(screen.getByText('No street map is set up on this server')).toBeInTheDocument()
    expect(screen.getByText(/The pin sits on plain ground\. It opens at the middle of the office’s town\./)).toBeInTheDocument()
    expect(await screen.findByRole('application', { name: /Map to place Boxed Example\. Click the map where the office is/ })).toBeInTheDocument()
  })

  it('a browser that cannot draw the map is told so, and nothing can be saved', () => {
    h.webgl = false
    open(place({ start: { lat: 34.05, lon: -118.25, near: 'street' } }))
    expect(screen.getByText('This browser cannot draw the map')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save this place' })).toBeDisabled()
  })

  it('a refused save says why and keeps the drawer open', async () => {
    h.placeOffice.mockRejectedValue(new Error('That place is not on the map.'))
    const { onSaved } = open()
    fireEvent.click(await screen.findByRole('button', { name: 'Click the map' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save this place' }))
    expect(await screen.findByText('That place is not on the map.')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('"Not now" closes without saving', () => {
    const { onClose } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onClose).toHaveBeenCalled()
    expect(h.placeOffice).not.toHaveBeenCalled()
  })
})
