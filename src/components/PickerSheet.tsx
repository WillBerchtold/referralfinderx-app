import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../ui/Icon'
import { SheetContext } from './pickerSheetContext'

/*
 * The phone's bottom sheet for a filter ("Specialty opens as a bottom sheet
 * with search"). On a phone a
 * filter cell opens this instead of the pop-over that drops below it at a
 * desk: a flat wash over the page, then the sheet from the screen's foot --
 * the grab mark, the field's name with Close, and the picker's own content
 * (its search box, its list, its foot). The sheet ground is the surface,
 * its top the 2 px green rule and the 12 corners (radius 12 is the phone
 * sheet's only), the float shadow; it keeps clear of the home bar (safe
 * area). Only the list scrolls inside it.
 *
 * It is drawn on <body> (a size container -- the intake form is one --
 * holds a fixed box inside itself), in a wrapper that carries the cell's own
 * tour hook (`data-tour="filter-specialty"`), so the tour's picker selector
 * (`[data-tour=filter-specialty] [role=dialog]`) finds the sheet as it found
 * the pop-over, while the cell, earlier in the document, stays the target.
 *
 * Motion (the "phone sheet" moment): the wash fades in over
 * --ds-motion-base and the sheet rises from below over --ds-motion-mid,
 * transform and opacity only; under reduced motion it is simply there.
 * Escape, the wash and Close shut it; focus goes into the sheet (not into
 * its search box, so a phone's keyboard does not cover the list) and back
 * to the cell's button when it shuts.
 */

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

interface Props {
  /** The field's name: the sheet's heading and its dialog name ("Specialty"). */
  label: string
  onClose: () => void
  /** Where focus goes back to when the sheet shuts (the cell's button). */
  returnFocus: RefObject<HTMLElement | null>
  /** The cell's tour hook, repeated on the sheet's wrapper (see above). */
  tour?: string
  /** Size to the content (a short picker: the Patient's age) instead of
   *  the list sheet's fixed height, which keeps still while typing narrows
   *  the list. */
  fit?: boolean
  children: ReactNode
}

export default function PickerSheet({ label, onClose, returnFocus, tour, fit = false, children }: Props) {
  const headId = useId()
  const sheetRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const sheet = sheetRef.current
    sheet?.focus({ preventScroll: true })
    const back = returnFocus.current
    return () => {
      const active = document.activeElement
      if (!active || active === document.body || (sheet && sheet.contains(active))) back?.focus({ preventScroll: true })
    }
  }, [returnFocus])

  /* Escape shuts the sheet and goes no further (a record drawer behind it
     would otherwise peel too); Tab keeps to the sheet while it is open. */
  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !e.isDefaultPrevented()) {
      e.preventDefault()
      e.stopPropagation()
      onCloseRef.current()
      return
    }
    if (e.key !== 'Tab') return
    const sheet = sheetRef.current
    if (!sheet) return
    const all = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement)
    if (all.length === 0) return
    const first = all[0]
    const last = all[all.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === sheet)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div className="psheet-root" data-tour={tour} data-picker-sheet="">
      <div className="psheet-wash" aria-hidden="true" onClick={() => onCloseRef.current()} />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headId}
        tabIndex={-1}
        className="psheet"
        data-fit={fit || undefined}
        onKeyDown={onKeyDown}
      >
        <span className="psheet-grab" aria-hidden="true" />
        <div className="psheet-h">
          <h2 id={headId}>{label}</h2>
          <button type="button" className="iconbtn psheet-x" aria-label="Close" onClick={() => onCloseRef.current()}>
            <Icon name="x" size="md" />
          </button>
        </div>
        <div className="psheet-body">
          <SheetContext.Provider value>{children}</SheetContext.Provider>
        </div>
      </section>
    </div>,
    document.body,
  )
}
