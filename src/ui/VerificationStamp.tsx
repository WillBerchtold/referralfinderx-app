import { useId } from 'react'
import { dayMonthYear, verifierPhrase } from '../lib/history'
import { isSystemName } from '../lib/systemActor'
import { formatDay } from '../lib/dates'
import { APP_NAME } from '../lib/appName'

type Variant = 'long' | 'short'

/**
 * The three verification marks, never the same shape for two of them:
 *
 * - `engine`, the rosette: verified by the ReferralFinderX data hygiene
 *   engine. A filled green twelve-point seal with a tick. Only the engine
 *   earns it.
 * - `team`, the team tick: a person on the clinic's team pressed Mark
 *   verified. An ink circle and tick, never green, always beside the
 *   person's name and the date.
 * - `off`, the empty outline: not yet verified. The rosette's outline in
 *   gray, never a warning color.
 */
export type SealKind = 'engine' | 'team' | 'off'

/**
 * Which seal a verification earns. `isSystemName` tells the engine (under
 * either of its names) from a person, so Mark verified -- which records the
 * person who pressed it -- always presses the team tick, never the rosette.
 * A date with no verifier named earns neither seal: the rosette would claim
 * the engine and the tick needs a name, so the words stand alone (`null`).
 */
function sealKindOf(verifiedAt: string | null | undefined, verifiedBy: string | null | undefined): SealKind | null {
  if (!verifiedAt) return 'off'
  if (!verifiedBy) return null
  return isSystemName(verifiedBy) ? 'engine' : 'team'
}

/** The rosette's twelve points, in the 16-unit row drawing. */
const ROSETTE_16 = 'M8 .6 9.68 1.72 11.7 1.59 12.6 3.4 14.41 4.3 14.28 6.32 15.4 8 14.28 9.68 14.41 11.7 12.6 12.6 11.7 14.41 9.68 14.28 8 15.4 6.32 14.28 4.3 14.41 3.4 12.6 1.59 11.7 1.72 9.68.6 8 1.72 6.32 1.59 4.3 3.4 3.4 4.3 1.59 6.32 1.72Z'

/** The stamp-size rosette's serrated edge, in the 120-unit drawing,
 *  outlined around the filled center. */
