import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { useResort } from './resort'

// The re-sort moment. Leaving rows
// slide out first (160 ms), the rest glide, arriving rows come in 34 ms apart,
// eight at most; nothing of it where the browser cannot animate.

const ids = (list: number[]) => list

function List({ list }: { list: number[] }) {
  const root = useRef<HTMLDivElement>(null)
  const shown = useResort(list, ids, root)
  return (
    <div ref={root}>
      {shown.map((id) => <div key={id} data-office-card={id}>{`Office ${id}`}</div>)}
    </div>
  )
}

const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-office-card]')].map((el) => Number(el.dataset.officeCard))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useResort, where nothing can animate (a test runner, reduced motion)', () => {
  it('draws the new list in the same render, with no marks', () => {
    const { rerender } = render(<List list={[1, 2, 3]} />)
    rerender(<List list={[2, 4]} />)
    expect(drawn()).toEqual([2, 4])
    expect(document.querySelector('[data-cr-leave], [data-cr-arrive]')).toBeNull()
  })
})

describe('useResort, where the browser animates', () => {
  let animate: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    animate = vi.fn()
    Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true })
    // Each row 40 tall, in document order.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = [...(this.parentElement?.children ?? [])].indexOf(this)
      return { top: i * 40, bottom: i * 40 + 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: i * 40, toJSON: () => ({}) } as DOMRect
    })
  })
  afterEach(() => {
    delete (Element.prototype as { animate?: unknown }).animate
  })

  it('slides the leaving rows out, then draws the new list: the staying rows glide, the arriving ones stagger in', () => {
    const { rerender } = render(<List list={[1, 2, 3]} />)
    // The first list a page draws arrives.
    expect(document.querySelector('[data-office-card="1"]')).toHaveAttribute('data-cr-arrive')
    for (const el of document.querySelectorAll('[data-cr-arrive]')) el.removeAttribute('data-cr-arrive')
    rerender(<List list={[3, 4, 5]} />)
    // 160 ms: the old list stays, its leavers marked.
    expect(drawn()).toEqual([1, 2, 3])
    expect(document.querySelector('[data-office-card="1"]')).toHaveAttribute('data-cr-leave')
    expect(document.querySelector('[data-office-card="3"]')).not.toHaveAttribute('data-cr-leave')
    act(() => { vi.advanceTimersByTime(160) })
    expect(drawn()).toEqual([3, 4, 5])
    expect(document.querySelector('[data-cr-leave]')).toBeNull()
    // Office 3 moved from the third place to the first: it glides from there.
    expect(animate).toHaveBeenCalledWith([{ transform: 'translate(0px, 80px)' }, { transform: 'none' }], expect.objectContaining({ duration: 260 }))
    const four = document.querySelector<HTMLElement>('[data-office-card="4"]')!
    const five = document.querySelector<HTMLElement>('[data-office-card="5"]')!
    expect(four).toHaveAttribute('data-cr-arrive')
    expect(four.style.getPropertyValue('--cr-i')).toBe('0')
    expect(five.style.getPropertyValue('--cr-i')).toBe('1')
    expect(document.querySelector('[data-office-card="3"]')).not.toHaveAttribute('data-cr-arrive')
  })

  it('eight arrive in step at most; the rest arrive at once', () => {
    const { rerender } = render(<List list={[]} />)
    rerender(<List list={Array.from({ length: 12 }, (_, i) => i + 1)} />)
    const marked = document.querySelectorAll('[data-cr-arrive]')
    expect(marked).toHaveLength(8)
    expect((marked[7] as HTMLElement).style.getPropertyValue('--cr-i')).toBe('7')
  })

  it('under reduced motion nothing moves and the new list is drawn at once', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { rerender } = render(<List list={[1, 2]} />)
    rerender(<List list={[3]} />)
    expect(drawn()).toEqual([3])
    expect(document.querySelector('[data-cr-leave], [data-cr-arrive]')).toBeNull()
    expect(animate).not.toHaveBeenCalled()
  })
})
