import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { historyTimestamp, logStamp } from '../../lib/history'
import { shownName } from '../../lib/systemActor'
import type { PhiFlaggedItem, PhiKind, PhiRemoval, PhiReviewPage } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Field from '../../ui/Field'
import Pagination from '../../ui/Pagination'
import Panel from '../../ui/Panel'
import Select from '../../ui/Select'
import Skeleton from '../../ui/Skeleton'
import { Table, THead, TBody, TR, TH, TD } from '../../ui/Table'

const PAGE_SIZE = 50

/** What the interface calls each source. No rule keys or table names on screen. */
const KIND_LABELS: Record<PhiKind, string> = {
  note: 'Note',
  ticket_subject: 'Ticket subject',
  ticket_message: 'Ticket message',
}

const SCANNED_LABELS: Record<PhiKind, [string, string]> = {
  note: ['note', 'notes'],
  ticket_subject: ['ticket subject', 'ticket subjects'],
  ticket_message: ['ticket message', 'ticket messages'],
}

const KIND_ORDER = Object.keys(KIND_LABELS) as PhiKind[]

/**
 * "Scanned 12 notes, 3 ticket subjects and 3 ticket messages."
 *
 * Built from what the server reports it read rather than from what the filter
 * asked for: a source the scan skipped is absent from the count, so the empty
 * state can say what it checked instead of implying it checked everything.
 */
function scannedSentence(scanned: PhiReviewPage['scanned']): string {
  const parts = KIND_ORDER.filter((k) => scanned[k] !== undefined).map((k) => {
    const n = scanned[k] as number
    const [one, many] = SCANNED_LABELS[k]
    return `${n} ${n === 1 ? one : many}`
  })
  if (parts.length === 0) return 'Nothing was scanned.'
  const list =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `Scanned ${list}.`
}

const itemKey = (i: PhiFlaggedItem) => `${i.kind}:${i.id}`
const removalKey = (r: PhiRemoval, n: number) => `${r.source}:${r.when}:${n}`

/**
 * The kind of match, in the same words `SensitiveWarning` and the refusal
 * message use -- but never what matched. There is no sample column: this
 * screen states what kind of thing was found, never the thing itself.
 */
function MatchLabels({ labels }: { labels: string[] }) {
  return (
    <ul className="grid gap-0.5 text-left text-[length:var(--fs-13)] leading-[1.45] text-[var(--ink)]">
      {labels.map((label) => (
        <li key={label}>{label}</li>
      ))}
    </ul>
  )
}

