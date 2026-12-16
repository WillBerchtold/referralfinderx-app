import { describe, expect, it } from 'vitest'
import { createFlipGuard } from './noticeFlipGuard'

/* On Settings the standing notice went from the top to under the title
   row and back several times a second, and the page bounced with it. A
   decision that keeps reversing itself is held: the notice stays where it is,
   with its room made. */
describe('noticeFlipGuard', () => {
  it('passes a steady decision through', () => {
    const guard = createFlipGuard()
    expect(guard('top over', 0)).toBe(false)
    expect(guard('top over', 16)).toBe(false)
    expect(guard('title reserved', 5_000)).toBe(false)
    expect(guard('title reserved', 5_016)).toBe(false)
  })

  it('lets a real change through now and then', () => {
    const guard = createFlipGuard()
    let t = 0
    for (let i = 0; i < 10; i++) {
      expect(guard(i % 2 === 0 ? 'top over' : 'title reserved', t)).toBe(false)
      t += 1_500
    }
  })

  it('holds once the decision reverses itself several times within a second, and stays held', () => {
    const guard = createFlipGuard()
    expect(guard('top over', 0)).toBe(false)
    expect(guard('title reserved', 260)).toBe(false)
    expect(guard('top over', 520)).toBe(false)
    // The third change inside a second trips it: held from now on.
    expect(guard('title reserved', 780)).toBe(true)
    expect(guard('top over', 1_040)).toBe(true)
    expect(guard('top over', 60_000)).toBe(true)
  })
})
