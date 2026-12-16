import type { TourChapter } from '../../lib/tutorial'

/** A place in the tour: chapter index, step index within it. */
export interface Pos { c: number; s: number }

/** One step forward or back across chapter edges; null past either end. */
export function nextPos(chapters: TourChapter[], p: Pos, dir: 1 | -1): Pos | null {
  if (dir === 1) {
    if (p.s + 1 < chapters[p.c].steps.length) return { c: p.c, s: p.s + 1 }
    for (let c = p.c + 1; c < chapters.length; c++) if (chapters[c].steps.length) return { c, s: 0 }
    return null
  }
  if (p.s > 0) return { c: p.c, s: p.s - 1 }
  for (let c = p.c - 1; c >= 0; c--) if (chapters[c].steps.length) return { c, s: chapters[c].steps.length - 1 }
  return null
}

/** Where a chapter id starts; the first chapter when it isn't there. */
export function startPos(chapters: TourChapter[], chapterId: string | null): Pos {
  const c = chapterId ? chapters.findIndex((ch) => ch.id === chapterId) : -1
  return { c: c < 0 ? 0 : c, s: 0 }
}

/**
 * A place that still exists: when the screen changes size mid-tour (a phone
 * turned sideways), a chapter can gain or lose a step. The same object back
 * when it is in range.
 */
export function clampPos(chapters: TourChapter[], p: Pos): Pos {
  const c = Math.max(0, Math.min(p.c, chapters.length - 1))
  const s = Math.max(0, Math.min(p.s, (chapters[c]?.steps.length ?? 1) - 1))
  return c === p.c && s === p.s ? p : { c, s }
}

export function isLast(chapters: TourChapter[], p: Pos): boolean {
  return nextPos(chapters, p, 1) === null
}

export function isFirst(chapters: TourChapter[], p: Pos): boolean {
  return nextPos(chapters, p, -1) === null
}

/**
 * Whether the app is already where a step's route points (its query keys
 * too). A page's own sub-path counts as the page -- an open ticket is still
 * Tickets -- so the tour doesn't reload a page the person is already on.
 */
export function routeMatches(location: { pathname: string; search: string }, route: string): boolean {
  const [path, query = ''] = route.split('?')
  const onPage = location.pathname === path || (path !== '/' && location.pathname.startsWith(`${path}/`))
  if (!onPage) return false
  const want = new URLSearchParams(query)
  const have = new URLSearchParams(location.search)
  for (const [k, v] of want) if (have.get(k) !== v) return false
  return true
}

/**
 * The steps of a chapter the person sees in this run, by index: every one
 * but those `hidden` says skip (done already, not on this screen), and
 * always the one they are on. "Step n of m" and the dots count these, so a
 * chapter whose first step was done already opens at "step 1", not "step 2".
 */
export function shownSteps(count: number, at: number, hidden: (i: number) => boolean): number[] {
  const shown: number[] = []
  for (let i = 0; i < count; i++) if (i === at || !hidden(i)) shown.push(i)
  return shown
}

/**
 * The later steps of this chapter that are hands-on and done already, so
 * will skip themselves when reached -- as `c:i,j`, '' for none. Looks no
 * further than a step that opens another page: what is on this one says
 * nothing about that one. `has` asks the page whether a selector matches.
 */
export function doneAhead(
  chapter: TourChapter,
  p: Pos,
  location: { pathname: string; search: string },
  has: (selector: string) => boolean,
): string {
  const ahead: number[] = []
  for (let i = p.s + 1; i < chapter.steps.length; i++) {
    const step = chapter.steps[i]
    if (step.route && !routeMatches(location, step.route)) break
    // A step that reads its result from the page is shown, done, never skipped.
    if (step.doIt && !step.doIt.reads && has(step.doIt.done)) ahead.push(i)
  }
  return ahead.length ? `${p.c}:${ahead.join(',')}` : ''
}

/** Whether a `doneAhead` answer names step `i` of chapter `c`. */
export function aheadHas(sig: string, c: number, i: number): boolean {
  if (!sig) return false
  const [chapter, list] = sig.split(':')
  return Number(chapter) === c && list.split(',').includes(String(i))
}
