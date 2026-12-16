import { useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

interface Props {
  open: boolean
  /** The question, as a question: "Mark this office verified?" */
  title: string
  /** One short line of what happens next. Never a second question. */
  children?: ReactNode
  /** The answer that does it, named for its action: "Mark verified", never "OK". */
  confirmLabel: string
  /** The answer that does not, in words: "Not yet", never "Cancel". */
  cancelLabel: string
  onConfirm: () => void
  /** Escape, the wash behind and the cancel answer all land here. */
  onClose: () => void
  /** What the answer cannot undo: the rule turns the declined ink and the confirm answer is the signed one. */
  danger?: boolean
  /** The confirm answer is working: "Saving…" style words, and it cannot be pressed twice. */
  busy?: boolean
  busyLabel?: string
}

/**
 * The standard's dialog (overlays.css `.dialog`): one question, and the buttons
 * that answer it, on the float with the flat wash behind -- no blur, and never
 * "Are you sure?" with OK and Cancel. The answer that does not is the quiet
 * button (the standard's `btn-quiet`), so the one that does is the only plate.
 *
 * Modal: Tab stays inside, Escape and the wash close it, focus goes to the
 * answer that does it (to the safe answer when `danger` is set, so a stray
 * Enter cannot do the thing that cannot be undone) and comes back to where it
 * was when the dialog closes. It rises 8 and settles over --ds-motion-base
 * from @starting-style; the reduced-motion rule drops that.
 */
export default function Dialog({
  open, title, children, confirmLabel, cancelLabel, onConfirm, onClose, danger = false, busy = false, busyLabel,
}: Props) {
  const titleId = useId()
  const bodyId = useId()
  const boxRef = useRef<HTMLDivElement>(null)

  // Callers pass inline arrows; depending on onClose directly would re-run the
  // focus effect every parent render and throw focus back mid-interaction.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const restore = document.activeElement as HTMLElement | null
    const box = boxRef.current
    box?.querySelector<HTMLElement>(danger ? '[data-answer="cancel"]' : '[data-answer="confirm"]')?.focus({ preventScroll: true })
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      const active = document.activeElement
      if (!active || active === document.body || (box && box.contains(active))) restore?.focus()
    }
  }, [open, danger])

  if (!open) return null

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const nodes = boxRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
    if (!nodes || nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center p-4">
      <div className="scrim absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={children ? bodyId : undefined}
        onKeyDown={onKeyDown}
        className={`pop-surface dialog relative w-full ${danger ? 'danger' : ''}`}
      >
        <h2 id={titleId}>{title}</h2>
        {children && <p id={bodyId}>{children}</p>}
        <div className="dialog-acts">
          <Button data-answer="cancel" variant="quiet" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            data-answer="confirm"
            variant={danger ? 'danger-solid' : 'primary'}
            onClick={onConfirm}
            loading={busy}
            busyLabel={busyLabel}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
