import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { chartWidth, useElementWidth } from './useElementWidth'
import { stubResizeObserver } from '../test/resizeObserver'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function Probe() {
  const ref = useRef<HTMLDivElement>(null)
  const width = useElementWidth(ref)
  return <div ref={ref} data-width={width} />
}

describe('chartWidth', () => {
  it('uses the spec width until the box is measured, and wherever the box is as wide', () => {
    expect(chartWidth(0, 640)).toBe(640)
    expect(chartWidth(900, 640)).toBe(640)
    expect(chartWidth(640, 640)).toBe(640)
  })
  it('uses the container\'s own pixel width where it is narrower (a phone)', () => {
    expect(chartWidth(324, 640)).toBe(324)
  })
})

describe('useElementWidth', () => {
  it('is 0 where there is no ResizeObserver', () => {
    const { container } = render(<Probe />)
    expect(container.firstElementChild).toHaveAttribute('data-width', '0')
  })
  it('reads the width the observer reports', () => {
    stubResizeObserver(324)
    const { container } = render(<Probe />)
    expect(container.firstElementChild).toHaveAttribute('data-width', '324')
  })
})
