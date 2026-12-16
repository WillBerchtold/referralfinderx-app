import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authAccess'
import {
  NUMBER_BOX_HINT, TICKET_NUMBER_RE, ticketsApi, type TicketRow, type TicketState, type TicketView,
} from '../../lib/ticketsApi'
import {
  STATE_WORD, TICKETS_EMPTY_TEACHES, TICKET_CATEGORIES, TICKET_CATEGORY_LABEL,
  categoryLabel, filterRowsByWords, forMeMeaning, overdueLabel, subjectText, teamLabel, ticketNumberText, ticketTime,
  ticketTimestamp, useAskOrReport, useUnreadTicketIds, type Perspective,
} from '../../lib/tickets'
import { queueLink } from '../../lib/deepLinks'
import { useNotifications } from '../../lib/useNotifications'
import { useMediaQuery } from '../../lib/useMediaQuery'
import type { TicketCategory } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Chip from '../../ui/Chip'
import Input from '../../ui/Input'
import PersonName from '../../ui/PersonName'
import Select from '../../ui/Select'
import Skeleton from '../../ui/Skeleton'
import { tabId, tabPanelId } from '../../ui/tabIds'
import { useStripWrapped } from '../../ui/tabsWrap'
import TicketDetail, { TicketStatus } from './TicketDetail'
import MetaItem from './MetaItem'
import HowDoI from '../../components/HowDoI'

/**
 * The Tickets page, on the ReferralFinderX design standard:
 * one line saying what the page holds beside Ask or report; the views as
 * folder tabs, filed forward, with their counts; the view's meaning under
 * them; the number box and the State and Kind fields; then the ticket rows
 * beside the open ticket.
 *
 * Views: For me, Raised by me, one per team you work named after it with its
 * New count, and for Masters Master triage, Overdue and All teams (the API's
 * views). The tabs wrap on every screen -- never a
 * sideways scroller, never a select.
 *
 * **Neither search box is ever written into the page address**: the page
 * puts only its view, team id,
 * state and kind there. The number box sends a search only when what is
 * typed, trimmed, is a ticket number; anything else sends nothing and says
 * "Search takes a ticket number". "Filter this page" narrows the rows
 * already loaded, in the browser, and never sends anything.
 *
 * A ticket opens beside the list on a wide screen and on its own below 1024
 * (`/tickets/:id`). The dot on a card is a bell notice about that ticket
 * still showing (`useUnreadTicketIds`), joined from the notifications the app
 * already polls -- nothing is read per row.
 */

const PAGE = 50
/** The number box waits for a pause in typing, so "#4" then "#42" sends one. */
const NUMBER_DEBOUNCE_MS = 250

const VIEWS: readonly TicketView[] = ['for_me', 'raised', 'team', 'triage', 'overdue', 'all']
/** The view the page opens on, left out of the address. */
const DEFAULT_VIEW: TicketView = 'for_me'

const STATES: readonly TicketState[] = ['open', 'in_progress', 'waiting', 'resolved']

type CountTone = 'hot' | 'warn'
interface ViewTab {
  key: string
  label: string
  view: TicketView
  teamId?: string
  /** The count pill after the name (`.tab .n`): "3", or "2 new". */
  count?: { text: string; tone: CountTone }
}

/* ---- the view tabs (the shared folder tabs: lists.css `.tabs`, `.tab`) --- */

/* The shared Tabs' markup and rules, value for value (ui/Tabs.tsx): the chosen
   tab is the page's own ground with a green cap, joined to the green rule
   under the row, and the row wraps. Drawn here because this row alone carries
   a count badge in each tab. The badge is a count badge (the pill's one other
   use): the accent plate for what is new, the caution plate for what is
   overdue, in the accent ink either way (the near-black the old spec used is
   under 4.5:1 on the light theme's caution). The words "new" and "Overdue"
   come with the number, so the plate is never the only signal. */
