import { startTransition, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fieldLabel } from '../lib/history'
import { api, ApiError } from '../lib/api'
import type {
  ChangeRequestPayload, InsuranceStatus, Office, OfficeFilters, PlaceOption, ValueCount,
} from '../lib/types'
import { ageRangesPayload } from '../lib/types'
import { formatRanges } from '../lib/ages'
import { answerWord } from '../lib/columns'
import { useAuth } from '../auth/AuthProvider'
import AgeRangeEditor, { type AgeRangeRow } from '../ui/AgeRangeEditor'
import Button from '../ui/Button'
import Input from '../ui/Input'
import SegmentedControl from '../ui/SegmentedControl'
import Textarea from '../ui/Textarea'
import Field from '../ui/Field'
import Icon from '../ui/Icon'
import Alert from '../ui/Alert'
import Drawer from '../ui/Drawer'
import Checkbox from '../ui/Checkbox'
import ChoiceRow from '../ui/ChoiceRow'
import SearchSelect from '../ui/SearchSelect'
import SpecialtyPicker, { NO_NEW_NAMES, useSpecialtyAsk } from '../ui/SpecialtyPicker'
import Skeleton from '../ui/Skeleton'
import SensitiveWarning from '../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../lib/phiGuard'
import { useToast } from '../ui/Toast'
import { Leader, LEDGER_LABEL, LEDGER_LINE, LEDGER_VALUE, PickField } from './formParts'
import TownField from '../components/TownField'
import { townRefusal, townWire, type TownPick } from '../lib/townPick'
import {
  AGES_NOT_RECORDED, fromOffice, type BulkOffice, type BulkScope, type KnownKey, type NodeLevel,
} from './bulkScope'

/** Mirrors MAX_BULK_OFFICES server-side. The server is the real control. */
const MAX_OFFICES = 50

const KEEP = '__keep__'
const YNU: InsuranceStatus[] = ['accepted', 'declined', 'unknown']

/** Typed fields. Blank is "No change": bulk edit never empties a field. */
const TEXT_FIELDS = [
  { key: 'phone', label: 'Phone', mode: 'tel' },
  { key: 'fax', label: 'Fax', mode: 'tel' },
  { key: 'website', label: 'Website', mode: 'url' },
  { key: 'booking_delay', label: 'Booking delay', mode: 'text' },
] as const

/* There is no Pediatric select: the ages editor below replaces it, and no
   form offers or sends the Pedi mark. */
const STATUS_FIELDS = [
  { key: 'new_patients', label: 'New patients' },
  { key: 'spanish', label: 'Spanish spoken' },
] as const

type StatusKey = (typeof STATUS_FIELDS)[number]['key']

/** No change first (the default), then the office form's own answer words. */
const statusOptions = (key: StatusKey) => [
  { value: KEEP, label: 'No change' },
  ...YNU.map((v) => ({ value: v, label: answerWord(key, v) })),
]

/** The same for a plan: No change, then Accepts / Doesn't accept / Not sure. */
const insuranceOptions = [
  { value: KEEP, label: 'No change' },
  ...YNU.map((v) => ({ value: v, label: answerWord('insurance', v) })),
]

/** Every field this form can send, named the way the office record names it.
 *  A plan's key is the plan's own name. */
const LABEL: Record<string, string> = {
  phone: 'Phone', fax: 'Fax', website: 'Website', booking_delay: 'Booking delay',
  address_line: 'Street address', specialty: 'Specialty', subspecialty: 'Tags',
  location: 'Town', region: 'Region', new_patients: 'New patients', spanish: 'Spanish spoken',
  notes: 'Notes', age_ranges: 'Ages seen',
}
const labelFor = (key: string) => LABEL[key] ?? fieldLabel(key)

/** The fields whose current values the "different answers" warning compares. */
const COMPARED: KnownKey[] = [
  'new_patients', 'spanish', 'phone', 'fax', 'website', 'booking_delay', 'specialty', 'location',
]

const LEVEL_WORD: Record<NodeLevel, string> = { group: 'Group', practice: 'Practice', place: 'Place', office: 'Office' }

/** A stored value said in words: the three answers as the record says them. */
function shown(key: string, value: string, plans: Set<string>): string {
  if (key === 'new_patients' || key === 'spanish') return answerWord(key, value)
  if (plans.has(key)) return answerWord('insurance', value)
  return value.trim() || '—'
}

