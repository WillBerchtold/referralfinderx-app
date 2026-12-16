import { useLayoutEffect, type DependencyList, type RefObject } from 'react'

/**
 * Whether a tab strip has wrapped to more than one row, marked on the strip
 * as `data-wrapped` (lists.css draws a wrapped strip in its plain look: the
 * chosen tab bold with the green underline, no raised file edge).
 *
 * A wrapped strip never reorders its rows (for example with CSS `order` to
 * file the chosen tab's row last): the tab you tapped would move under your
 * finger, and the arrow and Tab order would no longer follow the screen.
 * Nothing moves: the rows stay in their order, and only the look changes. The mark
 * changes no width (the bold label's room is held either way, and the edge
 * stays a transparent hairline), so it can never flip the wrap it reads.
 */
export function markWrapped(bar: HTMLElement | null): void {
  if (!bar) return
  const tabs = bar.querySelectorAll<HTMLElement>(':scope > [role="tab"]')
  const first = tabs[0]
  const last = tabs[tabs.length - 1]
  const wrapped = tabs.length > 1 && Math.abs(last.offsetTop - first.offsetTop) > 2
  if (wrapped) bar.setAttribute('data-wrapped', '')
  else bar.removeAttribute('data-wrapped')
}

/** Keeps `data-wrapped` true to the strip: before paint when `deps` change,
 *  and again when the strip's width changes or fonts arrive. */
export function useStripWrapped(ref: RefObject<HTMLElement | null>, deps: DependencyList): void {
  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return
    markWrapped(bar)
    if (typeof ResizeObserver === 'undefined') return
    let width = bar.clientWidth
    const observer = new ResizeObserver(() => {
      if (bar.clientWidth === width) return
      width = bar.clientWidth
      markWrapped(bar)
    })
    observer.observe(bar)
    // Fonts arriving change the tabs' widths without changing the bar's.
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    const refit = () => markWrapped(bar)
    fonts?.addEventListener?.('loadingdone', refit)
    return () => {
      observer.disconnect()
      fonts?.removeEventListener?.('loadingdone', refit)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the caller names what the strip's rows depend on
  }, deps)
}
