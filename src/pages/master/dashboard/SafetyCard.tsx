import type { CurrentUser, LogsPage } from '../../../lib/types'
import { Card, More, Pair } from './Card'
import { fmtInt, plural } from './compute'
import type { Read } from './useRead'
import { PAIRS } from './styles'

const pending = '…'

/**
 * Account safety: accounts switched off (`/users`), and what the patient info
 * check removed over the period (`/logs?event_type=phi.swept`). Never
 * `/phi-review`: reading it writes an audit event.
 */
export default function SafetyCard({
  users, swept,
}: {
  users: Read<CurrentUser[]>
  swept: Read<LogsPage>
}) {
  const off = users.data?.filter((u) => u.disabled_at).length ?? null
  const removed = swept.data?.total ?? null
  const notesOnly = swept.data ? swept.data.rows.every((r) => String((r.details as { source?: unknown } | null)?.source ?? '').includes('note')) : true

  return (
    <Card title="Account safety" icon="lock" span={12} delay={200} aside={<More to="/master">Master settings</More>}>
      <div className={PAIRS}>
        <Pair value={off === null ? (users.status === 'error' ? '—' : pending) : fmtInt(off)}>
          {off === 1 ? 'Account switched off' : 'Accounts switched off'}
        </Pair>
        <Pair value={removed === null ? (swept.status === 'error' ? '—' : pending) : fmtInt(removed)}>
          {`${notesOnly ? plural(removed ?? 0, 'Note') : plural(removed ?? 0, 'Entry', 'Entries')} removed by the patient info check`}
        </Pair>
      </div>
    </Card>
  )
}
