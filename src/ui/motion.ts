/**
 * The motion budget's shared pieces (design standard, "Motion: the moments
 * and the budget"). The times themselves are CSS
 * tokens (`--ds-motion-*`, `--ds-ease-out`), so nothing here repeats a
 * number the stylesheet already owns.
 *
 *   - The print-in plays once per app load, held in memory and never in
 *     storage: the first fax header line to mount prints, every later one
 *     (a new page, a remount after sign-in) arrives printed.
 *   - Reduced motion is the computer's setting. The stylesheet's one rule
 *     (base.css) already stops every animation and transition; JS that
 *     drives motion itself asks `reducedMotion()` first and lands the end
 *     state at once.
 *   - A stagger is 34 ms a step, eight rows at most; the rest arrive at once.
 */

let printedThisLoad = false

/** Whether the print-in is still to play in this app load. */
export function printInPending(): boolean {
  return !printedThisLoad
}

/** The print-in has played (or been skipped): never again in this load. */
export function markPrintedIn(): void {
  printedThisLoad = true
}

/** Tests only: a fresh app load. */
export function resetPrintInForTests(): void {
  printedThisLoad = false
}

/** The computer asks for reduced motion. */
export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The most rows that stagger in. */
export const STAGGER_MAX_ITEMS = 8
