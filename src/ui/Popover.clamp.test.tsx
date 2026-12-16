import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Popover from './Popover'

/**
 * An ordinary (not portaled) panel stays on the screen, 16 in from each
 * edge. Without the clamp, a menu alone at the left of its row, opened
 * `end`, lands at x = -183 on a 375 phone.
 * jsdom measures nothing, so the trigger's box, the panel's width and the
 * page width are stubbed.
 */

let rootBox = { left: 16, right: 56 }
const PANEL_W = 256

beforeEach(() => {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(375)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(PANEL_W)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ ...rootBox, top: 100, bottom: 140, width: rootBox.right - rootBox.left, height: 40, x: rootBox.left, y: 100, toJSON: () => ({}) }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function open(align: 'start' | 'end') {
  render(
    <Popover open onClose={() => {}} align={align} ariaLabel="More actions" trigger={<button type="button">More</button>}>
      <p>Copy summary</p>
    </Popover>,
  )
  return screen.getByRole('dialog', { name: 'More actions' })
}

describe('Popover keeps an ordinary panel on the screen', () => {
  it('an `end` panel from a trigger at the left edge moves right to the 16 gutter', () => {
    rootBox = { left: 16, right: 56 }
    const panel = open('end')
    // Its left edge would be 56 - 256 = -200; 16 wants a 216 shift.
    expect(panel.style.right).toBe('-216px')
  })

  it('a `start` panel from a trigger near the right edge moves left to the 16 gutter', () => {
    rootBox = { left: 300, right: 340 }
    const panel = open('start')
    // Its right edge would be 300 + 256 = 556; 375 - 16 wants it 197 further left.
    expect(panel.style.left).toBe('-197px')
  })

  it('a panel that fits is left exactly where it was', () => {
    rootBox = { left: 16, right: 56 }
    const panel = open('start')
    expect(panel.style.left).toBe('')
    expect(panel.style.right).toBe('')
    expect(panel.className).toContain('left-0')
  })
})
