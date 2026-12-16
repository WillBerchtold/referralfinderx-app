import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import WholeWords from '../ui/WholeWords'
import { fitWholeWords } from './wholeWords'

afterEach(cleanup)

/** jsdom has no layout: a fake line where each shown word is 10 px wide. */
function line(text: string, box: number) {
  const { container } = render(<span data-testid="n"><WholeWords text={text} /></span>)
  const el = container.firstElementChild as HTMLElement
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => box })
  Object.defineProperty(el, 'scrollWidth', {
    get: () => {
      const shown = [...el.querySelectorAll('[data-w]')].filter((w) => !w.hasAttribute('data-gone'))
      const ellipsis = el.querySelector('[data-last]') ? 5 : 0
      return shown.reduce((n, w) => n + (w.textContent?.length ?? 0) * 10 + 10, 0) + ellipsis
    },
  })
  return el
}
const shown = (el: HTMLElement) => [...el.querySelectorAll('[data-w]')].filter((w) => !w.hasAttribute('data-gone')).map((w) => w.textContent)

describe('fitWholeWords', () => {
  it('cuts at the last whole word that fits and marks it for the ellipsis', () => {
    const el = line('Physical Medicine and Rehabilitation', 200)
    fitWholeWords(el)
    expect(shown(el)).toEqual(['Physical', 'Medicine'])
    expect(el.querySelector('[data-last]')?.textContent).toBe('Medicine')
  })

  it('leaves a name that fits as it is, with no mark', () => {
    const el = line('Eating Disorders', 400)
    fitWholeWords(el)
    expect(shown(el)).toEqual(['Eating', 'Disorders'])
    expect(el.querySelector('[data-last]')).toBeNull()
  })

  it('keeps the first word alone when only it fits (never an empty name)', () => {
    const el = line('Eating Disorders', 100)
    fitWholeWords(el)
    expect(shown(el)).toEqual(['Eating'])
    expect(el.querySelector('[data-last]')?.textContent).toBe('Eating')
  })

  it('shows more words again when the box grows', () => {
    const el = line('Physical Medicine and Rehabilitation', 100)
    fitWholeWords(el)
    expect(shown(el)).toEqual(['Physical'])
    Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 500 })
    fitWholeWords(el)
    expect(shown(el)).toHaveLength(4)
  })

  it('never ends the cut on a joining word', () => {
    // "Physical Medicine and" would fit, but a cut after "and" reads badly: stop at "Medicine".
    const el = line('Physical Medicine and Rehabilitation', 250)
    fitWholeWords(el)
    expect(shown(el)).toEqual(['Physical', 'Medicine'])
    expect(el.querySelector('[data-last]')?.textContent).toBe('Medicine')
  })

  it('reads as the plain text', () => {
    const { container } = render(<WholeWords text="Physical Medicine and Rehabilitation" />)
    expect(container.textContent).toBe('Physical Medicine and Rehabilitation')
  })
})
