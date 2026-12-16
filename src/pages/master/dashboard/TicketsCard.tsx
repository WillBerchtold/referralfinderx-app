import type { TicketPageOut } from '../../../lib/ticketsApi'
import type { TicketSummary } from '../../../lib/teamsApi'
import { Card, More, Pair, PartError, Shimmer } from './Card'
import { BarRow } from './charts'
import { fmtInt, ticketsByTeam } from './compute'
import type { Read } from './useRead'
import { BARS, CARD_H, KPI_L, NOTE, PAIRS } from './styles'

/**
 * Tickets: open (every ticket not yet resolved, `/tickets?view=all`) and
 * overdue (`/tickets/summary`), then the open tickets by team.
 */
export default function TicketsCard({
  open, summary,
}: {
  open: Read<TicketPageOut[]>
  summary: Read<TicketSummary>
}) {
  const pages = open.data
  const rows = pages?.flatMap((p) => p.rows) ?? []
  const total = pages?.reduce((a, p) => a + p.total, 0) ?? null
  const partial = pages?.some((p) => p.total > p.rows.length) ?? false
  const bars = ticketsByTeam(rows)

  return (
    <Card title="Tickets" icon="ticket" span={5} delay={120} aside={<More to="/tickets?view=all">All teams</More>} fill>
      <div className={`${PAIRS} mb-3.5`}>
        <Pair value={total === null ? '…' : fmtInt(total)}>Open</Pair>
        <Pair
          value={summary.data?.overdue != null ? fmtInt(summary.data.overdue) : summary.status === 'loading' ? '…' : '—'}
          note={summary.data?.overdue == null && summary.status !== 'loading' ? 'Not counted yet' : undefined}
        >
          Overdue
        </Pair>
      </div>
      {!pages ? (
        open.status === 'error' ? <PartError /> : <Shimmer rows={3} height={0.75} />
      ) : bars.length === 0 ? (
        <p className={`${NOTE} !mt-0`}>No open tickets. Every team is clear.</p>
      ) : (
        <>
          <div className={`${CARD_H} !mb-2`}><span className={KPI_L}>Open tickets by team</span></div>
          {/* The team bars keep the normal rhythm of every bar list; the row's
              spare height (Suggested changes beside it is taller) is free space
              at the end of the card, not stretched between the rows. */}
          <div className={BARS} aria-label="Open tickets by team">
            {bars.map((b) => <BarRow key={b.key} label={b.name} share={b.share} value={fmtInt(b.count)} tone={b.tone} />)}
          </div>
          {partial && <p className={NOTE}>The split by team counts the latest 100 new, 100 in-progress and 100 waiting tickets.</p>}
        </>
      )}
    </Card>
  )
}
