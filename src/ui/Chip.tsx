import type { ReactNode } from 'react'
import Icon from './Icon'

type Size = 'sm' | 'md'

/* The standard's chip (`.chip` in src/styles/lists.css): 28 tall, 11 in, a
   corner of 6 (the pill is only for tags and count badges), the 13 size in
   the muted ink, on the second surface inside the strong line. Selected is
   `.chip.accent`: the accent word on the accent wash. sm is the small size
   (24 tall, the 12 size). `max-w-full` and a truncating label let a long
   value end in an ellipsis rather than push its row sideways. */
const BASE = 'chip max-w-full align-middle'

const SIZES: Record<Size, string> = {
  sm: 'min-h-6 px-2 text-[length:var(--fs-12)]',
  md: '',
}

/** Trailing inset shrinks when the remove button supplies its own. */
const PAD_END: Record<Size, string> = {
  sm: 'pr-1',
  md: 'pr-1.5',
}

interface Props {
  children: ReactNode
  /** Names the chip in "Remove {label}". Falls back to string children. */
  label?: string
  onRemove?: () => void
  /** Turns the label into a button -- the sentence builder's edit-in-place path (step 8). */
  onClick?: () => void
  selected?: boolean
  size?: Size
  className?: string
}

export default function Chip({
  children,
  label,
  onRemove,
  onClick,
  selected = false,
  size = 'md',
  className = '',
}: Props) {
  const name = label ?? (typeof children === 'string' ? children : '')

  return (
    <span
      className={`${BASE} ${selected ? 'accent' : ''} ${SIZES[size]} ${onRemove ? PAD_END[size] : ''} ${className}`}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="focus-inset min-w-0 truncate rounded-[var(--ds-radius-s)] text-left hover:text-[var(--ds-color-ink)]"
        >
          {children}
        </button>
      ) : (
        <span className="min-w-0 truncate">{children}</span>
      )}
      {onRemove && (
        /* hit-24 grows the target to 24 by 24 with a pseudo-element (SC 2.5.8);
           sizing the button itself would make the chip taller than its text. */
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          className="hit-24 inline-flex shrink-0 items-center justify-center rounded-[var(--ds-radius-s)] p-0.5 hover:bg-[var(--ds-color-line)] hover:text-[var(--ds-color-ink)]"
        >
          <Icon name="x" size="sm" />
        </button>
      )}
    </span>
  )
}
