import { dayMonthYear, verifierPhrase } from '../lib/history'
import { isSystemName, shownName } from '../lib/systemActor'
import { formatDay } from '../lib/dates'

type Variant = 'long' | 'short'

/**
 * The two verification marks, never the same shape:
 *
 * - `team`, the team tick: a person on the clinic's team pressed Mark
 *   verified. An ink circle and tick, never green, always beside the
 *   person's name and the date.
 * - `off`, the empty outline: not yet verified. A twelve-point outline in
 *   gray, never a warning color.
 */
export type SealKind = 'team' | 'off'

/**
 * Which seal a verification earns. The tick stands for a person, so a date
 * with no person behind it (no verifier named, or an older record the app
 * itself stamped) earns none, and the words stand alone (`null`).
 */
function sealKindOf(verifiedAt: string | null | undefined, verifiedBy: string | null | undefined): SealKind | null {
  if (!verifiedAt) return 'off'
  return !verifiedBy || isSystemName(verifiedBy) ? null : 'team'
}

/** The outline's twelve points, in the 16-unit row drawing. */
const OUTLINE_16 = 'M8 .6 9.68 1.72 11.7 1.59 12.6 3.4 14.41 4.3 14.28 6.32 15.4 8 14.28 9.68 14.41 11.7 12.6 12.6 11.7 14.41 9.68 14.28 8 15.4 6.32 14.28 4.3 14.41 3.4 12.6 1.59 11.7 1.72 9.68.6 8 1.72 6.32 1.59 4.3 3.4 3.4 4.3 1.59 6.32 1.72Z'

interface SealProps {
  kind: SealKind
  /** `s` 16 px (a row, a line), `l` 24 px. The stamp size is `SealStamp`. */
  size?: 's' | 'l'
  /**
   * The seal's own words, for a seal that stands alone (a row's seal column):
   * read out, and shown on hover. Leave it out where a sentence beside the
   * seal already says it -- the seal is then decorative.
   */
  label?: string
  /** Plays the stamp moment once, as the seal arrives (Mark verified). */
  pressed?: boolean
  className?: string
}

/** One verification seal at row or large size. Colours come from seals.css. */
export function Seal({ kind, size = 's', label, pressed = false, className = '' }: SealProps) {
  const cls = [
    'vseal',
    kind === 'team' ? 'vseal--team' : 'vseal--off',
    size === 'l' ? 'vseal--l' : '',
    pressed ? 'vseal--press' : '',
    className,
  ].filter(Boolean).join(' ')
  const a11y = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const }
  return (
    <svg {...a11y} className={cls} viewBox="0 0 16 16" focusable="false" data-seal={kind}>
      {label && <title>{label}</title>}
      {kind === 'team' && (
        <>
          <circle cx={8} cy={8} r={6.6} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <path d="m5 8.3 2 2 4-4.3" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'off' && <path d={OUTLINE_16} fill="none" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />}
    </svg>
  )
}

/**
 * The stamp size: the team tick drawn large, at 72 px. For a moment that
 * shows the seal itself, never as a row's mark.
 */
export function SealStamp({ pressed = false, className = '' }: { pressed?: boolean; className?: string }) {
  const cls = ['vseal-stamp', pressed ? 'vseal--press' : '', className].filter(Boolean).join(' ')
  return (
    <svg role="img" aria-label="Checked by your team" className={cls} viewBox="0 0 120 120" focusable="false" data-seal="team">
      <circle cx={60} cy={60} r={50} fill="none" stroke="currentColor" strokeWidth={7} />
      <path d="m38 62 15 15 30-33" fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface Props {
  verifiedAt: string | null | undefined
  verifiedBy: string | null | undefined
  /**
   * `long` is a sentence for a record's foot: "Checked 16 Sep 2026 by your
   * team: Dana Whitmore", or "Verified 16 Sep 2026" when no person made the
   * check. `short` is an instrument reading for a card's foot:
   * `16 Sep 2026, 13:07 · Dana Whitmore`, in tabular figures. Both lead with
   * the seal the verification earned, if any.
   */
  variant?: Variant
  /** The stamp moment, once: pass it on the render right after Mark
   *  verified succeeds (remount with a new `key` to press again). */
  pressed?: boolean
  className?: string
}

/**
 * `16 Sep 2026, 13:07`, local time, day first as every date in the app reads,
 * with the 24-hour clock this short stamp always used. A value that carries
 * no clock prints the day alone rather than a midnight nobody recorded.
 */
function isoMinute(value: string): string {
  return formatDay(value, { clock: /\d:\d\d/.test(value) ? '24h' : false })
}

/**
 * Verification as a component: when a record was last confirmed
 * against the office, and by whom, led by the team tick when a person did it.
 * A record that has never been verified says so, in the muted ink, beside the
 * gray empty outline, because a plausible record that nobody has checked is
 * the directory's failure mode and must not borrow the look of one that has.
 * The seal is decorative here: the sentence carries the fact.
 */
export default function VerificationStamp({ verifiedAt, verifiedBy, variant = 'long', pressed = false, className = '' }: Props) {
  const kind = sealKindOf(verifiedAt, verifiedBy)
  const seal = kind && <Seal kind={kind} pressed={pressed && kind !== 'off'} />

  // The seal and the words are the two parts of one line
  // (`.seal-line`): seals.css sets them side by side with the 8 px gap, the
  // words in one span so they wrap together and keep their own spaces.
  if (!verifiedAt) {
    return (
      <span className={`vstamp ${variant === 'short' ? 'meta' : 'vstamp--line'} ${className}`}>
        {seal}
        <span className="vstamp__words">{variant === 'short' ? 'Not yet verified' : <b>Not yet verified</b>}</span>
      </span>
    )
  }

  if (variant === 'short') {
    const by = verifiedBy ? shownName(verifiedBy) : ''
    return (
      <span className={`vstamp meta ${className}`}>
        {seal}
        <span className="vstamp__words">
          {isoMinute(verifiedAt)}
          {by ? ` · ${by}` : ''}
        </span>
      </span>
    )
  }

  return (
    <span className={`vstamp vstamp--line ${className}`}>
      {seal}
      <span className="vstamp__words">
        {/* Day first, "16 Sep 2026", as the insurance line above prints it;
            the date in bold ink, the rest muted (the seal line). */}
        {kind === 'team' ? (
          /* A person's check reads "Checked 14 Oct 2026 by your team: Lena
             Hartlowe". */
          <>
            <b>Checked {dayMonthYear(verifiedAt)}</b>
            {' by your team: '}
            {verifiedBy}
          </>
        ) : (
          <>
            <b>Verified {dayMonthYear(verifiedAt)}</b>
            {verifiedBy ? ` ${verifierPhrase(verifiedBy)}` : ''}
          </>
        )}
      </span>
    </span>
  )
}
