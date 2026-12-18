import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { AgesWorklistItem, AgesWorklistSection, QualityWorklists, Role, WorklistSectionName } from '../../lib/types'
import { AGE_PRESET_RANGES, isAgePresetKey, wholeOfficeAgesPayload, type AgePresetKey } from '../../lib/types'
import { formatAgeRange } from '../../lib/ages'
import { officeLink } from '../../lib/deepLinks'
import { useAuth } from '../../auth/AuthProvider'
import { useToast } from '../../ui/Toast'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import Panel from '../../ui/Panel'
import ListRows from '../../ui/ListRows'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import Pagination from '../../ui/Pagination'
import { Table, THead, TBody, TR, TH, TD } from '../../ui/Table'
import { useTableFit } from '../../lib/useTableFit'

type Report = Awaited<ReturnType<typeof api.qualityReport>>

/** Hoisted: defined inside the render body it was a new component type every
 *  render, so React remounted the whole list on each pass. */
function DupList({ pairs }: { pairs: [string, string, number][] }) {
  if (pairs.length === 0) {
    return <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">None found.</p>
  }
  return (
    <ul className="space-y-1">
      {pairs.map(([a, b, ratio]) => (
        <li key={`${a}|${b}`} className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
          <span className="font-medium">{a}</span>
          {/* The bare glyph read as "left right arrow" to a screen reader. */}
          <span aria-hidden="true"> ↔ </span>
          <span className="sr-only"> may duplicate </span>
          <span className="font-medium">{b}</span>
          <span className="meta ml-2">{Math.round(ratio * 100)}% similar</span>
        </li>
      ))}
    </ul>
  )
}

const SECTION_LABEL: Record<WorklistSectionName, string> = {
  no_town: 'No town on file',
  town_unmatched: 'Town not on the town list',
  no_insurance: 'No insurance recorded',
  ages_to_confirm: 'Ages to confirm',
  labels_to_decide: 'Specialty names to review',
}

/**
 * The list a link names (`?list=`), read the way `deepLinks.worklistFromParams`
 * does, widened to every list this tab knows: that shared module's own list
 * (`WORKLISTS`) lacks `labels_to_decide`, so a `worklistLink('labels_to_decide')` address
 * (a catalog toast) would otherwise fall back to the default list
 * instead of opening on the one the toast named. `SECTION_LABEL`'s keys are
 * exactly `WorklistSectionName`, so this reads every value that module would
 * and one more.
 */
function sectionFromParams(params: URLSearchParams): WorklistSectionName | null {
  const raw = params.get('list')
  return raw !== null && raw in SECTION_LABEL ? (raw as WorklistSectionName) : null
}

/** The lists in the order their cards sit, for picking the first one with
 *  anything on it. */
const SECTION_ORDER = Object.keys(SECTION_LABEL) as WorklistSectionName[]

/** One plain sentence per simple list, for when it is empty. */
const EMPTY_TEXT: Partial<Record<WorklistSectionName, string>> = {
  no_town: 'Every open office has a town on file.',
  town_unmatched: 'Every open office’s town is on the town list.',
  no_insurance: 'Every open office has insurance recorded.',
}

/** A report section heading: the spec's `.sub-h b`, 14 at 700. */
const SUB_H = 'mb-2 text-[length:var(--fs-14)] font-bold text-[var(--ds-color-ink)]'

function reasonFor(section: WorklistSectionName, location: string): string {
  if (section === 'town_unmatched') return `Town not on the town list: “${location}”`
  return SECTION_LABEL[section]
}

/** A ledger sum: a large numeral over a dotted leader and
 *  a small label, in a trial-balance shape -- a count here is a fact from the ledger, not a decoration. The
 *  chosen list is filed forward: the soft green ground and the 3 px cap of a
 *  selected tab, so it is not told by its edge colour alone. */
function WorklistSum({
  section, total, active, onSelect,
}: { section: WorklistSectionName; total: number; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`focus-inset flex min-w-0 flex-col justify-start rounded-[var(--ds-radius-m)] border p-[var(--ds-space-1h)] text-left ${
        active
          ? 'border-[var(--ds-color-line-2)] bg-[var(--ds-color-accent-soft)] shadow-[inset_0_var(--ds-line-cap)_0_var(--ds-color-accent)]'
          : 'border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] hover:bg-[var(--ds-color-surface-2)]'
      }`}
    >
      <p className="numeric text-[length:var(--fs-26)] font-bold leading-none text-[var(--ds-color-ink)]">
        {total.toLocaleString()}
      </p>
      <div className="my-2 border-b-[length:var(--ds-line-strong)] border-dotted border-[var(--ds-color-line-2)]" aria-hidden="true" />
      <p className="lbl">{SECTION_LABEL[section]}</p>
    </button>
  )
}

