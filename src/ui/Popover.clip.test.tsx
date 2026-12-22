import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Popover from './Popover'

/**
 * An ordinary (not portaled) panel inside a box that clips sideways keeps
 * 8 in from that box's edges, as well as 16 in from the screen's. Without
 * it, a menu alone at the left of the search drawer (the record's "How do
 * I…?" link) runs its `end` list past the drawer's left edge, which cuts
 * every title short. jsdom measures nothing, so the boxes, the panel's
 * width and the page width are stubbed.
 */

const PANEL_W = 320
const CLIP = { left: 1000, right: 1560 }
let rootBox = { left: 1100, right: 1140 }

function domRect(b: { left: number; right: number }): DOMRect {
  return { ...b, top: 100, bottom: 140, width: b.right - b.left, height: 40, x: b.left, y: 100, toJSON: () => ({}) } as DOMRect
}

beforeEach(() => {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1600)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(PANEL_W)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return domRect(this.dataset.testid === 'clip' ? CLIP : rootBox)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function open(align: 'start' | 'end', clipped: boolean) {
  const pop = (
    <Popover open onClose={() => {}} align={align} ariaLabel="How do I" trigger={<button type="button">How do I</button>}>
      <p>Reading an office record</p>
    </Popover>
  )
  render(clipped ? <div data-testid="clip" style={{ overflowX: 'hidden' }}>{pop}</div> : pop)
  return screen.getByRole('dialog', { name: 'How do I' })
}

describe('Popover keeps an ordinary panel inside the box that clips it', () => {
  it('an `end` panel from a trigger 100 px inside a clipping box moves right to 8 in from its left', () => {
    rootBox = { left: 1100, right: 1140 }
    const panel = open('end', true)
    // Its left edge would be 1140 - 320 = 820; the box's left is 1000, plus 8.
    const shift = -parseFloat(panel.style.right)
    expect(820 + shift).toBeGreaterThanOrEqual(1008)
  })

  it('the same panel with no clipping box moves exactly as today (fits the screen: no shift)', () => {
    rootBox = { left: 1100, right: 1140 }
    const panel = open('end', false)
    expect(panel.style.right).toBe('')
    expect(panel.className).toContain('right-0')
  })

  it('a `start` panel near the clipping box\'s right edge stays inside the box', () => {
    rootBox = { left: 1500, right: 1540 }
    const panel = open('start', true)
    const shift = parseFloat(panel.style.left)
    // Its right edge would be 1500 + 320 = 1820; it must end by 1560 - 8.
    expect(1500 + shift + PANEL_W).toBeLessThanOrEqual(1552)
    expect(1500 + shift).toBeGreaterThanOrEqual(1008)
  })

  it('is placed again when a pick inside it moves the trigger', () => {
    rootBox = { left: 1300, right: 1340 }
    const picker = (text: string) => (
      <div data-testid="clip" style={{ overflowX: 'hidden' }}>
        <Popover open onClose={() => {}} ariaLabel="Plan" trigger={<button type="button">Plan</button>}><p>{text}</p></Popover>
      </div>
    )
    const view = render(picker('Any plan'))
    const panel = screen.getByRole('dialog', { name: 'Plan' })
    expect(parseFloat(panel.style.left)).toBeLessThan(0)
    rootBox = { left: 1020, right: 1060 }
    view.rerender(picker('Medicaid'))
    // The trigger's new place has room for the whole panel: no shift is left over.
    expect(panel.style.left).toBe('')
  })
})
