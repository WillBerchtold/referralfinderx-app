import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../lib/api'
import { INSURANCE_LINES, type InsuranceLine, type InsurerLine, type StandardPlan } from '../../lib/types'
import { rememberPlans } from '../../lib/fromListPlans'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Field from '../../ui/Field'
import Checkbox from '../../ui/Checkbox'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import SearchSelect, { type ComboOption } from '../../ui/SearchSelect'
import { useToast } from '../../ui/Toast'
import { ALREADY_IN_LIST } from './alreadyInList'
import TechDetailsNote from '../../components/TechDetailsNote'
import { useTechDetails } from '../../lib/techDetails'
import { APP_NAME } from '../../lib/appName'

/**
 * The clinic's insurers, each with its lines, all picked from the standard list.
 * One picked shows at once; hiding keeps every office's answers and showing
 * brings it back (nothing is deleted, nothing renamed). An insurer the list
 * lacks is asked for under "Not on the list?", which sends ReferralFinderX a
 * request. A plan typed before the standard list stays listed under "Other
 * plans" until it is moved onto the list.
 */

const REQUEST_MAX = 120

/** A plan as read, with the standard-list fields filled in for an older
 *  answer (none of them: a typed plan). `line` fills in from the list row
 *  when the add's answer leaves it out. */
function asStandard(p: Partial<StandardPlan> & { id: number; name: string }, from?: InsurerLine): StandardPlan {
  return {
    id: p.id,
    name: p.name,
    sort_order: p.sort_order ?? 0,
    insurer: p.insurer ?? from?.insurer ?? null,
    line: p.line !== undefined ? p.line : (from?.line ?? null),
    ref_id: p.ref_id ?? from?.ref_id ?? null,
    hidden: p.hidden === true,
    from_list: p.from_list ?? from !== undefined,
  }
}

/** Short forms people type for an insurer: the first letters of its words
 *  ("BRCHP" for Bramblecote Health Plan of Wisconsin, "UHC" for
 *  Upland Crest Health), small words left out. Matched, never shown. */
function shortFormsOf(insurer: string): string[] {
  const words = insurer
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .flatMap((w) => {
      const m = /^(.{3,}?)(care|health)$/i.exec(w)
      return m ? [m[1], m[2]] : [w]
    })
    .filter((w) => !/^(of|the|and|for|in|a)$/i.test(w))
  const initials = words.map((w) => w[0]).join('')
  return initials.length >= 2 ? [initials] : []
}

const lineRank = (l: InsuranceLine | null) => (l === null ? -1 : INSURANCE_LINES.indexOf(l))

interface Group {
  insurer: string
  /** A single-line programme: one row, no lines under it. */
  programme: StandardPlan | null
  lines: StandardPlan[]
}

function groupPlans(plans: StandardPlan[]): { groups: Group[]; other: StandardPlan[] } {
  const byInsurer = new Map<string, Group>()
  const other: StandardPlan[] = []
  for (const p of plans) {
    if (!p.from_list || !p.insurer) { other.push(p); continue }
    const g = byInsurer.get(p.insurer) ?? { insurer: p.insurer, programme: null, lines: [] }
    if (p.line === null) g.programme = p
    else g.lines.push(p)
    byInsurer.set(p.insurer, g)
  }
  const groups = [...byInsurer.values()].sort((a, b) => a.insurer.localeCompare(b.insurer))
  for (const g of groups) g.lines.sort((a, b) => lineRank(a.line) - lineRank(b.line))
  other.sort((a, b) => a.name.localeCompare(b.name))
  return { groups, other }
}

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError && e.message ? e.message : fallback)

