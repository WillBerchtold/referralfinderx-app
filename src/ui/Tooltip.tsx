import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactElement, ReactNode } from 'react'

interface Props {
  content: ReactNode
  /**
   * A single element. It must already have its own accessible name -- a tooltip
   * is a *description*, and it never reaches touch users or anyone who reads
   * the page without hovering.
   */
  children: ReactElement<{ 'aria-describedby'?: string }>
  delay?: number
}

/* The ink bubble (overlays.css `.tooltip`): the full text of anything cut, on
   hover and on focus. Commentary only, one sentence, never the only copy of a
   fact. Above its trigger, starting where the trigger starts, with a 5 px arrow
   20 in (the standard's `.tip-b`); when there is no room above (the
   top bar, the top of the page) it opens below, and when the screen's edge
   would cut it the bubble shifts in and the arrow stays on the trigger. It
   appears with opacity and a 4 px move over --ds-motion-fast, from
   @starting-style; `max-w` in the rule keeps it inside a phone's width. */
const BAR_CLEARANCE = 60
const EDGE = 8

export default function Tooltip({ content, children, delay = 400 }: Props) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const [side, setSide] = useState<'above' | 'below'>('above')
  const [shift, setShift] = useState(0)
  const timer = useRef(0)
  const bubble = useRef<HTMLSpanElement>(null)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  /* Placed before the open bubble's first paint: below when it would reach
     into the top bar, nudged in when it would cross a screen edge. The shift
     is worked out from the bubble's own box with the current shift taken
     out, so it settles in one pass and never feeds back on itself. */
  useLayoutEffect(() => {
    const el = bubble.current
    if (!visible || !el) return
    const r = el.getBoundingClientRect()
    if (r.width === 0) return
    if (side === 'above' && r.top < BAR_CLEARANCE) setSide('below')
    const vw = document.documentElement.clientWidth
    const left = r.left - shift
    setShift(Math.round(Math.max(EDGE - left, Math.min(0, vw - EDGE - (left + r.width)))))
  }, [visible, side, shift])

  const show = (immediate: boolean) => {
    window.clearTimeout(timer.current)
    if (immediate) setVisible(true)
    else timer.current = window.setTimeout(() => setVisible(true), delay)
  }

  const hide = () => {
    window.clearTimeout(timer.current)
    setVisible(false)
    setSide('above')
    setShift(0)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Escape') hide()
  }

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => show(false)}
      onMouseLeave={hide}
      /* No delay on focus: the hover delay exists to suppress tooltips you
         merely passed over, and you cannot pass over something with Tab. */
      onFocus={() => show(true)}
      onBlur={hide}
      onKeyDown={handleKeyDown}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      {/* Rendered even while hidden: the accessible description is computed
          from the referenced node whether or not it is displayed, so
          aria-describedby never dangles. */}
      <span
        ref={bubble}
        id={id}
        role="tooltip"
        hidden={!visible}
        data-side={side}
        style={shift === 0 ? undefined : ({ '--tip-shift': `${shift}px` } as CSSProperties)}
        className="tooltip"
      >
        {content}
      </span>
    </span>
  )
}
