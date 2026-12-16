import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useInRouterContext, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useToast } from '../ui/Toast'
import { api } from './api'
import { ticketsApi, type TicketSummary } from './ticketsApi'
import { foldNotifications, notificationLink, type ToastItem } from './deepLinks'
import type { MessageIntent } from '../ui/statusIntent'
import {
  TICKET_CATEGORY_LABEL, isTicketNotification, teamLabel, ticketNotificationText, ticketNumberText,
} from './tickets'
import type { AppNotification, TicketCategory } from './types'
import { NotificationsContext } from './useNotifications'

/**
 * Surfaces outcomes that happened while the user was elsewhere.
 *
 * A change request is submitted by one person and decided by another, often
 * days later; a ticket is answered by a team the raiser never sees. Without
 * this, the submitter could only learn the outcome by re-opening the page
 * and re-reading their own rows.
 *
 * Polled rather than pushed. A websocket or SSE connection would mean a
 * long-lived connection per signed-in tab against a single small API
 * instance, to deliver a handful of messages a day; a request a minute is far
 * cheaper for the same practical latency on something nobody is waiting on.
 * `GET /tickets/summary` rides the same timer: the For me count behind the
 * Tickets badge.
 *
 * The server is the source of truth throughout. This never decides on its own
 * that a notification is finished: it shows what the server returns and
 * removes what it stops returning, so a dismissal on a clinic desktop is
 * reflected on the laptop at the next poll.
 *
 * Every toast opens what it announces: its action navigates there through
 * `lib/deepLinks.ts` and dismisses it. Two or more new tickets for one queue
 * fold into one toast; a `quiet` row
 * (a lead-less All staff) reaches the bell and For me without a pop-up.
 */

/** Matches nothing on the server -- it is purely how often we ask. */
const POLL_MS = 60_000

/** The least time between two `GET /tickets/summary` requests from one tab. */
const SUMMARY_MIN_MS = 60_000

/**
 * How many pop-ups are allowed on screen at once. The stack is fixed to the
 * bottom-right corner, so this is really "how much of that corner may be
 * covered". Capping here rather than inside Toast keeps the visible set a
 * pure function of the server's lists.
 */
const MAX_TOASTS = 3

const noteKey = (id: number) => `notification:${id}`

/** One empty list, so clearing it twice is no change at all. */
const NO_ROWS: readonly AppNotification[] = []

/** The same rows, in the same states, as the last poll's. */
const sameRows = (a: readonly AppNotification[], b: readonly AppNotification[]) =>
  a.length === b.length && a.every((n, i) => n.id === b[i].id && n.dismissed_at === b[i].dismissed_at)

export interface RenderedNotification {
  intent: MessageIntent
  title: string
  body?: string
  /** The whole sentence, as the bell prints it on one line. */
  sentence: string
}

/**
 * `payload.category` on a ticket-sourced `phi_removed` notice: read
 * defensively, falling back to the wire value for a category this client's
 * label map does not recognize.
 */
function ticketCategoryLabel(payload: AppNotification['payload']): string | undefined {
  const raw = (payload as Record<string, unknown>).category
  if (typeof raw !== 'string' || !raw) return undefined
  return TICKET_CATEGORY_LABEL[raw as TicketCategory] ?? raw
}

const withSentence = (r: Omit<RenderedNotification, 'sentence'>): RenderedNotification => ({
  ...r, sentence: r.body ? `${r.title}: ${r.body}` : r.title,
})

/**
 * How one notification reads, as a toast and on a bell row, or null if this
 * client has no copy for it. Returning null rather than guessing matters: a
 * type this client has no copy for (a newer server, mid-deploy) must not
 * reach the screen as an empty toast.
 */
