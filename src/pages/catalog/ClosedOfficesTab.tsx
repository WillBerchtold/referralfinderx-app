import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { Office } from '../../lib/types'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import ListRows from '../../ui/ListRows'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import StatusPill from '../../ui/StatusPill'
import PersonName, { PersonLine } from '../../ui/PersonName'
import { Table, THead, TBody, TR, TH, TD } from '../../ui/Table'
import SensitiveWarning from '../../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../../lib/phiGuard'
import { useTableFit } from '../../lib/useTableFit'
import { useToast } from '../../ui/Toast'
import { formatDay } from '../../lib/dates'

/** Joins whichever parts are present with " · ", dropping the missing ones --
 *  shared by a list row's secondary and tertiary lines. */
function joinParts(parts: ReactNode[]): ReactNode {
  return parts.filter(Boolean).map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? ' · ' : null}
      {part}
    </Fragment>
  ))
}

/**
 * Every closed office, with why and when.
 *
 * This is the review surface for the closure workflow. Staff propose a closure
 * from a provider record, a steward approves it, and the result lands here —
 * so a closure made in error is visible in one list rather than only findable
 * by searching for an office nobody expects to be closed.
 *
 * Reopening is proposed from here rather than done directly, on purpose: it is
 * the same decision in reverse and belongs on the same reviewed trail that
 * created the closure.
 */
