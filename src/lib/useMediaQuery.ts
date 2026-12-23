import { useEffect, useState, type RefObject } from 'react'

/**
 * Layout decisions that can't be expressed in CSS alone -- e.g. whether the
 * provider detail is a side column or a modal drawer, which changes the
 * component tree, not just its styling.
 *
 * The existing code read `window.innerWidth` once inside a click handler, so a
 * resized window kept whatever branch was true at the moment of the click.
 *
 * False where matchMedia is missing (the tests), which answers every query with
 * the narrow branch -- the same answer a test polyfill used to have to give,
 * and one less thing for each test to remember to install.
 */
function canMatch(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (canMatch() ? window.matchMedia(query).matches : false))

  useEffect(() => {
    if (!canMatch()) return
    const mq = window.matchMedia(query)
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches)
    // oxlint-disable-next-line react/set-state-in-effect -- sync current matchMedia value before subscribing, so the value isn't stale between mount and the listener attaching
    setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])

  return matches
}

/**
 * The measured width of an element, in rem.
 *
 * A media query asks about the window; a toolbar that has to decide whether its
 * buttons fit needs to ask about the box it is actually in. The provider detail
 * renders at three quite different widths (side column, drawer, full-width page)
 * and the window size tells you nothing useful about which. Reporting rem rather
 * than pixels folds the zoom setting in for free: what matters is how many
 * button-widths fit, and a button's width is in rem.
 *
 * Returns 0 before the first measurement, which callers should read as "assume
 * there is room" -- guessing cramped and being wrong hides controls for a frame.
 */
export function useElementRemWidth(ref: RefObject<HTMLElement | null>): number {
  const [rem, setRem] = useState(0)

  // No dependency list on purpose: the effect subscribes on every render and
  // unsubscribes before the next, so a box that mounts after its page's first
  // render (the request queue's grid, once the queue has loaded) is picked up
  // on the render that mounts it, and StrictMode's mount-cleanup-mount leaves
  // an observer in place rather than a disconnected one. A ResizeObserver is
  // cheap to create, and a measurement that lands on the value already held
  // is a state update React drops.
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      setRem(el.getBoundingClientRect().width / rootPx)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  })

  return rem
}
