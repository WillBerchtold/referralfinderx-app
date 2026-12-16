import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ApiError } from '../../lib/api'
import {
  ticketsApi, type TicketAction, type TicketFull, type TicketMoved, type TriageReason,
} from '../../lib/ticketsApi'
import { teamsApi, type Team, type TeamMember } from '../../lib/teamsApi'
import {
  EscalationNote, STATE_TONE_INTENT, TICKET_CATEGORIES, TICKET_CATEGORY_LABEL, TRIAGE_REASONS,
  TRIAGE_REASON_LABEL, categoryLabel, firstName, initialsOf, overdueLabel, plainTicketText, stateLabel, stateTone, subjectText, teamLabel,
  ticketNumberText, type Perspective,
} from '../../lib/tickets'
import { officeLink } from '../../lib/deepLinks'
import { useNotifications } from '../../lib/useNotifications'
import { STANDING_LINE, refuse, refusalFromError, type Refusal } from '../../lib/phiGuard'
import type { TicketCategory } from '../../lib/types'
import type { TicketRow } from '../../lib/ticketsApi'
import type { StateTone } from '../../lib/tickets'
import ConfirmButton from '../../components/ConfirmButton'
import { usePageHeadingLevel } from '../../components/pageTitle'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Checkbox from '../../ui/Checkbox'
import Chip from '../../ui/Chip'
import MetaItem from './MetaItem'
import ChoiceRow from '../../ui/ChoiceRow'
import EmptyState from '../../ui/EmptyState'
import Field from '../../ui/Field'
import Icon, { type IconName } from '../../ui/Icon'
import LevelHeading from '../../ui/LevelHeading'
import PersonName, { PersonLine } from '../../ui/PersonName'
import SegmentedControl from '../../ui/SegmentedControl'
import SensitiveWarning from '../../ui/SensitiveWarning'
import Skeleton from '../../ui/Skeleton'
import StatusPill from '../../ui/StatusPill'
import Textarea from '../../ui/Textarea'
import TicketTimeline from './TicketTimeline'
import TechDetailsNote from '../../components/TechDetailsNote'
import HowDoI from '../../components/HowDoI'

/**
 * One ticket, on the ReferralFinderX design standard:
 * the page card (`.panel`: opaque, a hairline, radius 6, flat) beside the
 * list on a computer, on its own with "All tickets" above it on a narrower
 * screen.
 *
 * The kicker (number, kind); the subject; the facts (state, queue, holder);
 * the item it is about in its own box with the way to open it; the
 * ReferralFinderX strip; the action row
 * with one line saying who can do what; the timeline; and the composer (a
 * Reply / Internal note switch, the patient-info line beside Send).
 *
 * The action row holds **only the actions the server says this caller may
 * take** (`TicketDetailOut.actions`, built from the permission matrix): the
 * client never decides who may do what, it only draws what it is told. Reply
 * and Internal note are there because `reply` and `note` are; they move the
 * cursor to the composer. A Basic worker sees Send to Master triage where
 * Advanced sees Move, so a path onward is always there.
 *
 * Opening it marks it seen (`POST /tickets/{id}/seen`), which clears the
 * caller's pop-ups for it on every device at the next poll.
 */

const MAX_BODY = 4000
const MAX_NOTE = 2000

type Panel = null | 'move' | 'triage' | 'assign' | 'resolve' | 'category'

interface Props {
  ticketId: string
  /** The number the list or the notification knew, for the no-access line. */
  knownNumber?: number | null
  layout: 'panel' | 'page'
  /** The signed-in person, so their own name reads "you". */
  meId?: string | null
  onBack: () => void
  /** The ticket left the caller's sight (a move or a send-up); the notice says so. */
  onGone?: (notice: string) => void
  /** Anything changed: the list should reload its row. */
  onChanged?: () => void
}

/* The state line's colour for each tone (the standard's `.st`: a dot and the
   word in the state's colour). Green is the only accent, so In progress takes
   the ink, not a tag hue (the shared table in lib/tickets holds one for it);
   New is the accent, Waiting the caution, Overdue the declined ink and
   Resolved the neutral (the bare `.status`). The word and the dot carry the
   state; the colour never does alone. */
const TONE_CLASS: Record<StateTone, string> = {
  new: '[--s:var(--ds-color-accent)]',
  prog: '[--s:var(--ds-color-ink)]',
  wait: '',
  done: '',
  late: '',
}

/** A ticket's state: the word, and the dot in its tone. */
export function TicketStatus({
  ticket, who, size = 'compact', title,
}: {
  ticket: Pick<TicketRow, 'status' | 'submitted_by' | 'raised_by_app' | 'overdue_reason'>
  who: Perspective
  size?: 'compact' | 'record'
  title?: string
}) {
  const tone = stateTone(ticket)
  return (
    <StatusPill intent={STATE_TONE_INTENT[tone]} size={size} className={TONE_CLASS[tone]} title={title}>
      {stateLabel(ticket, who)}
    </StatusPill>
  )
}