const COUNT =
  'ml-2 grid h-5 min-w-5.5 place-items-center rounded-[var(--ds-radius-pill)] px-1.5 ' +
  'text-[length:var(--fs-12)] font-bold tabular-nums'
/* A team's name is whatever its Master typed, so a long one wraps inside its
   own tab (the label breaks anywhere rather than push the row wider) and the
   tab never runs past the screen. */
const TAB_WRAP = 'min-w-0 max-w-full whitespace-normal py-1 text-left [overflow-wrap:anywhere]'
const COUNT_TONE: Record<CountTone, string> = {
  hot: 'bg-[var(--ds-color-accent)] text-[var(--ds-color-accent-ink)]',
  warn: 'bg-[var(--ds-color-warn)] text-[var(--ds-color-accent-ink)]',
}

/* Below 30rem (Tailwind's `max-[30rem]`) the views are the shared small Select
   labelled View, like State and Kind: seven folder tabs wrap into four rows
   there and push the first ticket to the fold. False where `matchMedia` is
   missing, so a test runner sees the desk's tabs. */
const PHONE_QUERY = '(max-width: 29.999rem)'
function subscribePhone(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(PHONE_QUERY)
  mq.addEventListener?.('change', onChange)
  return () => mq.removeEventListener?.('change', onChange)
}
function phoneNow() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia(PHONE_QUERY).matches
}
function usePhone() {
  return useSyncExternalStore(subscribePhone, phoneNow, () => false)
}

function ViewTabs({ tabs, active, onChange }: { tabs: ViewTab[]; active: string; onChange: (key: string) => void }) {
  const phone = usePhone()
  const refs = useRef<Record<string, HTMLElement | null>>({})
  // The click's frame moves only the chosen pill; the list reloads after it
  // (the shared Tabs' smoothness rule).
  const [pending, startTransition] = useTransition()
  const [picked, setPicked] = useState<string | null>(null)
  const current = pending && picked !== null ? picked : active
  const choose = (key: string) => {
    setPicked(key)
    startTransition(() => onChange(key))
  }
  const onKey = (e: KeyboardEvent<HTMLElement>, i: number) => {
    const last = tabs.length - 1
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
        : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1
    if (next < 0) return
    e.preventDefault()
    choose(tabs[next].key)
    refs.current[tabs[next].key]?.focus()
  }
  // A strip that wraps (seven views at 1024) draws its plain look, the rows
  // in order, as the shared Tabs' do (ui/tabsWrap).
  const stripRef = useRef<HTMLDivElement | null>(null)
  useStripWrapped(stripRef, [current, tabs, phone])
  if (phone) {
    // The select stands where the chosen tab did: the tabpanel is labelled by it.
    const viewId = tabId('tickets', current)
    return (
      <div data-tour="ticket-views" className="flex items-center gap-2">
        <label htmlFor={viewId} className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">View</label>
        <div className="min-w-0 flex-1">
          <Select id={viewId} size="sm" aria-label="View" value={current} onChange={(e) => choose(e.target.value)}>
            {tabs.map((tab) => (
              <option key={tab.key} value={tab.key}>{tab.count ? `${tab.label} (${tab.count.text})` : tab.label}</option>
            ))}
          </Select>
        </div>
      </div>
    )
  }
  return (
    <div ref={stripRef} role="tablist" aria-label="Ticket views" data-tour="ticket-views" className="tabs">
      {tabs.map((tab, i) => {
        const on = tab.key === current
        const tabProps = {
          ref: (el: HTMLElement | null) => { refs.current[tab.key] = el },
          role: 'tab',
          id: tabId('tickets', tab.key),
          'aria-selected': on,
          'aria-label': tab.count ? `${tab.label} · ${tab.count.text}` : undefined,
          'aria-controls': tabPanelId('tickets', tab.key),
          tabIndex: on ? 0 : -1,
          onClick: () => choose(tab.key),
          onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKey(e, i),
        }
        /* The label sits over an invisible bold copy of itself (lists.css), so
           choosing a tab never moves the ones beside it. */
        const content = (
          <>
            <span className="tab-label" data-text={tab.label}><span>{tab.label}</span></span>
            {tab.count && (
              <>
                <span className="sr-only"> · </span>
                <span className={`${COUNT} ${COUNT_TONE[tab.count.tone]}`}>{tab.count.text}</span>
              </>
            )}
          </>
        )
        return (
          <button key={tab.key} type="button" {...tabProps} className={`tab focus-inset ${TAB_WRAP}`}>
            {content}
          </button>
        )
      })}
    </div>
  )
}

