/**
 * When a loading screen's wait began (see BootScreen.tsx). Kept apart from the
 * component so the component file exports only a component.
 */

/** Set once the page's first React render has committed (the app root's effect); a BootScreen
 *  mounted after that counts from its own mount, whatever screen came before it. */
let firstBootClaimed = false

export function isFirstBoot(): boolean {
  return !firstBootClaimed
}

/** Called once, from an effect at the app root: that runs after the first commit, so every
 *  BootScreen in that first render has already read the page start. */
export function claimFirstBoot(): void {
  firstBootClaimed = true
}

/** For tests only: the next BootScreen counts as the page's first again. */
export function resetFirstBootForTests(): void {
  firstBootClaimed = false
}

/** When this screen's wait began, in ms since the epoch: the start of the page for a BootScreen
 *  in the page's first React render, its own mount for any later one. Never in the future, and never a
 *  missing or nonsense page start. */
export function waitStart(first: boolean): number {
  const now = Date.now()
  if (!first) return now
  const origin = typeof performance !== 'undefined' ? performance.timeOrigin : NaN
  return Number.isFinite(origin) && origin > 0 && origin <= now ? origin : now
}
