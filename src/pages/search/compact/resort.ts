import { startTransition, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { reducedMotion, STAGGER_MAX_ITEMS } from '../../../ui/motion'

/**
 * The design standard's re-sort
 * moment for Search's results: when a
 * filter changes, the offices that leave slide out (160 ms), the ones that
 * stay glide to their new places (260 ms), and the ones that arrive come in
 * 34 ms apart, eight at most -- the rest arrive at once. Transform and
 * opacity only (compact.css `[data-cr-leave]`, `[data-cr-arrive]`; the glide
 * is a transform from where a row was). Nothing plays under reduced motion,
 * or where the browser cannot animate (a test runner): the new list is drawn
 * at once.
 *
 * `next` is the list the page has now; the hook answers the list to draw --
 * the same one, or for the 160 ms the leaving rows take, the one before.
 * Rows are found by `data-office-card` inside `root`.
 */

/** The leave time (--ds-motion-fast) and the glide time (--ds-motion-mid). */
const LEAVE_MS = 160
const GLIDE_MS = 260
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'

function canAnimate(): boolean {
  return typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function' && !reducedMotion()
}

function rowOf(root: HTMLElement, id: number): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-office-card="${id}"]`)
}

/** On screen, give or take a little: only those rows are worth moving. */
function onScreen(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  return r.bottom > -40 && r.top < window.innerHeight + 40 && r.height > 0
}

export function useResort<T>(next: T, idsOf: (list: T) => number[], root: RefObject<HTMLElement | null>): T {
  const [shown, setShown] = useState(next)
  const shownRef = useRef(next)
  // Where each staying row stood just before the swap, and who arrives.
  const before = useRef<Map<number, DOMRect> | null>(null)
  const arriving = useRef<number[]>([])
  const first = useRef(true)

  useLayoutEffect(() => {
    if (next === shownRef.current) return undefined
    const el = root.current
    const animate = el !== null && canAnimate()
    const prevIds = new Set(idsOf(shownRef.current))
    const nextIds = idsOf(next)
    const nextSet = new Set(nextIds)
    const swap = () => {
      if (animate && el) {
        const staying = new Map<number, DOMRect>()
        for (const id of nextIds) {
          if (!prevIds.has(id)) continue
          const row = rowOf(el, id)
          if (row && onScreen(row)) staying.set(id, row.getBoundingClientRect())
        }
        before.current = staying
        arriving.current = nextIds.filter((id) => !prevIds.has(id))
      }
      shownRef.current = next
      // In the background: called from this layout effect (or the leave
      // timer), a plain update would draw the whole new page in one task
      // with no chance to yield -- a 30 ms frame when a pick's results
      // arrive. As a transition the rows are
      // built in slices and only their commit is one piece. The rects above
      // are read now; nothing moves the page before the swap lands.
      startTransition(() => setShown(next))
    }
    if (!animate || !el) {
      swap()
      return undefined
    }
    const leaving = [...prevIds]
      .filter((id) => !nextSet.has(id))
      .map((id) => rowOf(el, id))
      .filter((row): row is HTMLElement => row !== null && onScreen(row))
    if (leaving.length === 0) {
      swap()
      return undefined
    }
    for (const row of leaving) row.setAttribute('data-cr-leave', '')
    const timer = setTimeout(swap, LEAVE_MS)
    return () => {
      clearTimeout(timer)
      for (const row of leaving) row.removeAttribute('data-cr-leave')
    }
    // `idsOf` and `root` are the caller's stable helpers; `next` is the change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next])

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    for (const row of el.querySelectorAll('[data-cr-leave]')) row.removeAttribute('data-cr-leave')
    const mount = first.current
    first.current = false
    if (!canAnimate()) return
    // The first list a page draws arrives, as a new search's offices do.
    const arrive = mount ? idsOf(shown) : arriving.current
    const was = before.current
    before.current = null
    arriving.current = []
    if (was) {
      for (const [id, rect] of was) {
        const row = rowOf(el, id)
        if (!row) continue
        const now = row.getBoundingClientRect()
        const dx = rect.left - now.left
        const dy = rect.top - now.top
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        row.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: EASE })
      }
    }
    let i = 0
    for (const id of arrive) {
      if (i >= STAGGER_MAX_ITEMS) break
      const row = rowOf(el, id)
      if (!row || !onScreen(row)) continue
      row.style.setProperty('--cr-i', String(i))
      row.setAttribute('data-cr-arrive', '')
      // Its own animation only: a stamp inside the row ends too.
      const done = (e: AnimationEvent) => {
        if (e.target !== row) return
        row.removeAttribute('data-cr-arrive')
        row.style.removeProperty('--cr-i')
        row.removeEventListener('animationend', done)
      }
      row.addEventListener('animationend', done)
      i += 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])

  // Where nothing animates the page's own list is drawn in the same render.
  return canAnimate() ? shown : next
}
