import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import ColumnPicker from './ColumnPicker'
import type { ColumnKey } from '../lib/columns'

// The column vocabulary is under test, not the account-preference hook; its
// import chain reaches the sign-in client, which needs no environment here.
vi.mock('../lib/uiPrefs', () => ({ useUiPref: vi.fn() }))

afterEach(cleanup)

const DEFAULTS: ColumnKey[] = ['provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi']

function open(props: Partial<Parameters<typeof ColumnPicker>[0]> = {}) {
  const onToggle = vi.fn()
  render(<ColumnPicker selected={DEFAULTS} onToggle={onToggle} activeInsurances={[]} {...props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Columns' }))
  return { onToggle, panel: screen.getByRole('dialog', { name: 'Choose what each office shows' }) }
}

describe('ColumnPicker pop-over', () => {
  it('opens a pop-over listing every field once, in the card order, with the chosen ones pressed', () => {
    const { panel } = open()
    const options = within(panel).getAllByRole('button')
    expect(options.map((b) => b.getAttribute('data-column'))).toEqual([
      'provider_name', 'specialty', 'subspecialty', 'location', 'phone', 'fax', 'website', 'booking_delay',
      'new_patients', 'pedi', 'spanish', 'verified_at',
    ])
    const pressed = options.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-column'))
    expect(pressed).toEqual(['provider_name', 'specialty', 'location', 'phone', 'new_patients', 'pedi'])
    expect(within(panel).getByText('Show on each office')).toHaveClass('pop-h')
  })

  it('pins the office name: always pressed, not a control that can turn it off', () => {
    const { panel, onToggle } = open({ selected: [] })
    const office = within(panel).getByRole('button', { name: /Office/ })
    expect(office).toHaveAttribute('aria-pressed', 'true')
    expect(office).toBeDisabled()
    expect(within(office).getByText('Always shown')).toBeInTheDocument()
    fireEvent.click(office)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('toggles a field on and off through onToggle', () => {
    const { panel, onToggle } = open()
    fireEvent.click(within(panel).getByRole('button', { name: 'Fax' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Phone' }))
    expect(onToggle.mock.calls).toEqual([['fax'], ['phone']])
  })

  it('lists the wait as Wait time, pressed for a choice saved under its key, and saves the same key', () => {
    const { panel, onToggle } = open({ selected: [...DEFAULTS, 'booking_delay'] })
    const wait = within(panel).getByRole('button', { name: 'Wait time' })
    expect(wait).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(wait)
    expect(onToggle).toHaveBeenCalledWith('booking_delay')
  })

  it('offers each filtered plan apart, and explains the plans while there are none', () => {
    const { panel } = open()
    expect(within(panel).getByText(/Pick an insurance plan in the search/)).toHaveClass('pop-foot')
    cleanup()
    const withPlans = open({ activeInsurances: ['Ashcombe Health'], selected: [...DEFAULTS, 'insurance:Ashcombe Health'] })
    expect(within(withPlans.panel).getByText('Insurance plans')).toHaveClass('pop-h')
    expect(within(withPlans.panel).getByRole('button', { name: 'Ashcombe Health' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(withPlans.panel).queryByText(/Pick an insurance plan in the search/)).toBeNull()
  })
})
