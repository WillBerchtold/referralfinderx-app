import { useContext, useState } from 'react'
import { api } from '../../lib/api'
import { teamsApi } from '../../lib/teamsApi'
import { ticketsApi, type TicketState } from '../../lib/ticketsApi'
import { AuthContext } from '../../auth/authContext'
import HowDoI from '../../components/HowDoI'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import SegmentedControl from '../../ui/SegmentedControl'
import ChangesCard from './dashboard/ChangesCard'
import NeedsYouCard from './dashboard/NeedsYouCard'
import SafetyCard from './dashboard/SafetyCard'
import TicketsCard from './dashboard/TicketsCard'
import TrainingCard from './dashboard/TrainingCard'
import { greeting, PERIODS, periodSentence } from './dashboard/compute'
import { useRead } from './dashboard/useRead'
import { GRID, HEAD, HEAD_H2, HEAD_P } from './dashboard/styles'

/** The states an open ticket can be in; each is read once for the team split. */
const OPEN_STATES: TicketState[] = ['open', 'in_progress', 'waiting']

/** The period control as an equal-width grid. Under 30rem it is 2 by 2 across the
 *  line, so the box's inner hairlines are drawn per cell (no left edge on the first
 *  column, a top edge on the second row). */
const PERIOD_SEG =
  'inline-grid grid-cols-4 max-[30rem]:grid max-[30rem]:w-full max-[30rem]:grid-cols-2 ' +
  'max-[30rem]:[&>button:nth-child(odd)]:border-l-0 max-[30rem]:[&>button:nth-child(n+3)]:border-t ' +
  'max-[30rem]:[&>button:nth-child(n+3)]:border-solid max-[30rem]:[&>button:nth-child(n+3)]:border-t-[var(--ds-color-line-2)]'

/**
 * The Master dashboard: what needs you today (changes waiting for review, new
 * and overdue tickets, the data-quality lists, team setup), the review backlog
 * over the chosen period, the open tickets by team, where each person is in
 * the tour, and account safety (accounts switched off, and what the patient
 * info check removed over the period). Each read settles on its own, and the
 * heavy ones start after the first paint behind a shimmer. Master only, gated
 * by RequireRole in App.tsx.
 */
export default function MasterDashboard() {
  const auth = useContext(AuthContext)
  const profile = auth?.profile ?? null
  const [period, setPeriod] = useState('30')
  const [attempt, setAttempt] = useState(0)
  // One clock per load, so every card measures "today" the same way.
  const [now, setNow] = useState(() => Date.now())
  const days = Number(period)
  const retry = () => { setNow(Date.now()); setAttempt((a) => a + 1) }

  const k = (name: string, withPeriod = false) => `${name}:${withPeriod ? days : ''}:${attempt}`

  // First paint: what Needs you today draws from.
  const pending = useRead(k('pending'), () => api.listChangeRequests('Pending'))
  const summary = useRead(k('summary'), () => teamsApi.ticketSummary())
  const worklists = useRead(k('worklists'), () => api.qualityWorklists(undefined, 1))
  const users = useRead(k('users'), () => api.listUsers())
  const teams = useRead(k('teams'), () => teamsApi.listTeams())

  // After the first paint: the heavy reads.
  const all = useRead(k('all'), () => api.listChangeRequests('all'), { defer: true })
  const openTickets = useRead(
    k('open'),
    () => Promise.all(OPEN_STATES.map((status) => ticketsApi.list({ view: 'all', status, limit: 100 }))),
    { defer: true },
  )
  const swept = useRead(k('swept', true), () => api.listLogs({ event_type: 'phi.swept', days, limit: 200 }), { defer: true })
  const tours = useRead(k('tours'), () => api.trainingTours(), { defer: true })

  // The reads Needs you today cannot do without: if one fails, the page says so.
  const core = [pending, worklists, users]
  const failed = core.some((r) => r.status === 'error')
  const loading = [...core, swept].some((r) => r.status === 'loading')
  const openRows = openTickets.data ? openTickets.data.flatMap((p) => p.rows) : null

  return (
    <div className="page w-[min(77.5rem,100%)]">
      <span className="sr-only" role="status" aria-live="polite">
        {loading ? 'Loading dashboard.' : failed ? '' : `Dashboard updated for the ${periodSentence(days)}.`}
      </span>

      <div className={`${HEAD} rise`}>
        <div>
          <h2 className={HEAD_H2}>{greeting(new Date(now), profile?.display_name || profile?.username)}</h2>
          <p className={HEAD_P}>Your clinic&rsquo;s directory and team, {periodSentence(days)}.</p>
          {/* The one "How do I…?" on this screen. On the
              dashboard, Master settings and Analytics alike it sits on its own
              line under the intro, 44 tall on a phone. */}
          <div className="mt-1.5"><HowDoI ids={['master-dashboard']} className="max-[30rem]:min-h-11" /></div>
        </div>
        {/* Equal-width segments: 4 across, or 2 by 2 under 30rem, where "12 months"
            would otherwise wrap alone onto a second row of the box and leave
            an empty strip. */}
        <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} ariaLabel="Period" className={PERIOD_SEG} />
      </div>

      {failed && (
        <Alert
          intent="negative"
          actions={<Button size="sm" icon="refresh" onClick={retry}>Try again</Button>}
        >
          Couldn&rsquo;t load the dashboard. Try again.
        </Alert>
      )}

      <div className={GRID}>
        <NeedsYouCard
          pending={pending} summary={summary} worklists={worklists} users={users}
          teams={teams} openTickets={openRows} now={now}
        />
        <ChangesCard all={all} days={days} now={now} />
        <TicketsCard open={openTickets} summary={summary} />
        <TrainingCard tours={tours} users={users} />
        <SafetyCard users={users} swept={swept} />
      </div>
    </div>
  )
}
