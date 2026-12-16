import type { ReactNode } from 'react'
import Icon from './Icon'
import { STATUS_FG, STATUS_ICONS, type MessageIntent } from './statusIntent'

/* A notice in the page (overlays.css `.notice`): the surface inside a hairline
   with a 3 px edge in the intent's colour, the 4 corner, 12 by 16 in, the 15
   size. The standard's notice is one line: the glyph in the intent's colour,
   then the title in bold and the body muted in the same run of text, then the
   button at the right (32 tall, pulled 4 into the padding so the row stays
   one line tall). It wraps rather than cuts, and the button drops under the
   words on a phone. `line` is the standard's `.notice.line`, the new-version
   notice: the page's width, the second surface for a ground, no edge at the
   sides, no corner. No forced capitals, no full-colour band, and never the
   colour alone. */
interface Props {
  intent: MessageIntent
  title?: ReactNode
  children?: ReactNode
  onDismiss?: () => void
  actions?: ReactNode
  /** The full-width line under the fax header line (new version ready). */
  line?: boolean
  className?: string
}

export default function Alert({ intent, title, children, onDismiss, actions, line = false, className = '' }: Props) {
  return (
    <div
      /* Only a failure is worth interrupting a screen reader mid-sentence;
         everything else waits its turn. */
      role={intent === 'negative' ? 'alert' : 'status'}
      data-intent={intent}
      className={`notice${line ? ' line' : ''} ${className}`}
    >
      {/* Colour on the wrapper: `.icon { color: inherit }` is unlayered. */}
      <span className={`notice-mark ${STATUS_FG[intent]}`}>
        <Icon name={STATUS_ICONS[intent]} size="md" />
      </span>

      {/* One run of text: the title bold in full ink, the body muted after it.
          Without a title the body is the sentence, in full ink. */}
      <div className="notice-text">
        {title && <b>{title}</b>}
        {title && children && ' '}
        {children && (title ? <span>{children}</span> : children)}
      </div>

      {actions && <div className="notice-acts">{actions}</div>}

      {onDismiss && (
        /* Deliberately not a ghost Button: a close mark of its own size sits
           beside a sentence, not in a 40 box. */
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className={
            `hit-24 shrink-0 rounded-[var(--ds-radius-s)] p-0.5 text-[var(--ds-color-muted)] transition-colors ` +
            `hover:text-[var(--ds-color-ink)]`
          }
        >
          <Icon name="x" size="sm" />
        </button>
      )}
    </div>
  )
}
