import type { HTMLAttributes, ReactNode } from 'react'
import ActionRow from './ActionRow'
import Icon, { type IconName } from './Icon'

type Tone = 'default' | 'inset'

/**
 * The panel (overlays.css `.panel`): opaque, a hairline edge, the 6
 * corner, flat -- no glass, no wash across the top, no shadow. 20 by 22 in (16
 * under 600 wide). The head is the card's: the 17 title (the group role)
 * beside a 30 accent icon tile, meta and actions to the right, and it ends in
 * the 2 px green rule (`.panel-head`) with 16 between the rule and the body.
 *
 * `inset` sets the body in a well: a wash of the second surface behind a
 * hairline, 4 corners.
 */
const FRAME = 'panel px-5.5 py-5 max-[37.5rem]:p-4'

const BODY_TONE: Record<Tone, string> = {
  default: '',
  inset:
    'rounded-[var(--ds-radius-s)] border border-[var(--ds-color-line-2)] ' +
    'bg-[var(--ds-color-surface-2)] p-4',
}

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: ReactNode
  /** Secondary right-aligned text: counts, timestamps, "12 of 340". */
  meta?: ReactNode
  /**
   * Controls that belong to this panel. Anything owning a header row has to
   * own the affordances that sit in it, rather than pages lifting their own
   * buttons into it with negative margins.
   */
  actions?: ReactNode
  footer?: ReactNode
  icon?: IconName
  tone?: Tone
  /**
   * Drops the card chrome -- surface, edge and corners -- for a panel
   * hosted inside something that is already a card (the help pop-out). A card
   * never sits in a card; the header row stays.
   */
  frameless?: boolean
  className?: string
  bodyClassName?: string
  children: ReactNode
}

export default function Panel({
  title,
  meta,
  actions,
  footer,
  icon,
  tone = 'default',
  frameless = false,
  className = '',
  bodyClassName = '',
  children,
  ...props
}: Props) {
  const hasHeader = Boolean(title || meta || actions || icon)

  /* A panel whose name the page header already carries drops its own title;
     the meta then takes the title's place instead of staying pinned beside
     the actions, which would leave the left half of the row empty. */
  const metaNode = meta && (
    <span className="num shrink-0 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{meta}</span>
  )

  return (
    <div
      className={`flex flex-col text-[var(--ds-color-ink)] ${frameless ? '' : FRAME} ${className}`}
      {...props}
    >
      {hasHeader && (
        /* An ActionRow: the title shrinks and wraps; the meta
           and the actions sit at the right while there is room and drop
           under it, still at the right, when there is not -- as every row of
           text and buttons does. The title asks only for its own width
           (`auto`), so a short one keeps its actions beside it whenever both
           fit ("Devices" and Add a device on a 360 phone); the head keeps its
           14 across and 6 between lines. */
        <ActionRow
          className="panel-head mb-4"
          textBasis="auto"
          gap="panel"
          /* Nothing on the left (a panel with only actions): no empty text
             side to wrap the actions under. */
          textClassName={`flex flex-wrap items-center gap-x-3.5 gap-y-1.5 ${title || icon || meta ? '' : 'hidden'}`}
          actions={
            (title && metaNode) || actions ? (
              <div className="flex max-w-full min-w-0 flex-wrap items-center justify-end gap-x-3.5 gap-y-1.5">
                {title && metaNode}
                {actions && <div className="flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
              </div>
            ) : undefined
          }
        >
          {(title || icon) && (
            <h2 className="flex min-w-0 items-center gap-2.5 text-[length:var(--fs-17)] leading-snug">
              {icon && (
                /* The icon tile (overlays.css `.panel-tile`): accent on the accent
                   wash, 30 square. Colour on the tile, not the svg -- `.icon`
                   inherits. */
                <span aria-hidden="true" className="panel-tile grid-cols-[minmax(0,1fr)]">
                  <Icon name={icon} size="md" />
                </span>
              )}
              {title && <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>}
            </h2>
          )}
          {!title && metaNode}
        </ActionRow>
      )}

      <div className={`${BODY_TONE[tone]} ${bodyClassName}`}>{children}</div>

      {footer && (
        <div className="mt-4 border-t border-[var(--ds-color-line)] pt-3.5">
          {footer}
        </div>
      )}
    </div>
  )
}
