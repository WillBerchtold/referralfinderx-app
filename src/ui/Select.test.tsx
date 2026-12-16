import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import Select from './Select'

afterEach(cleanup)

/** The design standard's select: the field box, a chevron, and the intake form's tick. */
describe('Select', () => {
  const options = [
    <option key="" value="">Any</option>,
    <option key="1" value="1">Taking</option>,
  ]

  it('is the standard field with its chevron room, sm and md', () => {
    render(<><Select aria-label="Plain">{options}</Select><Select aria-label="Small" size="sm">{options}</Select></>)
    const plain = screen.getByRole('combobox', { name: 'Plain' })
    expect(plain).toHaveClass('input', 'input-chev')
    expect(plain).not.toHaveClass('input-sm')
    expect(screen.getByRole('combobox', { name: 'Small' })).toHaveClass('input', 'input-chev', 'input-sm')
  })

  it('shows the green tick before a chosen value only when asked, and not for the empty choice', () => {
    const { rerender } = render(<Select aria-label="New patients" tick value="1">{options}</Select>)
    expect(screen.getByRole('combobox').querySelector('.tick')).not.toBeNull()
    rerender(<Select aria-label="New patients" tick value="">{options}</Select>)
    expect(screen.getByRole('combobox').querySelector('.tick')).toBeNull()
    rerender(<Select aria-label="New patients" value="1">{options}</Select>)
    expect(screen.getByRole('combobox').querySelector('.tick')).toBeNull()
  })

  it('turns the chevron over while the list is open', () => {
    render(<Select aria-label="Open">{options}</Select>)
    const trigger = screen.getByRole('combobox')
    const chev = trigger.parentElement!.querySelector('.sel-chev')!
    expect(chev).not.toHaveClass('open')
    fireEvent.click(trigger)
    expect(chev).toHaveClass('open')
  })
})
