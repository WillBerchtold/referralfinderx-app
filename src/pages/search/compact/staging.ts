import { startTransition, useEffect, useState } from 'react'

/**
 * Drawing a long page of faces in stages: the first STAGE_FIRST faces are drawn at once -- more than a
 * 1920x1080 screen shows -- and the rest, STAGE_STEP at a time, one stage per
 * frame, each in a background (transition) render. A face not yet drawn is an
 * empty placeholder of its own size (`StagedFace`), so the page's height and
 * scroll position do not move. Restarts when `key` changes: a new page or a
 * Cards/List switch. So no single frame has to build, insert and lay out 100
 * faces. An open face is always drawn (the lists check `open` themselves).
 */
export const STAGE_FIRST = 24
export const STAGE_STEP = 24
/** Cards: a card costs about two rows to draw, and a 1920x1080 screen shows
 *  at most 14 of them. */
export const STAGE_FIRST_CARDS = 16
export const STAGE_STEP_CARDS = 16

/** [first, step] for a layout. */
export function stageSize(layout: 'cards' | 'list'): [number, number] {
  return layout === 'cards' ? [STAGE_FIRST_CARDS, STAGE_STEP_CARDS] : [STAGE_FIRST, STAGE_STEP]
}

/** How many faces, in page order, are drawn for real; `Infinity` once all are. */
export function useStagedCount(total: number, key: unknown, first = STAGE_FIRST, step = STAGE_STEP): number {
  const [stage, setStage] = useState(() => ({ key, count: first }))
  let count = stage.count
  if (stage.key !== key) {
    // A new page or layout: start again (state adjusted during render).
    count = first
    setStage({ key, count })
  }
  // A page of STAGE_FIRST faces or fewer is drawn whole, whatever the layout.
  const done = count >= total || total <= STAGE_FIRST
  useEffect(() => {
    if (done) return
    let timer = 0
    // After the next frame has painted, the next stage, in the background.
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        startTransition(() => setStage((s) => (s.key === key ? { key, count: s.count + step } : s)))
      }, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [done, count, key, step])
  return done ? Infinity : count
}

/**
 * Which faces of each box are drawn, from the page-wide count: a box wholly
 * inside it gets Infinity (so its memo holds while later boxes fill), one past
 * it 0, the one it ends in the number left. `weights` = each box's office count.
 */
export function boxLimits(weights: readonly number[], count: number): number[] {
  let offset = 0
  return weights.map((w) => {
    const limit = count === Infinity || offset + w <= count ? Infinity : Math.max(0, count - offset)
    offset += w
    return limit
  })
}
