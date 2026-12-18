import { describe, expect, it } from 'vitest'
import { peekPlace, popPlace } from './placement'

describe('the building list', () => {
  it('opens a shared building\'s list on the side with more room, off the scale and credit, at most 60 percent of the map', () => {
    // A phone map, 375 by 374, marker low: the list opens above it.
    const low = popPlace({ x: 250, y: 300 }, 375, 374)
    expect(low.below).toBe(false)
    expect(low.maxHeight).toBe(Math.floor(374 * .6))
    // Marker high: below, kept clear of the 30 px foot.
    const high = popPlace({ x: 250, y: 60 }, 375, 374)
    expect(high.below).toBe(true)
    expect(high.top + high.maxHeight).toBeLessThanOrEqual(374 - 30)
    // Inside the map's sides.
    expect(high.left - 160).toBeGreaterThanOrEqual(10)
    // Clear of the results panel on the left, where the map has room beside it.
    expect(popPlace({ x: 420, y: 300 }, 1300, 600, 30, 430).left - 160).toBeGreaterThanOrEqual(440)
    expect(popPlace({ x: 700, y: 300 }, 1300, 600, 30, 430).left).toBe(700)
    // No room beside the panel: inside the map's sides, as before.
    expect(popPlace({ x: 250, y: 60 }, 375, 374, 30, 300).left).toBe(high.left)
  })
})

describe('the hover card', () => {
  it('goes above or below its marker where it fits, else beside it, always inside the map', () => {
    expect(peekPlace({ x: 600, y: 400 }, 1300, 600).side).toBe('above')
    expect(peekPlace({ x: 600, y: 80 }, 1300, 600).side).toBe('below')
    const short = peekPlace({ x: 300, y: 107 }, 834, 253, 32)
    expect(short.side).toBe('right')
    expect(short.top).toBeGreaterThanOrEqual(8)
    expect(short.top + 112).toBeLessThanOrEqual(253 - 32)
    expect(short.left + 300).toBeLessThanOrEqual(834 - 10)
    const nearRight = peekPlace({ x: 700, y: 107 }, 834, 253, 32)
    expect(nearRight.side).toBe('left')
    expect(nearRight.left - 300).toBeGreaterThanOrEqual(10)
  })
})