// oxlint-disable-next-line react/only-export-components -- a plain function, shared with the bell (components/NotificationBell.tsx) so both print one sentence per type
export function describeNotification(notification: AppNotification): RenderedNotification | null {
  const { type, payload } = notification

  if (isTicketNotification(notification)) {
    const text = ticketNotificationText(notification)
    return text ? { intent: text.intent, title: text.title, body: text.body, sentence: text.sentence } : null
  }

  if (type === 'security_alert') {
    // The server writes the sentence and this shows
    // it. `caution` rather than `negative`: most of these announce a
    // legitimate action by a colleague.
    const summary = (payload.summary ?? '').trim()
    return withSentence({ intent: 'caution', title: 'Security alert', body: summary || undefined })
  }

  if (type === 'phi_removed') {
    // Never the matched text -- only which field, whose office, and which rule
    // labels. No field_label means the volume-capped "N more items" notice.
    if (!payload.field_label) {
      const count = payload.count ?? 0
      return withSentence({
        intent: 'caution',
        title: 'Removed: it looked like patient information',
        body: `${count} more item${count === 1 ? '' : 's'} were removed.`,
      })
    }
    const category = ticketCategoryLabel(payload)
    const numbered = typeof payload.number === 'number' ? ticketNumberText(payload.number) : ''
    const where = payload.office_name
      ? payload.office_name
      : numbered
        ? `ticket ${numbered}${category ? ` (${category})` : ''}`
        : payload.ticket_filed
          ? `your ticket filed ${payload.ticket_filed}${category ? ` (${category})` : ''}`
          : ''
    const label = (payload.labels ?? [])[0]
    return withSentence({
      intent: 'caution',
      title: 'Removed: it looked like patient information',
      body: [`${payload.field_label}${where ? ` on ${where}` : ''}`, label].filter(Boolean).join(' — '),
    })
  }

  if (type !== 'change_request_approved' && type !== 'change_request_rejected') return null

  const approved = type === 'change_request_approved'
  const offices = payload.offices ?? []
  const total = payload.office_count ?? offices.length
  // The server names at most five offices but counts them all.
  const hidden = Math.max(0, total - offices.length)
  const where = offices.length ? offices.join(', ') + (hidden ? ` and ${hidden} more` : '') : ''
  const reason = (payload.reason ?? '').trim()
  const parts = [where, reason].filter(Boolean)
  return withSentence({
    // A rejection is the one the user has to act on; `negative` gives the
    // Toast its role="alert".
    intent: approved ? 'positive' : 'negative',
    title: approved ? 'Your update request was approved' : 'Your update request was rejected',
    body: parts.length ? parts.join(' — ') : undefined,
  })
}

/** The label of a notification's Open action: "Open #42" for a ticket,
 *  "Open" for the rest. */
function openLabel(n: AppNotification): string {
  if (isTicketNotification(n) && n.type !== 'team_access_changed' && typeof n.payload.number === 'number') {
    return `Open ${ticketNumberText(n.payload.number)}`
  }
  return 'Open'
}

/** Hands the router's `navigate` up to the provider. Rendered only inside a
 *  router, so the provider itself never calls `useNavigate` where there is
 *  none (the `/ui-shell` fixture mounts it outside its router). */