/** The name line of a worklist row: the office, its specialty, then its town (two offices can
 *  share a name, and the town tells them apart, as Directory history's cards
 *  do). The specialty comes before the town. */
function RowName({ officeId, name, town, specialty }: {
  officeId: number; name: string; town: string; specialty: string
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <span className="inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
        <Link
          to={officeLink(officeId)}
          className="focus-inset max-[30rem]:inline-flex rounded-[var(--ds-radius-s)] font-medium text-[var(--ds-color-accent)] hover:underline max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
        >
          {name}
        </Link>
        <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{specialty || '—'}</span>
        {town && <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{town}</span>}
      </span>
    </div>
  )
}

/** The line every one-tap preset carries (in the worklist the row
 *  says "Whole office", and it carries the same warning line). */
const WHOLE_OFFICE_WARNING = 'Patients outside these ages will not find this office in search.'

/** A program row this list cannot keep (its label not found on the office's
 *  chain): the preset is refused rather than sent without it. */
const PROGRAM_REFUSAL =
  'This office has ages for a program this list cannot keep. Use the full editor on the office page.'

/**
 * "Ages to confirm":
 * the offices whose ages are not yet recorded or confirmed. Each row shows
 * the office's specialty, its Ages text, and one-tap presets that call the
 * direct edit as whole-office ranges, in the specialty-aware order the row
 * carries. A program range goes through the full editor on the office page;
 * there is no "apply to all".
 */