export default function ClosedOfficesTab() {
  const [rows, setRows] = useState<Office[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [reopening, setReopening] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const { toast } = useToast()

  // A new plain div around the table (this tab has no Panel and no results
  // grid), so it measures exactly the block the table or its list-pattern
  // replacement occupies.
  const tableAreaRef = useRef<HTMLDivElement>(null)
  const { listPattern } = useTableFit(tableAreaRef)

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listClosedOffices()
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the closed offices. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter(
      (o) =>
        o.provider_name.toLowerCase().includes(needle) ||
        o.location.toLowerCase().includes(needle) ||
        (o.closure?.reason ?? '').toLowerCase().includes(needle),
    )
  }, [rows, query])

  const submitReopen = async (officeId: number) => {
    if (!reason.trim()) return
    const found = refuse({ reason: reason.trim() })
    if (found) { setRefusal(found); return }
    setBusy(true)
    try {
      await api.proposeReopen(officeId, reason.trim())
      setReopening(null)
      setReason('')
      toast({
        intent: 'positive',
        title: 'Reopening submitted for review',
        body: 'It stays closed until the request is approved.',
      })
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setRefusal(serverRefusal); return }
      toast({
        intent: 'negative',
        title: "Couldn't submit that",
        body: e instanceof ApiError ? e.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  const when = (iso: string | null) => formatDay(iso)

  /** The Reopen column's control, shared by the table row and the list row's
   *  actions so the two can't drift. */
  const reopenControl = (o: Office) => (
    reopening === o.id ? (
      <div className="min-w-[min(11rem,100%)] max-w-full whitespace-normal text-left">
        {/* Wraps: in a narrow row Send for
            review and Cancel drop under the reason. */}
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => { e.preventDefault(); void submitReopen(o.id) }}
        >
          <Field label="Reason" className="w-full min-w-0">
            {(f) => (
              <Input
                autoFocus
                value={reason}
                onChange={(e) => { setReason(e.target.value); setRefusal(null) }}
                aria-label={`Reason for reopening ${o.provider_name}`}
                {...f}
              />
            )}
          </Field>
          <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!reason.trim()}>
            Send for review
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { setReopening(null); setRefusal(null) }}>
            Cancel
          </Button>
        </form>
        <SensitiveWarning text={reason} refusal={refusal} />
      </div>
    ) : (
      <Button
        size="sm"
        icon="refresh"
        onClick={() => { setReopening(o.id); setReason('') }}
      >
        Reopen
      </Button>
    )
  )

  return (
    <div className="space-y-4">
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        Offices marked closed, newest first. Anyone with Basic access can submit a closing, and it
        takes effect once a reviewer approves it in Updates and data. Nothing is deleted. A closed office keeps its notes,
        insurance and history, and Search shows it under{' '}
        <strong className="text-[var(--ds-color-ink)]">Include closed</strong>.
      </p>

      {error && (
        <Alert
          intent="negative"
          actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
        >
          {error}
        </Alert>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <Field label="Search" className="flex-1 min-w-[14rem]">
          {(f) => (
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Office, town, or reason…"
              icon="search"
              {...f}
            />
          )}
        </Field>
        {/* The field's own 48 line, so the 32 button centers on the box
            rather than sitting on its bottom edge. On a phone the button drops under the field, so
            there it keeps its own height and the row's 8 gap. */}
        <div className="flex h-12 items-center max-[47.5rem]:h-auto">
          <Button size="sm" icon="refresh" onClick={load} disabled={loading}>Refresh</Button>
        </div>
      </div>

      {loading ? (
        <Skeleton rows={6} rowHeight="var(--row-h)" />
      ) : rows.length === 0 ? (
        <EmptyState icon="check-circle" title="No closed offices">
          Nothing in the directory is currently marked closed.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState icon="search" title="Nothing matches that">
          {rows.length} closed {rows.length === 1 ? 'office' : 'offices'} in total.
        </EmptyState>
      ) : (
        <>
          <p className="byline numeric" role="status">
            {visible.length === rows.length
              ? `${rows.length} closed ${rows.length === 1 ? 'office' : 'offices'}`
              : `${visible.length} of ${rows.length} shown`}
          </p>

          <div ref={tableAreaRef}>
            {listPattern ? (
              <ListRows
                rows={visible}
                keyOf={(o) => o.id}
                primary={(o) => (
                  <Link
                    to={`/offices/${o.id}`}
                    className="focus-inset block whitespace-normal rounded-[var(--ds-radius-s)] text-[var(--ds-color-accent)] [overflow-wrap:break-word] hover:underline max-[30rem]:flex max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
                  >
                    {o.provider_name}
                  </Link>
                )}
                /* The name is shown in full: the link
                   wraps inside the row's one-line name slot. */
                meta={(o) => when(o.closure?.closed_on ?? null)}
                secondary={(o) => {
                  const reasonNode = o.closure?.reason || (
                    // Closed before the closure record existed: the flag was
                    // set but nothing recorded why.
                    <StatusPill intent="unknown" size="compact">Not recorded</StatusPill>
                  )
                  return joinParts([o.location, o.specialty, reasonNode])
                }}
                secondaryTitle={(o) => [o.location, o.specialty, o.closure?.reason || 'Not recorded'].filter(Boolean).join(' · ')}
                tertiary={(o) => (
                  /* The recorder, stamped with a contributor badge, as a segment that wraps rather than clips
                     its mark, with no tooltip in a ListRows line. The notes
                     go on a line of their own under it: sharing
                     the recorder's line, they wrap under it at 1024 and
                     leave a "·" dangling at its end. One line, ellipsized,
                     the whole text on hover. */
                  <>
                    {o.closure?.recorded_by && (
                      <PersonLine>
                        <span className="inline-flex min-w-0 max-w-full items-baseline gap-x-1">
                          Recorded by <PersonName name={o.closure.recorded_by} />
                        </span>
                      </PersonLine>
                    )}
                    {o.closure?.notes && <span className="block truncate" title={o.closure.notes}>{o.closure.notes}</span>}
                  </>
                )}
                actions={reopenControl}
                ariaLabel="Offices currently marked closed"
              />
            ) : (
              <Table caption="Offices currently marked closed">
                <THead>
                  <TR>
                    {/* The short columns sized to what they hold; the
                        office name and the reason share the rest, so a
                        name wraps only when it must. */}
                    <TH>Office</TH>
                    <TH width="8rem">Location</TH>
                    <TH width="7.5rem">Closed</TH>
                    <TH>Reason</TH>
                    <TH width="10.5rem">Recorded by</TH>
                    <TH width="11rem">Reopen</TH>
                  </TR>
                </THead>
                <TBody>
                  {visible.map((o) => (
                    <TR key={o.id}>
                      {/* The office name in full, first: it
                          wraps to a second line rather than being cut. */}
                      <TD className="font-medium text-[var(--ds-color-ink)]">
                        <div className="py-1">
                          <Link
                            to={`/offices/${o.id}`}
                            className="focus-inset block whitespace-normal rounded-[var(--ds-radius-s)] text-[var(--ds-color-accent)] [overflow-wrap:break-word] hover:underline max-[30rem]:flex max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
                          >
                            {o.provider_name}
                          </Link>
                          <span className="byline block">{o.specialty}</span>
                        </div>
                      </TD>
                      <TD>{o.location || '—'}</TD>
                      <TD className="whitespace-nowrap numeric">{when(o.closure?.closed_on ?? null)}</TD>
                      {/* Each line ends in an ellipsis inside the cell's own
                          padding, never running on into Recorded by, with
                          the whole text on hover. The cut is
                          only drawn: a screen reader reads every word. */}
                      <TD>
                        {o.closure?.reason ? (
                          <span className="block truncate" title={o.closure.reason}>{o.closure.reason}</span>
                        ) : (
                          // Closed before the closure record existed: the flag was
                          // set but nothing recorded why.
                          <StatusPill intent="unknown" size="compact">Not recorded</StatusPill>
                        )}
                        {o.closure?.notes && <span className="byline block truncate" title={o.closure.notes}>{o.closure.notes}</span>}
                      </TD>
                      <TD className="text-[var(--ds-color-muted)]">
                        {o.closure?.recorded_by
                          ? <PersonName name={o.closure.recorded_by} />
                          : '—'}
                      </TD>
                      <TD>{reopenControl(o)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
