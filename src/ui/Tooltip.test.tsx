import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Tooltip from './Tooltip'

/** jsdom has no layout: give the page a width, as a desk would have. */
function setPageWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: width })
}
beforeEach(() => setPageWidth(1280))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete (document.documentElement as unknown as Record<string, unknown>).clientWidth
})

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect

/** Make the bubble measure as `box`, wherever the shift has moved it. */
function measureBubbleAs(box: { left: number; top: number; width: number; height: number }) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute('role') !== 'tooltip') return rect(0, 0, 0, 0)
    // The shift is a margin: it moves the box by the amount it is set to.
    const shift = parseFloat(this.style.getPropertyValue('--tip-shift') || '0')
    return rect(box.left + shift, box.top, box.width, box.height)
  })
}

function show() {
  render(
    <Tooltip content="Copies the name, phone and accepted plans.">
      <button type="button">Copy summary</button>
    </Tooltip>,
  )
  fireEvent.focus(screen.getByRole('button', { name: 'Copy summary' }))
  return screen.getByRole('tooltip', { hidden: true })
}

describe('Tooltip, the ink bubble', () => {
  it('is the standard\'s bubble: the tooltip rule, above its trigger, described by id', () => {
    const tip = show()
    expect(tip).toHaveClass('tooltip')
    expect(tip.dataset.side).toBe('above')
    expect(screen.getByRole('button', { name: 'Copy summary' })).toHaveAttribute('aria-describedby', tip.id)
    expect(tip).toHaveTextContent('Copies the name, phone and accepted plans.')
  })

  it('stays mounted while hidden, so aria-describedby never dangles, and shows on focus without a delay', () => {
    render(
      <Tooltip content="Full text">
        <button type="button">Name</button>
      </Tooltip>,
    )
    const tip = screen.getByRole('tooltip', { hidden: true })
    expect(tip).toHaveAttribute('hidden')
    fireEvent.focus(screen.getByRole('button', { name: 'Name' }))
    expect(tip).not.toHaveAttribute('hidden')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Name' }), { key: 'Escape' })
    expect(tip).toHaveAttribute('hidden')
  })

  it('waits its delay on hover, so a pointer passing over shows nothing', () => {
    vi.useFakeTimers()
    render(
      <Tooltip content="Full text" delay={400}>
        <button type="button">Name</button>
      </Tooltip>,
    )
    const tip = screen.getByRole('tooltip', { hidden: true })
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Name' }).parentElement as HTMLElement)
    act(() => { vi.advanceTimersByTime(399) })
    expect(tip).toHaveAttribute('hidden')
    act(() => { vi.advanceTimersByTime(2) })
    expect(tip).not.toHaveAttribute('hidden')
  })

  it('opens below when there is no room above (under the top bar)', () => {
    measureBubbleAs({ left: 300, top: 20, width: 180, height: 40 })
    const tip = show()
    expect(tip.dataset.side).toBe('below')
  })

  it('keeps its side above where there is room', () => {
    measureBubbleAs({ left: 300, top: 400, width: 180, height: 40 })
    expect(show().dataset.side).toBe('above')
  })

  it('shifts in from the left edge and keeps the arrow on the trigger (the shift is a token)', () => {
    measureBubbleAs({ left: -30, top: 400, width: 180, height: 40 })
    const tip = show()
    expect(tip.style.getPropertyValue('--tip-shift')).toBe('38px')
  })

  it('shifts in from the right edge', () => {
    setPageWidth(390)
    measureBubbleAs({ left: 260, top: 400, width: 180, height: 40 })
    const tip = show()
    expect(tip.style.getPropertyValue('--tip-shift')).toBe('-58px')
  })

  it('takes no shift where it fits', () => {
    measureBubbleAs({ left: 300, top: 400, width: 180, height: 40 })
    expect(show().style.getPropertyValue('--tip-shift')).toBe('')
  })
})