const ROSETTE_120 = 'M60 1.5 64.38 4.37 69.15 2.22 73.03 5.74 78.08 4.36 81.35 8.45 86.56 7.88 89.16 12.42 94.39 12.67 96.24 17.57 101.37 18.63 102.43 23.76 107.33 25.61 107.58 30.84 112.12 33.44 111.55 38.65 115.64 41.92 114.26 46.97 117.78 50.85 115.63 55.62 118.5 60 115.63 64.38 117.78 69.15 114.26 73.03 115.64 78.08 111.55 81.35 112.12 86.56 107.58 89.16 107.33 94.39 102.43 96.24 101.37 101.37 96.24 102.43 94.39 107.33 89.16 107.58 86.56 112.12 81.35 111.55 78.08 115.64 73.03 114.26 69.15 117.78 64.38 115.63 60 118.5 55.62 115.63 50.85 117.78 46.97 114.26 41.92 115.64 38.65 111.55 33.44 112.12 30.84 107.58 25.61 107.33 23.76 102.43 18.63 101.37 17.57 96.24 12.67 94.39 12.42 89.16 7.88 86.56 8.45 81.35 4.36 78.08 5.74 73.03 2.22 69.15 4.37 64.38 1.5 60 4.37 55.62 2.22 50.85 5.74 46.97 4.36 41.92 8.45 38.65 7.88 33.44 12.42 30.84 12.67 25.61 17.57 23.76 18.63 18.63 23.76 17.57 25.61 12.67 30.84 12.42 33.44 7.88 38.65 8.45 41.92 4.36 46.97 5.74 50.85 2.22 55.62 4.37Z'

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
    kind === 'team' ? 'vseal--team' : kind === 'off' ? 'vseal--off' : 'vseal--engine',
    size === 'l' ? 'vseal--l' : '',
    pressed ? 'vseal--press' : '',
    className,
  ].filter(Boolean).join(' ')
  const a11y = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const }
  return (
    <svg {...a11y} className={cls} viewBox="0 0 16 16" focusable="false" data-seal={kind}>
      {label && <title>{label}</title>}
      {kind === 'engine' && (
        <>
          <path d={ROSETTE_16} fill="currentColor" />
          <path className="vseal__tick" d="m5.1 8.2 1.9 1.9 3.9-4.1" fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'team' && (
        <>
          <circle cx={8} cy={8} r={6.6} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <path d="m5 8.3 2 2 4-4.3" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'off' && <path d={ROSETTE_16} fill="none" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />}
    </svg>
  )
}

/**
 * The stamp size: the rosette at 112 px with its words
 * around the ring, "Verified by the data hygiene engine · ReferralFinderX",
 * or the team tick drawn large at 72 px (smaller than the
 * rosette: a person's check, never the engine's seal). For a moment that
 * shows the seal itself (a card landing, a tour step), never as a row's mark.
 */
export function SealStamp({ kind, pressed = false, className = '' }: { kind: 'engine' | 'team'; pressed?: boolean; className?: string }) {
  const ring = `vseal-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const cls = ['vseal-stamp', kind === 'team' ? 'vseal-stamp--team' : '', pressed ? 'vseal--press' : '', className].filter(Boolean).join(' ')
  if (kind === 'team') {
    return (
      <svg role="img" aria-label="Checked by your team" className={cls} viewBox="0 0 120 120" focusable="false" data-seal="team">
        <circle cx={60} cy={60} r={50} fill="none" stroke="currentColor" strokeWidth={7} />
        <path d="m38 62 15 15 30-33" fill="none" stroke="currentColor" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg role="img" aria-label={`Verified by the ${APP_NAME} data hygiene engine`} className={cls} viewBox="0 0 120 120" focusable="false" data-seal="engine">
      <defs><path id={ring} d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0" /></defs>
      <path d={ROSETTE_120} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      <circle cx={60} cy={60} r={52} fill="none" stroke="currentColor" strokeWidth={1} />
      <circle cx={60} cy={60} r={34} fill="currentColor" />
      <text className="vseal-stamp__ring" aria-hidden="true">
        <textPath href={`#${ring}`} textLength={270} lengthAdjust="spacing">Verified by the data hygiene engine · {APP_NAME} ·</textPath>
      </text>
      <path className="vseal__tick" d="m47 61 9 9 18-20" fill="none" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface Props {
  verifiedAt: string | null | undefined
  verifiedBy: string | null | undefined
  /**
   * `long` is a sentence for a record's foot: "Verified 16 Sep 2026 by the
   * ReferralFinderX data hygiene engine", or for a person on the team
   * "Checked 16 Sep 2026 by your team: Dana Whitmore" ("Verified" is the
   * engine's word alone). `short` is an instrument reading
   * for a card's foot: `16 Sep 2026, 13:07 · data hygiene engine`, in tabular
   * figures. Both lead with the seal the verification earned.
   */
  variant?: Variant
  /** The stamp moment, once: pass it on the render right after Mark
   *  verified succeeds (remount with a new `key` to press again). */
  pressed?: boolean
  className?: string
}

/** The engine signs its short form with the fewest words that still name it
 *  (never "harvest" or "pipeline"); a person with their name. */
const shortVerifier = (name: string | null | undefined) =>
  !name ? '' : isSystemName(name) ? 'data hygiene engine' : name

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
 * against the office, and by whom, led by the seal it earned -- the rosette
 * for the engine, the team tick for a person. Nothing about it is green when
 * the record has never been verified -- it says so, in the muted ink, beside
 * the gray empty outline, because a plausible record that nobody has checked
 * is the directory's failure mode and must not borrow the look of one that
 * has. The seal is decorative here: the sentence carries the fact.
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
    const by = shortVerifier(verifiedBy)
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
          /* A person's check is "Checked", never "Verified": that word is the
             engine's alone (the seal line, "Checked 14 Oct 2026
             by your team: Lena Hartlowe"). */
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
