import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { MapControls } from './MapControls'

afterEach(cleanup)

const map = { getZoom: () => 10, getCenter: () => ({ lat: 43 }), on() {}, off() {} } as unknown as MapLibreMap

it('opens the starting point menu right after its button, and gives the focus back when it closes', () => {
  const onCenter = vi.fn()
  render(<MapControls map={map} origin={{ lat: 43, lon: -88 }} from="Milwaukee center" custom={false} names rings canFit
    onNames={vi.fn()} onRings={vi.fn()} onZoom={vi.fn()} onFit={vi.fn()} onArea={vi.fn()} onCenter={onCenter} onReset={vi.fn()} />)
  const from = screen.getByRole('button', { name: 'From Milwaukee center' })
  fireEvent.click(from)
  const buttons = screen.getAllByRole('button')
  const center = buttons[buttons.indexOf(from) + 1]
  expect(center).toHaveTextContent('Use map center')
  center.focus()
  fireEvent.click(center)
  expect(onCenter).toHaveBeenCalled()
  expect(from).toHaveFocus()
  fireEvent.click(from)
  screen.getByText('Use map center').focus()
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByText('Use map center')).toBeNull()
  expect(from).toHaveFocus()
})