export default function InsurancePlansTab() {
  const [plans, setPlans] = useState<StandardPlan[]>([])
  const [insurers, setInsurers] = useState<InsurerLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // The list itself could not be read: the error alone is shown, never "No insurers yet" under it.
  const [listFailed, setListFailed] = useState(false)
  const [busy, setBusy] = useState<string | number | null>(null)
  const { toast } = useToast()

  const [asking, setAsking] = useState(false)
  const [askText, setAskText] = useState('')
  const [askLines, setAskLines] = useState<InsuranceLine[]>([])
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [askError, setAskError] = useState('')
  /* The form that held focus is gone once a request is sent, so focus
     lands on the line that says it was sent, without moving the page. Left to
     the browser it falls to the page body, and a screen reader hears nothing. */
  const sentRef = useRef<HTMLParagraphElement>(null)
  const justSent = useRef(false)
  useEffect(() => {
    if (!sent || !justSent.current) return
    justSent.current = false
    sentRef.current?.focus({ preventScroll: true })
  }, [sent])
  // The technical details note the request carries, shown in its form.
  const techDetails = useTechDetails(window.location.pathname, asking)

  /** The list as it is now, kept for every cell and record that reads it. */
  const keep = (next: StandardPlan[]) => {
    setPlans(next)
    rememberPlans(next)
  }

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async reads below
    setLoading(true)
    setError('')
    setListFailed(false)
    // Two reads, each shown as it lands: the list never waits on the picker.
    const failed = (e: unknown) => setError(errorText(e, "Couldn't load the insurers. Try again."))
    api.listInsurancePlansAll()
      .then((rows) => keep(rows.map((x) => asStandard(x))))
      .catch((e) => { setListFailed(true); failed(e) })
      .finally(() => setLoading(false))
    api.listInsurers().then(setInsurers).catch(failed)
  }
  useEffect(load, [])

  const { groups, other } = useMemo(() => groupPlans(plans), [plans])

  /** What the picker offers: every line on the list not already shown here.
   *  A hidden one is offered too; picking it shows it again. */
  const options = useMemo<ComboOption[]>(() => {
    const byRef = new Map(plans.filter((p) => p.ref_id).map((p) => [p.ref_id as string, p]))
    return insurers
      .filter((r) => { const have = byRef.get(r.ref_id); return !have || have.hidden })
      .map((r) => {
        const shorts = shortFormsOf(r.insurer)
        const line = r.line ?? ''
        return {
          value: r.ref_id,
          label: r.name,
          hint: byRef.get(r.ref_id)?.hidden ? 'Hidden on your list' : undefined,
          aliases: [r.insurer, `${r.insurer} ${line}`, ...shorts, ...shorts.map((s) => `${s} ${line}`)].map((a) => a.trim()),
        }
      })
  }, [insurers, plans])

  const setHidden = async (plan: StandardPlan, hidden: boolean) => {
    if (busy !== null) return
    setBusy(plan.id)
    setError('')
    try {
      const answer = await api.setInsurancePlanHidden(plan.id, hidden)
      const row = answer && typeof answer === 'object' && 'id' in answer
        ? asStandard({ ...plan, ...answer, hidden })
        : { ...plan, hidden }
      keep(plans.map((p) => (p.id === plan.id ? row : p)))
      toast(hidden
        ? { intent: 'positive', title: `${plan.name} hidden`, body: 'Offices keep their answers; show it again any time.' }
        : { intent: 'positive', title: `${plan.name} shown` })
    } catch (err) {
      setError(errorText(err, `Couldn't ${hidden ? 'hide' : 'show'} ${plan.name}. Nothing changed. Try again.`))
    } finally {
      setBusy(null)
    }
  }

  const pick = async ([refId]: string[]) => {
    if (!refId || busy !== null) return
    const have = plans.find((p) => p.ref_id === refId)
    if (have?.hidden) return setHidden(have, false)
    const from = insurers.find((r) => r.ref_id === refId)
    setBusy(refId)
    setError('')
    try {
      const { item, created } = await api.addInsurerLine(refId)
      const row = asStandard({ ...item, from_list: item.from_list ?? true }, from)
      // The answer is the row; it shows now, without another read.
      keep([...plans.filter((p) => p.id !== row.id && p.ref_id !== row.ref_id), row])
      toast(created ? { intent: 'positive', title: `${row.name} added` } : ALREADY_IN_LIST)
    } catch (err) {
      setError(errorText(err, "Couldn't add that. Nothing was added. Try again."))
    } finally {
      setBusy(null)
    }
  }

  const sendRequest = async (e: FormEvent) => {
    e.preventDefault()
    const text = askText.trim()
    if (!text || sending) return
    setSending(true)
    setAskError('')
    try {
      await api.requestAddition({
        kind: 'insurer', text, ...(askLines.length ? { lines: askLines } : {}), tech_details: techDetails,
      })
      justSent.current = true
      setSent(true)
      setAsking(false)
      setAskText('')
      setAskLines([])
    } catch (err) {
      setAskError(errorText(err, "Couldn't send that. Try again."))
    } finally {
      setSending(false)
    }
  }

  const toggleLine = (l: InsuranceLine) =>
    setAskLines((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : INSURANCE_LINES.filter((x) => x === l || cur.includes(x))))

  const actionFor = (p: StandardPlan) => (
    <span className="flex flex-none items-center gap-3">
      {p.hidden && <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">Hidden</span>}
      <Button
        size="sm"
        variant="ghost"
        icon="eye"
        loading={busy === p.id}
        disabled={busy !== null && busy !== p.id}
        aria-label={`${p.hidden ? 'Show' : 'Hide'} ${p.name}`}
        onClick={() => void setHidden(p, !p.hidden)}
      >
        {p.hidden ? 'Show' : 'Hide'}
      </Button>
    </span>
  )

  const nameTone = (p: StandardPlan) => (p.hidden ? 'text-[var(--ds-color-muted)]' : 'text-[var(--ds-color-ink)]')

  /** One insurer with its lines. Top level it is a row of the box; under "From the list" it sits indented and its
   *  name takes the "Other plans" row size, so only the heading reads as a heading. */
  const renderGroup = (g: (typeof groups)[number], nested: boolean) => (
    <li key={g.insurer} data-insurer={g.insurer} className={nested ? 'py-1' : 'px-3 py-2'}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* Never cut: a long name wraps, and the action drops below it. */}
        <span className={`min-w-[8rem] flex-1 ${nested ? 'text-[length:var(--fs-14)]' : 'text-[length:var(--fs-15)] font-semibold'} [overflow-wrap:anywhere] ${g.programme ? nameTone(g.programme) : 'text-[var(--ds-color-ink)]'}`}>
          {g.insurer}
        </span>
        {g.programme && actionFor(g.programme)}
      </div>
      {g.lines.length > 0 && (
        <ul aria-label={`${g.insurer} lines`} className="mt-0.5 pl-4">
          {g.lines.map((p) => (
            <li key={p.id} className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
              <span className={`min-w-[6rem] flex-1 text-[length:var(--fs-14)] ${nameTone(p)}`}>{p.line}</span>
              {actionFor(p)}
            </li>
          ))}
        </ul>
      )}
    </li>
  )

  return (
    <div className="space-y-4">
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        The insurers your offices can accept, with their lines.
      </p>

      {error && (
        <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {error}
        </Alert>
      )}

      <div className="space-y-2">
        <div className="max-w-[28rem]" data-callout="add-insurer">
          <SearchSelect
            placeholder="Add an insurer"
            ariaLabel="Add an insurer"
            options={options}
            value={[]}
            onChange={(v) => void pick(v)}
            multiple={false}
            showCounts={false}
            disabled={loading || busy !== null}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          <span>Not on the list?</span>
          {!asking && (
            <Button size="sm" variant="text" onClick={() => { setAsking(true); setSent(false); setAskError('') }}>
              Ask us to add it
            </Button>
          )}
        </div>
        {sent && (
          <p ref={sentRef} tabIndex={-1} role="status" className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)] outline-none">
            Sent to {APP_NAME}.
          </p>
        )}
        {asking && (
          <form
            onSubmit={sendRequest}
            className="max-w-[36rem] space-y-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] p-3"
          >
            <Field label="Insurer name" error={askError || undefined}>
              {(f) => (
                <Input
                  autoFocus
                  value={askText}
                  maxLength={REQUEST_MAX}
                  onChange={(e) => setAskText(e.target.value)}
                  invalid={Boolean(askError)}
                  {...f}
                />
              )}
            </Field>
            <fieldset className="min-w-0">
              <legend className="mb-1 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)]">
                Lines, if you know them
              </legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {INSURANCE_LINES.map((l) => (
                  <Checkbox key={l} label={l} checked={askLines.includes(l)} onChange={() => toggleLine(l)} />
                ))}
              </div>
            </fieldset>
            <TechDetailsNote details={techDetails} title="Technical details sent with this request" />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" icon="send" loading={sending} disabled={!askText.trim()}>
                Send request
              </Button>
              <Button type="button" variant="ghost" onClick={() => { setAsking(false); setAskError('') }}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>

      {loading ? (
        <Skeleton rows={5} rowHeight="var(--row-h)" />
      ) : listFailed && plans.length === 0 ? null : plans.length === 0 ? (
        <EmptyState icon="clipboard-list" title="No insurers yet">
          Pick one above to add it.
        </EmptyState>
      ) : (
        <ul
          aria-label="Your insurers"
          className="divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]"
        >
          {/* Beside typed plans, the list's insurers get their own heading in the
              "Other plans" style, so a lone list insurer above "Other plans" is not read as one of them. */}
          {other.length > 0 && groups.length > 0 ? (
            <li data-group="list" className="px-3 py-2">
              <span className="block min-h-8 text-[length:var(--fs-15)] font-semibold leading-8 text-[var(--ds-color-ink)]">From the list</span>
              <ul aria-label="From the list" className="mt-0.5 pl-4">
                {groups.map((g) => renderGroup(g, true))}
              </ul>
            </li>
          ) : (
            groups.map((g) => renderGroup(g, false))
          )}
          {other.length > 0 && (
            <li data-group="other" className="px-3 py-2">
              <span className="block min-h-8 text-[length:var(--fs-15)] font-semibold leading-8 text-[var(--ds-color-ink)]">Other plans</span>
              <ul aria-label="Other plans" className="mt-0.5 pl-4">
                {other.map((p) => (
                  <li key={p.id} className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
                    <span className={`min-w-[6rem] flex-1 text-[length:var(--fs-14)] [overflow-wrap:anywhere] ${nameTone(p)}`}>{p.name}</span>
                    {actionFor(p)}
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