/* ---- the filter fields -------------------------------------------------- */

/* The number box and the page filter are the shared small Input (40 tall, the
   1.5 px form edge, radius 6). State and Kind are the shared small Select with
   their word before it, in the muted ink; a pair wraps as one so a label never
   sits alone at the end of a line. */
function FilterChip({ label, value, onChange, children }: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <span className="inline-flex items-center gap-2">
      <label htmlFor={id} className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{label}</label>
      <Select id={id} size="sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </Select>
    </span>
  )
}

/* ---- the rows ------------------------------------------------------------ */

/* One ticket: a flat row on the surface inside a hairline at radius 6, 12 by
   16 in with 24 on the left for the unread mark. Hover edges it in the green;
   the open one is filed forward on the second surface with the 3 px green cap
   (the selected tab's own mark) and says so to a screen reader with
   aria-current. */
const CARD =
  'relative grid w-full scroll-my-6 gap-1.5 rounded-[var(--ds-radius-m)] border py-3 pr-4 pl-6 text-left text-[var(--ds-color-ink)] ' +
  'no-underline hover:no-underline ' +
  'transition-[border-color,background-color] duration-[var(--ds-motion-fast)] focus-inset'
const CARD_OFF =
  'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] hover:border-[var(--ds-color-accent)]'
const CARD_ON =
  'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] shadow-[inset_0_var(--ds-line-cap)_0_var(--ds-color-accent)]'
/* The unread mark: an 8 green dot at the left, no halo. A
   screen reader gets "New activity." from the sr-only line beside it. */
const UNREAD_DOT = 'absolute top-4.5 left-2.5 size-2 rounded-[50%] bg-[var(--ds-color-accent)]'
/* The facts' dots: MetaItem (./MetaItem), shared with the ticket's own head. */

/**
 * One card (`.trow`). Memoised: opening a ticket changes two cards (the one
 * leaving and the one arriving), so the click's frame re-draws those two and
 * not the whole list.
 */
const TicketCard = memo(function TicketCard({ row: r, to, on, dot, who, meId }: {
  row: TicketRow
  to: string
  on: boolean
  dot: boolean
  who: Perspective
  meId: string | null
}) {
  const when = r.updated_at ?? r.created_at
  const mine = r.user_id !== null && r.user_id === meId
  const late = overdueLabel(r, who)
  return (
    <Link
      to={to}
      aria-current={on ? 'true' : undefined}
      data-ticket={r.number ?? undefined}
      data-tour="ticket-row"
      data-unread={dot || undefined}
      className={`${CARD} ${on ? CARD_ON : CARD_OFF}`}
    >
      {dot && (
        <>
          <span className={UNREAD_DOT} aria-hidden="true" />
          <span className="sr-only">New activity. </span>
        </>
      )}
      {/* The top line: the number (13 at 700, tabular), the state, the time. */}
      <span className="flex items-center gap-2.5">
        <span className="num text-[length:var(--fs-13)] font-bold text-[var(--ds-color-ink)]">{ticketNumberText(r.number)}</span>
        <TicketStatus ticket={r} who={who} title={late || undefined} />
        {when && (
          <span className="ml-auto whitespace-nowrap text-[length:var(--fs-12)] text-[var(--ds-color-muted)]" title={ticketTimestamp(when)}>
            {ticketTime(when)}
          </span>
        )}
      </span>
      {/* The subject: 15 at 700, two lines at most (the ticket shows it whole). */}
      <span className="line-clamp-2 text-[length:var(--fs-15)] leading-[1.35] font-bold" title={subjectText(r.subject)}>
        {subjectText(r.subject)}
      </span>
      {/* The facts: 13 in the muted ink, small dots between (10 either side),
          none at the start of a line (see MetaItem). */}
      <span className="min-w-0 overflow-x-clip">
        <span data-meta="" className="-ml-[1.4375rem] flex flex-wrap items-center gap-y-1 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
          <MetaItem>{r.category_label || categoryLabel(r.category)}</MetaItem>
          <MetaItem>{r.team_kind === 'master_triage' ? 'Master triage' : teamLabel(r.team_name)}</MetaItem>
          <MetaItem>
            {r.raised_by_app
              ? 'The app'
              : mine ? 'You' : <PersonName name={r.submitted_by} />}
          </MetaItem>
          {r.holder_id && (
            <MetaItem>
              <span className="inline-flex items-baseline gap-x-1">
                <span>Held by</span>
                {r.holder_id === meId
                  ? <span>you</span>
                  : <PersonName name={r.holder_name} />}
              </span>
            </MetaItem>
          )}
          {late && <MetaItem><span className="text-[var(--ds-color-no)]">{late}</span></MetaItem>}
          {r.team_archived && <MetaItem><Chip size="sm">Team archived</Chip></MetaItem>}
        </span>
      </span>
    </Link>
  )
})