function NavigateBridge({ onReady }: { onReady: (go: ((to: string) => void) | null) => void }) {
  const navigate = useNavigate()
  useEffect(() => {
    onReady((to: string) => { void navigate(to) })
    return () => onReady(null)
  }, [navigate, onReady])
  return null
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session, profile, refreshProfile } = useAuth()
  const { toast, closeToast } = useToast()
  const [summary, setSummary] = useState<TicketSummary | null>(null)
  const [undismissed, setUndismissed] = useState(0)
  /** The last poll's rows, shared for the Tickets page's unread dots. */
  const [notifications, setNotifications] = useState<readonly AppNotification[]>(NO_ROWS)
  const inRouter = useInRouterContext()
  const navigateRef = useRef<((to: string) => void) | null>(null)
  const go = useCallback((to: string) => { navigateRef.current?.(to) }, [])
  const setNavigate = useCallback((nav: ((to: string) => void) | null) => { navigateRef.current = nav }, [])
  // Both, not just the session: a session whose profile has not arrived is one
  // this app does not yet consider signed in.
  const signedIn = Boolean(session && profile)

  /** Toast keys currently rendered by this provider. */
  const shown = useRef<Set<string>>(new Set())
  /** Notices the bell closed: still on the server, not shown again until
   *  the server stops listing them (then they are forgotten). */
  const hushed = useRef<Set<string>>(new Set())
  /** Dismiss requests in flight, so a double-click sends one, not two. */
  const dismissing = useRef<Set<string>>(new Set())
  /** Guards against a focus event landing on top of a slow poll. */
  const polling = useRef(false)
  /** `team_access_changed` ids already seen, so only a new one refetches /me. */
  const accessSeen = useRef<Set<number> | null>(null)

  /** Dismissed first on screen, then on the server; a failure leaves the row
   *  undismissed there, and the next poll re-shows it -- the honest state. */
  const release = useCallback(async (key: string, send: () => Promise<unknown>) => {
    if (dismissing.current.has(key)) return
    dismissing.current.add(key)
    shown.current.delete(key)
    try {
      await send()
    } catch {
      // Nothing is reported: a failure toast every time the network blips
      // would be worse than the silence.
    } finally {
      dismissing.current.delete(key)
    }
  }, [])

  /**
   * `GET /tickets/summary` is slow (several seconds), so this tab asks for
   * it at most once per SUMMARY_MIN_MS: the poll, a return to the tab and
   * every explicit refresh() (the bell, a ticket being read) share one
   * request in flight, and inside the window they reuse the last answer.
   * Without this, every window focus would send one. Per tab, in memory:
   * nothing is stored.
   */
  const summaryAt = useRef(0)
  const summaryInFlight = useRef<Promise<TicketSummary | null> | null>(null)
  const lastSummary = useRef<TicketSummary | null>(null)
  const summaryGeneration = useRef(0)
  const readSummary = useCallback((background = false): Promise<TicketSummary | null> => {
    if (summaryInFlight.current) return summaryInFlight.current
    const now = Date.now()
    if (summaryAt.current !== 0 && now - summaryAt.current < SUMMARY_MIN_MS) {
      return Promise.resolve(lastSummary.current)
    }
    summaryAt.current = now
    // A request that outlives a sign-out answers nobody: the next account
    // never sees the last one's counts.
    const generation = summaryGeneration.current
    const request: Promise<TicketSummary | null> = ticketsApi.summary({ background })
      .then((sum) => {
        if (generation !== summaryGeneration.current) return null
        lastSummary.current = sum
        return sum
      })
      .catch(() => null)
      .finally(() => { if (summaryInFlight.current === request) summaryInFlight.current = null })
    summaryInFlight.current = request
    return request
  }, [])

  /** `background`: the timer's poll, not a person. Its two reads carry the
   *  background header, so the API's 60-minute idle sign-out is not reset by
   *  an open tab nobody touches (a return to the tab or an explicit refresh
   *  still counts). */
  const refresh = useCallback(async (background = false) => {
    if (polling.current) return
    polling.current = true
    try {
      const [rows, sum] = await Promise.all([
        api.listNotifications({ background }),
        readSummary(background),
      ])
      setUndismissed(rows.filter((n) => n.dismissed_at === null).length)
      // Only a real change re-renders the readers (the Tickets page): the same
      // rows on every quiet poll keep the array they already hold.
      setNotifications((prev) => (sameRows(prev, rows) ? prev : rows))
      if (sum) setSummary(sum)

      // A team change reaches the person's own /me at
      // once, so what the menus offer follows it. Not for rows already there
      // at sign-in -- /me was read then.
      const access = rows.filter((n) => n.type === 'team_access_changed').map((n) => n.id)
      if (accessSeen.current !== null && access.some((id) => !accessSeen.current!.has(id))) {
        void refreshProfile()
      }
      accessSeen.current = new Set([...(accessSeen.current ?? []), ...access])

      type Pop = { key: string; intent: MessageIntent; title: string; body?: string; href: string | null;
        label: string; send: () => Promise<unknown> }
      const pops: Pop[] = []
      for (const item of foldNotifications(rows) as ToastItem[]) {
        if (item.kind === 'fold') {
          pops.push({
            key: item.key, intent: 'info', title: `${item.count} new in ${teamLabel(item.teamName)}`,
            href: item.link, label: 'Open', send: () => ticketsApi.dismissMany(item.ids),
          })
          continue
        }
        const n = item.notification
        const rendered = describeNotification(n)
        if (!rendered) continue
        pops.push({
          key: noteKey(n.id), intent: rendered.intent, title: rendered.title, body: rendered.body,
          href: notificationLink(n), label: openLabel(n), send: () => api.dismissNotification(n.id),
        })
      }
      const listed = new Set(pops.map((p) => p.key))
      for (const key of [...hushed.current]) if (!listed.has(key)) hushed.current.delete(key)
      // The sample (vite --mode sample) opens quietly: the bell keeps its
      // count, and nothing pops up over the page a visitor came to see.
      const visible = import.meta.env.MODE === 'sample' || import.meta.env.MODE === 'demo' ? [] : pops.filter((p) => !hushed.current.has(p.key)).slice(0, MAX_TOASTS)
      const visibleKeys = new Set(visible.map((p) => p.key))

      // Anything we are showing that the server no longer lists is finished --
      // closed rather than dismissed, so this does not report it back twice.
      for (const key of [...shown.current]) {
        if (!visibleKeys.has(key)) {
          closeToast(key)
          shown.current.delete(key)
        }
      }

      for (const p of visible) {
        const href = inRouter ? p.href : null
        // Re-announced on every poll on purpose: a keyed toast already on
        // screen is updated in place.
        toast({
          intent: p.intent,
          title: p.title,
          body: p.body,
          persistent: true,
          dedupeKey: p.key,
          onClose: () => {
            void release(p.key, p.send)
          },
          ...(href ? {
            action: {
              label: p.label,
              // Opening it navigates and dismisses it.
              onClick: () => {
                closeToast(p.key)
                void release(p.key, p.send)
                go(href)
              },
            },
          } : {}),
        })
        shown.current.add(p.key)
      }
    } catch {
      // A failed poll leaves the last known state on screen. Retrying in a
      // minute is the whole recovery strategy.
    } finally {
      polling.current = false
    }
  }, [toast, closeToast, release, inRouter, go, refreshProfile, readSummary])

  useEffect(() => {
    if (!signedIn) {
      // Sign-out clears our toasts: another account's outcomes must not stay
      // on screen over the login form on a shared clinic workstation.
      for (const key of [...shown.current]) closeToast(key)
      shown.current.clear()
      accessSeen.current = null
      // oxlint-disable-next-line react/set-state-in-effect -- clears local UI state as part of the sign-out cleanup this effect performs against the toast system, not a render-time derivation
      setSummary(null)
      lastSummary.current = null
      summaryAt.current = 0
      summaryInFlight.current = null
      summaryGeneration.current += 1
      setUndismissed(0)
      setNotifications(NO_ROWS)
      return
    }

    void refresh()

    const timer = window.setInterval(() => void refresh(true), POLL_MS)
    // Coming back to the tab is when a decision made in the last hour is worth
    // catching up on. Not `visibilitychange`: a tab left visible on a second
    // monitor never fires it.
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [signedIn, refresh, closeToast])

  // One function for the life of the provider: a reader that lists
  // `refresh` among its effect's dependencies (a ticket marking itself seen)
  // must not re-run because a poll landed.
  const hushToasts = useCallback(() => {
    for (const key of [...shown.current]) {
      closeToast(key)
      hushed.current.add(key)
      shown.current.delete(key)
    }
  }, [closeToast])
  const refreshNow = useCallback(() => { void refresh() }, [refresh])
  const value = {
    forMe: summary?.for_me ?? 0,
    unread: undismissed,
    summary,
    notifications,
    hushToasts,
    refresh: refreshNow,
  }

  return (
    <NotificationsContext.Provider value={value}>
      {inRouter && <NavigateBridge onReady={setNavigate} />}
      {children}
    </NotificationsContext.Provider>
  )
}