export default function PhiReviewTab() {
  const [kind, setKind] = useState('')
  const [offset, setOffset] = useState(0)

  const [page, setPage] = useState<PhiReviewPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .phiReview({ kind: kind || undefined, limit: PAGE_SIZE, offset })
      .then(setPage)
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't run the check. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [kind, offset])

  const items = page?.items ?? []

  return (
    <>
      <Panel
        icon="shield"
        title="Flagged text"
        meta={page && !loading && !error ? `${page.total.toLocaleString()} flagged` : undefined}
        actions={
          <Button icon="refresh" size="sm" onClick={load} loading={loading}>
            Run check
          </Button>
        }
      >
        {/* What the daily check does, in plain words. */}
        <p className="mb-4 text-[length:var(--fs-14)] text-[var(--muted)]">
          A daily check removes text that looks like patient information and tells the author, or
          the clinic's Masters for shared fields. This screen never shows the text.
        </p>

        <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),16rem))] items-end gap-3">
          <Field label="Where">
            {(f) => (
              <Select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value)
                  setOffset(0)
                }}
                {...f}
              >
                <option value="">Everywhere</option>
                {KIND_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {error && (
          <Alert
            intent="negative"
            className="mb-3"
            actions={
              <Button size="sm" icon="refresh" onClick={load}>
                Try again
              </Button>
            }
          >
            {error}
          </Alert>
        )}

        {/* Reported whenever a source stopped at its limit, so a clean result is
            never read as "clean" when it is only "clean as far as we looked". */}
        {page && !page.complete && (
          <Alert intent="caution" className="mb-3">
            Too much to check in one go. Some text was skipped.
          </Alert>
        )}

        {loading ? (
          <Skeleton rows={6} rowHeight="var(--row-h)" />
        ) : error ? (
          // Nothing below the alert. On every other tab a failed load falls back
          // to the empty state; here that would read as "nothing flagged", which
          // is a false all-clear on the one surface whose job is to say otherwise.
          null
        ) : items.length === 0 ? (
          <EmptyState icon="check-circle" title="Nothing flagged">
            {/* Balanced so the last word never sits alone on the second line. */}
            {page ? <span className="block text-balance">{scannedSentence(page.scanned)}</span> : ''}
          </EmptyState>
        ) : (
          <>
            {/* Under 760 wide each row becomes a card (ui/Table.tsx), the
                source as its title. */}
            <Table caption="Free text matching the patient information check">
              <THead className="@max-[47.5rem]:hidden!">
                <TR>
                  <TH width="18%">Source</TH>
                  <TH width="18%">Author</TH>
                  <TH>Where</TH>
                  <TH width="11.5rem">When</TH>
                  <TH width="30%">Looks like</TH>
                </TR>
              </THead>
              <TBody>
                {items.map((i) => (
                  <TR key={itemKey(i)}>
                    <TD className="whitespace-normal py-2.5 align-top font-[650]">{KIND_LABELS[i.kind]}</TD>
                    <TD className="whitespace-normal py-2.5 align-top [overflow-wrap:anywhere] text-[var(--muted)]">
                      {shownName(i.author)}
                    </TD>
                    <TD className="whitespace-normal py-2.5 align-top [overflow-wrap:anywhere] text-[var(--muted)]">
                      {i.reference}
                    </TD>
                    <TD className="num whitespace-normal py-2.5 align-top text-[var(--muted)]" title={historyTimestamp(i.created_at)}>
                      {logStamp(i.created_at)}
                    </TD>
                    <TD className="whitespace-normal py-2.5 align-top">
                      <MatchLabels labels={i.labels} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>

            <div className="mt-3">
              <Pagination
                offset={offset}
                pageSize={PAGE_SIZE}
                total={page?.total ?? 0}
                onOffsetChange={setOffset}
              />
            </div>
          </>
        )}
      </Panel>

      <Removals page={page} />
    </>
  )
}

/**
 * What the daily sweep has cleared -- added to the same `GET /phi-review`
 * response rather than a new route, so this reads it straight off `page`.
 * Nothing here is a decision: the sweep already ran and nothing on this
 * screen approves or reverses it.
 */
function Removals({ page }: { page: PhiReviewPage | null }) {
  const removals = page?.removals ?? []
  const total = page?.removals_total ?? 0

  if (removals.length === 0) return null

  return (
    <Panel
      icon="check-circle"
      title="Removed by the daily check"
      meta={
        total === removals.length
          ? `${total} item${total === 1 ? '' : 's'}, newest first`
          : `${removals.length} newest of ${total}`
      }
    >
      <ul className="grid gap-2">
        {removals.map((r, n) => (
          <li
            key={removalKey(r, n)}
            className="grid gap-1 rounded-[0.875rem] border border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_45%,transparent)] px-3 py-2.5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[length:var(--fs-14)]">
                <span className="font-[650] text-[var(--ink)]">{r.field_label}</span>
                {r.office && <span className="min-w-0 [overflow-wrap:anywhere] text-[var(--muted)]">{r.office.name}</span>}
              </span>
              <span className="meta whitespace-nowrap" title={historyTimestamp(r.when)}>
                {logStamp(r.when)}
              </span>
            </div>
            <MatchLabels labels={r.labels} />
          </li>
        ))}
      </ul>
    </Panel>
  )
}
