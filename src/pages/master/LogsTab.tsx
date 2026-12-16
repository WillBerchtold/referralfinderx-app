import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { formatDay } from '../../lib/dates'
import { historyTimestamp } from '../../lib/history'
import type { CurrentUser, LogRow } from '../../lib/types'
import Button from '../../ui/Button'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import Pagination from '../../ui/Pagination'
import Panel from '../../ui/Panel'
import { Table, THead, TBody, TR, TH, TD } from '../../ui/Table'
import { detailLines, eventWords } from './logWords'

const PAGE_SIZE = 50

/** A row's time as "4 Oct 2026, 10:10": the day with no leading zero, the clock
 *  in 24 hours. The shared `logStamp` pads the day
 *  for a fixed-width column; this table is a list of sentences, not a column of
 *  figures. */
function logWhen(iso: string | null): string {
  return formatDay(iso, { clock: '24h' })
}

/**
 * `GET /logs`'s own `days` query param defaults to 30 when the param is
 * absent, while `GET /logs/export`'s defaults to no filter at all
 * (`Query(default=None, ...)`, `export_logs`, same module). The "All time"
 * option here is UI value `0`, and sending `days: days || undefined` for
 * both calls would turn that into "send nothing" either way -- which the list
 * endpoint reads as its 30-day default and the export endpoint reads as
 * every row. So "All time" would silently show 30 days in the table and every
 * row in the CSV.
 *
 * There is no query value that makes the list endpoint stop defaulting
 * (omitting `days` always means 30), so "every day" is sent explicitly as
 * the API's own ten-year ceiling instead of relying on
 * omission. Used for both calls so the list and the export always agree.
 */
const ALL_TIME_DAYS = 3650 // the API's logs route MAX_DAYS

/** What `days` to send to `/logs` and `/logs/export` for the current "Range"
 *  selection. Exported for the "All time" regression test below. */
export function logsDaysParam(days: number): number | undefined {
  return days === 0 ? ALL_TIME_DAYS : days || undefined
}

/** The name a person is listed under here: their username, the one name
 *  every account is sure to have. */
const userLabel = (u: CurrentUser) => u.username || u.email || u.id

/**
 * Who a log row names, told apart by `user_id` alone (`user_email` is null
 * for a deleted account too, so it never decides):
 *   - `user_id` matches one of the clinic's current `/users`: their username.
 *   - otherwise the account is gone -- deleting one sets its events'
 *     `user_id` to null -- and the row reads "Someone no longer listed".
 * The one exception is the daily patient-info check (`phi.swept`), which the
 * server writes with no person at all: it reads as "Daily check", never as a
 * deleted account or a person.
 */
export function logRowUserLabel(row: LogRow, knownUsers: ReadonlyMap<string, string>): string {
  if (row.event_type === 'phi.swept') return 'Daily check'
  const name = row.user_id ? knownUsers.get(row.user_id) : undefined
  return name ?? 'Someone no longer listed'
}

/** Lines a row's details show before "Show all". */
const DETAIL_FOLD = 3

/**
 * A row's details as label/value lines, in words, never raw JSON. Long ones fold after
 * three lines behind a button, so one busy row can't stretch the list.
 */