/* The scope box: the second surface inside a hairline at radius 6 (the
   standard's inset box, as the Tickets page's linked item), so "which
   offices" reads as one thing, apart from the questions under it. Flat: no
   edge highlight, no shadow. */
const SCOPE_CARD =
  'grid min-w-0 gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-4'
/* One office in the review: its town and name on the head line, then what
   it gains as ledger lines (formParts), inside one hairline box at radius 6. */
const OFFICE_ROW =
  'min-w-0 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] px-3 py-2.5'

function Section({ title, hint, children, callout }: { title: string; hint?: string; children: ReactNode; callout?: string }) {
  return (
    <section className="grid gap-3 border-t border-[var(--ds-color-line-2)] pt-5" data-bulk-section={callout}>
      <div className="grid gap-0.5">
        <h3 className="text-[length:var(--fs-16)] font-bold text-[var(--ds-color-ink)]">{title}</h3>
        {hint && <p className="hint">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export default function BulkEditDrawer({
  open, onClose, anchor = null, scope = null, siblingFilters, onSubmitted,
}: {
  open: boolean
  onClose: () => void
  /** The office the user opened this from; its siblings are found by name.
   *  The office record's "Edit all locations" path. */
  anchor?: Office | null
  /**
   * A group, practice or place: "Suggest a change for these 12 offices".
   * The offices come with it (what the search showed, or what the record
   * lists); every office under the node is read only if the person asks.
   */
  scope?: BulkScope | null
  /**
   * The filters the practice was reached under (anchor path only). Only the
   * sites they match are loaded, so a bulk change reaches exactly the records
   * the search showed.
   *
   * A practice filed under two specialties is the case that forces this: Ortho
   * WI has eight sites, six of them Ortho. Reached from a search for Ortho,
   * offering to edit all eight would rewrite two Podiatry records the user
   * never saw. Absent on the standalone route, where no search led here.
   */
  siblingFilters?: OfficeFilters
  onSubmitted?: () => void
}) {
  const [pool, setPool] = useState<BulkOffice[]>([])
  const [which, setWhich] = useState<'matched' | 'all'>('matched')
  const [every, setEvery] = useState<BulkOffice[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [bodyReady, setBodyReady] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [text, setText] = useState<Record<string, string>>({})
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const [status, setStatus] = useState<Record<string, string>>({})
  const [insurance, setInsurance] = useState<Record<string, string>>({})
  const [plans, setPlans] = useState<string[]>([])
  const [specialtyList, setSpecialtyList] = useState<ValueCount[]>([])
  const [subspecialtyList, setSubspecialtyList] = useState<ValueCount[]>([])
  const [placeRows, setPlaceRows] = useState<PlaceOption[]>([])
  /** The one town every picked office moves to (its county comes with it); null is no change. */
  const [townPick, setTownPick] = useState<TownPick | null>(null)
  /** The API's town refusal, said as written under the Town field. */
  const [townError, setTownError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [notesRefusal, setNotesRefusal] = useState<Refusal | null>(null)
  /* Ages seen: kept as they are unless the box is ticked. The
     editor then starts empty -- the sites' own ranges differ, and the list
     replaces every range at each one -- and offers whole-office ranges only,
     since the sites hold different labels. */
  const [agesOn, setAgesOn] = useState(false)
  const [ageRows, setAgeRows] = useState<AgeRangeRow[]>([])
  const [agesCleared, setAgesCleared] = useState(false)
  const { toast } = useToast()
  const { profile } = useAuth()
  /** The new pickers show for Release 1 only. */
  const release1 = profile?.release1 === true
  const specAsk = useSpecialtyAsk()
  const subAsk = useSpecialtyAsk({ subspecialty: true })

  const takePool = (rows: BulkOffice[]) => {
    setPool(rows)
    setSelected(new Set(rows.map((o) => o.id)))
  }

  useEffect(() => {
    if (!open || (!anchor && !scope)) return
    let live = true
    // oxlint-disable-next-line react/set-state-in-effect -- reset the drawer for the newly opened offices before anything is read
    setError('')
    setText({}); setPicks({}); setStatus({}); setInsurance({}); setConfirming(false); setNotesRefusal(null)
    setAgesOn(false); setAgeRows([]); setAgesCleared(false)
    setTownPick(null); setTownError('')
    setEvery(null)
    // The drawer's frame paints first; the form mounts in the next frame
    // (smoothness rule: no big tree in the click's own frame).
    setBodyReady(false)
    const frame = requestAnimationFrame(() => startTransition(() => setBodyReady(true)))

    if (scope) {
      if (scope.matched) {
        setWhich('matched'); takePool(scope.matched); setLoading(false)
      } else if (scope.all) {
        setWhich('all'); setEvery(scope.all); takePool(scope.all); setLoading(false)
      } else if (scope.loadAll) {
        // A record page: no search narrowed it, so "these offices" is the
        // whole node, and the one read is the person's own choice to open this.
        setWhich('all'); takePool([]); setLoading(true)
        scope.loadAll()
          .then((rows) => { if (live) { setEvery(rows); takePool(rows) } })
          .catch(() => { if (live) setError('Couldn’t list the offices here. Try again.') })
          .finally(() => { if (live) setLoading(false) })
      }
    } else if (anchor) {
      setLoading(true)
      // Siblings are offices sharing the provider name -- that is what "all
      // locations of this office" means in this directory, where each site is
      // its own row rather than a child of a parent organisation.
      //
      // name_exact, not a substring search re-filtered here. It used to ask for
      // the substring and drop the near-misses in the browser, which silently
      // lost real siblings whenever enough other practices contained this name
      // to fill the limit before its own sites were reached.
      api.listOffices({
        ...(siblingFilters ?? {}),
        name: anchor.provider_name, name_exact: true, search_field: 'provider_name',
        include_closed: true, limit: MAX_OFFICES,
        sort: undefined, direction: undefined, offset: undefined,
      })
        .then((page) => { if (live) takePool(page.rows.map((o) => fromOffice(o))) })
        .catch((e) => { if (live) setError(e instanceof Error ? e.message : 'Couldn’t load the other locations. Try again.') })
        .finally(() => { if (live) setLoading(false) })
    }
    // The lists the pickers offer: four small reads, once per open.
    // A list that fails to load leaves its picker empty; typing still works.
    const quietly = <T,>(read: () => Promise<T>, keep: (v: T) => void) => {
      Promise.resolve().then(read).then((v) => { if (live) keep(v) }).catch(() => {})
    }
    quietly(() => api.listInsurancePlans(), (p) => setPlans(p.map((x) => x.name)))
    quietly(() => api.listSpecialties(), setSpecialtyList)
    quietly(() => api.listSubspecialties(), setSubspecialtyList)
    quietly(() => api.listPlaces({ scope: 'reference' }), (r) => setPlaceRows(r.options))
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [open, anchor, scope, siblingFilters])

  /** "The 12 that match your search" or "every office under the node". The
   *  second is read here, once, only when chosen. */
  const chooseWhich = (next: 'matched' | 'all') => {
    if (!scope || next === which) return
    setWhich(next)
    setConfirming(false)
    if (next === 'matched') { takePool(scope.matched ?? []); return }
    if (every) { takePool(every); return }
    if (!scope.loadAll) return
    setLoading(true)
    scope.loadAll()
      .then((rows) => { setEvery(rows); takePool(rows) })
      .catch(() => {
        setError('Couldn’t list every office here. Try again.')
        setWhich('matched')
        takePool(scope.matched ?? [])
      })
      .finally(() => setLoading(false))
  }

  const chosen = useMemo(() => pool.filter((o) => selected.has(o.id)), [pool, selected])
  const planSet = useMemo(() => new Set(plans), [plans])

  /* Offices filed under more than one specialty are named with it, so the
     list says which is which. */
  const specialties = useMemo(
    () => [...new Set(pool.map((o) => o.specialty).filter(Boolean))].sort(),
    [pool],
  )

  /* Whether a filter is holding sites back (anchor path). Anything beyond the
     name lookup itself narrows the practice, so the drawer has to say so. */
  const narrowed = useMemo(() => {
    const f = siblingFilters ?? {}
    return Object.entries(f).some(([k, v]) => {
      if (['sort', 'direction', 'limit', 'offset', 'show_unknown', 'include_closed'].includes(k)) return false
      return v !== undefined && v !== false && v !== '' && !(Array.isArray(v) && v.length === 0)
    })
  }, [siblingFilters])

  /** Fields where the picked offices don't currently agree -- compared only
   *  across the offices whose value is already in hand. */
  const divergent = useMemo(() => {
    const out: { key: string; values: string[] }[] = []
    if (chosen.length < 2) return out
    for (const key of COMPARED) {
      const values = new Set<string>()
      for (const o of chosen) {
        const v = o.known[key]
        if (v !== undefined) values.add(shown(key, v, planSet))
      }
      if (values.size > 1) out.push({ key, values: [...values] })
    }
    const ages = new Set(chosen.filter((o) => o.ages_text !== undefined).map((o) => o.ages_text!))
    if (ages.size > 1) out.push({ key: 'age_ranges', values: [...ages] })
    return out
  }, [chosen, planSet])

  /** Sent only when changed: the box ticked, and a list to send
   *  or the "Clear all ages" flag. */
  const agesChanged = agesOn && (agesCleared || ageRows.length > 0)
  const agesText = agesCleared || ageRows.length === 0
    ? AGES_NOT_RECORDED
    : formatRanges(ageRows.map((r) => [r.minAgeMonths, r.underAgeMonths] as const))

  const payload = useMemo(() => {
    const p: Record<string, string | string[]> = {}
    for (const [k, v] of Object.entries(text)) if (v.trim() !== '') p[k] = v.trim()
    for (const [k, v] of Object.entries(picks)) {
      if (v.length === 0) continue
      // Release 1 sends the list itself, below; the joined text never sends.
      if (release1 && k === 'specialty') continue
      p[k] = v.join(', ')
    }
    // A chosen list replaces the list at every chosen office, main first.
    if (release1 && (picks.specialty?.length ?? 0) > 0) {
      p.specialties = [...picks.specialty!]
      p.specialty = picks.specialty![0]
    }
    // The town's text, as the review and the queue read it; its id travels beside it (submit).
    if (townPick) p.location = townPick.location
    for (const [k, v] of Object.entries(status)) if (v !== KEEP) p[k] = v
    for (const [k, v] of Object.entries(insurance)) if (v !== KEEP) p[k] = v
    return p
  }, [text, picks, status, insurance, release1, townPick])

  const changedFields = [
    ...Object.keys(payload).filter((k) => k !== 'specialty' || !('specialties' in payload)),
    ...(agesChanged ? ['age_ranges'] : []),
  ]
  const tooMany = chosen.length > MAX_OFFICES

  /** What each picked office would actually gain, computed here so the person
   *  sees it before sending rather than only at review. A value not in hand
   *  shows as "set to", never as a guessed "before". */
  const effect = useMemo(
    () => chosen.map((o) => {
      const changes: { field: string; before: string | null; after: string }[] = []
      for (const [f, after] of Object.entries(payload)) {
        // The list already names the main; the single key beside it would
        // read the same change twice.
        if (f === 'specialty' && 'specialties' in payload) continue
        const raw = planSet.has(f)
          ? (o.insurance ? (o.insurance[f] ?? 'unknown') : undefined)
          : f === 'specialties'
            ? o.specialties.join('; ')
            : o.known[f as KnownKey]
        const afterText = Array.isArray(after) ? after.join('; ') : after
        if (raw !== undefined && raw.trim() === afterText) continue
        changes.push({
          field: f,
          before: raw === undefined ? null : shown(f, raw, planSet),
          after: shown(f, afterText, planSet),
        })
      }
      // A site already reading the new text, with no program rows the list
      // would remove, is left alone; any other gains the new list.
      if (agesChanged) {
        const before = o.ages_text
        if (before === undefined || before !== agesText || o.holds_programs) {
          changes.push({ field: 'age_ranges', before: before ?? null, after: agesCleared ? 'Clears all ages' : agesText })
        }
      }
      return { office: o, changes }
    }),
    [chosen, payload, planSet, agesChanged, agesText, agesCleared],
  )
  const movedCount = effect.filter((e) => e.changes.length > 0).length

  const submit = async () => {
    const refusal = refuse({ notes: typeof payload.notes === 'string' ? payload.notes : undefined })
    // Back to the form, not the confirm summary -- that is where the Notes
    // field (and the refusal beside it) actually renders.
    if (refusal) { setNotesRefusal(refusal); setConfirming(false); return }
    setSubmitting(true)
    setError('')
    try {
      // The ages go as the request shape: `[]` with the flag for "Clear all
      // ages", the new list otherwise. The `specialties` list travels as names
      // (the API's `validate_specialties`); `ChangeRequestPayload` predates the
      // list, so the one cast sits here.
      const body = { ...payload, ...(townPick ? townWire(townPick) : {}) } as unknown as ChangeRequestPayload
      if (agesChanged) {
        body.age_ranges = agesCleared ? [] : ageRangesPayload(ageRows)
        if (agesCleared) body.age_ranges_cleared = true
      }
      await api.submitChangeRequest({
        change_type: 'bulk_update',
        office_ids: chosen.map((o) => o.id),
        payload: body,
        changes_summary: `${changedFields.map(labelFor).join(', ')} across ${chosen.length} ${chosen.length === 1 ? 'office' : 'offices'}`,
      })
      toast({
        intent: 'positive',
        title: 'Sent for review',
        body: `${changedFields.length} ${changedFields.length === 1 ? 'change' : 'changes'} across ${chosen.length} ${chosen.length === 1 ? 'office' : 'offices'}. A reviewer checks it before the directory changes.`,
      })
      onSubmitted?.()
      onClose()
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setNotesRefusal(serverRefusal); setConfirming(false); return }
      // A refused town is said as written, at the Town field.
      const townWords = townPick ? townRefusal(e instanceof Error ? e.message : '') : null
      if (townWords) { setTownError(townWords); setConfirming(false); return }
      setError(e instanceof ApiError ? e.message : 'Couldn’t send this. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const officeWord = (n: number) => `${n} ${n === 1 ? 'office' : 'offices'}`
  const kicker = scope ? LEVEL_WORD[scope.level] : 'All locations'
  const heading = scope
    ? [scope.name, scope.searched].filter(Boolean).join(' · ')
    : anchor?.provider_name ?? ''
  const offerChoice = Boolean(scope?.matched && (scope.loadAll || scope.all))
  // A place holds its offices "at" it; a group or a practice, "under" it; one
  // office is named whole (this line only reads where no choice is offered).
  const under = scope?.level === 'place' ? 'at' : scope?.level === 'office' ? 'for' : 'under'
  const allLabel = scope
    ? (scope.total !== null ? `All ${officeWord(scope.total)} ${under} ${scope.name}` : `Every office ${under} ${scope.name}`)
    : ''
  const matchedCount = scope?.matched?.length ?? 0

  const setPick = (key: string, value: string[]) => {
    setPicks((p) => ({ ...p, [key]: value }))
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Suggest a change"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="byline numeric" data-bulk-count>
            {chosen.length} of {officeWord(pool.length)} picked · {changedFields.length}{' '}
            {changedFields.length === 1 ? 'change' : 'changes'}
          </span>
          {confirming ? (
            <span className="flex gap-2">
              <Button variant="ghost" onClick={() => setConfirming(false)}>Back</Button>
              <Button variant="primary" icon="check" loading={submitting} onClick={() => void submit()}>
                Submit for review
              </Button>
            </span>
          ) : (
            <Button
              variant="primary"
              iconEnd="chevron-right"
              disabled={chosen.length === 0 || changedFields.length === 0 || tooMany || loading}
              onClick={() => setConfirming(true)}
              data-tour="bulk-review"
            >
              Review changes
            </Button>
          )}
        </div>
      }
    >
      {error && <Alert intent="negative" className="mb-4" onDismiss={() => setError('')}>{error}</Alert>}

      {/* Which offices, before any field: the node, the
          choice between what the search showed and every office under it,
          and what happens next. */}
      <section className={SCOPE_CARD} aria-label="Which offices" data-bulk-scope={scope?.level ?? 'locations'} data-tour="bulk-scope">
        <span className="kicker">{kicker}</span>
        <p className="text-[length:var(--fs-19)] leading-[var(--ds-type-lh-snug)] font-bold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
          {heading}
          <span className="numeric font-semibold text-[var(--ds-color-muted)]"> · {loading ? '…' : officeWord(pool.length)}</span>
        </p>
        {offerChoice && scope && (
          <ChoiceRow
            legend="Which offices?"
            hideLegend
            value={which}
            onChange={chooseWhich}
            disabled={loading}
            options={[
              { value: 'matched', label: `The ${officeWord(matchedCount)} that ${matchedCount === 1 ? 'matches' : 'match'} your search` },
              { value: 'all', label: allLabel, hint: 'Includes offices your search left out.' },
            ]}
          />
        )}
        {!scope && narrowed && (
          // Says what is not here. Without it, "every location" reads as the
          // whole practice, and a chain-wide change would look applied when
          // it reached only part of one.
          <p className="hint">
            Only the locations your search found. Other locations of this practice aren&rsquo;t included.
          </p>
        )}
        <p className="flex items-start gap-2 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          <Icon name="check-circle" size="sm" className="mt-0.5 flex-none text-[var(--ds-color-accent)]" />
          A reviewer checks it before the directory changes.
        </p>
      </section>

      {loading || !bodyReady ? (
        <div className="mt-5"><Skeleton rows={6} /></div>
      ) : confirming ? (
        <div className="mt-5 grid gap-3" data-bulk-review>
          <Alert
            intent={movedCount === chosen.length ? 'info' : 'caution'}
            title={`${movedCount} of ${officeWord(chosen.length)} change`}
          >
            {movedCount === chosen.length
              ? 'Every office you picked is affected.'
              : `${chosen.length - movedCount} already ${chosen.length - movedCount === 1 ? 'matches' : 'match'} and will be left alone.`}
          </Alert>
          <ul className="grid gap-2">
            {effect.map(({ office, changes }) => (
              <li key={office.id} className={OFFICE_ROW}>
                <p className="text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
                  {office.town || 'No town yet'}
                  <span className="font-normal text-[var(--ds-color-muted)]"> · {office.name}</span>
                  {office.is_closed && <span className="text-[var(--ds-color-no)]"> · Closed</span>}
                </p>
                {changes.length === 0 ? (
                  <p className="byline">Already matches, so no change.</p>
                ) : (
                  <ul className="mt-1 grid grid-cols-[minmax(0,1fr)]">
                    {changes.map((c) => (
                      <li key={c.field} className={LEDGER_LINE}>
                        <span className={LEDGER_LABEL}>{labelFor(c.field)}</span>
                        <Leader />
                        {/* Was, struck, then what it becomes; a value not in
                            hand says "set to", never a guessed before. The
                            arrow and the strike say it, not a colour. */}
                        <span className={`${LEDGER_VALUE} inline-flex flex-wrap items-baseline justify-end gap-x-1.5`}>
                          {c.before === null
                            ? <span className="font-normal text-[var(--ds-color-muted)]">set to</span>
                            : <span className="struck font-normal">{c.before}</span>}
                          {c.before !== null && <span aria-hidden="true" className="font-normal text-[var(--ds-color-muted)]">→</span>}
                          <span>{c.after}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-5 grid gap-5">
          <div className="grid gap-2">
            <div className="grid gap-0.5">
              <h3 className="text-[length:var(--fs-16)] font-bold text-[var(--ds-color-ink)]">Offices</h3>
              <p className="hint">Untick any office this shouldn&rsquo;t change.</p>
            </div>
            {/* No box of its own to scroll: the drawer's body is the one
                scroller while it is open, so a seven- or
                seventy-office node simply makes the form longer. */}
            <ul className="grid gap-0.5" data-callout="bulk-locations">
              {pool.map((o) => (
                <li key={o.id} className="min-w-0">
                  <Checkbox
                    label={
                      `${o.town || '—'} · ${o.name}` +
                      // Named only where the offices span more than one, so
                      // the usual list stays a list of towns.
                      (specialties.length > 1 && o.specialty ? ` · ${o.specialty}` : '') +
                      (o.is_closed ? ' (closed)' : '')
                    }
                    checked={selected.has(o.id)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const next = new Set(s)
                        if (e.target.checked) next.add(o.id)
                        else next.delete(o.id)
                        return next
                      })
                    }
                  />
                </li>
              ))}
            </ul>
            {tooMany && (
              <Alert intent="caution">
                One suggestion can cover up to {MAX_OFFICES} offices. Untick some to go on.
              </Alert>
            )}
          </div>

          {divergent.length > 0 && (
            // These may differ deliberately -- one site with its own fax line.
            // Overwriting without saying so flattens real variation.
            <Alert intent="caution" title="These offices have different answers">
              <ul className="grid gap-1">
                {divergent.map((d) => (
                  <li key={d.key} className="text-[length:var(--fs-13)] [overflow-wrap:anywhere]">
                    <span className="font-semibold">{labelFor(d.key)}</span>{' '}
                    <span className="text-[var(--ds-color-muted)]">{d.values.join(' · ')}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5">Setting one of these gives every office you picked the same answer.</p>
            </Alert>
          )}

          <Section title="Answers" hint="Leave a field on No change to keep what each office has." callout="answers">
            {/* The office's own Suggest a change asks these as segmented
                answers (Taking / Not taking / Not sure); bulk edit asks them
                the same way, with No change first and chosen by default --
                the spec's tighter seg, so all four fit one row at 390 wide;
                in the narrowest sheet (360) they sit two by two rather than
                leaving one alone on a second line, as the plans below do. */}
            <div className="@container flex flex-wrap gap-x-6 gap-y-4">
              {STATUS_FIELDS.map((f, i) => (
                <div key={f.key} className="grid min-w-0 content-start gap-1.5 @max-[21rem]:w-full">
                  <span className="label">{f.label}</span>
                  {/* "No change" is every one of these controls' default
                      choice, so the text alone can't tell them apart -- the
                      cluster shares one callout name, and data-callout-index
                      (source order, 0-based) is what lets a selector pick
                      one deterministically:
                      [data-callout="bulk-field-keep"][data-callout-index="0"]
                      is New patients. SegmentedControl doesn't forward
                      unknown props, so the hook needs this carrier div. */}
                  <div data-callout="bulk-field-keep" data-callout-index={i}>
                    <SegmentedControl
                      size="sm"
                      ariaLabel={f.label}
                      options={statusOptions(f.key)}
                      value={status[f.key] ?? KEEP}
                      onChange={(v) => setStatus((s) => ({ ...s, [f.key]: v }))}
                      className="@max-[21rem]:grid @max-[21rem]:w-full @max-[21rem]:grid-cols-2"
                    />
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Insurance" hint="Only the plans you set are changed." callout="insurance">
            {plans.length === 0 ? (
              <p className="hint">No plans on the list yet.</p>
            ) : (
              /* The office's own Suggest a change asks each plan as a
                 segmented answer (Accepts / Doesn't accept / Not sure); bulk
                 edit asks it the same way, with No change first and chosen by
                 default, laid out as the Answers above: the name over its
                 answer. All four fit one row in the drawer; in a phone's
                 narrower sheet they sit two by two rather than leaving one
                 alone on a second line. */
              <ul className="@container grid gap-4" data-bulk-plans>
                {plans.map((plan) => (
                  <li key={plan} className="grid min-w-0 content-start gap-1.5">
                    <span className="label [overflow-wrap:anywhere]">{plan}</span>
                    <SegmentedControl
                      size="sm"
                      ariaLabel={`${plan} at every office you picked`}
                      options={insuranceOptions}
                      value={insurance[plan] ?? KEEP}
                      onChange={(v) => setInsurance((s) => ({ ...s, [plan]: v }))}
                      className="justify-self-start @max-[23.5rem]:grid @max-[23.5rem]:w-full @max-[23.5rem]:grid-cols-2"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Contact" hint="Leave a field empty to keep what each office has." callout="contact">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {TEXT_FIELDS.map((f) => (
                <Field key={f.key} label={f.label}>
                  {(a) => (
                    <Input
                      value={text[f.key] ?? ''}
                      onChange={(e) => setText((t) => ({ ...t, [f.key]: e.target.value }))}
                      placeholder="No change"
                      inputMode={f.mode}
                      {...a}
                    />
                  )}
                </Field>
              ))}
            </div>
          </Section>

          <Section
            title="Specialty"
            hint={release1
              ? 'Choose from the list. Specialties and subspecialties replace the list at every office you picked.'
              : 'Choose from the list. Tags replace the list at every office you picked.'}
            callout="specialty"
          >
            <PickField label={<span className="label" id="bulk-specialty">{release1 ? 'Specialties' : 'Specialty'}</span>}>
              {release1 ? (
                // No notes action here: the Notes box below replaces the
                // note at every office picked, so approval would wipe each
                // office's notes. Only the panel and the wizard offer it.
                <SpecialtyPicker
                  mode="specialties"
                  value={picks.specialty ?? []}
                  onChange={(v) => setPick('specialty', v)}
                  options={specialtyList.map((s) => ({ value: s.value, count: s.count }))}
                  ariaLabelledBy="bulk-specialty"
                  placeholder="No change"
                  standardList
                />
              ) : (
                <>
                <SearchSelect
                  placeholder="No change"
                  options={specialtyList.map((s) => ({ value: s.value, count: s.count }))}
                  value={picks.specialty ?? []}
                  onChange={(v) => setPick('specialty', v)}
                  multiple={false}
                  ariaLabelledBy="bulk-specialty"
                  allowCreate
                  canCreate={NO_NEW_NAMES}
                  emptyAction={specAsk.emptyAction}
                />
                  {specAsk.line}
                </>
              )}
            </PickField>
            <PickField label={<span className="label" id="bulk-subspecialty">Tags</span>}>
              {release1 ? (
                // No notes action here either (see above).
                <SpecialtyPicker
                  mode="tags"
                  value={picks.subspecialty ?? []}
                  onChange={(v) => setPick('subspecialty', v)}
                  options={subspecialtyList.map((s) => ({ value: s.value, count: s.count }))}
                  ariaLabelledBy="bulk-subspecialty"
                  placeholder="No change"
                  standardList
                />
              ) : (
                <>
                <SearchSelect
                  placeholder="No change"
                  options={subspecialtyList.map((s) => ({ value: s.value, count: s.count }))}
                  value={picks.subspecialty ?? []}
                  onChange={(v) => setPick('subspecialty', v)}
                  ariaLabelledBy="bulk-subspecialty"
                  allowCreate
                  canCreate={NO_NEW_NAMES}
                  emptyAction={subAsk.emptyAction}
                />
                  {subAsk.line}
                </>
              )}
            </PickField>
          </Section>

          <Section
            title="Where"
            hint="Only when every office you picked is at the same place."
            callout="where"
          >
            <Field label="Street address">
              {(a) => (
                <Input
                  value={text.address_line ?? ''}
                  onChange={(e) => setText((t) => ({ ...t, address_line: e.target.value }))}
                  placeholder="No change"
                  {...a}
                />
              )}
            </Field>
            {/* One town from the list; its county comes with it. */}
            <TownField
              options={placeRows}
              value={townPick}
              onChange={(pick) => { setTownPick(pick); setTownError('') }}
              emptyText="No change"
              error={townError || undefined}
            />
          </Section>

          <Section title="Ages seen" callout="ages">
            <Checkbox
              label="Change the ages seen at every office you picked"
              checked={agesOn}
              onChange={(e) => { setAgesOn(e.target.checked); if (!e.target.checked) { setAgeRows([]); setAgesCleared(false) } }}
            />
            {agesOn && (
              <div className="grid gap-2">
                <p className="hint">Replaces the ages at each office you picked, program ages included.</p>
                <AgeRangeEditor
                  ranges={ageRows}
                  onChange={(next) => { setAgeRows(next); setAgesCleared(false) }}
                  onClearAll={() => { setAgeRows([]); setAgesCleared(true) }}
                  // A held clinic keeps the single-specialty presets
                  // exactly; Release 1 orders by the picked list.
                  {...(release1
                    ? { specialties: (picks.specialty?.length ?? 0) > 0 ? picks.specialty! : specialties }
                    : { specialty: specialties[0] ?? null })}
                />
              </div>
            )}
          </Section>

          <Section title="Notes" callout="notes">
            <div>
              <Field label="Notes" hint="Replaces the note at every office you picked. Leave empty for no change.">
                {(a) => (
                  <Textarea
                    rows={2}
                    value={text.notes ?? ''}
                    onChange={(e) => { setText((t) => ({ ...t, notes: e.target.value })); setNotesRefusal(null) }}
                    placeholder="No change"
                    {...a}
                  />
                )}
              </Field>
              <SensitiveWarning text={text.notes ?? ''} refusal={notesRefusal} />
            </div>
          </Section>

          <p className="hint" data-bulk-held="custom-fields">
            Custom fields are changed one office at a time, from the office&rsquo;s own record.
          </p>
        </div>
      )}
    </Drawer>
  )
}
