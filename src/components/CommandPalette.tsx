import {
  useContext, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { PaletteContext } from '../lib/palette'
import { TRIAGE_LINK } from '../lib/deepLinks'
import { ticketNumberOf } from '../lib/ticketsApi'
import type { Office } from '../lib/types'
import { AuthContext } from '../auth/authContext'
import { actingRole } from '../auth/authAccess'
import { docLevelFor, docShelfOptions } from '../lib/docs'
import { DOCS_MANIFEST } from '../lib/docsSource'
import Icon, { type IconName } from '../ui/Icon'
import { DOCS_ROUTE, type NavEntry } from './navEntries'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
  'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

const DEBOUNCE_MS = 150
const MAX_PROVIDERS = 6

/** The most job aids the GUIDES group lists for one query. */
const MAX_GUIDES = 6

function defaultSearchProviders(query: string): Promise<Office[]> {
  return api.listOffices({ name: query, search_field: 'provider_name', limit: MAX_PROVIDERS }).then((p) => p.rows)
}

/** One selectable row: a provider, "Request an update...", a page action, or a destination. */
interface Option {
  id: string
  icon?: IconName
  label: string
  meta?: string
  run: () => void
}

/**
 * One row of the GUIDES group: a job aid, and where it opens.
 *
 * A route rather than a callback, because that is what every entry in this
 * group is -- a place in the app, not an action on the current page.
 */
export interface GuideOption {
  id: string
  label: string
  meta?: string
  to: string
}

interface Props {
  open: boolean
  onClose: () => void
  /** The destinations this account may jump to (AppShell passes its role-filtered `visible`). */
  destinations: NavEntry[]
  /** Provider lookup; the default hits the API. Injected by the gallery and the tests. */
  searchProviders?: (query: string) => Promise<Office[]>
  /**
   * The GUIDES group's rows. Defaults to this account's shelf
   * (`docShelfOptions`); the gallery and the tests inject their own.
   */
  guides?: GuideOption[]
  /**
   * The ticket rows: "Ask or report", "#42", and for Masters "Master triage"
   * and "Teams". Without `ask`, "Ask or report" is not offered. `openNumber`
   * opens a ticket by its number through router state, never the address.
   */
  tickets?: { master: boolean; ask?: () => void; openNumber: (n: number) => void }
}

/**
 * One row. Never focusable -- the cursor lives in the input via
 * aria-activedescendant, and the row's own index carries it, exactly as
 * ui/SearchSelect's options do.
 */
function OptionRow({
  option, index, active, baseId, onHover, onSelect,
}: {
  option: Option
  index: number
  active: number
  baseId: string
  onHover: (i: number) => void
  onSelect: () => void
}) {
  const isActive = index === active
  return (
    <div
      role="option"
      id={`${baseId}-opt-${index}`}
      aria-selected={isActive}
      data-active={isActive}
      onMouseEnter={() => onHover(index)}
      onClick={onSelect}
      className={`flex h-9 cursor-pointer items-center gap-2.5 px-3 text-[length:var(--fs-14)] ${
        isActive ? 'bg-[var(--surface-2)]' : ''
      }`}
    >
      {option.icon && <Icon name={option.icon} size="sm" className="shrink-0 text-[var(--muted)]" />}
      <span className="min-w-0 flex-1 truncate text-[var(--ink)]">{option.label}</span>
      {option.meta && <span className="byline max-w-[45%] shrink-0 truncate">{option.meta}</span>}
    </div>
  )
}

/**
 * The (Cmd/Ctrl)+K command palette: jump to a
 * provider, start a change request on one, run the current page's actions, jump
 * to a destination, or open a guide -- one query box, one flat keyboard cursor.
 *
 * Portalled and modal, mirroring ui/Drawer's shape (focus trap, scroll lock,
 * Escape stopped at the panel) but bespoke rather than built on Drawer: rows
 * are never focusable, so the Tab trap has exactly one node to hold, and the
 * list follows a query instead of framing static children.
 */
export default function CommandPalette({
  open, onClose, destinations, searchProviders, guides, tickets,
}: Props) {
  // Read null-safe rather than through useAuth: the palette also renders in
  // the gallery and in tests with no account, where the shelf is Lite's.
  const auth = useContext(AuthContext)
  const role = actingRole(auth?.profile)
  const shelf = useMemo(() => docShelfOptions(DOCS_MANIFEST, docLevelFor(role)), [role])
  const guideList = guides ?? shelf
  const [query, setQuery] = useState('')
  const [providers, setProviders] = useState<Office[]>([])
  const [providersLoading, setProvidersLoading] = useState(false)
  const [active, setActive] = useState(0)

  const baseId = useId()
  const listboxId = `${baseId}-listbox`
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const requestIdRef = useRef(0)
  const navigate = useNavigate()
  const page = useContext(PaletteContext).current

  // Read through a ref so a caller's inline lookup (the gallery injects one)
  // doesn't restart the debounce on every unrelated render -- the same reason
  // Drawer keeps onCloseRef.
  const searchProvidersRef = useRef(searchProviders)
  useEffect(() => { searchProvidersRef.current = searchProviders }, [searchProviders])

  // Open: fresh query and cursor, remember what to hand focus back to, lock
  // the page behind it, focus the input. Close: hand focus back if it is
  // still inside the panel or on <body> -- exactly the modal Drawer's rule.
  useEffect(() => {
    if (!open) return
    // oxlint-disable-next-line react/set-state-in-effect -- start every opening of the palette from a clean query and cursor
    setQuery('')
    setActive(0)
    const restore = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    inputRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      const activeEl = document.activeElement
      const stillInside = panel?.contains(activeEl) ?? false
      if (stillInside || activeEl === document.body || activeEl === null) restore?.focus()
    }
  }, [open])

  // The provider lookup: debounced 150ms, latest-wins via a request counter
  // so a slow response for an earlier query can never overwrite a later one.
  useEffect(() => {
    const q = query.trim()
    // A ticket number ("#42") is a ticket, not a provider: nothing is sent.
    if (!q || (tickets && ticketNumberOf(q) !== null)) {
      // oxlint-disable-next-line react/set-state-in-effect -- clear stale rows when the query is emptied
      setProviders([])
      setProvidersLoading(false)
      return
    }
    // oxlint-disable-next-line react/set-state-in-effect -- drop stale rows and show the loading hint the moment a new query starts
    setProviders([])
    setProvidersLoading(true)
    const timer = setTimeout(() => {
      const lookup = searchProvidersRef.current ?? defaultSearchProviders
      const myId = ++requestIdRef.current
      lookup(q)
        .then((rows) => {
          if (requestIdRef.current !== myId) return
          setProviders(rows)
          setProvidersLoading(false)
        })
        .catch(() => {
          if (requestIdRef.current !== myId) return
          setProviders([])
          setProvidersLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query, tickets])

  const q = query.trim()
  const ticketNumber = tickets ? ticketNumberOf(q) : null

  const providerOptions: Option[] = q && ticketNumber === null
    ? providers.slice(0, MAX_PROVIDERS).map((o): Option => ({
      id: `provider-${o.id}`,
      icon: 'building',
      label: o.provider_name,
      meta: [o.specialty, o.location].filter(Boolean).join(' · '),
      run: () => {
        if (page.openRecord) page.openRecord(o)
        else navigate(`/offices/${o.id}`)
        onClose()
      },
    }))
    : []

  const actionOptions: Option[] = []
  if (tickets && ticketNumber !== null) {
    actionOptions.push({
      id: 'ticket-number',
      icon: 'life-buoy',
      label: `Open ticket #${ticketNumber}`,
      run: () => { tickets.openNumber(ticketNumber); onClose() },
    })
  }
  if (providers.length > 0) {
    const first = providers[0]
    actionOptions.push({
      id: 'request-update',
      icon: 'pencil',
      label: 'Suggest a change…',
      meta: first.provider_name,
      run: () => {
        if (page.requestUpdate) page.requestUpdate(first)
        else navigate(`/offices/${first.id}`)
        onClose()
      },
    })
  }
  for (const action of page.actions ?? []) {
    actionOptions.push({
      id: `action-${action.id}`,
      icon: action.icon,
      label: action.label,
      run: () => { action.run(); onClose() },
    })
  }
  const ql = q.toLowerCase()
  for (const entry of destinations) {
    // A destination GUIDES already carries is not repeated here: two rows to
    // one place is the defect, not the courtesy.
    if (guideList.some((guide) => guide.to === entry.to)) continue
    if (q && !entry.label.toLowerCase().includes(ql)) continue
    actionOptions.push({
      id: `dest-${entry.to}`,
      icon: entry.icon,
      label: `Go to ${entry.label}`,
      run: () => { navigate(entry.to); onClose() },
    })
  }

  // The ticket rows after the destinations, so the palette still opens on
  // "Go to ..." ("Ask or report", and for Masters "Master triage" and
  // "Teams").
  if (tickets) {
    const { ask } = tickets
    const ticketRows: Option[] = [
      ...(ask ? [{ id: 'ask', icon: 'life-buoy' as IconName, label: 'Ask or report', run: () => { ask(); onClose() } }] : []),
      ...(tickets.master ? [
        { id: 'triage', icon: 'shield' as IconName, label: 'Master triage', run: () => { navigate(TRIAGE_LINK); onClose() } },
        { id: 'teams', icon: 'users' as IconName, label: 'Teams', run: () => { navigate('/master?tab=teams'); onClose() } },
      ] : []),
    ]
    for (const row of ticketRows) {
      if (q && ticketNumber === null && !row.label.toLowerCase().includes(ql)) continue
      if (ticketNumber !== null) continue
      actionOptions.push(row)
    }
  }

  /* GUIDES, last: the group is reference material, and putting it above the
     destinations would make a guide the row Enter opens the moment the palette
     appears. Only for a query -- with none, "Go to Guides" above stands for
     the whole shelf rather than forty rows under it -- and only where the
     shell offers Guides at all (it is in `destinations`). */
  const guidesOffered = destinations.some((entry) => entry.to === DOCS_ROUTE)
  const guideOptions: Option[] = !guidesOffered || !q || ticketNumber !== null ? [] : guideList
    .filter((guide) => guide.label.toLowerCase().includes(ql))
    .slice(0, MAX_GUIDES)
    .map((guide): Option => ({
      id: `guide-${guide.id}`,
      icon: 'file-text',
      label: guide.label,
      meta: guide.meta,
      run: () => { navigate(guide.to); onClose() },
    }))

  const options = [...providerOptions, ...actionOptions, ...guideOptions]
  /* The keyboard cursor must not point at a row that just disappeared, so a
     new set of rows starts it at the top. Reset during render (React's
     "adjust state when a prop changes" pattern), not in an effect: an effect
     runs a beat after the new rows are drawn, and a hover in that beat (a
     person's mouse already over the list, or a test under load) would be
     undone by the late reset, so Enter would open the first row instead of
     the hovered one. */
  const optionIds = options.map((o) => o.id).join('\n')
  const [cursorRows, setCursorRows] = useState(optionIds)
  if (cursorRows !== optionIds) {
    setCursorRows(optionIds)
    setActive(0)
  }

  useEffect(() => {
    if (!open) return
    const row = listRef.current?.querySelector('[data-active="true"]')
    // jsdom (the test environment) has no scrollIntoView; real browsers do.
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])

  /* The rows arrive one step behind the panel: the opening frame draws the
     frame, the query box and its focus (and starts the entry motion), and the
     rows -- each with its icon -- render right after, in a deferred pass React
     can split across frames. Drawing all of it in the click's own frame drops
     a frame on every opening. */
  const rowsShown = useDeferredValue(open)

  const activeId = rowsShown && options[active] ? `${baseId}-opt-${active}` : undefined

  const onDialogKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActive((i) => (options.length ? (i + 1) % options.length : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        setActive((i) => (options.length ? (i - 1 + options.length) % options.length : 0))
        break
      case 'Home':
        e.preventDefault()
        setActive(0)
        break
      case 'End':
        e.preventDefault()
        setActive(Math.max(0, options.length - 1))
        break
      case 'Enter':
        e.preventDefault()
        options[active]?.run()
        break
      case 'Escape':
        // Stopped here, not left to bubble to <body> -- otherwise a non-modal
        // record Drawer's own Escape listener would peel it too.
        e.stopPropagation()
        onClose()
        break
      case 'Tab': {
        // The input is the only focusable node in the panel, so this walk
        // (identical to Drawer's) always lands Tab back on it.
        const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
        if (!nodes || nodes.length === 0) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
        break
      }
    }
  }

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
      <div className="absolute inset-0 bg-[var(--backdrop)]" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search or jump"
        onKeyDown={onDialogKeyDown}
        className="relative flex max-h-[min(70vh,32rem)] w-[min(30rem,calc(100vw-2rem))] flex-col overflow-hidden
          rounded-[var(--r-l)] border border-[var(--line)] bg-[var(--surface-2)]
          shadow-[var(--shadow-l)] enter-overlay"
      >
        <div className="focus-ring-within-inset flex h-12 items-center gap-2 border-b border-[var(--line)] px-3">
          <Icon name="search" size="md" className="text-[var(--muted)]" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label="Search offices or jump to a page"
            placeholder="Go to an office or a page"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[length:var(--fs-17)] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>

        <div id={listboxId} role="listbox" aria-label="Results" ref={listRef} className="flex-1 overflow-y-auto py-1.5">
          {rowsShown && q && ticketNumber === null && (
            <>
              <div role="presentation" className="lbl px-3 pt-2 pb-1">Offices</div>
              {providersLoading && providers.length === 0 && (
                <p className="hint px-3 py-2">Searching…</p>
              )}
              {!providersLoading && providers.length === 0 && (
                <p className="hint px-3 py-2">No offices match “{q}”.</p>
              )}
              {providerOptions.map((opt, i) => (
                <OptionRow
                  key={opt.id}
                  option={opt}
                  index={i}
                  active={active}
                  baseId={baseId}
                  onHover={setActive}
                  onSelect={opt.run}
                />
              ))}
            </>
          )}
          {rowsShown && actionOptions.length > 0 && (
            <>
              <div role="presentation" className="lbl px-3 pt-2 pb-1">Actions</div>
              {actionOptions.map((opt, i) => (
                <OptionRow
                  key={opt.id}
                  option={opt}
                  index={providerOptions.length + i}
                  active={active}
                  baseId={baseId}
                  onHover={setActive}
                  onSelect={opt.run}
                />
              ))}
            </>
          )}
          {/* Absent rather than empty when the query matches no guide -- a
              heading over nothing says the shelf is bare when it is only the
              query that is. */}
          {rowsShown && guideOptions.length > 0 && (
            <>
              <div role="presentation" className="lbl px-3 pt-2 pb-1">Guides</div>
              {guideOptions.map((opt, i) => (
                <OptionRow
                  key={opt.id}
                  option={opt}
                  index={providerOptions.length + actionOptions.length + i}
                  active={active}
                  baseId={baseId}
                  onHover={setActive}
                  onSelect={opt.run}
                />
              ))}
            </>
          )}
        </div>

        <div className="byline flex h-9 items-center gap-3 border-t border-[var(--line)] px-3">
          <span><span className="kbd">↑↓</span> navigate</span> <span aria-hidden="true">·</span>
          <span><span className="kbd">↵</span> open</span> <span aria-hidden="true">·</span>
          <span><span className="kbd">esc</span> close</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