function DetailList({ row, nameFor }: { row: LogRow; nameFor: (id: string) => string | null }) {
  const [open, setOpen] = useState(false)
  const lines = detailLines(row.details, nameFor, row.event_type)
  if (lines.length === 0) return <span className="text-[var(--muted)]">—</span>
  const shown = open ? lines : lines.slice(0, DETAIL_FOLD)
  return (
    <div className="grid min-w-0 justify-items-start gap-1 text-left">
      {/* Label and value in two columns: the label column is one fixed width
          on every row (6.5rem, wide enough for "Level before" and "Looked up
          by"; a rarer longer label
          wraps inside it), so every value down the Details column starts at
          one x, and a long value wraps under itself, never leaving its label
          alone above it. 14, the size of the other cells. On a card (under
          760) a row's details line up within the card, so the label column
          is only as wide as that card's own labels. */}
      {/* Under 30rem the two columns would give a value about 90 px, so names
          would break inside words: each label sits above its
          value in one column, and a value wraps at its spaces, breaking inside
          a word only when one word is wider than the line. */}
      <dl className="grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] @max-[47.5rem]:grid-cols-[max-content_minmax(0,1fr)] max-[30rem]:grid-cols-[minmax(0,1fr)]! gap-x-3 gap-y-0.5 text-[length:var(--fs-14)] leading-[1.45]">
        {shown.map((l, i) => (
          <div key={`${l.label}-${i}`} className="contents max-[30rem]:block max-[30rem]:[&:not(:last-child)]:mb-1">
            {/* Under 30rem a sub-label is set exactly as the card's own labels
                (Who, When): 12 semibold muted, 2 px above its value. */}
            <dt className="text-[var(--muted)] max-[30rem]:mb-0.5 max-[30rem]:text-[length:var(--fs-12)] max-[30rem]:font-semibold">{l.label}</dt>
            <dd className="num min-w-0 [overflow-wrap:anywhere] text-[var(--ink)] max-[30rem]:[overflow-wrap:break-word]">{l.value}</dd>
          </div>
        ))}
      </dl>
      {lines.length > DETAIL_FOLD && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="focus-inset rounded-[var(--r-xs)] text-[length:var(--fs-14)] font-[650] text-[var(--accent)]"
        >
          {open ? 'Show less' : `Show all ${lines.length}`}
        </button>
      )}
    </div>
  )
}

/** In the card layout (under 760 wide) a value sits next to its label, in a
 *  column of its own, rather than pushed to the card's far edge. */
const CARD_CELL =
  '@max-[47.5rem]:justify-start! @max-[47.5rem]:text-left! @max-[47.5rem]:before:w-16 ' +
  /* Under 30rem Who, When and Details are one column: the label above its value,
     so a value gets the card's whole width, and
     all three values print in the one ink: Who and When are muted
     in the wide table only. */
  'max-[30rem]:flex-col! max-[30rem]:items-start! max-[30rem]:gap-0.5! max-[30rem]:before:w-auto'

/* What, Who and When size to their content; Details takes the rest. The
   table lays out by content here (TH `width` 1px: each of the three is only
   as wide as its widest line), and each value sits in a box as wide as its
   own words up to a cap -- 11rem and 9rem where the table is narrow, 15rem
   and 12rem from 960 wide -- so a long event name wraps inside its cap
   instead of starving Details. In the card layout the caps come off. */
const FIT = 'inline-block w-max align-top @max-[47.5rem]:w-auto @max-[47.5rem]:max-w-none'
const WHAT_FIT = `${FIT} max-w-[11rem] @min-[60rem]:max-w-[15rem]`
const WHO_FIT = `${FIT} max-w-[9rem] @min-[60rem]:max-w-[12rem] [overflow-wrap:anywhere]`

