import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import Switch from './Switch'

afterEach(cleanup)

/**
 * The design standard's switch: square, with its word. The state is in the
 * word (On, Off) as well as in the track, and a screen reader hears the state
 * once, from role="switch", not again from the word.
 */
describe('Switch', () => {
  it('is a switch with its state, and says On or Off in words', () => {
    const { rerender } = render(<Switch label="How do I… links" checked={false} onChange={() => {}} />)
    const sw = screen.getByRole('switch', { name: 'How do I… links' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(sw).toHaveTextContent('Off')
    rerender(<Switch label="How do I… links" checked onChange={() => {}} />)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch')).toHaveTextContent('On')
  })

  it('keeps the word out of the accessible name', () => {
    render(<Switch label="Compact rows" checked onChange={() => {}} />)
    expect(screen.getByRole('switch')).toHaveAccessibleName('Compact rows')
  })

  it('reports the opposite state when pressed, and not when disabled', () => {
    const onChange = vi.fn()
    const { rerender } = render(<Switch label="Compact rows" checked={false} onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch'))
    expect(onChange).toHaveBeenCalledWith(true)
    rerender(<Switch label="Compact rows" checked disabled onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('can read in other words than On and Off', () => {
    render(<Switch label="Sound" checked onChange={() => {}} onWord="Loud" offWord="Quiet" />)
    expect(screen.getByRole('switch')).toHaveTextContent('Loud')
  })
})
