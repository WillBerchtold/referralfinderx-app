import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { STAGE_FIRST, STAGE_STEP, boxLimits, useStagedCount } from './staging'

let seen: number[] = []
function Probe({ total, k }: { total: number; k: unknown }) {
  const n = useStagedCount(total, k)
  seen.push(n)
  return <p data-n={String(n)} />
}
function Probe2({ total }: { total: number }) {
  return <p data-n={String(useStagedCount(total, 'k', 16, 16))} />
}
const shown = () => document.querySelector('p')!.getAttribute('data-n')

/** One stage: the frame, then the timer after it. */
async function nextStage() {
  await act(async () => { vi.advanceTimersByTime(20) })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  seen = []
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useStagedCount', () => {
  it('a page within the first stage is drawn whole at once (Infinity), with no timer', () => {
    render(<Probe total={STAGE_FIRST} k="a" />)
    expect(shown()).toBe('Infinity')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('100 faces: first stage at once, then one stage per frame until all are drawn', async () => {
    render(<Probe total={100} k="a" />)
    expect(shown()).toBe(String(STAGE_FIRST))
    await nextStage()
    expect(shown()).toBe(String(STAGE_FIRST + STAGE_STEP))
    await nextStage()
    await nextStage()
    expect(shown()).toBe(String(STAGE_FIRST + 3 * STAGE_STEP))
    await nextStage()
    expect(shown()).toBe('Infinity')
    await nextStage()
    expect(shown()).toBe('Infinity')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a new key (page or layout) starts again from the first stage', async () => {
    const view = render(<Probe total={100} k="cards" />)
    for (let i = 0; i < 4; i++) await nextStage()
    expect(shown()).toBe('Infinity')
    seen = []
    view.rerender(<Probe total={100} k="list" />)
    // Never drawn whole with the new key before its stages.
    expect(seen.every((n) => n === STAGE_FIRST)).toBe(true)
    expect(shown()).toBe(String(STAGE_FIRST))
    await nextStage()
    expect(shown()).toBe(String(STAGE_FIRST + STAGE_STEP))
  })
})

describe('useStagedCount with a smaller first stage (Cards)', () => {
  it('a page of up to STAGE_FIRST faces is still drawn whole at once', () => {
    render(<Probe2 total={STAGE_FIRST} />)
    expect(shown()).toBe('Infinity')
  })
  it('a longer page starts at the smaller first stage', () => {
    render(<Probe2 total={STAGE_FIRST + 1} />)
    expect(shown()).toBe('16')
  })
})

describe('boxLimits', () => {
  it('boxes wholly drawn get Infinity, the box the count ends in the rest, later boxes 0', () => {
    expect(boxLimits([10, 10, 10], 15)).toEqual([Infinity, 5, 0])
    expect(boxLimits([10, 10, 10], 20)).toEqual([Infinity, Infinity, 0])
    expect(boxLimits([10, 10, 10], Infinity)).toEqual([Infinity, Infinity, Infinity])
    expect(boxLimits([], 24)).toEqual([])
  })
})
