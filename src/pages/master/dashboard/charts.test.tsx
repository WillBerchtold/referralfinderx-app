import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { BacklogChart } from './charts'
import type { Backlog } from './compute'
import { stubResizeObserver } from '../../../test/resizeObserver'

const DAY = 86_400_000
const DATA: Backlog = {
  days: Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 8, 17) + i * DAY)),
  waiting: Array.from({ length: 30 }, (_, i) => 180 + i),
  reviewed: Array.from({ length: 30 }, (_, i) => i % 7),
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

/** The size a label really has on screen: its font size times the picture's scale. */
function shownSizes(svg: SVGSVGElement, renderedWidth: number): number[] {
  const scale = renderedWidth / (svg.viewBox.baseVal.width || Number(svg.getAttribute('viewBox')!.split(' ')[2]))
  return [...svg.querySelectorAll('text')].map((t) => Number(t.getAttribute('font-size')) * scale)
}

// The axis figures and dates are at least 11 px on
// screen at 390 (the card's inside is about 324) and at 390 with 125% text.
describe('BacklogChart axis labels', () => {
  for (const width of [324, 316]) {
    it(`draws the picture in real pixels at ${width} wide, so no label is under 11 px`, () => {
      stubResizeObserver(width)
      const { container } = render(<BacklogChart data={DATA} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('viewBox')!.split(' ').slice(2, 3)).toEqual([String(width)])
      const sizes = shownSizes(svg, width)
      expect(sizes.length).toBeGreaterThan(3)
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11)
    })
  }

  it('keeps the 640 by 220 box where the card is wider, and where it is not measured', () => {
    const { container } = render(<BacklogChart data={DATA} />)
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 640 220')
    cleanup()
    stubResizeObserver(900)
    const wide = render(<BacklogChart data={DATA} />)
    expect(wide.container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 640 220')
  })

  it('keeps every date inside the box at a phone width', () => {
    stubResizeObserver(324)
    const { container } = render(<BacklogChart data={DATA} />)
    for (const t of container.querySelectorAll('text')) {
      const x = Number(t.getAttribute('x'))
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThanOrEqual(324)
    }
  })
})