/* An empty list: 24 by 20 in at radius 6, a dashed line, centred; the title
   15 in full ink, then a line that says what to do. */
function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-[var(--ds-radius-m)] border border-dashed border-[var(--ds-color-line-2)] px-5 py-6 text-center text-[var(--ds-color-muted)]">
      <p>
        <b className="mb-1 block text-[length:var(--fs-15)] text-[var(--ds-color-ink)]">{title}</b>
        {children}
      </p>
      {action}
    </div>
  )
}

export default function TicketsPage() {
  const { profile } = useAuth()
  const { forMe, summary, refresh } = useNotifications()
  const unread = useUnreadTicketIds()
  const ask = useAskOrReport()
  const navigate = useNavigate()
  const location = useLocation()
  const { id: openId } = useParams()
  const [params, setParams] = useSearchParams()
  const wide = useMediaQuery('(min-width: 1024px)')
  const master = hasRole(profile, 'owner')

  const rawView = params.get('view')
  const view: TicketView = rawView && (VIEWS as readonly string[]).includes(rawView) ? (rawView as TicketView) : DEFAULT_VIEW
  const teamId = view === 'team' ? params.get('team') ?? '' : ''
  // State: Open by default (the mock-up's "State Open"): New, In progress
  // and Waiting, narrowed in the browser because the API takes one state.
  // "Any" is `status=any`; a single state is sent as it is.
  const rawStatus = params.get('status')
  const status = rawStatus && (STATES as readonly string[]).includes(rawStatus) ? (rawStatus as TicketState) : undefined
  const anyState = rawStatus === 'any'
  const openOnly = !status && !anyState
  const rawCategory = params.get('category')
  const category = rawCategory && rawCategory in TICKET_CATEGORY_LABEL && !params.get('ask')
    ? (rawCategory as TicketCategory)
    : undefined

  // The two boxes live in state only -- never in the address, never in history.
  const [numberText, setNumberText] = useState('')
  const [numberQuery, setNumberQuery] = useState('')
  const [words, setWords] = useState('')
  const numberInvalid = numberText.trim() !== '' && !TICKET_NUMBER_RE.test(numberText.trim())

  const [rows, setRows] = useState<TicketRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [gone, setGone] = useState('')
  const [findMiss, setFindMiss] = useState('')

  // /help sends people to `/tickets?ask=1`, which opens the drawer; the
  // address then drops the request so a refresh does not open it again.
  useEffect(() => {
    if (params.get('ask') !== '1') return
    const seeded = params.get('category')
    ask?.open(seeded && seeded in TICKET_CATEGORY_LABEL ? { category: seeded as TicketCategory } : undefined)
    const next = new URLSearchParams(params)
    next.delete('ask')
    next.delete('category')
    setParams(next, { replace: true })
  }, [params, setParams, ask])

  // The number box: a valid number, after a pause, becomes the query.
  useEffect(() => {
    const typed = numberText.trim()
    if (typed !== '' && !TICKET_NUMBER_RE.test(typed)) return
    const timer = window.setTimeout(() => setNumberQuery(typed), NUMBER_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [numberText])

  const queues = useMemo(() => {
    if (summary) return summary.queues
    return (profile?.teams ?? [])
      .filter((t) => t.has_queue && t.team_role !== null && t.team_role !== 'lite')
      .map((t) => ({ team_id: t.id, name: t.name, new: 0 }))
  }, [summary, profile?.teams])

  const tabs: ViewTab[] = [
    { key: 'for_me', label: 'For me', view: 'for_me' as const, count: forMe > 0 ? { text: String(forMe), tone: 'hot' as const } : undefined },
    { key: 'raised', label: 'Raised by me', view: 'raised' as const },
    ...queues.map((q): ViewTab => ({
      key: `team:${q.team_id}`, label: teamLabel(q.name), view: 'team', teamId: q.team_id,
      count: q.new > 0 ? { text: `${q.new} new`, tone: 'hot' } : undefined,
    })),
    ...(master ? [
      {
        key: 'triage', view: 'triage' as const, label: 'Master triage',
        count: summary?.triage_new ? { text: `${summary.triage_new} new`, tone: 'hot' as const } : undefined,
      },
      {
        key: 'overdue', view: 'overdue' as const, label: 'Overdue',
        count: summary?.overdue ? { text: String(summary.overdue), tone: 'warn' as const } : undefined,
      },
      { key: 'all', view: 'all' as const, label: 'All teams' },
    ] : []),
  ]
  const activeKey = view === 'team' ? `team:${teamId}` : view
  const activeTeam = queues.find((q) => q.team_id === teamId)

  // What the page holds, and what the chosen view means (the mock-up's
  // INTRO and tab notes).
  const intro = master
    ? <>Every ticket in your clinic. <b className="text-[var(--ds-color-ink)]">Master triage</b> holds what only a Master can settle.</>
    : queues.length > 0
      ? <>Questions and problems from your clinic. <b className="text-[var(--ds-color-ink)]">For me</b> holds what needs you.</>
      : <>Send a question or a problem with <b className="text-[var(--ds-color-ink)]">Ask or report</b>. Answers come back here and in the bell.</>
  const viewNote: Record<TicketView, string> = {
    for_me: forMeMeaning(master, queues.length > 0),
    raised: 'Everything you have sent.',
    team: `Every ticket sent to ${activeTeam ? teamLabel(activeTeam.name) : 'this team'}.`,
    triage: 'Tickets only a Master can settle: access, a broken app, and anything a team sent up.',
    overdue: 'Open tickets waiting too long: new for days, stalled, or moved around.',
    all: 'Every ticket in your clinic.',
  }

  const choose = (key: string) => {
    const tab = tabs.find((t) => t.key === key)
    if (!tab) return
    const next = new URLSearchParams()
    if (tab.view !== DEFAULT_VIEW) next.set('view', tab.view)
    if (tab.teamId) next.set('team', tab.teamId)
    if (status) next.set('status', status)
    else if (anyState) next.set('status', 'any')
    if (category) next.set('category', category)
    navigate({ pathname: '/tickets', search: next.toString() ? `?${next.toString()}` : '' })
  }

  const setFilter = (key: 'status' | 'category', value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const load = useCallback(async (pageNo: number) => {
    setLoading(true)
    setError('')
    try {
      const out = await ticketsApi.list({
        view, teamId: teamId || undefined, status, category, number: numberQuery || undefined, page: pageNo, limit: PAGE,
      })
      setRows((prev) => (pageNo === 1 ? out.rows : [...prev, ...out.rows]))
      setTotal(out.total)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tickets')
    } finally {
      setLoading(false)
    }
  }, [view, teamId, status, category, numberQuery])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- a new view or filter starts again at page one
    setPage(1)
    void load(1)
  }, [load, reloadKey])

  // "#42" from the command palette arrives as router state, never in the
  // address: find it in the views this person can read, then open it.
  const findNumber = (location.state as { findNumber?: number } | null)?.findNumber
  useEffect(() => {
    if (typeof findNumber !== 'number') return
    let live = true
    const views: { view: TicketView; teamId?: string }[] = master
      ? [{ view: 'all' }]
      : [{ view: 'raised' }, ...queues.map((q) => ({ view: 'team' as const, teamId: q.team_id }))]
    ;(async () => {
      for (const v of views) {
        try {
          const out = await ticketsApi.list({ ...v, number: String(findNumber), limit: 1 })
          if (out.rows[0]) {
            if (live) navigate(`/tickets/${out.rows[0].id}`, { replace: true })
            return
          }
        } catch { /* try the next view */ }
      }
      if (live) {
        setFindMiss(`No ticket ${ticketNumberText(findNumber)} that you can open.`)
        navigate('/tickets', { replace: true, state: null })
      }
    })()
    return () => { live = false }
  }, [findNumber, master, queues, navigate])

  const viewRows = useMemo(() => (openOnly ? rows.filter((r) => r.status !== 'resolved') : rows), [rows, openOnly])
  const shown = useMemo(() => filterRowsByWords(viewRows, words), [viewRows, words])
  const search = location.search
  const worksQueue = (id: string | null) => master || queues.some((q) => q.team_id === id)
  // Beside the list, the view's first ticket is open until one is picked
  // (the mock-up's `current = v.ids[0]`); its Close leaves the list alone.
  // The view's first, not the filtered page's: typing into Filter this page
  // never opens (and so never reads) another ticket.
  const [firstClosed, setFirstClosed] = useState(false)
  const firstId = wide && !openId && !firstClosed ? viewRows[0]?.id : undefined
  const shownId = openId ?? firstId
  const known = rows.find((r) => r.id === shownId)

  const closeDetail = () => navigate({ pathname: '/tickets', search })

  /* Opened by link (/tickets/:id), the detail panel's own head ("#42" and
     the title) can end up scrolled under the top bar: the panel is sticky
     within main (TicketDetail's `useStickyPanel`), which tracks main's raw
     scroll delta -- a card far down a long list needing `nearest` to come
     into view could jump main by thousands of pixels, and the panel reads
     that as "ride down to the ticket's foot" the same as a slow manual
     scroll would. Align the panel's own top instead, once, when the list
     first holds the ticket the page opened with: a later click is on a
     panel already in view. `detailWrapRef` measures the panel's own static
     offset (unaffected by whatever its sticky style has already done),
     with `scroll-mt-4` leaving the same 16px gap the sticky panel keeps
     from main's top on its own.

     The panel mounts before either the list or the ticket's own data has
     loaded, when main is often no taller than the screen yet -- scrolling
     then is a no-op, and a one-shot effect that fires on that first, too-early
     render never gets another try. Wait for main to actually have somewhere
     to scroll (a ResizeObserver on it, not a read per render) before spending
     the one shot. */
  const detailWrapRef = useRef<HTMLDivElement>(null)
  const linkedId = useRef(openId)
  useEffect(() => {
    const target = linkedId.current
    if (!target) return
    if (openId !== target) { linkedId.current = undefined; return }
    if (!wide) return
    const panel = detailWrapRef.current
    if (!panel) return
    const main = panel.closest('main')
    const done = () => { linkedId.current = undefined; panel.scrollIntoView?.({ block: 'start' }) }
    if (!main || typeof ResizeObserver === 'undefined' || main.scrollHeight > main.clientHeight) {
      done()
      return
    }
    const ro = new ResizeObserver(() => {
      if (main.scrollHeight > main.clientHeight) { done(); ro.disconnect() }
    })
    ro.observe(main)
    return () => ro.disconnect()
  }, [openId, wide, shown])

  const detail = shownId ? (
    <TicketDetail
      key={shownId}
      ticketId={shownId}
      knownNumber={known?.number ?? null}
      layout={wide ? 'panel' : 'page'}
      meId={profile?.id ?? null}
      onBack={openId ? closeDetail : () => setFirstClosed(true)}
      onGone={(notice) => { setGone(notice); closeDetail(); setReloadKey((k) => k + 1); refresh() }}
      onChanged={() => setReloadKey((k) => k + 1)}
    />
  ) : null

  // The standard page column (1160), like every other screen.
  const pageClass = 'page'

  // Below 1024 the ticket is its own screen, "All tickets" above it.
  if (openId && detail && !wide) return <div className={pageClass}>{detail}</div>

  const emptyForMe = (() => {
    const busy = queues.find((q) => q.new > 0)
    if (busy) {
      return {
        title: `Nothing needs you. ${teamLabel(busy.name)} has new tickets.`,
        action: <Button onClick={() => navigate(queueLink(busy.team_id))}>{`Open ${teamLabel(busy.name)}`}</Button>,
      }
    }
    if (master && summary?.triage_new) {
      return {
        title: 'Nothing needs you. Master triage has new tickets.',
        action: <Button onClick={() => choose('triage')}>Open Master triage</Button>,
      }
    }
    return { title: 'Nothing needs you right now.', action: null }
  })()

  const perspectiveOf = (r: TicketRow) => (r.user_id === profile?.id && !worksQueue(r.team_id) ? 'raiser' : 'team')

  const list = loading && rows.length === 0 ? (
    <Skeleton rows={4} rowHeight="var(--row-h)" />
  ) : shown.length === 0 ? (
    view === 'for_me' && !numberQuery && !words ? (
      <Empty title={emptyForMe.title} action={emptyForMe.action}>
        New tickets for your teams, and answers to yours, land here.
      </Empty>
    ) : view === 'raised' && !numberQuery && !words ? (
      <Empty title="You have not raised any tickets" action={
        <Button icon="chat" onClick={() => ask?.open()} disabled={!ask}>Ask or report</Button>
      }>
        {TICKETS_EMPTY_TEACHES}
      </Empty>
    ) : (
      <Empty
        title={numberQuery
          ? `No ticket ${ticketNumberText(Number(numberQuery.replace('#', '')))} here`
          : openOnly && rows.length > 0 ? 'No open tickets here' : 'No tickets here'}
      >
        {words ? 'Nothing on this page has those words in its subject.'
          : openOnly && rows.length > 0 ? 'Set State to Any to see the resolved ones.' : 'Try another view, or clear the filters.'}
      </Empty>
    )
  ) : (
    <ul aria-label="Tickets" className="m-0 grid list-none gap-2 p-0">
      {shown.map((r) => (
        <li key={r.id}>
          <TicketCard
            row={r}
            to={`/tickets/${r.id}${search}`}
            on={r.id === shownId}
            dot={unread.has(r.id)}
            who={perspectiveOf(r)}
            meId={profile?.id ?? null}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <div className={pageClass}>
      {/* The intro: the line (44em, muted) and Ask or report; on a phone the button takes the row. */}
      {/* On a phone (under 30rem) Ask or report is the 48 phone tap. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 max-[30rem]:[&>.btn]:min-h-[var(--ds-size-phoneTap)]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
          <p className="max-w-[44em] text-[var(--ds-color-muted)]">{intro}</p>
          {/* The one "How do I…?" on the list; an open ticket on a phone carries its own (TicketDetail). */}
          <HowDoI ids={['working-tickets']} className="max-[30rem]:min-h-[var(--ds-size-touch)]" />
        </div>
        <Button variant="primary" icon="chat" onClick={() => ask?.open()} disabled={!ask} className="max-[47.5rem]:w-full">
          Ask or report
        </Button>
      </div>

      <ViewTabs tabs={tabs} active={activeKey} onChange={choose} />
      {/* What the chosen view holds: 13 in the muted ink, under the tabs. */}
      <p className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{viewNote[view]}</p>

      {/* The tools: the number box, the page filter, then State and Kind. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* On a phone the number box and the page filter share the line
            evenly; where both cannot fit (125 % text) each takes the whole
            line, so neither sits short with room beside it. */}
        <div className="w-47.5 max-[47.5rem]:w-36 max-[30rem]:w-auto max-[30rem]:min-w-36 max-[30rem]:flex-1">
          <Input
            size="sm"
            aria-label="Ticket number"
            aria-invalid={numberInvalid || undefined}
            placeholder="Ticket number"
            inputMode="numeric"
            autoComplete="off"
            value={numberText}
            onChange={(e) => setNumberText(e.target.value)}
          />
        </div>
        <div className="min-w-36 flex-1 sm:min-w-50 sm:max-w-80">
          <Input
            size="sm"
            icon="filter"
            aria-label="Filter this page"
            placeholder="Filter this page"
            autoComplete="off"
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
        </div>
        <FilterChip label="State" value={status ?? (anyState ? 'any' : '')} onChange={(v) => setFilter('status', v)}>
          <option value="">Open</option>
          <option value="any">Any</option>
          {STATES.map((s) => <option key={s} value={s}>{STATE_WORD[s]}</option>)}
        </FilterChip>
        <FilterChip label="Kind" value={category ?? ''} onChange={(v) => setFilter('category', v)}>
          <option value="">Any</option>
          {(Object.keys(TICKET_CATEGORY_LABEL) as TicketCategory[])
            .filter((c) => TICKET_CATEGORIES.includes(c) || c === category)
            .map((c) => <option key={c} value={c}>{TICKET_CATEGORY_LABEL[c]}</option>)}
        </FilterChip>
        {numberInvalid && (
          <p className="basis-full text-[length:var(--fs-13)] text-[var(--ds-color-warn)]">{NUMBER_BOX_HINT}</p>
        )}
      </div>

      {(gone || findMiss || error) && (
        <div aria-live="polite" className="grid gap-2">
          {gone && <Alert intent="info" onDismiss={() => setGone('')}>{gone}</Alert>}
          {findMiss && <Alert intent="caution" onDismiss={() => setFindMiss('')}>{findMiss}</Alert>}
          {error && (
            <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button>}>
              {error}
            </Alert>
          )}
        </div>
      )}

      <span className="sr-only" role="status" aria-live="polite">
        {loading ? 'Loading tickets.' : `${shown.length} ${shown.length === 1 ? 'ticket' : 'tickets'}.`}
      </span>

      {/* The body: the rows (at least 300, 5 parts) beside the ticket (7 parts), 16 between. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(18.75rem,5fr)_minmax(0,7fr)]">
        <section
          className="grid min-w-0 gap-2"
          aria-label="Ticket list"
          role="tabpanel"
          id={tabPanelId('tickets', activeKey)}
          aria-labelledby={tabId('tickets', activeKey)}
        >
          {list}
          {rows.length < total && (
            <div>
              <Button size="sm" variant="ghost" loading={loading} onClick={() => { const next = page + 1; setPage(next); void load(next) }}
                className="max-[30rem]:min-h-[var(--ds-size-touch)]">
                Show more
              </Button>
            </div>
          )}
        </section>
        {wide && (detail ? (
          <div ref={detailWrapRef} data-ticket-detail="" data-tour="ticket-detail" className="scroll-mt-4">{detail}</div>
        ) : (
          <div className="panel grid min-h-60 place-items-center p-6 text-center">
            <p className="text-balance text-[var(--ds-color-muted)]">
              <b className="mb-1 block text-[length:var(--fs-15)] text-[var(--ds-color-ink)]">Pick a ticket</b>
              It opens here, with its replies and what you can do.
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