export default function LogsTab() {
  const [users, setUsers] = useState<CurrentUser[]>([])
  const [eventTypes, setEventTypes] = useState<string[]>([])
  const [filtersError, setFiltersError] = useState('')
  const [eventType, setEventType] = useState('')
  const [userId, setUserId] = useState('')
  const [days, setDays] = useState(30)
  const [offset, setOffset] = useState(0)

  const [rows, setRows] = useState<LogRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  const loadFilters = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets filter-load error before the async fetches below
    setFiltersError('')
    // Both used to be `.catch(() => {})`, so a failure rendered a filter with
    // only its "All ..." option and no way to tell it was broken.
    const fail = () => setFiltersError('Some filter choices could not be loaded.')
    api.listUsers().then(setUsers).catch(fail)
    api.listEventTypes().then(setEventTypes).catch(fail)
  }
  useEffect(loadFilters, [])

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listLogs({ event_type: eventType || undefined, user_id: userId || undefined, days: logsDaysParam(days), limit: PAGE_SIZE, offset })
      .then((page) => { setRows(page.rows); setTotal(page.total) })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load the log. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [eventType, userId, days, offset]) // eslint-disable-line react-hooks/exhaustive-deps

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await api.exportLogsUrl({ event_type: eventType || undefined, user_id: userId || undefined, days: logsDaysParam(days) })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'referralfinderx-logs.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't export the log. Try again.")
    } finally {
      setExporting(false)
    }
  }

  const knownUsers = useMemo(() => new Map(users.map((u) => [u.id, userLabel(u)])), [users])
  const nameFor = (id: string) => knownUsers.get(id) ?? null
  // The kind filter reads in words too, sorted by them; its values stay keys.
  const typeOptions = useMemo(
    () => eventTypes.map((t) => ({ key: t, words: eventWords(t) })).sort((x, y) => x.words.localeCompare(y.words)),
    [eventTypes],
  )

  return (
    <Panel
      icon="file-text"
      title="Activity log"
      meta={!loading && !error ? `${total.toLocaleString()} ${total === 1 ? 'entry' : 'entries'}` : undefined}
      actions={
        <Button icon="download" size="sm" onClick={() => void exportCsv()} loading={exporting}>
          Export CSV
        </Button>
      }
    >
      <p className="mb-4 text-[length:var(--fs-14)] text-[var(--muted)]">
        What people did in the app, newest first. Narrow it by what happened, who did it, or when.
      </p>
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-end gap-3">
        <Field label="What">
          {(f) => (
            <Select value={eventType} aria-label="What" onChange={(e) => { setEventType(e.target.value); setOffset(0) }} {...f}>
              <option value="">Everything</option>
              {typeOptions.map((t) => <option key={t.key} value={t.key}>{t.words}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Who">
          {(f) => (
            <Select value={userId} aria-label="Who" onChange={(e) => { setUserId(e.target.value); setOffset(0) }} {...f}>
              <option value="">Everyone</option>
              {users.map((u) => <option key={u.id} value={u.id}>{userLabel(u)}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Range">
          {(f) => (
            <Select value={days} aria-label="Range" onChange={(e) => { setDays(Number(e.target.value)); setOffset(0) }} {...f}>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={0}>All time</option>
            </Select>
          )}
        </Field>
      </div>

      {filtersError && (
        <Alert intent="caution" className="mb-3" actions={<Button size="sm" icon="refresh" onClick={loadFilters}>Try again</Button>}>
          {filtersError}
        </Alert>
      )}
      {error && (
        <Alert intent="negative" className="mb-3" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {error}
        </Alert>
      )}

      {/* `loading` was set but never rendered, so changing a filter or paging
          showed stale rows with no feedback at all. */}
      {loading ? (
        <Skeleton rows={8} rowHeight="var(--row-h)" />
      ) : rows.length === 0 ? (
        <EmptyState icon="file-text" title="Nothing in the log matches">
          Try a longer range, or choose Everything and Everyone.
        </EmptyState>
      ) : (
        <>
          {/* Under 760 wide the Table turns each row into a card of its own
              (ui/Table.tsx), with what happened as its title; each value sits
              right beside its label (CARD_CELL), not across the card. */}
          <Table caption="Activity log entries matching the current filters" className="table-auto!">
            <THead className="@max-[47.5rem]:hidden!">
              <TR>
                <TH className="w-px">What</TH>
                <TH className="w-px">Who</TH>
                <TH className="w-px">When</TH>
                <TH>Details</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id} data-log-row={r.event_type}>
                  <TD className="whitespace-normal! py-2.5 align-top font-[650]">
                    <span className={WHAT_FIT}>{eventWords(r.event_type)}</span>
                  </TD>
                  <TD className={`whitespace-normal! py-2.5 align-top text-[var(--muted)] max-[30rem]:text-[var(--ink)] ${CARD_CELL}`}>
                    <span className={WHO_FIT}>{logRowUserLabel(r, knownUsers)}</span>
                  </TD>
                  <TD className={`num py-2.5 align-top text-[var(--muted)] max-[30rem]:text-[var(--ink)] ${CARD_CELL}`} title={historyTimestamp(r.created_at)}>
                    {logWhen(r.created_at)}
                  </TD>
                  {/* Where the sub-facts carry their own labels the card drops
                      the separate "Details" label (it would stack on "Person"). */}
                  <TD className={`whitespace-normal! py-2.5 align-top ${CARD_CELL}${detailLines(r.details, nameFor, r.event_type).length > 0 ? ' max-[30rem]:before:hidden' : ''}`}>
                    <DetailList row={r} nameFor={nameFor} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>

          <div className="mt-3">
            <Pagination offset={offset} pageSize={PAGE_SIZE} total={total} onOffsetChange={setOffset} />
          </div>
        </>
      )}
    </Panel>
  )
}
