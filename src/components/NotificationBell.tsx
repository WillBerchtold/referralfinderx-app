import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { ticketsApi, BELL_PAGE } from '../lib/ticketsApi'
import { notificationLink } from '../lib/deepLinks'
import { describeNotification } from '../lib/NotificationsProvider'
import { useNotifications } from '../lib/useNotifications'
import { ticketNumberText, ticketTime, ticketTimestamp } from '../lib/tickets'
import type { AppNotification } from '../lib/types'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import Popover from '../ui/Popover'
import Skeleton from '../ui/Skeleton'

/**
 * The bell: in the top bar on a computer and on a phone, the round `.iconbtn` with
 * its `.badge` count.
 *
 * It lists the last 30 days, read and unread, newest first, each row with
 * its sentence, time and Open, plus Mark all read. It reads `GET /notifications?
 * include_dismissed=true&since_days=30` 100 rows at a time and pages back
 * with `before_id`. `dismissed_at` keeps meaning "read". A pop-up closed is
 * never lost: it is here.
 *
 * The panel is the pop-over (shell.css): a `.pop-h` heading, rows on
 * the `.opt` measure (42 tall, 6 by 12 in, 12 corners, the 14 size, a 12
 * muted second line) and a `.pop-foot`.
 */

/** One row's box: the `.opt` measure, without making the row a button. */
const ROW = 'flex min-h-10.5 items-start gap-2.5 rounded-[var(--r-s)] px-3 py-1.5 text-[length:var(--fs-14)]'
/** The unread dot. Unread is a dot and a word; read is the word alone. */
const DOT = 'mt-2 h-1.5 w-1.5 shrink-0 rounded-[var(--r-pill)]'
/** The second line: `.opt small`. */
const SMALL = 'block text-[length:var(--fs-12)] text-[var(--muted)]'

export default function NotificationBell() {
  const { unread, refresh, hushToasts } = useNotifications()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [more, setMore] = useState(false)

  const load = useCallback(async (beforeId?: number) => {
    setLoading(true)
    setFailed(false)
    try {
      const page = await ticketsApi.bell(beforeId)
      setRows((prev) => (beforeId === undefined ? page : [...prev, ...page]))
      setMore(page.length >= BELL_PAGE)
    } catch {
      // The server's own words never reach the screen; one plain sentence does.
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  const toggle = () => {
    if (!open) {
      hushToasts?.()
      void load()
    }
    setOpen(!open)
  }

  const openRow = (n: AppNotification) => {
    const href = notificationLink(n)
    if (n.dismissed_at === null) {
      void api.dismissNotification(n.id).catch(() => {}).finally(refresh)
      setRows((prev) => prev.map((r) => (r.id === n.id ? { ...r, dismissed_at: new Date().toISOString() } : r)))
    }
    setOpen(false)
    if (href) navigate(href)
  }

  const markAllRead = async () => {
    const ids = rows.filter((r) => r.dismissed_at === null).map((r) => r.id)
    if (ids.length === 0) return
    try {
      await ticketsApi.dismissMany(ids)
      const now = new Date().toISOString()
      setRows((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, dismissed_at: now } : r)))
    } catch {
      /* the next poll shows the honest state */
    } finally {
      refresh()
    }
  }

  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
  const unreadOnPage = rows.some((r) => r.dismissed_at === null)

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="end"
      ariaLabel="Notifications"
      /* The `.pop` at its widest (360), never past the screen. */
      className="w-[22.5rem]"
      trigger={
        <Button variant="quiet" size="md" iconOnly aria-label={label} onClick={toggle} data-tour="bell">
          <Icon name="bell" size="lg" />
          {unread > 0 && <span className="badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
        </Button>
      }
    >
      <div className="pop-h">Notifications<span>Last 30 days</span></div>
      {failed && (
        <p role="alert" className="px-3 pb-1.5 text-[length:var(--fs-14)] text-[var(--no)]">
          Couldn't load your notifications. Try again.
        </p>
      )}
      <ul className="max-h-[min(60vh,28rem)] overflow-y-auto">
        {rows.map((n) => {
          // "Was checked" prints the API's sentence as written and signs it
          // from `author_name`.
          const checked = n.type === 'request_checked'
          // Every message from our side is signed: no name sent, the engine's own.
          const signer = checked ? ((n.payload.author_name ?? '').trim() || 'Data hygiene engine') : ''
          const text = checked
            ? (n.payload.text?.trim() ? { sentence: n.payload.text.trim() } : null)
            : describeNotification(n)
          if (!text) return null
          const read = n.dismissed_at !== null
          const href = notificationLink(n)
          const num = typeof n.payload.number === 'number' ? ticketNumberText(n.payload.number) : ''
          return (
            <li key={n.id} className={ROW}>
              <span aria-hidden="true" className={`${DOT} ${read ? 'bg-transparent' : 'bg-[var(--accent)]'}`} />
              <div className="min-w-0 flex-1">
                <p className={`text-[var(--ink)] [overflow-wrap:anywhere] ${read ? '' : 'font-semibold'}`}>{text.sentence}</p>
                <small className={SMALL}>
                  {read ? 'Read · ' : <span className="sr-only">Unread. </span>}
                  {signer && <><span className="av-signed">{signer}</span>{' · '}</>}
                  <span className="num" title={ticketTimestamp(n.created_at)}>{ticketTime(n.created_at)}</span>
                </small>
              </div>
              {href && (
                <Button size="sm" variant="ghost" onClick={() => openRow(n)}>
                  {num && n.type !== 'team_access_changed' ? `Open ${num}` : 'Open'}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {loading && <div className="px-3 py-2"><Skeleton rows={2} rowHeight="var(--row-h)" /></div>}
      {!loading && rows.length === 0 && !failed && (
        <p className="px-3 py-3 text-[length:var(--fs-14)] text-[var(--muted)]">Nothing in the last 30 days.</p>
      )}
      <div className="pop-foot flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1">Nothing about tickets is emailed or texted.</span>
        {more && !loading && (
          <button
            type="button"
            className="text-[var(--accent)] hover:underline"
            onClick={() => void load(rows[rows.length - 1]?.id)}
          >
            Show older
          </button>
        )}
        <button
          type="button"
          className="text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:text-[var(--muted)] disabled:no-underline"
          onClick={() => void markAllRead()}
          disabled={!unreadOnPage}
        >
          Mark all read
        </button>
      </div>
    </Popover>
  )
}
