import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { formatDay, formatWeekday } from '../lib/dates'
import type { FaxLineSay } from '../components/faxLine'
import { markPrintedIn, printInPending } from './motion'

/**
 * The clock the fax header line keeps: the current minute, re-read at each
 * minute's turn (one timer, re-armed against the wall clock so it never
 * drifts), never per second.
 */
function useMinute(): { now: Date; turns: number } {
  const [clock, setClock] = useState(() => ({ now: new Date(), turns: 0 }))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
      const at = new Date()
      const left = 60_000 - (at.getSeconds() * 1000 + at.getMilliseconds())
      timer = setTimeout(() => {
        setClock((cur) => ({ now: new Date(), turns: cur.turns + 1 }))
        arm()
      }, left + 20)
    }
    arm()
    return () => clearTimeout(timer)
  }, [])
  return clock
}

/**
 * The fax header line (shell.css `.faxline`): the day and the time, then the search in words and the count.
 * Day first ("Wed 14 Oct 2026", at a desk and on a phone), the
 * clock in hours and minutes with its colon breathing (the one ambient loop).
 * When the minute turns, the time ticks in (from 4 px up, with opacity,
 * 220 ms); the first minute a line shows arrives still.
 *
 * It prints once per app load, segment by segment, with the green rule run
 * under it: the flag is held in memory (ui/motion.ts), never in storage, so a
 * new page or a remount arrives printed. When a page's words change they
 * retype in place. While a search runs it reads "Searching…" and the rule
 * keeps running. The rule is the caller's sibling of the line, so the bar
 * that holds both is its positioned box.
 */
export default function FaxLine({ say, fromPage }: {
  say: FaxLineSay
  fromPage: boolean
  /** Where the line is drawn (the desk's top bar, or the phone's own row).
   *  The words are the same in both, and at every width they show only
   *  where they fit whole (see `wordsCut`). */
  phone?: boolean
}) {
  const { now, turns } = useMinute()
  // Decided at the first render, held for the life of this line: StrictMode's
  // second render and every later page keep the answer.
  const [printing] = useState(printInPending)
  useEffect(() => {
    markPrintedIn()
  }, [])
  // A retype is the page's words changing (a new search), never the line's
  // first words, nor the hand-over between the shell's words and a page's.
  // Kept per words, so a re-render mid-retype (the clock, busy) keeps it.
  // (React's "information from previous renders": set while rendering, so
  // the first committed render already carries the class.)
  const [track, setTrack] = useState<{ words?: string; page: boolean; retyped: string | null }>({
    words: say.words,
    page: fromPage,
    retyped: null,
  })
  if (say.words !== track.words || fromPage !== track.page) {
    setTrack({ words: say.words, page: fromPage, retyped: fromPage && track.page ? say.words ?? null : null })
  }
  const retyped = say.words !== undefined && track.retyped === say.words
  const lineRef = useRef<HTMLParagraphElement>(null)
  const wordsRef = useRef<HTMLSpanElement>(null)
  const wordsCut = useWordsCut(say, lineRef, wordsRef)
  // Day first with the short weekday, at a desk and on a phone alike ("Wed 14
  // Oct 2026"): the weekday is what a fax header prints, and on a phone the
  // search words give way (ellipsis, full words in the title) before the day.
  const day = `${formatWeekday(now).slice(0, 3)} ${formatDay(now)}`
  return (
    <>
      <p ref={lineRef} className={'faxline ticking' + (printing ? ' printing' : '')} title={wordsCut ? say.words : undefined} data-faxline="">
        <span className="fd">
          <b>{day}</b>
          <span className="tm">
            {/* Keyed by the minute's turn, so each new minute mounts and
                plays the tick once; the reduced-motion rule stills it. */}
            <span key={turns} className={turns > 0 ? 'tm-tick' : undefined}>
              {String(now.getHours()).padStart(2, '0')}
              <span className="colon">:</span>
              {String(now.getMinutes()).padStart(2, '0')}
            </span>
          </span>
        </span>
        {say.busy && <span className="busyw">Searching…</span>}
        {say.words && (
          <span
            key={say.words}
            ref={wordsRef}
            className={'fw' + (retyped ? ' retype' : '') + (say.problem ? ' problem' : '') + (wordsCut ? ' sr-only' : '')}
            title={say.words}
          >
            {say.words}
          </span>
        )}
        {say.count && (
          <span className="fc">
            <b>{say.count.n}</b> {say.count.noun}
          </span>
        )}
      </p>
      <span className={'printrule' + (say.busy ? ' run' : '') + (printing ? ' printing' : '')} aria-hidden="true" />
    </>
  )
}

/**
 * The line is one row: the day and the time, the search in words, then the
 * count. Words cut to "Ev…" or "Pick a specialty to start, …" say nothing
 * so they show only when they fit whole;
 * otherwise they give way and the day, the time and the count keep the row:
 * a screen reader still reads them, and the line's title holds them.
 * The same rule at a desk and on a phone (at 1024 the bar's room is short
 * of the start page's words). The page's title still
 * says what the page is. Measured after layout and again whenever the row
 * changes size; with no ResizeObserver (a test runner) the words stay.
 */
function useWordsCut(
  say: FaxLineSay,
  line: RefObject<HTMLParagraphElement | null>,
  words: RefObject<HTMLSpanElement | null>,
): boolean {
  // Held per words, so new words are drawn and measured before any choice.
  const [state, setState] = useState<{ words?: string; cut: boolean }>({ cut: false })
  const busy = Boolean(say.busy)
  const count = say.count ? `${say.count.n} ${say.count.noun}` : ''
  useLayoutEffect(() => {
    const row = line.current
    if (!say.words || !row || typeof ResizeObserver === 'undefined') return undefined
    const text = say.words
    // The words' own width, read while they are drawn (never while they give way).
    let need = 0
    const check = () => {
      const w = words.current
      if (!w) return
      if (!w.classList.contains('sr-only')) need = w.scrollWidth + (w.offsetWidth - w.clientWidth)
      let others = 0
      for (const child of row.children) if (child !== w) others += (child as HTMLElement).offsetWidth
      const cs = getComputedStyle(row)
      const room = row.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - others
      const cut = need > room + 0.5
      setState((cur) => (cur.words === text && cur.cut === cut ? cur : { words: text, cut }))
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(row)
    return () => ro.disconnect()
  }, [say.words, busy, count, line, words])
  return state.words === say.words && state.cut
}
