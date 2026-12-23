import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FaxLine from './FaxLine'

/* jsdom lays nothing out: the row's and the parts' widths are given here
   (a 320 row; the day and time 150, the count 80, so 90 is left for the
   words), and the observer only has to exist. */
const WIDTHS: Record<string, number> = { faxline: 320, fd: 150, fc: 80 }
const WORDS_PER_CHAR = 7

function widthOf(el: HTMLElement): number {
  for (const [cls, w] of Object.entries(WIDTHS)) if (el.classList.contains(cls)) return w
  return 0
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('fw') ? (this.textContent ?? '').length * WORDS_PER_CHAR : widthOf(this)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('fw') ? (this.textContent ?? '').length * WORDS_PER_CHAR : widthOf(this)
  })
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('fw') ? (this.textContent ?? '').length * WORDS_PER_CHAR : widthOf(this)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const words = () => document.querySelector('.faxline .fw') as HTMLElement

describe('the fax line\'s words on a phone', () => {
  it('give way whole where they would be cut, and the count stays', () => {
    render(<FaxLine say={{ words: 'Every request', count: { n: 700, noun: 'requests' } }} fromPage phone />)
    expect(words()).toHaveClass('sr-only')
    expect(document.querySelector('.faxline .fc')).toHaveTextContent('700 requests')
    // From the eye only: a screen reader reads them, and pointing at the line shows them.
    expect(words()).toHaveTextContent('Every request')
    expect(document.querySelector('.faxline')).toHaveAttribute('title', 'Every request')
  })

  it('show where they fit whole', () => {
    render(<FaxLine say={{ words: 'Cardiology', count: { n: 71, noun: 'offices' } }} fromPage phone />)
    expect(words()).not.toHaveClass('sr-only')
    expect(document.querySelector('.faxline')).not.toHaveAttribute('title')
  })

  it('follow the same rule at a desk: whole or not at all', () => {
    render(<FaxLine say={{ words: 'Every request', count: { n: 700, noun: 'requests' } }} fromPage phone={false} />)
    expect(words()).toHaveClass('sr-only')
    expect(document.querySelector('.faxline .fc')).toHaveTextContent('700 requests')
    cleanup()
    render(<FaxLine say={{ words: 'Cardiology', count: { n: 71, noun: 'offices' } }} fromPage phone={false} />)
    expect(words()).not.toHaveClass('sr-only')
  })
})

describe('the fax line\'s clock', () => {
  it('prints the hour in two digits after midnight', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    try {
      vi.setSystemTime(new Date(2026, 9, 15, 0, 2, 10))
      render(<FaxLine say={{}} fromPage={false} />)
      expect(document.querySelector('.faxline .tm')?.textContent).toBe('00:02')
    } finally {
      vi.useRealTimers()
    }
  })
})
