import { useEffect, useLayoutEffect, useRef, type JSX, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../../ui/Icon'

/*
 * The record on a phone (design standard "Phone first impression"; the
 * phone design's `.rec`): its own
 * page over the search, never over the phone bar. It runs from the screen's
 * top to the phone bar's top edge, so the bar stays where the thumb is and the
 * record's Copy fax and Call sit just above it. It starts with the way back,
 * "Back to search", and, where the list knows it, where this office sits in
 * it ("Office 3 of 62"). The record scrolls under that line; the search
 * behind keeps its place, its scroll and what is set.
 *
 * Not modal: the phone bar below stays usable. Escape and Back to search
 * close it, and focus goes back to where it was (the card's name). Motion:
 * the record rises 40 px as it fades in (the phone design's `openRec`),
 * transform and opacity only; under reduced motion it is simply there.
 */

const PHONE_BAR = 'nav.tabbar'

interface Props {
  open: boolean
  onClose: () => void
  /** What the record is, for a screen reader ("Brindlecove Cardiology Associates, Waukesha"). */
  label: string
  /** Where the office sits in the list, when the list knows it. */
  position?: { n: number; total: number } | null
  children: ReactNode
}

export default function PhoneRecordSheet({ open, onClose, label, position, children }: Props): JSX.Element | null {
  const hostRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  /* Before paint: the bottom at the phone bar's top edge (when there is
     one). Measured, not assumed: the bar grows with larger text. Written to
     the host's style, so a resize re-renders nothing. */
  useLayoutEffect(() => {
    const host = hostRef.current
    if (!open || !host) return undefined
    const place = () => {
      const bar = document.querySelector(PHONE_BAR)
      const b = bar?.getBoundingClientRect()
      const over = Boolean(b && b.height > 0)
      host.style.bottom = over && b ? `${Math.max(0, Math.round(window.innerHeight - b.top))}px` : '0px'
      host.toggleAttribute('data-over-bar', over)
    }
    place()
    window.addEventListener('resize', place)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    const bar = document.querySelector(PHONE_BAR)
    if (bar) ro?.observe(bar)
    return () => {
      window.removeEventListener('resize', place)
      ro?.disconnect()
    }
  }, [open])

  // Focus goes in on open, and back where it was on close.
  useEffect(() => {
    if (!open) return undefined
    const restore = document.activeElement as HTMLElement | null
    const host = hostRef.current
    host?.focus({ preventScroll: true })
    return () => {
      const active = document.activeElement
      if (!active || active === document.body || (host && host.contains(active))) restore?.focus({ preventScroll: true })
    }
  }, [open])

  // Escape closes it wherever focus is, unless something above it took the key.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null
  return createPortal(
    <section
      ref={hostRef}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      className="cr-prec"
      data-phone-record=""
    >
      <div className="cr-prec-top">
        <button type="button" className="cr-prec-back focus-inset" onClick={() => onCloseRef.current()}>
          <Icon name="chevron-left" size="md" />
          Back to search
        </button>
        {position && position.total > 0 && (
          <span className="cr-prec-of num">
            Office {position.n.toLocaleString()} of {position.total.toLocaleString()}
          </span>
        )}
      </div>
      <div className="cr-prec-body">
        <div className="cr-prec-in">{children}</div>
      </div>
    </section>,
    document.body,
  )
}
