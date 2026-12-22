import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { NUDGE, SWIPED_KEY, useCarousel } from './useCarousel'

/**
 * The phone's sideways row of office cards: the card in view follows the
 * row's scroll, a swipe is remembered, and the one hint slide plays only for
 * someone who has not swiped and has not asked for less motion.
 */

let reduce = false
const animate = vi.fn(() => ({ cancel: vi.fn() }))

function Row({ count, list = 's1' }: { count: number; list?: string }) {
  const strip = useRef<HTMLDivElement>(null)
  const at = useCarousel(strip, count, list)
  return <section>
    <p data-testid="at">{at + 1} of {count}</p>
    <div ref={strip} data-testid="strip">{Array.from({ length: count }, (_, i) => <div key={i} data-row={i}>Office {i}</div>)}</div>
  </section>
}

/** jsdom lays nothing out: each card is 300 px after the last, and the row shows. */
function laidOut(strip: HTMLElement) {
  ;[...strip.children].forEach((card, i) => {
    Object.defineProperty(card, 'offsetLeft', { configurable: true, value: 12 + i * 300 })
    ;(card as HTMLElement).animate = animate as unknown as HTMLElement['animate']
  })
  // As in newer browsers, with a promise for when the scroll has ended.
  strip.scrollTo = (async (to: ScrollToOptions) => { strip.scrollLeft = to.left! }) as unknown as HTMLElement['scrollTo']
  strip.getClientRects = () => [{}] as unknown as DOMRectList
  strip.animate = animate as unknown as HTMLElement['animate']
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  reduce = false
  animate.mockClear()
  localStorage.clear()
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') && reduce, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(() => fn(0), 0) as unknown as number)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

function mount(count = 5) {
  // The cards get their places before the hook's effects read them.
  const view = render(<Row count={count} />)
  laidOut(view.getByTestId('strip'))
  return view
}

it('counts the card in view as the row scrolls, and remembers that the person swiped', async () => {
  const view = mount()
  const strip = view.getByTestId('strip')
  expect(view.getByTestId('at')).toHaveTextContent('1 of 5')
  strip.scrollLeft = 600
  await act(async () => { strip.dispatchEvent(new Event('scroll')); await vi.advanceTimersByTimeAsync(5) })
  expect(view.getByTestId('at')).toHaveTextContent('3 of 5')
  expect(localStorage.getItem(SWIPED_KEY)).toBe('1')
  // The same offices in another order: back at the first card.
  view.rerender(<Row count={5} list="s2" />)
  expect(strip.scrollLeft).toBe(0)
  expect(view.getByTestId('at')).toHaveTextContent('1 of 5')
})

it('slides the first cards toward the next and back, once', async () => {
  mount()
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(animate).toHaveBeenCalled()
  const frames = (animate.mock.calls[0] as unknown[])[0] as { transform: string }[]
  expect(frames.map(f => f.transform)).toEqual(['translateX(0)', `translateX(-${NUDGE}px)`, 'translateX(0)'])
  const calls = animate.mock.calls.length
  await act(() => vi.advanceTimersByTimeAsync(4000))
  expect(animate.mock.calls.length).toBe(calls)
})

it('plays no slide under reduced motion, after a swipe on an earlier visit, or for one office', async () => {
  reduce = true
  mount()
  await act(() => vi.advanceTimersByTimeAsync(2000))
  cleanup()
  reduce = false
  localStorage.setItem(SWIPED_KEY, '1')
  mount()
  await act(() => vi.advanceTimersByTimeAsync(2000))
  cleanup()
  localStorage.clear()
  mount(1)
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(animate).not.toHaveBeenCalled()
})
