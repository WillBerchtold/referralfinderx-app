import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { stillCamera } from './view'

/** Set once a person has swiped the office cards: the hint never plays for them again. */
export const SWIPED_KEY = 'referralfinderx.map.swiped'

/** How far the hint slides the cards, in pixels, and how long it takes, in milliseconds. */
export const NUDGE = 24
const NUDGE_TIME = 1100
const NUDGE_WAIT = 1400

function swiped() {
  try { return localStorage.getItem(SWIPED_KEY) === '1' } catch { return false }
}

/** The distance from one card to the next, or 0 when the cards stand in a column. */
function step(strip: HTMLElement) {
  const [a, b] = strip.querySelectorAll('[data-row]')
  return a instanceof HTMLElement && b instanceof HTMLElement ? b.offsetLeft - a.offsetLeft : 0
}

/**
 * The phone's row of office cards, swiped sideways. Returns the card in view
 * (from 0), kept as the row scrolls. On its first showing the row plays one
 * gentle slide toward the next card and back, so the swipe is seen rather
 * than explained; never under reduced motion, and never again once the person
 * has swiped. `list` names the offices in their order: another list starts at
 * its first card.
 */
export function useCarousel(strip: RefObject<HTMLElement | null>, count: number, list: string) {
  const [seen, setSeen] = useState({ list, at: 0 })
  const at = seen.list === list ? seen.at : 0
  // The browser keeps the card it had snapped to in view wherever the new order puts it. (In braces: newer browsers
  // return a promise from scrollTo, which React would take for the effect's cleanup.)
  useLayoutEffect(() => { strip.current?.scrollTo?.({ left: 0, behavior: 'instant' }) }, [strip, list])
  const played = useRef(false)
  useEffect(() => {
    const el = strip.current
    if (!el) return
    let frame = 0
    const scroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const gap = step(el)
        if (gap <= 0) return
        setSeen({ list, at: Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / gap))) })
        if (el.scrollLeft > gap / 3 && !swiped()) {
          try { localStorage.setItem(SWIPED_KEY, '1') } catch { /* private mode: the hint simply plays again next visit */ }
        }
      })
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', scroll) }
  }, [strip, count, list])
  const many = count > 1
  useEffect(() => {
    const el = strip.current
    if (!el || played.current || !many || stillCamera() || swiped()) return
    let running: Animation[] = []
    const stop = () => { for (const a of running) a.cancel(); running = [] }
    const timer = setTimeout(() => {
      // Only where the cards run sideways and the row is at its start.
      if (step(el) <= 0 || el.scrollLeft > 0 || el.getClientRects().length === 0 || typeof el.animate !== 'function') return
      played.current = true
      const frames = [{ transform: 'translateX(0)' }, { transform: `translateX(-${NUDGE}px)`, offset: .42 }, { transform: 'translateX(0)' }]
      running = [...el.querySelectorAll('[data-row]')].slice(0, 3).map(card => card.animate(frames, { duration: NUDGE_TIME, easing: 'cubic-bezier(.33, 0, .2, 1)' }))
    }, NUDGE_WAIT)
    // A touch stops it at once; a new list of offices lets it finish.
    el.addEventListener('pointerdown', stop)
    return () => { clearTimeout(timer); el.removeEventListener('pointerdown', stop) }
  }, [strip, many, list])
  return at
}