function AgesList({
  section, role, onReload,
}: { section: AgesWorklistSection; role: Role | undefined; onReload: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState<number | null>(null)
  const [rowError, setRowError] = useState<{ id: number; text: string } | null>(null)
  const canEdit = role === 'steward' || role === 'owner'

  /** Sets the whole-office ages to one preset and keeps every program row:
   *  `set_age_ranges` replaces set by set, so a list without a program
   *  would delete it. Program rows are matched to their labels on the
   *  office's chain, as the record's own editor does. */
  const applyPreset = async (it: AgesWorklistItem, key: AgePresetKey) => {
    setBusy(it.office_id)
    setRowError(null)
    try {
      const office = await api.getOffice(it.office_id)
      const programs = (office.age_ranges ?? []).filter((r) => r.program)
      let tags: { id: string; name: string }[] = []
      if (programs.length) {
        const dir = await Promise.resolve()
          .then(() => api.getDirectoryOffice(it.office_id))
          .catch(() => null)
        tags = dir && dir.office_id === it.office_id
          ? dir.tags.map((t) => ({ id: String(t.tag.id), name: t.tag.name }))
          : []
      }
      const rows = []
      for (const r of programs) {
        const tag = tags.find((t) => t.name.trim().toLowerCase() === (r.program ?? '').trim().toLowerCase())
        if (!tag) { setRowError({ id: it.office_id, text: PROGRAM_REFUSAL }); return }
        rows.push({ minAgeMonths: r.min_age_months, underAgeMonths: r.under_age_months, tagId: tag.id })
      }
      const range = AGE_PRESET_RANGES[key]
      await api.updateOfficeAges(it.office_id, { age_ranges: wholeOfficeAgesPayload(rows, range) })
      toast({ intent: 'positive', title: `Ages set: ${formatAgeRange(range[0], range[1])}`, body: it.provider_name })
      onReload()
    } catch (e) {
      setRowError({ id: it.office_id, text: e instanceof ApiError ? e.message : "Couldn't set the ages. Try again." })
    } finally {
      setBusy(null)
    }
  }

  return (
    <ul aria-label="Offices whose ages to confirm" className="divide-y divide-[var(--ds-color-line)] border-y border-[var(--ds-color-line)]">
      {section.items.map((it) => (
        <li key={it.office_id} className="py-3">
          <RowName officeId={it.office_id} name={it.provider_name} town={it.location} specialty={it.specialty} />
          <p className={`mt-0.5 text-[length:var(--fs-14)] ${it.ages_text === 'Ages not recorded' ? 'text-[var(--ds-color-muted)]' : 'text-[var(--ds-color-ink)]'}`}>
            {it.ages_text}
          </p>
          {canEdit && it.presets.some(isAgePresetKey) && (
            <div role="group" aria-label={`One-tap ages for ${it.provider_name}`} className="mt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="lbl mr-1">Whole office</span>
                {it.presets.filter(isAgePresetKey).map((key) => {
                  const [m, u] = AGE_PRESET_RANGES[key]
                  return (
                    <Button
                      key={key}
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null}
                      onClick={() => void applyPreset(it, key)}
                    >
                      {formatAgeRange(m, u)}
                    </Button>
                  )
                })}
              </div>
              <p className="hint mt-1">{WHOLE_OFFICE_WARNING}</p>
            </div>
          )}
          {rowError?.id === it.office_id && (
            <p role="alert" className="mt-1 text-[length:var(--fs-12)] text-[var(--ds-color-no)]">
              {rowError.text}{' '}
              <Link to={officeLink(it.office_id, 'ages')} className="focus-inset underline">Open the office</Link>
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

const PAGE_SIZE = 25

function Worklists() {
  const [data, setData] = useState<QualityWorklists | null>(null)
  // The list a link names (`worklistLink`, `?list=`), so "Open the list"
  // lands on it; the default otherwise.
  const [params, setParams] = useSearchParams()
  const [section, setSection] = useState<WorklistSectionName>(() => sectionFromParams(params) ?? 'no_town')
  // No list named in the address: open on the first list with anything on
  // it rather than on an empty one (the first read carries every total).
  const autoPick = useRef(sectionFromParams(params) === null)
  const { profile } = useAuth()
  const role = profile?.role
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Tracks which office a list row's own click most recently sent onward to
  // -- there is no in-page detail view to keep it selected against, but the
  // row still reads as "chosen" for the moment before the route changes.
  const [selectedOffice, setSelectedOffice] = useState<number | null>(null)
  const navigate = useNavigate()

  // A new plain div around the table -- this section has no Panel and no
  // results grid of its own.
  const tableAreaRef = useRef<HTMLDivElement>(null)
  const { listPattern } = useTableFit(tableAreaRef)

  // Only the latest read may land: an earlier one answering late would show
  // another list's rows under the chosen card.
  const latest = useRef(0)

  const load = (sec: WorklistSectionName, off: number) => {
    const ticket = ++latest.current
    setLoading(true)
    setError('')
    api
      .qualityWorklists(sec, PAGE_SIZE, off)
      .then((next) => {
        if (ticket !== latest.current) return
        if (autoPick.current) {
          autoPick.current = false
          const first = SECTION_ORDER.find((k) => (next[k]?.total ?? 0) > 0)
          // Still loading: the effect reads the chosen list next.
          if (first && first !== sec) { setSection(first); return }
        }
        setData(next)
        setLoading(false)
      })
      .catch((e) => {
        if (ticket !== latest.current) return
        setError(e instanceof ApiError ? e.message : "Couldn't load the worklists. Try again.")
        setLoading(false)
      })
  }

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reads the worklist from the server for the chosen section and page
    load(section, offset)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- load is stable enough for this effect's purpose
  }, [section, offset])

  const selectSection = (sec: WorklistSectionName) => {
    autoPick.current = false
    setSection(sec)
    setOffset(0)
    const next = new URLSearchParams(params)
    next.set('list', sec)
    setParams(next, { replace: true })
  }

  const current = data?.[section]
  const items = current?.items ?? []
  const total = current?.total ?? 0
  const ages = section === 'ages_to_confirm' ? data?.ages_to_confirm ?? null : null

  return (
    <Panel title="Worklists" icon="clipboard-check" bodyClassName="space-y-3">
      <p className="text-balance text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        Offices missing a town, insurance or confirmed ages, and specialty names to review. To close an
        item, use Suggest a change on the office; Advanced can edit it directly.
      </p>

      {error && (
        <Alert
          intent="negative"
          title="Couldn't load the worklists"
          actions={<Button size="sm" icon="refresh" onClick={() => load(section, offset)}>Try again</Button>}
        >
          {error}
        </Alert>
      )}

      {/* The five tiles are one balanced row from 40rem of panel (five equal
          columns), and an even grid of 8.5rem-or-wider tracks below that, never
          four and a stretched fifth. */}
      <div className="@container">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3 @min-[40rem]:grid-cols-5">
        {(Object.keys(SECTION_LABEL) as WorklistSectionName[]).map((sec) => (
          <WorklistSum
            key={sec}
            section={sec}
            total={data?.[sec]?.total ?? 0}
            active={sec === section}
            onSelect={() => selectSection(sec)}
          />
        ))}
        </div>
      </div>

      {loading ? (
        <Skeleton rows={5} rowHeight="var(--row-h)" />
      ) : ages && ages.items.length > 0 ? (
        <>
          <AgesList section={ages} role={role} onReload={() => load(section, offset)} />
          <Pagination offset={offset} pageSize={PAGE_SIZE} total={total} onOffsetChange={setOffset} />
        </>
      ) : section === 'ages_to_confirm' && items.length === 0 ? (
        <EmptyState icon="check-circle" title="No ages to confirm">
          <p className="text-balance">Every open office has its ages recorded.</p>
        </EmptyState>
      ) : section === 'labels_to_decide' && items.length === 0 ? (
        <EmptyState icon="check-circle" title="Nothing to decide">
          <p className="text-balance">No offices have a specialty name to review.</p>
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon="check-circle" title="Nothing on this worklist">
          <p className="text-balance">{EMPTY_TEXT[section] ?? 'Nothing is waiting on this list.'}</p>
        </EmptyState>
      ) : (
        <>
          <div ref={tableAreaRef}>
            {listPattern ? (
              <ListRows
                rows={items}
                keyOf={(it) => it.office_id}
                primary={(it) => <span className="block whitespace-normal [overflow-wrap:anywhere]">{it.provider_name}</span>}
                secondary={(it) => it.specialty || '—'}
                tertiary={(it) => reasonFor(section, it.location)}
                onSelect={(it) => { setSelectedOffice(it.office_id); navigate(`/offices/${it.office_id}`) }}
                selectedKey={selectedOffice ?? undefined}
                ariaLabel={`Offices on the ${SECTION_LABEL[section].toLowerCase()} worklist`}
              />
            ) : (
              <Table caption={`Offices on the ${SECTION_LABEL[section].toLowerCase()} worklist`}>
                <THead>
                  <TR>
                    <TH>Office</TH>
                    <TH>Specialty</TH>
                    <TH>Reason</TH>
                  </TR>
                </THead>
                <TBody>
                  {items.map((it) => (
                    <TR key={it.office_id}>
                      <TD className="font-medium text-[var(--ds-color-ink)]">
                        <Link
                          to={`/offices/${it.office_id}`}
                          className="focus-inset max-[30rem]:inline-flex rounded-[var(--ds-radius-s)] hover:underline text-[var(--ds-color-accent)] max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
                        >
                          {it.provider_name}
                        </Link>
                      </TD>
                      <TD>{it.specialty || '—'}</TD>
                      <TD>{reasonFor(section, it.location)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </div>
          <Pagination offset={offset} pageSize={PAGE_SIZE} total={total} onOffsetChange={setOffset} />
        </>
      )}
    </Panel>
  )
}

export default function QualityTab() {
  const [report, setReport] = useState<Report | null>(null)
  const withoutTown = report?.offices_without_town ?? []
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .qualityReport()
      .then(setReport)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't run the quality report. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  return (
    <div className="space-y-5">
      <Worklists />

      {/* The report is its own panel: a heading row with Check again as its
          action. The worklists above never wait on it. */}
      <Panel
        title="Quality report"
        icon="gauge"
        actions={<Button size="sm" icon="refresh" onClick={load} disabled={loading}>Check again</Button>}
      >
        {loading ? (
          <div className="space-y-3">
            <p className="byline">Checking for possible duplicates and offices without a town…</p>
            <Skeleton rows={6} />
          </div>
        ) : error || !report ? (
          // A missing report says so -- a silent blank would read the same
          // as a report that found nothing.
          <Alert
            intent="negative"
            title="Couldn't run the quality report"
            actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
          >
            {error || 'Nothing to show yet. Try again.'}
          </Alert>
        ) : (
          <div className="space-y-5">
            <section>
              <h3 className={SUB_H}>Possible duplicate specialties</h3>
              <DupList pairs={report.near_duplicate_specialties} />
            </section>

            <section>
              <h3 className={SUB_H}>Possible duplicate subspecialties</h3>
              <DupList pairs={report.near_duplicate_subspecialties} />
            </section>

            <section>
              <h3 className={SUB_H}>
                Offices without a town{' '}
                <span className="tabular-nums">({withoutTown.length})</span>
              </h3>
              {withoutTown.length === 0 ? (
                <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">None found.</p>
              ) : (
                <>
                  <p className="byline mb-1.5">
                    These offices have no town on file. A county pick won't find them, and a town pick
                    finds them only when their typed town is that town's exact name. Add a town to each.
                  </p>
                  <ul className="space-y-1">
                    {withoutTown.map((u) => (
                      <li key={u.office_id} className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
                        <Link
                          to={`/offices/${u.office_id}`}
                          className="focus-inset max-[30rem]:inline-flex rounded-[var(--ds-radius-s)] hover:underline text-[var(--ds-color-accent)] max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
                        >
                          {u.provider_name}
                        </Link>
                        <span className="byline ml-2">“{u.location}”</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        )}
      </Panel>
    </div>
  )
}
