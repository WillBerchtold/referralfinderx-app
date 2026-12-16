import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { installCardPull, playCardPull, resetCardPullForTests, takePullSource } from './cardPull'
import { checkReplaces, noteRecordChecked, pressFor, recordCheckOf, resetRecordChecksForTests } from './recordChecks'
import type { Office } from './types'

/* The card pull. A press inside a row
   is noted with the row's rectangle and a copy of it; the record for that
   office takes the note once, while it is fresh. */

function row(id: number, attr = 'data-office-card'): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute(attr, String(id))
  el.setAttribute('data-tour', 'office-card')
  el.innerHTML = `<h3 id="name-${id}"><a href="/offices/${id}">Sample Office ${id}</a></h3>`
  el.getBoundingClientRect = () => ({ left: 40, top: 300, width: 600, height: 40, right: 640, bottom: 340, x: 40, y: 300, toJSON: () => ({}) })
  document.body.appendChild(el)
  return el
}

beforeAll(() => installCardPull())
afterEach(() => {
  document.body.innerHTML = ''
  resetCardPullForTests()
  vi.useRealTimers()
})

describe('the card pull source', () => {
  it('notes a press inside a row, for that office, once', () => {
    const r = row(12)
    r.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(takePullSource(99)).toBeNull()
    const src = takePullSource(12)
    expect(src?.rect).toEqual({ left: 40, top: 300, width: 600 })
    // The copy is a picture: no ids twice on the page, never read out, never a tour target.
    expect(src?.copy.querySelector('[id]')).toBeNull()
    expect(src?.copy.getAttribute('aria-hidden')).toBe('true')
    expect(src?.copy.hasAttribute('data-tour')).toBe(false)
    expect(takePullSource(12)).toBeNull()
  })

  it('reads a place record row too', () => {
    row(5, 'data-office').click()
    expect(takePullSource(5)).not.toBeNull()
  })

  it('is good for a moment only', () => {
    vi.useFakeTimers()
    row(12).click()
    vi.advanceTimersByTime(2500)
    expect(takePullSource(12)).toBeNull()
  })

  it('plays nothing where the browser has no Web Animations (and lands at once)', () => {
    const head = document.createElement('header')
    document.body.appendChild(head)
    row(12).click()
    expect(() => playCardPull(takePullSource(12), head)).not.toThrow()
    expect(head.style.opacity).toBe('')
    expect(document.querySelectorAll('[data-office-card]')).toHaveLength(1)
  })

  it('flies the copy into the head, holding the head clear, then lands it', () => {
    const head = document.createElement('header')
    head.getBoundingClientRect = () => ({ left: 900, top: 24, width: 500, height: 80, right: 1400, bottom: 104, x: 900, y: 24, toJSON: () => ({}) })
    document.body.appendChild(head)
    const travel: { onfinish: null | (() => void); oncancel: null | (() => void) } = { onfinish: null, oncancel: null }
    const animate = vi.fn(() => travel)
    Object.assign(HTMLElement.prototype, { animate })
    try {
      row(12).click()
      playCardPull(takePullSource(12), head)
      const copy = document.body.lastElementChild as HTMLElement
      expect(copy.getAttribute('aria-hidden')).toBe('true')
      expect(copy.style.position).toBe('fixed')
      expect(copy.style.boxShadow).toBe('var(--ds-elev-slip)')
      expect(head.style.opacity).toBe('0')
      const [frames, timing] = animate.mock.calls[0] as unknown as [Keyframe[], KeyframeAnimationOptions]
      expect(timing.duration).toBe(320)
      expect(frames[1].transform).toContain('rotate(-1deg)')
      expect(frames[2].transform).toBe('translate(860px, -276px) scale(.96)')
      travel.onfinish?.()
      expect(copy.isConnected).toBe(false)
      expect(head.style.opacity).toBe('')
      expect(animate).toHaveBeenLastCalledWith([{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 160 }))
    } finally {
      delete (HTMLElement.prototype as Partial<HTMLElement>).animate
    }
  })
})

describe('the check a record notes (Mark verified)', () => {
  afterEach(() => resetRecordChecksForTests())
  const office = { id: 3, verified_at: '2026-10-14T15:00:00Z', verified_by: 'Sample Person' } as unknown as Office

  it('replaces only the copy it was made from, and presses only in the moment', () => {
    noteRecordChecked(office, '2026-01-01T00:00:00Z')
    const check = recordCheckOf(3)
    expect(checkReplaces(check, '2026-01-01T00:00:00Z')).toBe(true)
    expect(checkReplaces(check, '2026-10-14T15:00:00Z')).toBe(false)
    expect(checkReplaces(check, '2025-05-05T00:00:00Z')).toBe(false)
    expect(pressFor(check, '2026-01-01T00:00:00Z')).toBe(1)
    expect(pressFor(check, '2026-10-14T15:00:00Z')).toBe(1)
    expect(pressFor(check, '2025-05-05T00:00:00Z')).toBe(0)
    expect(pressFor(check, '2026-10-14T15:00:00Z', Date.now() + 5000)).toBe(0)
  })
})
