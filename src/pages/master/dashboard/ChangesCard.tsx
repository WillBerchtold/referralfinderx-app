import { useMemo } from 'react'
import type { ChangeRequest } from '../../../lib/types'
import { Card, More, PartError, Shimmer } from './Card'
import { BacklogChart } from './charts'
import { backlog } from './compute'
import type { Read } from './useRead'

/**
 * Suggested changes: the review backlog over the period -- waiting and
 * reviewed per day, computed here from every request's `created_at` and
 * `processed_at` (`/change-requests?status=all`).
 */
export default function ChangesCard({
  all, days, now,
}: { all: Read<ChangeRequest[]>; days: number; now: number }) {
  const rows = all.data
  // Recomputed only when the rows or the period change, never per render.
  const chart = useMemo(() => (rows ? backlog(rows, days, new Date(now)) : null), [rows, days, now])

  return (
    <Card title="Suggested changes" icon="updates" span={7} delay={80} aside={<More to="/requests">Updates and data</More>}>
      {chart ? (
        <BacklogChart data={chart} />
      ) : all.status === 'error' ? (
        <PartError />
      ) : (
        <div className="mt-3.5 aspect-[640/220] w-full" aria-hidden="true"><Shimmer rows={5} height={1.25} /></div>
      )}
    </Card>
  )
}
