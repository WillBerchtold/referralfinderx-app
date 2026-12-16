import { act, configure, getConfig } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * A fake clock for the tour and guide tests: the tour's animation timers
 * (setTimeout, rAF, performance.now deadlines) run when the test moves the
 * clock, instead of after real waiting.
 *
 * Testing Library's waitFor and findBy* move the clock themselves when they
 * see fake timers: they look for a global `jest` with `advanceTimersByTime`
 * and a faked `setTimeout` (vitest's carries `.clock`). The shim below gives
 * them one, so each poll of a waitFor moves the clock by its interval (50 ms)
 * and its timeout counts fake time.
 *
 * The clock moves one frame (16 ms) at a time, each in its own act(), so
 * React renders between two frames as a browser does. Moved in one jump
 * inside one act(), several rAF callbacks would run against a screen React
 * has not yet redrawn (the tour's frame loop would draw a step it had just
 * left, say).
 *
 * setImmediate and queueMicrotask stay real: React's scheduler and promise
 * resolution run on them, so awaited mocks settle on their own.
 *
 *   beforeEach(() => { useFakeClock() })
 *   afterEach(() => { useRealClock() })
 *   await tick(1500)  // in place of a real 1.5 s sleep
 */
type JestShim = { advanceTimersByTime: (ms: number) => void }
const g = globalThis as typeof globalThis & { jest?: JestShim }

/** One frame: the step the clock moves by, so at most one rAF round runs per step. */
export const FRAME_MS = 16

let savedWrapper: ReturnType<typeof getConfig>['unstable_advanceTimersWrapper'] | null = null

/** Moves the clock `ms` forward synchronously, one frame per act(). */
function advanceByFrames(ms: number): void {
  if (ms <= 0) {
    act(() => { vi.advanceTimersByTime(0) })
    return
  }
  for (let left = ms; left > 0; left -= FRAME_MS) {
    const step = Math.min(FRAME_MS, left)
    act(() => { vi.advanceTimersByTime(step) })
  }
}

export function useFakeClock(): void {
  vi.useFakeTimers({
    shouldAdvanceTime: false,
    toFake: [
      'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
      'requestAnimationFrame', 'cancelAnimationFrame', 'Date', 'performance',
    ],
  })
  g.jest = { advanceTimersByTime: advanceByFrames }
  // waitFor wraps each clock move in act() by default; the shim acts per frame
  // itself, and a nested act() would hold every frame's render to the end.
  // After each move one real task goes by, as between two polls of a real
  // waitFor: an update set outside act() (a MutationObserver's, an awaited
  // mock's) renders through React's scheduler, which runs on setImmediate.
  savedWrapper = getConfig().unstable_advanceTimersWrapper
  configure({
    unstable_advanceTimersWrapper: async (cb) => {
      const result = await cb()
      await new Promise<void>((resolve) => setImmediate(resolve))
      return result
    },
  })
}

export function useRealClock(): void {
  // Anything a test left scheduled is dropped, not run against the next test.
  vi.clearAllTimers()
  delete g.jest
  if (savedWrapper) configure({ unstable_advanceTimersWrapper: savedWrapper })
  savedWrapper = null
  vi.useRealTimers()
}

/** Moves the fake clock `ms` forward a frame at a time, letting promises settle between frames. */
export async function tick(ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= FRAME_MS) {
    const step = Math.min(FRAME_MS, left)
    await act(async () => { await vi.advanceTimersByTimeAsync(step) })
  }
}
