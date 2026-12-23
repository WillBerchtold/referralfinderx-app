import type { ReactNode } from 'react'
import { shownName } from '../lib/systemActor'

interface Props {
  /** The person's display name, exactly as the server sends it. */
  name: string | null | undefined
  /** Shown when `name` is empty. */
  fallback?: string
  className?: string
}

/**
 * A person's name wherever a record says who did something ("Submitted by
 * ...", "Decided by ...", "Verified by ..."), so every such line renders its
 * person the same way. The app itself prints as "ReferralFinderX (automatic)";
 * anyone else exactly as sent. Only the name truncates; a box that truncates
 * has no text baseline, so it sits on the line's bottom to stay level.
 */
export default function PersonName({ name, fallback = 'someone no longer listed', className = '' }: Props) {
  return (
    <span className={`inline-block min-w-0 max-w-full truncate align-bottom ${className}`}>
      {name ? shownName(name) : fallback}
    </span>
  )
}

/**
 * A phrase built from more than one `PersonName` -- "Submitted by
 * ⟨PersonName⟩ · Decided by ⟨PersonName⟩" -- as a wrapping row of segments,
 * so a narrow screen breaks the line between segments, never inside one. Pass
 * each label-plus-name phrase as one child; a single segment wider than the
 * row still truncates only its name.
 */
export function PersonLine({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1 gap-y-0.5 ${className}`}>
      {children}
    </span>
  )
}