const ABOUT_WORD: Record<string, { what: string; open: string; icon: IconName }> = {
  office: { what: 'Office', open: 'Open office', icon: 'map-pin' },
  change_request: { what: 'Update request', open: 'Open request', icon: 'file-text' },
}

function aboutHref(t: TicketFull): string | null {
  const a = t.about
  if (!a || !a.can_open || !a.id) return null
  if (a.kind === 'office' && /^\d+$/.test(a.id)) return officeLink(Number(a.id))
  if (a.kind === 'change_request') return `/requests?request=${encodeURIComponent(a.id)}`
  return null
}

/* The linked item's box: the second surface inside a hairline at radius 6,
   12 by 16 in; its icon tile is the panel head's (`.panel-tile`, a 30 square
   in the accent wash). */
const INSET_BOX =
  'flex items-center gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] ' +
  'bg-[var(--ds-color-surface-2)] px-4 py-3'
const INSET_ICON = 'panel-tile'
/* Everything you type into on a ticket (the composer and the action panels:
   move, send up, assign, resolve, kind) sits in one well: the second surface
   behind a hairline, radius 6, 16 in. */
const WORK_BOX =
  'rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-4'

/**
 * `.tdetail { position: sticky }` beside the list, 16 below the top bar
 * (`main` is the scroller and starts under the bar, so 16 from its top is
 * the spec's `calc(var(--top-h) + 16px)`). A ticket taller than the screen
 * would otherwise hold its foot out of reach until the list ran out, so it
 * rides along with the page until its foot is in view, holds there, and on
 * the way back up rides down until its head is at the top again -- one
 * scroller, never a box of its own. Heights are read in a ResizeObserver,
 * so a scroll only writes `top`.
 */
function useStickyPanel(ref: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const panel = ref.current
    const main = panel?.closest('main')
    if (!on || !panel || !main || typeof ResizeObserver === 'undefined') return
    const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    let top = gap
    let last = main.scrollTop
    let panelH = panel.offsetHeight
    let viewH = main.clientHeight
    const settle = () => {
      const lowest = Math.min(gap, viewH - panelH - gap)
      top = Math.min(gap, Math.max(lowest, top))
      panel.style.top = `${top}px`
    }
    const onScroll = () => {
      const now = main.scrollTop
      top -= now - last
      last = now
      settle()
    }
    const sizes = new ResizeObserver(() => {
      panelH = panel.offsetHeight
      viewH = main.clientHeight
      settle()
    })
    sizes.observe(panel)
    sizes.observe(main)
    main.addEventListener('scroll', onScroll, { passive: true })
    settle()
    return () => {
      sizes.disconnect()
      main.removeEventListener('scroll', onScroll)
      panel.style.top = ''
    }
  }, [ref, on])
}

