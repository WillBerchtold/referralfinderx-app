import type { ReactNode } from 'react'
import Button from './Button'
import Icon, { type IconName } from './Icon'

/** A filter the person can take off, and how many offices that brings back. */
export interface DropFilter {
  key: string
  /** What the filter says, in the person's words ("Spanish spoken", "Twin Lakes"). */
  label: string
  /** How many offices the search would show with this one filter off. */
  count: number
  onDrop: () => void
}

interface Props {
  /** A quiet mark before the title. Optional: the title says it in words. */
  icon?: IconName
  title: ReactNode
  children?: ReactNode
  /** Buttons that answer the state ("Try again", "Save this search"). */
  action?: ReactNode
  /**
   * Filters to take off, each as a button that says how many offices it brings
   * back ("Spanish spoken - 1 office"). The empty-directory read; the page
   * works the counts out.
   */
  filters?: readonly DropFilter[]
  /** What the count counts, singular. Plural is this plus "s". */
  noun?: string
  /** A last line under a rule: "Can't find the office you need? Add an office". */
  note?: ReactNode
  /** Smaller: inside a drawer, a card or a popover, where a 22 title is too big. */
  compact?: boolean
  className?: string
}

/**
 * The standard's empty state (`.stbox` and `.em-body`): said in words, on the
 * page's own ground, in a solid hairline box -- the title at 22 in full ink,
 * a muted line under it, then the buttons that answer it. "No results" and a
 * bare spinner are the two things this is not. Every filter button says how
 * many offices dropping it would bring back, so a person widens the search
 * knowing what they will get.
 */
export default function EmptyState({
  icon,
  title,
  children,
  action,
  filters,
  noun = 'office',
  note,
  compact = false,
  className = '',
}: Props) {
  const hasFilters = filters !== undefined && filters.length > 0
  return (
    <div className={`es ${compact ? 'compact' : ''} ${className}`}>
      <p className="es-title">
        {icon && <Icon name={icon} size="md" />}
        <span className="min-w-0">{title}</span>
      </p>
      {children && <div className="es-body">{children}</div>}
      {(hasFilters || action) && (
        <div className="es-acts">
          {filters?.map((f) => (
            <Button key={f.key} variant="secondary" icon="x" onClick={f.onDrop} aria-label={`Remove ${f.label}: ${f.count.toLocaleString()} ${f.count === 1 ? noun : `${noun}s`}`}>
              {f.label}
              <span className="n" aria-hidden="true">
                &middot; <b>{f.count.toLocaleString()}</b> {f.count === 1 ? noun : `${noun}s`}
              </span>
            </Button>
          ))}
          {action}
        </div>
      )}
      {note && <p className="es-note">{note}</p>}
    </div>
  )
}
