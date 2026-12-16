import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * What sticks over an office's face while main scrolls: its own group's band and, in List, the column header.
 * Returns the lowest bottom edge of those (and main's own top), in viewport
 * pixels; a face whose top sits above it is covered.
 */
export function stuckEdge(face: Element): number {
  let edge = -Infinity
  const main = face.closest('main')
  if (main) edge = Math.max(edge, main.getBoundingClientRect().top)
  const band = face.closest('.cr-grp')?.querySelector(':scope > .cr-gband')
  if (band) edge = Math.max(edge, band.getBoundingClientRect().bottom)
  const colh = face.closest('.cr-tbl')?.querySelector(':scope > .cr-colh')
  if (colh) edge = Math.max(edge, colh.getBoundingClientRect().bottom)
  return edge
}

/**
 * A person just opened this face: when its top is under the band (or the
 * column header), scroll it to just below them. `block: 'start'` honours the
 * face's own scroll-margin-top (the band's measured height + the header +
 * 0.5rem), and does nothing when the face is not covered -- we only call it
 * then. ('nearest' would skip an open card taller than the screen.)
 */
export function revealIfCovered(face: HTMLElement | null): void {
  if (!face || typeof face.scrollIntoView !== 'function') return
  const top = face.getBoundingClientRect().top
  if (top < stuckEdge(face) - 0.5) face.scrollIntoView({ block: 'start' })
}

/** Calls revealIfCovered when `open` turns true after the face was drawn
 *  shut -- a person's open, not a face that mounts open (a layout switch). */
export function useRevealOnOpen(ref: RefObject<HTMLElement | null>, open: boolean): void {
  const was = useRef(open)
  useLayoutEffect(() => {
    if (open && !was.current) revealIfCovered(ref.current)
    was.current = open
  }, [open, ref])
}
