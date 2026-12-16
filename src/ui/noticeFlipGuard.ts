/**
 * The standing notice's dock decides, again and again, where the notice sits
 * and whether room is made for it (ui/Toast `apply`). That is the one place
 * in the shell where the page's layout is changed in answer to the page's own
 * layout: room made under the notice moves what follows it, and what moved is
 * read again. A decision that keeps reversing itself makes the page jump up
 * and down (on Settings the notice went from the top to under the
 * title row and back, several times a second).
 *
 * The guard takes each decision as a short text ("title reserved") and passes
 * it through until it has changed FLIP_LIMIT times within FLIP_WINDOW_MS.
 * Then it answers `true` (held) for the rest of the dock's life: the notice
 * stays where it is, with its room made, so nothing it covers and nothing
 * moves.
 */
const FLIP_LIMIT = 3
const FLIP_WINDOW_MS = 1_000

export function createFlipGuard(): (decision: string, now: number) => boolean {
  let last: string | null = null
  let held = false
  const flips: number[] = []
  return (decision, now) => {
    if (held) return true
    if (last !== null && decision !== last) {
      flips.push(now)
      while (flips.length > 0 && now - flips[0] > FLIP_WINDOW_MS) flips.shift()
      if (flips.length >= FLIP_LIMIT) {
        held = true
        return true
      }
    }
    last = decision
    return false
  }
}
