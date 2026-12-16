import type { ReactNode } from 'react'
import StatusPill from '../ui/StatusPill'
import { statusIntentFor } from '../ui/statusIntent'
import type { GroupStatus, InsuranceStatus } from './types'
import { NOT_YET_CHECKED, useFromListPlans } from './fromListPlans'

/** Rendered where a group's sites hold more than one value. Roman, in the
 *  muted ink, like every other face word (no italics).
 *
 *  Deliberately not a StatusPill: a pill borrows the accepted/declined
 *  vocabulary, and a phone number is not in it. */
export function Varies() {
  return (
    <span
      className="text-[var(--muted)]"
      title="Sites disagree -- open the row to see each"
    >
      Varies
    </span>
  )
}

/** Regions named in full before the cell gives up and counts.
 *
 *  Three covers all but ten practices in the directory, so the overflow is the
 *  exception rather than the rule. Towns were the obvious thing to show and do
 *  not fit: one chain's nineteen run to 246 characters. Regions are seven
 *  values total, and a coordinator placing a referral is asking which part of
 *  the state, not which street. The towns are one click away. */
const REGIONS_SHOWN = 3

/** Middle dot, not a comma: "Madras, OR" contains one, so a comma-joined
 *  list of places is genuinely ambiguous. Already the separator this codebase
 *  uses between facts on one line. */
const REGION_SEPARATOR = ' · '

export function GroupedRegions({ regions }: { regions: string[] }) {
  if (regions.length === 0) return <>{'—'}</>
  const shown = regions.slice(0, REGIONS_SHOWN).join(REGION_SEPARATOR)
  const rest = regions.length - REGIONS_SHOWN
  const full = regions.join(REGION_SEPARATOR)
  return (
    <span className="truncate" title={full} aria-label={full}>
      {shown}{rest > 0 ? ` +${rest}` : ''}
    </span>
  )
}

/** A status cell on a grouped row.
 *
 *  `varies` reaches statusIntentFor as a value it does not know, which is why
 *  StatusPill maps it explicitly -- unknown would read as "nobody has asked",
 *  and this is the opposite: somebody has, and got different answers. */
export function GroupStatusPill({ value }: { value: GroupStatus }) {
  return (
    <StatusPill
      intent={statusIntentFor(value)}
      size="compact"
      title={value === 'varies' ? 'Sites disagree -- open the row to see each' : undefined}
    >
      {value}
    </StatusPill>
  )
}

// ─── "Not yet checked" ─────────────────────────────────────────────────

/** One office's answer for one plan: `children` (the usual answer pill),
 *  except that no answer for a plan from the standard list reads "Not yet
 *  checked". Every other missing answer keeps "Not sure". */
export function InsuranceAnswerCell({ plan, status, children }: { plan: string; status: InsuranceStatus | undefined; children: ReactNode }) {
  const fromList = useFromListPlans()
  if (status === undefined && fromList.has(plan)) {
    return <StatusPill intent="unknown" size="compact">{NOT_YET_CHECKED}</StatusPill>
  }
  return <>{children}</>
}

/** A grouped row's answer: "Not yet checked" only when no site holds an
 *  answer for a plan from the standard list (the roll-up folds a missing
 *  answer into unknown, so the sites are what tell the two apart). */
export function InsuranceGroupCell({ plan, value, anySiteAnswered }: { plan: string; value: GroupStatus; anySiteAnswered: boolean }) {
  const fromList = useFromListPlans()
  if (value === 'unknown' && !anySiteAnswered && fromList.has(plan)) {
    return <StatusPill intent="unknown" size="compact">{NOT_YET_CHECKED}</StatusPill>
  }
  return <GroupStatusPill value={value} />
}
