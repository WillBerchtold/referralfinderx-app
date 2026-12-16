import { useId, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Icon, { type IconName } from '../../../ui/Icon'
import Skeleton from '../../../ui/Skeleton'
import { CARD, CARD_H, CARD_H3, K_ICO, MORE, NOTE, PAIR, PAIR_B, PAIR_NOTE, PAIR_SPAN, SPAN } from './styles'

/**
 * The two card glyphs the mock-up draws (mockups/src/icons.svg `i-alert`,
 * `i-lock`) that the app's sprite has no symbol for: a circle with an
 * exclamation mark (Needs you today) and a padlock (Account safety). Drawn
 * with the sprite's own `.icon` rules, so they match every other glyph.
 */
const CARD_GLYPHS = {
  'alert-circle': <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5.5M12 16.3h.01" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></>,
} as const

export type CardIcon = IconName | keyof typeof CARD_GLYPHS

function CardGlyph({ name }: { name: CardIcon }) {
  if (name in CARD_GLYPHS) {
    return (
      <svg className="icon icon--md" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-glyph={name}>
        {CARD_GLYPHS[name as keyof typeof CARD_GLYPHS]}
      </svg>
    )
  }
  return <Icon name={name as IconName} size="md" />
}

/**
 * One dashboard card (`.panel.card` with its `.card-h`): the icon
 * tile and the 17 title on the left, a count or a "more" link on the right.
 * `delay` staggers the card's rise (the mock-up's 40 ms steps).
 */
export function Card({
  title, icon, span, delay, aside, children, busy, fill = false,
}: {
  title: string
  icon: CardIcon
  span: keyof typeof SPAN
  delay: number
  aside?: ReactNode
  children: ReactNode
  /** A new period is loading over the last one's figures. */
  busy?: boolean
  /** The body takes the card's spare height (a row whose neighbour is
   *  taller), for content that spreads down it rather than leaving a blank
   *  band at the foot. */
  fill?: boolean
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      aria-busy={busy || undefined}
      className={`${CARD} ${SPAN[span]}${fill ? ' flex flex-col' : ''}`}
      style={{ '--d': `${delay}ms` } as CSSProperties}
    >
      <div className={CARD_H}>
        <h3 id={id} className={CARD_H3}>
          <span className={K_ICO}><CardGlyph name={icon} /></span>
          {title}
        </h3>
        {aside}
      </div>
      <div
        className={
          (busy ? 'opacity-60 transition-opacity duration-[var(--t-mid)]' : 'transition-opacity duration-[var(--t-mid)]') +
          (fill ? ' flex flex-1 flex-col' : '')
        }
      >
        {children}
      </div>
    </section>
  )
}

/** The card's "more" link: bold 13 accent words and a small arrow. */
export function More({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={MORE}>
      {children}
      <Icon name="chevron-right" size="sm" />
    </Link>
  )
}

/** A stat pair: the 22 figure over its 12 muted words.
 *  `note` is a short plain line under them for a figure that has no reading
 *  yet, so a lone dash never stands without a word. */
export function Pair({ value, note, children }: { value: ReactNode; note?: string; children: ReactNode }) {
  return (
    <div className={PAIR}>
      <b className={PAIR_B}>{value}</b>
      <span className={PAIR_SPAN}>{children}</span>
      {note && <span className={PAIR_NOTE} data-pair-note="">{note}</span>}
    </div>
  )
}

/** Shimmer bars on the grid the content will use. */
export function Shimmer({ rows = 3, height = 1 }: { rows?: number; height?: number }) {
  return <Skeleton rows={rows} rowHeight={`${height}rem`} />
}

/** A card whose own read failed says so in one quiet line; the rest of the page stands. */
export function PartError() {
  return <p className={NOTE}>Couldn&rsquo;t load this part. Try again in a moment.</p>
}