export default function TicketDetail({ ticketId, knownNumber, layout, meId, onBack, onGone, onChanged }: Props) {
  const { refresh } = useNotifications()
  const pageHeadingLevel = usePageHeadingLevel()
  const titleLevel = layout === 'page' && pageHeadingLevel === 1 ? 1 : 2
  const { hash } = useLocation()
  const [ticket, setTicket] = useState<TicketFull | null>(null)
  const [loading, setLoading] = useState(true)
  const [lost, setLost] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const composerRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)
  // The click's frame paints the panel and the ticket's head; the actions,
  // the timeline and the composer mount in the frame after, so the click's
  // frame stays light.
  const [full, setFull] = useState(false)

  const [mode, setMode] = useState<'reply' | 'note'>('reply')
  const [askRaiser, setAskRaiser] = useState(false)
  const [text, setText] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  const [moveTo, setMoveTo] = useState<string | null>(null)
  const [moveNote, setMoveNote] = useState('')
  const [reason, setReason] = useState<TriageReason | null>(null)
  const [suggested, setSuggested] = useState<string | null>(null)
  const [upNote, setUpNote] = useState('')
  const [assignee, setAssignee] = useState<string | null>(null)
  const [resolution, setResolution] = useState('')
  const [category, setCategory] = useState<TicketCategory | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const t = await ticketsApi.get(ticketId)
      setTicket(t)
      setLost(false)
      // Opening a ticket clears its pop-ups everywhere.
      ticketsApi.seen(ticketId).then(refresh).catch(() => {})
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setLost(true)
      else setLoadError(e instanceof Error ? e.message : 'Could not load that ticket')
    } finally {
      setLoading(false)
    }
  }, [ticketId, refresh])

  const loaded = ticket !== null
  useEffect(() => {
    if (!loaded || full) return
    const frame = requestAnimationFrame(() => setFull(true))
    return () => cancelAnimationFrame(frame)
  }, [loaded, full])

  useStickyPanel(panelRef, layout === 'panel')

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- a fresh ticket starts with a clean action area
    setPanel(null)
    setNotice('')
    setError('')
    void load()
  }, [load])

  // A deep link to a message (`#message-7`) scrolls to it once it is drawn.
  useEffect(() => {
    if (!ticket || !hash.startsWith('#message-')) return
    document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'center' })
  }, [ticket, hash])

  const can = (a: TicketAction) => Boolean(ticket?.actions.includes(a))
  const works = can('note')

  const needTeams = panel === 'move' || panel === 'triage'
  useEffect(() => {
    if (!needTeams || teams.length > 0) return
    teamsApi.listTeams().then(setTeams).catch(() => {})
  }, [needTeams, teams.length])

  useEffect(() => {
    if (panel !== 'assign' || !ticket?.team_id) return
    teamsApi.teamMembers(ticket.team_id).then(setMembers).catch(() => setMembers([]))
  }, [panel, ticket?.team_id])

  const queues = useMemo(
    () => teams.filter((t) => t.takes_tickets && t.id !== ticket?.team_id),
    [teams, ticket?.team_id],
  )

  /** Run an action; a refusal shows the server's sentence where the actions are. */
  const act = async (run: () => Promise<TicketFull | TicketMoved | void>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const out = await run()
      if (out && 'can_still_read' in out) {
        if (!out.can_still_read) { onChanged?.(); onGone?.(out.notice); return }
        setNotice(out.notice)
        await load()
      } else if (out) {
        setTicket(out)
      }
      setPanel(null)
      onChanged?.()
      refresh()
    } catch (e) {
      const server = refusalFromError(e)
      if (server) { setRefusal(server); return }
      setError(e instanceof Error ? e.message : 'That did not go through')
    } finally {
      setBusy(false)
    }
  }

  /* The page card: 24 in (16 on a phone); beside the list it holds its place
     as the list scrolls (useStickyPanel). */
  /* On a phone (under 30rem) the ticket as a page of its own sits flat on the
     page ground, with no card (the standard's: a squeezed desk layout is the
     don't); the page's 16 gutter is its only edge. */
  const panelClass = `panel p-6 max-[47.5rem]:p-4 ${layout === 'panel'
    ? 'sticky top-4'
    : 'max-[30rem]:rounded-none max-[30rem]:border-0 max-[30rem]:bg-transparent max-[30rem]:p-0'}`
  const shell = (children: ReactNode, label: string) => (
    <article ref={panelRef} className={panelClass} aria-label={label}>
      {children}
    </article>
  )

  /* `.td-back`: on a narrower screen the ticket stands alone, with the way
     back to the list above it. Beside the list, a round Close sits at the
     kicker's end instead. */
  const back = layout === 'page'
    ? (
      /* At a desk the ghost's own inset is pulled back, so the chevron
         lines up with the text. On a phone (under 30rem) the panel has no
         padding, so that pull would put the button 10 past the panel's edge:
         there it keeps no inset, and is the 44 touch target. */
      /* A ticket on a screen of its own (under 1024) has no
         list above it, so the one "How do I…?" stands at the back row's end;
         beside the list, the list screen has it. */
      <div className="-mt-1 mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <Button variant="ghost" icon="chevron-left" onClick={onBack}
          className="-ml-2.5 max-[30rem]:ml-0 max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:px-0">
          All tickets
        </Button>
        <HowDoI ids={['working-tickets']} className="max-[30rem]:min-h-[var(--ds-size-touch)]" />
      </div>
    )
    : (
      <div className="-mt-1 mb-2 flex flex-wrap justify-end">
        <Button size="sm" variant="ghost" icon="x" iconOnly aria-label="Close" onClick={onBack} />
      </div>
    )

  if (loading && !ticket) {
    return shell(<Skeleton rows={6} rowHeight="var(--row-h)" />, 'Loading ticket')
  }

  if (lost) {
    return shell(
      <>
        {back}
        {/* The page card is the box: a card never sits in a card. */}
        <EmptyState compact className="border-0 p-0" icon="life-buoy" title={`You no longer have access to ${knownNumber ? `ticket ${ticketNumberText(knownNumber)}` : 'this ticket'}`}>
          It may have moved to a team you do not work, or been answered and closed. Your own tickets stay under Raised by me.
        </EmptyState>
      </>,
      'Ticket',
    )
  }

  if (!ticket) {
    return shell(
      <>
        {back}
        <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={() => void load()}>Retry</Button>}>
          {loadError || 'Could not load that ticket'}
        </Alert>
      </>,
      'Ticket',
    )
  }

  const t = ticket
  const perspective: Perspective = works ? 'team' : 'raiser'
  const href = aboutHref(t)
  const aboutWord = t.about ? ABOUT_WORD[t.about.kind] ?? { what: 'Linked item', open: 'Open it', icon: 'file-text' as const } : null
  const triageEvent = [...t.events].reverse().find((e) => e.type === 'sent_to_triage' && e.to_team_id)
  const suggestedMove = t.team_kind === 'master_triage' && can('move') && triageEvent?.to_team_id
    ? { id: triageEvent.to_team_id, name: teamLabel(triageEvent.to_team_name) }
    : null
  const queueName = t.team_kind === 'master_triage' ? 'Master triage' : teamLabel(t.team_name)
  const raiserFirst = t.raised_by_app ? '' : firstName(t.submitted_by)
  const mine = Boolean(meId) && t.holder_id === meId
  // A raiser who does not work the queue closes their own ticket (section
  // 9.1's R column); the one button says it that way.
  const showResolve = can('resolve') && !(can('withdraw') && !works)

  const toComposer = (m: 'reply' | 'note') => {
    setMode(m)
    // The composer is below the timeline: bring it up, then type into it.
    requestAnimationFrame(() => {
      const box = composerRef.current?.querySelector('textarea')
      box?.scrollIntoView?.({ block: 'center' })
      box?.focus()
    })
  }

  const sendText = async () => {
    const body = text.trim()
    if (!body) return
    if (body.length > (mode === 'note' ? MAX_NOTE : MAX_BODY)) {
      setError('That is longer than the limit. Shorten it and try again.')
      return
    }
    const found = refuse({ body })
    if (found) { setRefusal(found); return }
    await act(async () => {
      const out = await ticketsApi.message(t.id, { body, kind: mode, askRaiser: mode === 'reply' && askRaiser })
      setText('')
      setAskRaiser(false)
      return out
    })
  }

  // One accent plate in the row (the mock-up's): the suggested move, else
  // Take it, else Reply.
  const primary: 'suggested' | 'take' | 'reply' | null = suggestedMove ? 'suggested'
    : can('take') ? 'take' : can('reply') ? 'reply' : null
  const variant = (k: typeof primary) => (primary === k ? 'primary' : 'secondary') as 'primary' | 'secondary'
  const toggle = (p: Panel) => () => setPanel((cur) => (cur === p ? null : p))
  /* The row is two groups. The full-size ones (40 tall) are the ticket's
     main moves: Take it or the suggested move, Hand back, and the reply pair.
     The small secondary ones (32 tall) are everything else, in one wrapping
     row. On a phone each group is an equal-width two-column grid; the primary
     spans both columns, and so does a last button left alone in its row. */
  type ActionItem = { key: string; make: (cls: string) => ReactNode; wide?: boolean }
  const mainItems: ActionItem[] = []
  const moreItems: ActionItem[] = []
  const FILL = 'max-[30rem]:w-full'
  /* Phone targets: under 30rem every action is at
     least the 44 touch target, and the row's one accent plate the 48 phone
     tap. */
  const TOUCH = 'max-[30rem]:min-h-[var(--ds-size-touch)]'
  const TAP = 'max-[30rem]:min-h-[var(--ds-size-phoneTap)]'
  if (suggestedMove) {
    mainItems.push({
      key: 'suggested', wide: true,
      make: (cls) => (
        <Button key="suggested" variant="primary" icon="swap" disabled={busy} className={cls}
          onClick={() => void act(() => ticketsApi.move(t.id, suggestedMove.id, ''))}>
          {`Move to ${suggestedMove.name}`}
        </Button>
      ),
    })
  }
  if (can('take')) {
    mainItems.push({
      key: 'take', wide: primary === 'take',
      make: (cls) => (
        <Button key="take" variant={variant('take')} icon="hand" disabled={busy} className={cls}
          onClick={() => void act(() => ticketsApi.take(t.id))}>
          Take it
        </Button>
      ),
    })
  }
  if (can('release')) {
    mainItems.push({
      key: 'release',
      make: (cls) => (
        <Button key="release" variant="secondary" icon="x" disabled={busy} className={cls}
          onClick={() => void act(() => ticketsApi.release(t.id))}>
          Hand back
        </Button>
      ),
    })
  }
  if (can('reply')) {
    mainItems.push({
      key: 'reply', wide: primary === 'reply',
      make: (cls) => (
        <Button key="reply" variant={variant('reply')} icon="reply" className={cls} onClick={() => toComposer('reply')}>
          {works && raiserFirst ? `Reply to ${raiserFirst}` : 'Reply'}
        </Button>
      ),
    })
  }
  if (can('note')) {
    mainItems.push({
      key: 'note',
      make: (cls) => (
        <Button key="note" variant="secondary" icon="note" className={cls} onClick={() => toComposer('note')}>
          Internal note
        </Button>
      ),
    })
  }
  if (can('move')) {
    moreItems.push({
      key: 'move', wide: true,
      make: (cls) => (
        <Button key="move" size="sm" variant="secondary" icon="swap" className={cls}
          aria-expanded={panel === 'move'} onClick={toggle('move')}>
          Move to another team
        </Button>
      ),
    })
  }
  if (can('send_to_triage')) {
    moreItems.push({
      key: 'up', wide: true,
      make: (cls) => (
        <Button key="up" size="sm" variant="secondary" icon="arrow-up" className={cls}
          aria-expanded={panel === 'triage'} onClick={toggle('triage')}>
          Send to Master triage
        </Button>
      ),
    })
  }
  if (can('assign')) {
    moreItems.push({
      key: 'assign',
      make: (cls) => (
        <Button key="assign" size="sm" variant="secondary" icon="user-plus" className={cls}
          aria-expanded={panel === 'assign'} onClick={toggle('assign')}>
          Assign
        </Button>
      ),
    })
  }
  if (showResolve) {
    moreItems.push({
      key: 'resolve',
      make: (cls) => (
        <Button key="resolve" size="sm" variant="secondary" icon="check" className={cls}
          aria-expanded={panel === 'resolve'} onClick={toggle('resolve')}>
          Resolve
        </Button>
      ),
    })
  }
  if (can('withdraw')) {
    moreItems.push({
      key: 'withdraw', wide: true,
      make: (cls) => (
        <span key="withdraw" className={`inline-flex ${cls}`}>
          <ConfirmButton size="sm" icon="check" label="Close my ticket" className={FILL}
            confirmLabel="Close this ticket" onConfirm={() => act(() => ticketsApi.withdraw(t.id))} />
        </span>
      ),
    })
  }
  if (can('change_category')) {
    moreItems.push({
      key: 'category', wide: true,
      make: (cls) => (
        <Button key="category" size="sm" variant="secondary" icon="sliders" className={cls}
          aria-expanded={panel === 'category'} onClick={toggle('category')}>
          Change category
        </Button>
      ),
    })
  }
  /* A phone's grid cell: the wide ones take the row, and so does a last button
     that would sit alone beside an empty cell. */
  const cells = (items: ActionItem[], lineOf?: (i: number) => number) => {
    let col = 0
    return items.map((it, i) => {
      const alone = i === items.length - 1 && col === 0
      const span = it.wide || alone
      col = span ? 0 : (col + 1) % 2
      const shared = lineOf ? SHARED_SPAN[lineOf(i)] ?? '' : ''
      return it.make(`${FILL} ${it.key === primary ? TAP : TOUCH} ${span ? 'max-[30rem]:col-span-2' : ''} ${shared}`)
    })
  }
  const actionButtons = [...mainItems, ...moreItems]
  /* One shared grid. Where the panel is wide enough
     for equal cells (the acts container at 34rem: 1366 and 1920, not the
     362 px panel at 1024), the main row and the small row's two lines sit on
     one grid of 60 columns, and each line spans its cells over it: three
     cells of 20, two of 30. Every line then ends on the same two outer
     edges, and the three of the main row sit on the three of the small
     row. A narrower panel keeps the wrapping row whose buttons grow to fill
     each line. Static class names, so Tailwind sees each one. */
  const SHARED_SPAN: Record<number, string> = {
    1: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_60]',
    2: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_30]',
    3: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_20]',
    4: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_15]',
    5: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_12]',
    6: '@min-[34rem]/acts:min-[30rem]:w-full @min-[34rem]/acts:min-[30rem]:[grid-column:span_10]',
  }
  const SHARED_GRID = '@min-[34rem]/acts:min-[30rem]:grid @min-[34rem]/acts:min-[30rem]:grid-cols-[repeat(60,minmax(0,1fr))]'
  const GROUP = 'flex flex-wrap items-center gap-2 max-[30rem]:grid max-[30rem]:grid-cols-2'
  /* At a desk:
     - the full-size row drops its icons where the panel is too narrow for
       all three with them (the 424 panel at 1024), so Take it, Reply and
       Internal note share one row instead of leaving one alone under two;
     - the small row's buttons grow to fill each line, so a wrapped line
       ends flush and a last button never stands short and alone at the
       left (the phone's rule: a lone last one takes the row);
     - the raiser's own ticket has one row: Close my ticket sits on Reply's. */
  /* On a phone at large text (the panel under 18rem: 343 px at 125 %), the
     main row drops its icons too, so "Reply to Rosa" stays on one line at 44
     beside Internal note instead of wrapping to 51. */
  const MAIN = `${GROUP} min-[30rem]:[&>*]:flex-auto min-[30rem]:@max-[26rem]/acts:[&_.btn>svg]:!hidden @max-[18rem]/acts:[&_.btn>svg]:!hidden`
  const MORE_LINE = 'flex flex-wrap items-center gap-2 min-[30rem]:[&>*]:flex-auto min-[30rem]:[&>span>.btn]:flex-auto min-[30rem]:@max-[26rem]/acts:[&_.btn>svg]:!hidden'
  const MORE = `${GROUP} ${MORE_LINE}`
  /* Four or more small buttons never fit one line of the panel, and a plain
     flow leaves the last one alone on its line (4+1, or 2+2+1 at 1024). At a
     desk they come in two even lines instead, the first holding the odd one
     (3+2), each line filled edge to edge. A phone keeps its one two-column grid. */
  const moreSplit = moreItems.length >= 4 ? Math.ceil(moreItems.length / 2) : moreItems.length
  /* Which line of the small row a button is on, and how many cells that
     line holds: the span it takes on the shared grid. */
  const moreLineCount = (i: number) => (moreSplit < moreItems.length ? (i < moreSplit ? moreSplit : moreItems.length - moreSplit) : moreItems.length)
  const moreCells = cells(moreItems, moreLineCount)
  const mainShared = mainItems.length >= 2 && mainItems.length <= 6
  const mainCells = cells(mainItems, mainShared ? () => mainItems.length : undefined)
  const oneRow = !works && mainItems.length + moreItems.length <= 3

  // The line under the row: who can do what here, from the same actions.
  const roleTip = (() => {
    if (!works) return 'You raised this ticket. The team answers here and you get a bell notice.'
    const verbs = [can('take') && 'take', 'answer', can('move') && 'move', can('resolve') && 'resolve'].filter(Boolean) as string[]
    const list = verbs.length > 1 ? `${verbs.slice(0, -1).join(', ')} or ${verbs[verbs.length - 1]}` : verbs[0]
    return `Anyone on ${queueName} can ${list} it.`
  })()

  const composerTint = mode === 'note' ? 'bg-[color-mix(in_srgb,var(--ds-color-warn)_8%,var(--ds-color-surface))]' : ''
  const placeholder = mode === 'note'
    ? 'Only your team and Masters will see this'
    : works ? (raiserFirst ? `Write to ${raiserFirst}` : 'Write to the raiser') : 'Add more detail or answer the team'

  return (
    <article ref={panelRef} className={panelClass} aria-label={`Ticket ${ticketNumberText(t.number)}`}>
      {layout === 'page' && back}

      {/* The kicker: 13 at 600 in the muted ink, the number in full ink.
          Refresh (and Close, beside the list) sit at its end. */}
      <div className="flex items-center gap-2">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">
          <b className="num text-[var(--ds-color-ink)]">{ticketNumberText(t.number)}</b>
          <span>{categoryLabel(t.category)}</span>
        </p>
        <span className="-my-1.5 -mr-2 flex flex-none flex-wrap items-center gap-1 max-[30rem]:mr-0">
          <Button size="sm" variant="ghost" icon="refresh" iconOnly aria-label="Refresh"
            onClick={() => void load()} disabled={loading} className="max-[30rem]:!size-[var(--ds-size-touch)]" />
          {layout === 'panel' && <Button size="sm" variant="ghost" icon="x" iconOnly aria-label="Close" onClick={onBack} />}
        </span>
      </div>
      {/* The ticket's subject takes the level the shell gives it (pageTitle.ts):
          the page's one h1 where the ticket is a page of its own (under 1024),
          an h2 beside the list, where the Tickets title stands. */}
      <LevelHeading level={titleLevel} className="mt-2 mb-3 text-[length:var(--fs-22)] leading-tight max-[47.5rem]:text-[length:var(--fs-19)]">
        {subjectText(t.subject)}
      </LevelHeading>

      {/* The facts: 13 in the muted ink, the drawn dot between them as the
          list rows have it (without it "New  Referrals  Nobody has taken it
          yet" runs together), none at the start of a line (MetaItem). */}
      <div className="min-w-0 overflow-x-clip" data-ticket-facts="">
        <div className="-ml-[1.4375rem] flex flex-wrap items-center gap-y-2 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
          <MetaItem><TicketStatus ticket={t} who={perspective} size="record" /></MetaItem>
          <MetaItem>{queueName}</MetaItem>
          {t.team_archived && <MetaItem><Chip size="sm">Team archived</Chip></MetaItem>}
          {t.holder_id ? (
            <MetaItem>
              <span className="inline-flex items-center gap-1.5">
                <span className="avatar size-7 text-[length:var(--fs-12)]" aria-hidden="true">{initialsOf(t.holder_name) || '?'}</span>
                <PersonLine>
                  <span>Held by</span>
                  {mine ? <span>you</span> : <PersonName name={t.holder_name} />}
                </PersonLine>
              </span>
            </MetaItem>
          ) : t.status !== 'resolved' && <MetaItem>Nobody has taken it yet</MetaItem>}
          {overdueLabel(t, perspective) && <MetaItem><span className="text-[var(--ds-color-no)]">{overdueLabel(t, perspective)}</span></MetaItem>}
        </div>
      </div>
      {/* Who raised it is the first message's header, and where it went the
          event under it (the mock-up's order); a ticket sent up keeps the
          one line that says by whom, which a migrated one has no event for. */}
      {t.escalated_at && (
        <div className="mt-2 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]"><EscalationNote ticket={t} /></div>
      )}

      {t.about && aboutWord && (
        <div className={`mt-4 ${INSET_BOX} max-[30rem]:grid max-[30rem]:grid-cols-[auto_minmax(0,1fr)] max-[30rem]:items-start`}>
          <span className={INSET_ICON}><Icon name={aboutWord.icon} size="sm" /></span>
          <p className="min-w-0 flex-1 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
            {plainTicketText(t.about.label)}
            <small className="block text-[length:var(--fs-12)] font-medium text-[var(--ds-color-muted)]">{aboutWord.what}</small>
          </p>
          {href && (
            <Link to={href} className="focus-inset inline-flex flex-none items-center gap-1 rounded-[var(--ds-radius-s)] text-[length:var(--fs-13)] font-bold max-[30rem]:col-start-2 max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:justify-self-start">
              {aboutWord.open}
              <Icon name="chevron-right" size="sm" />
            </Link>
          )}
        </div>
      )}

      {t.tech_details && (
        <div className="mt-3">
          <TechDetailsNote details={t.tech_details} />
        </div>
      )}

      {(t.notice || notice) && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2">
          {t.notice && <Alert intent="info">{t.notice}</Alert>}
          {notice && <Alert intent="info" onDismiss={() => setNotice('')}>{notice}</Alert>}
        </div>
      )}

      {full ? (
        <>
          {actionButtons.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-[var(--ds-color-line)] pb-4">
              <div role="group" aria-label="Actions" className="@container/acts grid w-full gap-2">
                {oneRow ? (
                  <div className={GROUP}>{cells([...mainItems, ...moreItems])}</div>
                ) : (
                  <>
                    {mainItems.length > 0 && <div className={`${MAIN} ${mainShared ? SHARED_GRID : ''}`}>{mainCells}</div>}
                    {moreItems.length > 0 && (moreSplit < moreItems.length ? (
                      /* On a phone the two lines give way (contents) to the one
                         two-column grid, so its pairing is the one cells()
                         worked out for the whole row. */
                      <div className="grid gap-2 max-[30rem]:grid-cols-2 @min-[34rem]/acts:min-[30rem]:grid-cols-[repeat(60,minmax(0,1fr))]">
                        <div className={`${MORE_LINE} max-[30rem]:contents @min-[34rem]/acts:min-[30rem]:contents`}>{moreCells.slice(0, moreSplit)}</div>
                        <div className={`${MORE_LINE} max-[30rem]:contents @min-[34rem]/acts:min-[30rem]:contents`}>{moreCells.slice(moreSplit)}</div>
                      </div>
                    ) : <div className={MORE}>{moreCells}</div>)}
                  </>
                )}
              </div>
              <p className="basis-full text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{roleTip}</p>
            </div>
          )}
          <div aria-live="polite">{error && <Alert intent="negative" className="mt-3" onDismiss={() => setError('')}>{error}</Alert>}</div>

          {panel === 'move' && (
            <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${WORK_BOX}`}>
              <ChoiceRow
                legend="Move it to"
                layout="wrap"
                options={queues.map((q) => ({ value: q.id, label: q.kind === 'master_triage' ? 'Master triage' : teamLabel(q.name) }))}
                value={moveTo}
                onChange={setMoveTo}
              />
              <Field label="Note for the team (optional)">
                {(f) => (
                  <>
                    <Textarea rows={2} value={moveNote} onChange={(e) => { setMoveNote(e.target.value); setRefusal(null) }} {...f} />
                    <SensitiveWarning text={moveNote} refusal={refusal?.field === 'note' ? refusal : null} />
                  </>
                )}
              </Field>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button variant="primary" disabled={!moveTo || busy} loading={busy}
                  onClick={() => {
                    const note = moveNote.trim()
                    const found = note ? refuse({ note }) : null
                    if (found) { setRefusal(found); return }
                    void act(() => ticketsApi.move(t.id, moveTo!, note))
                  }}>
                  Move
                </Button>
                <p className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">Its notes go with it.</p>
              </div>
            </div>
          )}

          {panel === 'triage' && (
            <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${WORK_BOX}`}>
              <ChoiceRow
                legend="Why?"
                layout="wrap"
                options={TRIAGE_REASONS.map((r) => ({ value: r, label: TRIAGE_REASON_LABEL[r] }))}
                value={reason}
                onChange={(r) => { setReason(r); if (r !== 'belongs_to_other_team') setSuggested(null) }}
              />
              {reason === 'belongs_to_other_team' && (
                <ChoiceRow
                  legend="Which team?"
                  layout="wrap"
                  options={queues.filter((q) => q.kind !== 'master_triage').map((q) => ({ value: q.id, label: teamLabel(q.name) }))}
                  value={suggested}
                  onChange={setSuggested}
                />
              )}
              <Field label="Note for the Masters (optional)">
                {(f) => (
                  <>
                    <Textarea rows={2} value={upNote} onChange={(e) => { setUpNote(e.target.value); setRefusal(null) }} {...f} />
                    <SensitiveWarning text={upNote} refusal={refusal?.field === 'note' ? refusal : null} />
                  </>
                )}
              </Field>
              <div className="mt-2">
                <Button variant="primary" loading={busy}
                  disabled={!reason || (reason === 'belongs_to_other_team' && !suggested) || busy}
                  onClick={() => {
                    const note = upNote.trim()
                    const found = note ? refuse({ note }) : null
                    if (found) { setRefusal(found); return }
                    void act(() => ticketsApi.sendToTriage(t.id, { reason: reason!, suggestedTeamId: suggested, note }))
                  }}>
                  Send up
                </Button>
              </div>
            </div>
          )}

          {panel === 'assign' && (
            <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${WORK_BOX}`}>
              <ChoiceRow
                legend="Give it to"
                layout="wrap"
                options={members.filter((m) => m.can_work && !m.disabled).map((m) => ({ value: m.user_id, label: m.name || 'Someone' }))}
                value={assignee}
                onChange={setAssignee}
              />
              {members.length === 0 && <p className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">Loading the team…</p>}
              <div className="mt-2">
                <Button variant="primary" disabled={!assignee || busy} loading={busy}
                  onClick={() => void act(() => ticketsApi.assign(t.id, assignee!))}>
                  Assign
                </Button>
              </div>
            </div>
          )}

          {panel === 'resolve' && (
            <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${WORK_BOX}`}>
              <Field label="Tell them what was done.">
                {(f) => (
                  <>
                    <Textarea rows={3} value={resolution}
                      onChange={(e) => { setResolution(e.target.value); setRefusal(null) }} {...f} />
                    <SensitiveWarning text={resolution} refusal={refusal?.field === 'reply' ? refusal : null} />
                  </>
                )}
              </Field>
              <div className="mt-2">
                <Button variant="primary" icon="check" disabled={!resolution.trim() || busy} loading={busy}
                  onClick={() => {
                    const reply = resolution.trim()
                    const found = refuse({ reply })
                    if (found) { setRefusal(found); return }
                    void act(async () => { const out = await ticketsApi.resolve(t.id, reply); setResolution(''); return out })
                  }}>
                  Resolve with this reply
                </Button>
              </div>
            </div>
          )}

          {panel === 'category' && (
            <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${WORK_BOX}`}>
              <ChoiceRow
                legend="The kind of ticket"
                options={TICKET_CATEGORIES.map((c) => ({ value: c, label: TICKET_CATEGORY_LABEL[c] }))}
                value={category ?? t.category}
                onChange={setCategory}
              />
              <div className="mt-2">
                <Button variant="primary" disabled={!category || category === t.category || busy} loading={busy}
                  onClick={() => void act(() => ticketsApi.setCategory(t.id, category!))}>
                  Change
                </Button>
              </div>
            </div>
          )}

          <TicketTimeline ticket={t} className="mt-6" />

          {can('reply') && (
            <div ref={composerRef} className={`mt-6 ${WORK_BOX}`} data-tour="ticket-composer">
              {works && (
                <SegmentedControl
                  className="mb-3 max-[30rem]:[&>button]:min-h-[var(--ds-size-touch)]"
                  ariaLabel="Reply or internal note"
                  options={[
                    { value: 'reply', label: raiserFirst ? `Reply to ${raiserFirst}` : 'Reply' },
                    { value: 'note', label: 'Internal note' },
                  ]}
                  value={mode}
                  onChange={(v) => setMode(v as 'reply' | 'note')}
                />
              )}
              {/* The switch above is the box's label for someone who works the
                  ticket; the raiser, who has no switch, gets a visible label. */}
              {works ? (
                <Textarea
                  aria-label={mode === 'note' ? 'Internal note text' : 'Reply text'}
                  placeholder={placeholder}
                  rows={3}
                  value={text}
                  onChange={(e) => { setText(e.target.value); setRefusal(null) }}
                  className={composerTint}
                />
              ) : (
                <Field label="Your reply">
                  {(f) => (
                    <Textarea
                      placeholder={placeholder}
                      rows={3}
                      value={text}
                      onChange={(e) => { setText(e.target.value); setRefusal(null) }}
                      {...f}
                    />
                  )}
                </Field>
              )}
              {/* The standing patient-info line is the one beside Send, below;
                  this keeps the live check and the refusal under the box. */}
              <SensitiveWarning
                text={text}
                refusal={refusal && refusal.field === 'body' ? refusal : null}
                standing={false}
              />
              {mode === 'reply' && can('ask_raiser') && (
                <Checkbox
                  className="mt-3"
                  label={`Ask ${raiserFirst || 'them'} a question (waits for their answer)`}
                  checked={askRaiser}
                  onChange={(e) => setAskRaiser(e.target.checked)}
                />
              )}
              {t.status === 'resolved' && (
                <p className="mt-2 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">Replying reopens it.</p>
              )}
              {/* The patient-info line, always showing, beside Send, with the
                  standard's 24 between the box and the action row. */}
              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="flex min-w-50 flex-1 items-center gap-1.5 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">
                  <Icon name="shield" size="sm" />
                  <span>{STANDING_LINE}</span>
                </p>
                <Button variant="primary" icon={mode === 'note' ? 'note' : 'send'} disabled={!text.trim() || busy} loading={busy}
                  onClick={() => void sendText()} className="max-[30rem]:min-h-[var(--ds-size-phoneTap)]">
                  {mode === 'note' ? 'Add note' : 'Send'}
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <Skeleton rows={3} rowHeight="var(--row-h)" className="mt-4" />
      )}
    </article>
  )
}
