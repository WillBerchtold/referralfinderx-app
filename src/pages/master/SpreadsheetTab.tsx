import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { ListImportState, ListLoadBody, ListLoadName, ListLoadResult, StandardPlan } from '../../lib/types'
import { SpreadsheetError, readWorkbook, type Workbook } from '../../lib/spreadsheet'
import {
  FIELD_LABEL, FIELD_ORDER, FORMAT_LABEL, MANY, MAX_BODY_BYTES, STATE_NAMES, allSheets, buildList, findHeader, insurerWords,
  jsonBytes, leftOutCsv, looksLikePatientInformation, planHeading, readColumns, tagWords, rowWords, sampleCsv, type Column, type Evidence,
  type Field, type Note,
} from '../../lib/listColumns'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import FormField from '../../ui/Field'
import Select from '../../ui/Select'
import Panel from '../../ui/Panel'
import ListRows from '../../ui/ListRows'
import Skeleton from '../../ui/Skeleton'
import Checkbox from '../../ui/Checkbox'

type Step = 'choose' | 'columns' | 'review' | 'done'

/** One column of theirs: the standard's card -- the 6 corner on the surface inside the hairline, as on Users. */
const CARD =
  'grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-3.5 ' +
  'sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center'

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** The clinic's plan an insurance column's heading already names, as a choice; '' (the default) is the clinic's
 *  own plan under the heading, found by name or added. */
function planFor(name: string, plans: StandardPlan[]): string {
  const plan = plans.find((p) => words(p.name) === words(name))
  return plan ? `plan:${plan.id}` : ''
}

/** Insurance is insurer x line. A heading that names a line ("Tufts Medicare") says it; an insurer alone does not. */
const LINE_WORDS = /\b(commercial|medicaid|medicare|duals?|dual eligible|advantage|marketplace|chip)\b/i
const LINES = [
  { value: 'commercial', label: 'Commercial' }, { value: 'medicaid', label: 'Medicaid' },
  { value: 'medicare', label: 'Medicare' }, { value: 'duals', label: 'Duals' },
] as const
type Line = (typeof LINES)[number]['value']

const KIND_LABEL: Record<ListLoadName['kind'], string> = {
  town: 'Town', specialty: 'Specialty', subspecialty: 'Subspecialty', tag: 'Tag', insurance: 'Insurance',
}
const KEEP = 'keep'
/** An answer in the review, by the entry's own key (`ref`): one covers every row with that value. */
type Answer = { kind: ListLoadName['kind']; typed: string; choice: string }
/** Three or more values with one suggestion each get one control that accepts them all. */
const MIN_USE_ALL = 3

/** The cells shown beside a column: a cell that looks like patient information is never shown. */
function sampleWords(samples: string[]): string {
  if (!samples.length) return 'Empty'
  return samples.map((s) => (looksLikePatientInformation(s) ? '(hidden)' : s.length > 40 ? `${s.slice(0, 39)}…` : s)).join(' · ')
}

/**
 * What was tidied, one pattern for every kind of value: a known spelling shown with its standard name, a close or
 * shared one offered (applied only if accepted), and the rest kept as typed, the clinic's own. One answer covers every
 * row with that value; the defaults are already chosen, so a person can load without touching any of it.
 */
function Tidied({ names, formats, answers, askLines, lineChoice, lineRefs, onAnswer, onAnswers, onLines, onLineRefs }: {
  names: ListLoadName[]
  formats: ReturnType<typeof buildList>['formats']
  answers: ReadonlyMap<string, Answer>
  askLines: string[]
  lineChoice: ReadonlyMap<string, Line[]>
  lineRefs: ReadonlyMap<string, string[]>
  onAnswer: (n: ListLoadName, value: string) => void
  onAnswers: (picked: ListLoadName[]) => void
  onLines: (name: string, lines: Line[]) => void
  onLineRefs: (name: string, refs: string[]) => void
}) {
  // An insurer heading ("Aetna") is said by its line question below, not in the list of values.
  // A heading already written as the list's name ("TennCare") changes nothing to show.
  const changed = names.filter((n) => n.outcome !== 'own' && !n.ask_lines && !(n.outcome === 'standard' && n.standard === n.typed))
  const insurerLines = names.filter((n) => n.ask_lines)
  // An insurance column split into lines is said by its line question, not again as kept.
  const own = names.filter((n) => n.outcome === 'own' && !(n.kind === 'insurance' && (lineChoice.get(n.typed) ?? []).length))
  const formatRows = Object.entries(formats) as [keyof typeof FORMAT_LABEL, { count: number; from: string; to: string }][]
  // Values with one suggestion each; one control accepts them all when there are enough to save clicks.
  const singles = changed.filter((n) => n.outcome === 'suggest' && n.suggestions.length === 1)
  const open = singles.filter((n) => answers.get(n.ref)?.choice !== n.suggestions[0].value)
  if (!changed.length && !own.length && !formatRows.length && !askLines.length && !insurerLines.length) return null
  const row = 'grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 px-2.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]'
  return (
    <section aria-label="How your values were read" className="grid min-w-0 gap-2">
      <h3 className="label">How your values were read</h3>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="byline">One answer covers every row with that value. Nothing here needs an answer to load.</p>
        {singles.length >= MIN_USE_ALL && (
          <Button variant="ghost" size="sm" disabled={!open.length} onClick={() => onAnswers(open)}>
            {open.length ? `Use all ${open.length} suggestions` : 'All suggestions used'}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]">
        {changed.map((n) => {
          const value = answers.get(n.ref)?.choice ?? ''
          const where = n.kind === 'town' ? `, ${n.state}` : ''
          return (
            <li key={n.ref} className={row}>
              <div className="min-w-0">
                <p className="text-[var(--ink)]">
                  <span className="byline mr-1.5">{KIND_LABEL[n.kind]}</span>
                  {n.outcome === 'standard'
                    ? <>{`${n.typed}${where}`} <span aria-hidden="true">→</span><span className="sr-only">becomes</span> <b>{n.standard}</b>{n.subspecialty && <>{', '}<b>{n.subspecialty}</b></>}</>
                    : <>{`${n.typed}${where}`}</>}
                </p>
                <p className="byline">{`${n.read_as && n.read_as !== n.typed ? `Read as “${n.read_as}” · ` : ''}${n.subspecialty ? `${n.subspecialty} is kept as the subspecialty · ` : ''}${plural(n.offices, 'office', 'offices')}${n.outcome === 'suggest' ? (n.kind === 'town' ? ' · more than one town has this name, or it is close to one' : n.kind === 'insurance' ? ' · close to a line on the insurance list' : n.suggestions.length > 1 ? ' · fits more than one standard name' : ' · close to a standard name') : ''}`}</p>
              </div>
              {n.outcome === 'standard' && (n.kind === 'town' || n.kind === 'insurance') && (
                <Select aria-label={`${n.typed}${where}: use`} value={value} onChange={(e) => onAnswer(n, e.target.value)}>
                  <option value="">{`Use “${n.standard}”`}</option>
                  <option value={KEEP}>{`Keep “${n.typed}”`}</option>
                </Select>
              )}
              {n.outcome === 'suggest' && (
                <Select aria-label={`${n.typed}${where}: use`} value={value === KEEP ? '' : value} onChange={(e) => onAnswer(n, e.target.value)}>
                  <option value="">{`Keep “${n.typed}” as written`}</option>
                  {n.suggestions.map((o) => <option key={o.value} value={o.value}>{`Use ${o.label}`}</option>)}
                </Select>
              )}
            </li>
          )
        })}
        {formatRows.map(([kind, f]) => (
          <li key={`format-${kind}`} className={row}>
            <div className="min-w-0">
              <p className="text-[var(--ink)]">
                <span className="byline mr-1.5">{FORMAT_LABEL[kind]}</span>
                {f.from} <span aria-hidden="true">→</span><span className="sr-only">becomes</span> <b>{f.to}</b>
              </p>
              <p className="byline">{`${plural(f.count, 'cell', 'cells')} written this way or another, all in one form`}</p>
            </div>
          </li>
        ))}
        {insurerLines.map((n) => {
          const chosen = lineRefs.get(n.typed) ?? []
          const toggle = (ref: string, on: boolean) => onLineRefs(n.typed, on ? [...chosen, ref] : chosen.filter((r) => r !== ref))
          const local = n.suggestions.filter((o) => o.in_state !== false)
          const other = n.suggestions.filter((o) => o.in_state === false)
          const boxes = (list: typeof n.suggestions) => list.map((o) => (
            <Checkbox key={o.value} label={o.label} checked={chosen.includes(o.value)}
              onChange={(e) => toggle(o.value, e.target.checked)} />
          ))
          return (
            <li key={n.ref} className="grid min-w-0 gap-2 px-2.5 py-2.5">
              <p className="text-[var(--ink)]"><span className="byline mr-1.5">Insurance</span>{`Which lines does “${n.typed}” cover?`}</p>
              <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2" role="group" aria-label={`Lines ${n.typed} covers`}>
                {boxes(local)}
                <Checkbox label="Not sure" checked={chosen.length === 0} disabled={chosen.length === 0}
                  onChange={() => onLineRefs(n.typed, [])} />
              </div>
              {other.length > 0 && (
                <div className="grid min-w-0 gap-1.5">
                  <p className="byline">Lines the insurance list does not show in your state</p>
                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2" role="group" aria-label={`Other lines of ${n.typed}`}>
                    {boxes(other)}
                  </div>
                </div>
              )}
              <p className="byline">{chosen.length
                ? `Each becomes a plan of its own, matched to the insurance list: ${n.suggestions.filter((o) => chosen.includes(o.value)).map((o) => o.label).join(', ')}.`
                : `Kept as one plan of your own, “${n.typed}”.`}</p>
            </li>
          )
        })}
        {askLines.map((name) => {
          const chosen = lineChoice.get(name) ?? []
          const toggle = (line: Line, on: boolean) => onLines(name, on ? [...chosen, line] : chosen.filter((l) => l !== line))
          return (
            <li key={`lines-${name}`} className="grid min-w-0 gap-2 px-2.5 py-2.5">
              <p className="text-[var(--ink)]"><span className="byline mr-1.5">Insurance</span>{`Which lines does “${name}” cover?`}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={`Lines ${name} covers`}>
                {LINES.map((l) => (
                  <Checkbox key={l.value} label={l.label} checked={chosen.includes(l.value)}
                    onChange={(e) => toggle(l.value, e.target.checked)} />
                ))}
                <Checkbox label="Not sure" checked={chosen.length === 0} disabled={chosen.length === 0}
                  onChange={() => onLines(name, [])} />
              </div>
              <p className="byline">{chosen.length ? `Each becomes a plan of its own: ${chosen.map((c) => `${name} ${LINES.find((l) => l.value === c)?.label}`).join(', ')}.` : `Kept as one plan, “${name}”.`}</p>
            </li>
          )
        })}
      </ul>
      {own.length > 0 && (
        <p className="byline">
          {`Kept as written, as your own: ${own.slice(0, 12).map((n) => `${n.typed}${n.kind === 'town' ? `, ${n.state}` : ''}`).join(' · ')}${own.length > 12 ? ` and ${own.length - 12} more` : ''}.`}
        </p>
      )}
    </section>
  )
}

/** Rows by their number in the file, each with its reason in full: a reason is what a person acts on, so it wraps
 *  rather than being cut (ListRows' lines are cut to one). The same hairline-divided rows. */
function RowNotes({ label, notes, rowLabel = (n) => `row ${n}` }: { label: string; notes: Note[]; rowLabel?: (row: number) => string }) {
  return (
    <ul aria-label={label} className="divide-y divide-[var(--ds-color-line)]">
      {notes.map((n) => (
        <li key={`${n.row}:${n.reason}`} className="px-2.5 py-2.5">
          <p className="text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">{upper(rowLabel(n.row))}</p>
          <p className="byline">{n.reason}</p>
        </li>
      ))}
    </ul>
  )
}

export default function SpreadsheetTab() {
  const [info, setInfo] = useState<ListImportState | null>(null)
  const [infoError, setInfoError] = useState('')
  const [plans, setPlans] = useState<StandardPlan[]>([])
  const [step, setStep] = useState<Step>('choose')
  const [fileName, setFileName] = useState('')
  const [book, setBook] = useState<Workbook | null>(null)
  const [sheetAt, setSheetAt] = useState(0)
  const [headerRow, setHeaderRow] = useState(0)
  const [columns, setColumns] = useState<Column[]>([])
  const [planChoice, setPlanChoice] = useState<Record<number, string>>({})
  const [stateChoice, setStateChoice] = useState('')
  // The person's answers in the review: per typed value ("keep", or an accepted suggestion), and per insurance
  // column headed by an insurer alone, the lines it covers ([]: not sure).
  // Maps, never plain objects: a value or heading such as "__proto__" or "constructor" is only a key.
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(new Map())
  const [lineChoice, setLineChoice] = useState<ReadonlyMap<string, Line[]>>(new Map())
  // Per insurance column headed by an insurer the insurance list knows alone ("Aetna"): the lines it covers.
  const [lineRefs, setLineRefs] = useState<ReadonlyMap<string, string[]>>(new Map())
  const [evidence, setEvidence] = useState<Evidence>({})
  const [showColumns, setShowColumns] = useState(false)
  const [startOffices, setStartOffices] = useState(0)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<ListLoadResult | null>(null)
  const [result, setResult] = useState<ListLoadResult | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    api.listImportState()
      .then((got) => {
        setInfo(got)
        // The standard tags and the insurers the list knows: a Y/N column headed by a tag ("Sleep Study") is that
        // tag, and a column whose cells are mostly insurers is a list of plans, whatever it is called.
        setEvidence({ tags: tagWords(got.tags ?? []), insurers: insurerWords(got.insurers ?? []) })
      })
      .catch((e) => setInfoError(e instanceof Error ? e.message : 'Could not load. Try again.'))
    api.listInsurancePlans().then((p) => setPlans(p as StandardPlan[])).catch(() => setPlans([]))
  }, [])

  // Each step's heading takes focus, so a keyboard or screen-reader user starts at the top of the new step.
  const opened = useRef(false)
  useEffect(() => {
    // Not on opening the tab: focus stays on the tab a person chose.
    if (opened.current) heading.current?.focus()
    opened.current = true
  }, [step])

  const sheet = book?.sheets[sheetAt]
  const rows = useMemo(() => sheet?.rows ?? [], [sheet])
  /** A row by its number in the file: "row 12", or for sheets read together, "row 12 of Cardiology". */
  const rowLabel = (n: number) => {
    const o = sheet?.origin?.[n - 1]
    return o ? `row ${o.row} of ${o.sheet}` : `row ${n}`
  }

  const openSheet = (wb: Workbook, at: number, header?: number) => {
    const r = wb.sheets[at].rows
    const h = header ?? findHeader(r)
    const cols = readColumns(r, h, evidence)
    setSheetAt(at)
    setHeaderRow(h)
    setColumns(cols)
    setPlanChoice(Object.fromEntries(cols.filter((c) => c.field === 'insurer').map((c) => [c.index, planFor(planHeading(c.header.replace(/^insurer\s*:\s*/i, '')), plans)])))
    setAnswers(new Map())
    setLineChoice(new Map())
    setLineRefs(new Map())
    setStateChoice('')
    setShowColumns(false)
  }

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError('')
    setReading(true)
    try {
      const read = await readWorkbook(new Uint8Array(await file.arrayBuffer()), file.name)
      // Sheets that are one kind of list (one per specialty, per region) are offered read together, first.
      const together = allSheets(read.sheets)
      const wb = together ? { ...read, sheets: [together, ...read.sheets] } : read
      setBook(wb)
      setFileName(file.name)
      openSheet(wb, 0)
      setStartOffices(info?.offices ?? 0)
      setPreview(null)
      setResult(null)
      setStep('columns')
    } catch (err) {
      setFileError(err instanceof SpreadsheetError ? err.message : 'This file could not be read. Save it again as .xlsx or .csv, then choose it again.')
    } finally {
      setReading(false)
    }
  }

  /** The columns as sent: an insurance column left out is not loaded. */
  const effective = useMemo(
    () => columns.map((c) => (c.field === 'insurer' && planChoice[c.index] === 'skip' ? { ...c, field: 'skip' as Field } : c)),
    [columns, planChoice],
  )
  const built = useMemo(() => (book ? buildList(rows, headerRow, effective, sheet?.rowNumbers) : null),
    [book, rows, headerRow, effective, sheet])
  const twice = FIELD_ORDER.filter((f) => !MANY.has(f) && columns.filter((c) => c.field === f).length > 1)
  const insurerCols = effective.filter((c) => c.field === 'insurer')
  // Columns matched to one of the clinic's plans: two matched to the same plan answer it together.
  const samePlan = [...new Set(insurerCols.map((c) => planChoice[c.index]).filter((p) => p && p !== 'skip'))]
    .map((p) => ({ plan: plans.find((x) => `plan:${x.id}` === p)?.name ?? '', columns: insurerCols.filter((c) => planChoice[c.index] === p).map((c) => c.header) }))
    .filter((x) => x.columns.length > 1)
  const together = [...(built?.combined ?? []), ...samePlan]
  // The state for rows that give none: the person's choice, else the state most rows give, else the clinic's own.
  const stateFor = stateChoice || built?.commonState || (info?.states.length === 1 ? info.states[0] : '')
  const noState = built?.noState.length ?? 0
  // Columns with something in them that are not loaded (a notes column, a column left out).
  const notLoaded = columns.filter((c) => (c.locked || c.field === 'skip') && c.samples.length > 0).map((c) => c.header)
  // Every column read as a field (or a notes column, never loaded): the step is a quick confirmation.
  const quick = !showColumns && columns.length > 0 && columns.every((c) => c.locked || c.field !== 'skip')
    && FIELD_ORDER.every((f) => MANY.has(f) || columns.filter((c) => c.field === f).length <= 1)
  // Every insurance column as sent (a Y or N column, or a name from a column that lists plans).
  const insurerNames = built ? built.columns.filter((c) => c.startsWith('insurer:')).map((c) => c.slice(8)) : []
  // Y and N columns come first in what is sent, in order; then the names a list column holds.
  // A heading the review read as a line of the insurance list, or as an insurer whose lines it asks, is not asked here.
  const readAsList = new Set((preview?.names ?? []).filter((n) => n.kind === 'insurance' && n.outcome !== 'own').map((n) => words(n.typed)))
  /** The Y/N column a plan sent comes from (by its plain heading), if any. */
  const columnOf = (name: string) => insurerCols.find((c) => words(planHeading(c.header)) === words(name))
  const askLines = insurerNames.filter((n) => {
    const col = columnOf(n)
    return !LINE_WORDS.test(n) && !(col && planChoice[col.index]) && !readAsList.has(words(n))
  })

  const body = (given: ReadonlyMap<string, Answer> = answers, givenLines: ReadonlyMap<string, Line[]> = lineChoice,
    givenRefs: ReadonlyMap<string, string[]> = lineRefs, givenState: string = stateFor): ListLoadBody | null => {
    if (!built) return null
    return {
      columns: built.columns,
      rows: built.rows,
      state: noState > 0 && givenState ? givenState : undefined,
      plans: insurerNames.map((name) => {
        const col = columnOf(name)
        const [kind, id] = ((col && planChoice[col.index]) ?? '').split(/:(.*)/)
        if (kind === 'plan') return { column: name, plan_id: Number(id) }
        const refs = givenRefs.get(name)
        if (refs?.length) return { column: name, ref_ids: refs }
        return { column: name, lines: givenLines.get(name) ?? [] }
      }),
      answers: [...given].map(([ref, a]) => ({ kind: a.kind, typed: a.typed, ref, choice: a.choice })),
    }
  }
  const sent = body()
  const tooBig = !!sent && jsonBytes(sent) > MAX_BODY_BYTES

  const fileRow = (row: number) => built?.fileRows[row - 1] ?? row
  /** A server sentence that names another sent row ("Same office as row 2") names it by its row in the file. */
  const inFile = (reason: string) => reason.replace(/\b(row|Row) (\d+)\b/g, (_m, w: string, n: string) => {
    const said = rowLabel(fileRow(Number(n)))
    return w === 'Row' ? upper(said) : said
  })
  /** A refusal the server names by its row in what was sent, said by its row in the file. */
  const refusal = (e: unknown) => {
    if (!(e instanceof Error)) return 'Something went wrong. Try again.'
    if (e instanceof ApiError && e.status === 422) {
      return inFile(e.message)
    }
    return e.message
  }

  const review = async () => {
    const b = body()
    if (!b) return
    setBusy(true)
    setError('')
    try {
      setPreview(await api.previewList(b))
      setStep('review')
    } catch (e) {
      setError(refusal(e))
    } finally {
      setBusy(false)
    }
  }

  /** An answer in the review: one decision for every row with that value. It shows at once and every control stays
   *  usable; the counts are read again, and only the newest reading is shown (an older one that arrives late is
   *  dropped). */
  const asked = useRef(0)
  const [counting, setCounting] = useState(false)
  const answer = async (nextAnswers: ReadonlyMap<string, Answer>, nextLines: ReadonlyMap<string, Line[]> = lineChoice,
    nextRefs: ReadonlyMap<string, string[]> = lineRefs, nextState: string = stateFor) => {
    setAnswers(nextAnswers)
    setLineChoice(nextLines)
    setLineRefs(nextRefs)
    setStateChoice(nextState)
    const b = body(nextAnswers, nextLines, nextRefs, nextState)
    if (!b) return
    const mine = ++asked.current
    setCounting(true)
    setError('')
    try {
      const got = await api.previewList(b)
      if (mine === asked.current) setPreview(got)
    } catch (e) {
      if (mine === asked.current) setError(refusal(e))
    } finally {
      if (mine === asked.current) setCounting(false)
    }
  }

  const load = async () => {
    const b = body()
    if (!b) return
    setBusy(true)
    setError('')
    try {
      const done = await api.applyList(b)
      setResult(done)
      setStep('done')
      api.listImportState().then(setInfo).catch(() => undefined)
    } catch (e) {
      setError(refusal(e))
    } finally {
      setBusy(false)
    }
  }

  /** Every row that is not added, by its row in the file, with its reason: the browser's and the server's. */
  const leftOut = (r: ListLoadResult | null): Note[] =>
    [...(built?.skipped ?? []), ...(r?.look ?? []).map((l) => ({ row: fileRow(l.row), reason: inFile(l.reason ?? '') }))]
      .sort((a, b) => a.row - b.row)
  const notes = (r: ListLoadResult | null): Note[] =>
    [...(built?.notes ?? []), ...(r?.blanked ?? []).map((l) => ({
      row: fileRow(l.row), reason: `The ${l.field} could not be read, so the office is added without it.`,
    }))].sort((a, b) => a.row - b.row)

  /** Rows the server set aside as the same office as an earlier row of this spreadsheet, not as one already here. */
  const repeats = (r: ListLoadResult) => r.already.filter((a) => /^Same office as row \d+/.test(a.reason ?? '')).length

  const startOver = () => {
    setStep('choose')
    setBook(null)
    setColumns([])
    setPreview(null)
    setResult(null)
    setError('')
  }

  /** The rows left out, to fix and load again; rows already in the directory are in it too, marked as such. */
  const saveLeftOut = (r: ListLoadResult | null) => {
    const already = (r?.already ?? []).map((a) => ({ row: fileRow(a.row), reason: inFile(a.reason ?? '') }))
    download(`${fileName.replace(/\.[^.]*$/, '') || 'spreadsheet'} - rows to fix.csv`,
      leftOutCsv(rows, effective, [...leftOut(r), ...already], sheet?.rowNumbers, (n) => upper(rowLabel(n))))
  }

  if (infoError) return <Alert intent="negative" title="This page did not load">{infoError}</Alert>
  if (!info) return <Skeleton rows={3} />
  if (!info.can_load) {
    return <Alert intent="info" title="Not available here">Only a clinic’s own directory can take a spreadsheet.</Alert>
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      {step === 'choose' && (
        <Panel title={<span ref={heading} tabIndex={-1} className="!outline-none">Load your spreadsheet</span>} icon="file-text">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
            <p>
              Choose the spreadsheet of offices your clinic already keeps, as it is: an Excel workbook (.xlsx) or a
              CSV file. You will see what each column fills and what will be added before anything changes.
            </p>
            <p className="text-[var(--muted)]">
              The file is read on this computer. Only the columns you choose are sent, and notes columns never are.
              {info.offices > 0 && ` Offices already in your directory (${info.offices.toLocaleString('en-US')} now) are never changed.`}
            </p>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,.xlsm,.csv,.txt,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void choose(e)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon="plus" loading={reading} busyLabel="Reading the file" onClick={() => fileInput.current?.click()}>
                Choose a spreadsheet
              </Button>
              <Button variant="ghost" icon="download" onClick={() => download('sample-offices.csv', sampleCsv())}>
                Download a sample
              </Button>
            </div>
            {fileError && <Alert intent="negative" title="This file could not be read">{fileError}</Alert>}
          </div>
        </Panel>
      )}

      {step === 'columns' && book && built && (
        <Panel
          title={<span ref={heading} tabIndex={-1} className="!outline-none">Match the columns</span>}
          meta={fileName}
          icon="file-text"
        >
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            {quick ? (
              <p className="text-[length:var(--fs-15)] text-[var(--ink)]">
                {`Every column was recognized. Check what each one fills, then review.`}
              </p>
            ) : (
              <p className="text-[length:var(--fs-15)] text-[var(--ink)]">
                Each of your columns is beside the field it will fill. Change any that are wrong, or choose Do not load.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {book.sheets.length > 1 && (
                <FormField label="Sheet">
                  {(f) => (
                    <Select {...f} value={String(sheetAt)} onChange={(e) => openSheet(book, Number(e.target.value))}>
                      {book.sheets.map((s, i) => (
                        <option key={s.name} value={String(i)}>{`${s.name}${s.hidden ? ' (hidden)' : ''}`}</option>
                      ))}
                    </Select>
                  )}
                </FormField>
              )}
              <FormField label="Column names are in" hint="Rows above it (a title, a date) are not loaded.">
                {(f) => (
                  <Select {...f} value={String(headerRow)} onChange={(e) => openSheet(book, sheetAt, Number(e.target.value))}>
                    {rows.slice(0, 20).map((r, i) => (
                      <option key={i} value={String(i)}>{`Row ${sheet?.rowNumbers?.[i] ?? i + 1}${r.some((c) => c.trim()) ? `: ${r.filter((c) => c.trim()).slice(0, 2).join(', ').slice(0, 40)}` : ''}`}</option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>

            {quick && (
              <ul aria-label="Your columns" className="divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]">
                {columns.map((c) => (
                  <li key={c.index} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-4 px-3.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <span className="truncate font-semibold text-[var(--ink)]" title={c.header}>{c.header}</span>
                    <span className="byline truncate">{c.locked ? 'Not loaded: notes can hold patient information' : FIELD_LABEL[c.field]}</span>
                  </li>
                ))}
              </ul>
            )}
            {!quick && <div role="list" aria-label="Your columns" className="grid gap-2.5">
              {columns.map((c) => (
                <div role="listitem" key={c.index} className={CARD}>
                  <div className="min-w-0">
                    <p className="truncate text-[length:var(--fs-15)] font-semibold text-[var(--ink)]" title={c.header}>{c.header}</p>
                    {c.locked
                      ? <p className="byline">{c.locked}</p>
                      : <p className="byline truncate" title={sampleWords(c.samples)}>{sampleWords(c.samples)}</p>}
                  </div>
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                    <Select
                      aria-label={`What ${c.header} fills`}
                      value={c.field}
                      disabled={!!c.locked}
                      onChange={(e) => {
                        const field = e.target.value as Field
                        setColumns((all) => all.map((x) => (x.index === c.index ? { ...x, field } : x)))
                        if (field === 'insurer' && !planChoice[c.index]) {
                          setPlanChoice((p) => ({ ...p, [c.index]: planFor(planHeading(c.header), plans) }))
                        }
                      }}
                    >
                      {FIELD_ORDER.map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                    </Select>
                    {c.field === 'insurer' && (
                      <Select
                        aria-label={`The plan ${c.header} answers`}
                        value={planChoice[c.index] ?? ''}
                        onChange={(e) => setPlanChoice((p) => ({ ...p, [c.index]: e.target.value }))}
                      >
                        {/* The default: the clinic's own plan by this heading, added if it is not there yet. */}
                        {!plans.some((p) => words(p.name) === words(planHeading(c.header))) && <option value="">{`Your plan “${planHeading(c.header)}”`}</option>}
                        {plans.length > 0 && (
                          <optgroup label="Your plans">
                            {plans.map((p) => <option key={p.id} value={`plan:${p.id}`}>{p.name}</option>)}
                          </optgroup>
                        )}
                        <option value="skip">Do not load this column</option>
                      </Select>
                    )}
                  </div>
                </div>
              ))}
            </div>}

            {twice.length > 0 && (
              <Alert intent="caution" title="Two columns fill one field">
                {`${twice.map((f) => FIELD_LABEL[f]).join(', ')}: set one of them to Do not load.`}
              </Alert>
            )}
            {together.length > 0 && (
              <Alert intent="info" title={together.length === 1 ? 'Two columns answer one plan' : 'Columns that answer one plan'}>
                {`${together.map((t) => `${t.columns.join(' and ')} both answer ${t.plan}`).join('. ')}. Each is loaded as one plan: where the columns agree on a row, that answer is kept; where they differ, the row’s answer is left unknown.`}
              </Alert>
            )}
            {built.patientRows.length > 0 && (
              <Alert intent="negative" title="Patient information">
                {`${rowWords(built.patientRows).replace(/^r/, 'R')} of your spreadsheet look like they hold patient information (a birth date, a record number or a Social Security number). Nothing was sent. Remove it from those rows, save the spreadsheet and choose it again.`}
              </Alert>
            )}
            {built.patientColumns.length > 0 && (
              <Alert intent="negative" title="Patient information">
                An insurance column’s name looks like patient information. Rename it in your spreadsheet, or choose Do not load.
              </Alert>
            )}
            {built.problem && <Alert intent="caution" title="Not ready yet">{built.problem}</Alert>}
            {tooBig && (
              <Alert intent="caution" title="Too much to send at once">
                Choose Do not load for the columns you do not need, or split the spreadsheet into two files.
              </Alert>
            )}
            {error && <Alert intent="negative" title="Not checked">{error}</Alert>}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon="check"
                loading={busy}
                busyLabel="Checking"
                disabled={!!built.problem || twice.length > 0
                  || built.patientRows.length > 0 || built.patientColumns.length > 0 || tooBig}
                onClick={() => void review()}
              >
                Review
              </Button>
              {quick && <Button variant="secondary" onClick={() => setShowColumns(true)}>Change how columns are read</Button>}
              <Button variant="ghost" onClick={startOver}>Choose another file</Button>
            </div>
          </div>
        </Panel>
      )}

      {step === 'review' && preview && built && (
        <Panel title={<span ref={heading} tabIndex={-1} className="!outline-none">Review, then load</span>} meta={fileName} icon="check-circle">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
            {noState > 0 && (
              <FormField
                label={`${plural(noState, 'row has', 'rows have')} no state`}
                hint={stateFor ? `Most of your rows are in ${STATE_NAMES[stateFor] ?? stateFor}. Rows that give a state keep it.` : 'Rows that give a state keep it.'}
              >
                {(f) => (
                  <Select {...f} value={stateFor} invalid={!stateFor} onChange={(e) => void answer(answers, lineChoice, lineRefs, e.target.value)}>
                    {!stateFor && <option value="">Choose a state</option>}
                    {Object.entries(STATE_NAMES).map(([code, name]) => (
                      <option key={code} value={code}>{`Use ${name} for ${plural(noState, 'row', 'rows')} with no state`}</option>
                    ))}
                  </Select>
                )}
              </FormField>
            )}
            <ul className="grid gap-1" aria-busy={counting}>
              <li><b>{plural(preview.to_add, 'office', 'offices')}</b> will be added to your directory.</li>
              {leftOut(preview).length > 0 && (
                <li><b>{plural(leftOut(preview).length, 'row needs', 'rows need')}</b> a look and will be left out.</li>
              )}
              {preview.towns_added > 0 && <li>{`${plural(preview.towns_added, 'town', 'towns')} will be added to your town list.`}</li>}
              {preview.insurance_answers > 0 && <li>{`${plural(preview.insurance_answers, 'insurance answer', 'insurance answers')} will be kept${preview.plans_added ? `, with ${plural(preview.plans_added, 'new plan', 'new plans')}` : ''}.`}</li>}
              {preview.no_town.length > 0 && <li>{`${plural(preview.no_town.length, 'office has', 'offices have')} no town and will be added without one.`}</li>}
              {repeats(preview) > 0 && (
                <li className="text-[var(--muted)]">{`${plural(repeats(preview), 'row repeats', 'rows repeat')} an office above it in the spreadsheet; each office is added once.`}</li>
              )}
              {/* Only when the directory already had offices: a load again, or after offices added by hand. */}
              {startOffices > 0 && preview.already_there - repeats(preview) > 0 && (
                <li className="text-[var(--muted)]">{`${plural(preview.already_there - repeats(preview), 'row is', 'rows are')} already in your directory and will be skipped.`}</li>
              )}
              {(preview.combined ?? []).map((c) => (
                <li key={`combined-${c.plan}`} className="text-[var(--muted)]">
                  {`${c.columns.join(' and ')} are loaded as one plan, ${c.plan}${(preview.disagree ?? []).some((d) => d.plan === c.plan)
                    ? `; they differ on ${rowWords((preview.disagree ?? []).filter((d) => d.plan === c.plan).map((d) => fileRow(d.row)))}, left unknown there` : ''}.`}
                </li>
              ))}
              {(preview.unread ?? []).map((u) => (
                <li key={`unread-${u.kind}`} className="text-[var(--muted)]">
                  {`${plural(u.count, `more ${KIND_LABEL[u.kind].toLowerCase()} value is`, `more ${KIND_LABEL[u.kind].toLowerCase()} values are`)} kept as written: only the first ${'400'} different values are read one by one.`}
                </li>
              ))}
              {notLoaded.length > 0 && <li className="text-[var(--muted)]">{`Not loaded: ${notLoaded.join(', ')}.`}</li>}
            </ul>
            <Tidied
              names={preview.names}
              formats={built.formats}
              answers={answers}
              askLines={askLines}
              lineChoice={lineChoice}
              lineRefs={lineRefs}
              onAnswer={(n, value) => {
                const next = new Map(answers)
                if (value === '') next.delete(n.ref)
                else next.set(n.ref, { kind: n.kind, typed: n.typed, choice: value })
                void answer(next)
              }}
              onAnswers={(picked) => {
                const next = new Map(answers)
                for (const n of picked) next.set(n.ref, { kind: n.kind, typed: n.typed, choice: n.suggestions[0].value })
                void answer(next)
              }}
              onLines={(name, chosen) => void answer(answers, new Map(lineChoice).set(name, chosen))}
              onLineRefs={(name, chosen) => void answer(answers, lineChoice, new Map(lineRefs).set(name, chosen))}
            />
            {leftOut(preview).length > 0 && (
              <section aria-label="Rows that need a look" className="min-w-0">
                <h3 className="label mb-1">Need a look</h3>
                <RowNotes label="Rows that need a look" notes={leftOut(preview)} rowLabel={rowLabel} />
              </section>
            )}
            {notes(preview).length > 0 && (
              <section aria-label="Added with a change" className="min-w-0">
                <h3 className="label mb-1">Added, with a note</h3>
                <RowNotes label="Added with a note" notes={notes(preview)} rowLabel={rowLabel} />
              </section>
            )}
            {preview.already.length > 0 && (
              <details className="min-w-0">
                <summary className="cursor-pointer font-semibold">{`Not added again (${preview.already.length.toLocaleString('en-US')})`}</summary>
                <ListRows ariaLabel="Not added again" rows={preview.already} keyOf={(r) => r.row}
                  primary={(r) => r.name ?? ''} secondary={(r) => `${upper(rowLabel(fileRow(r.row)))}. ${inFile(r.reason ?? '')}`} />
              </details>
            )}
            {preview.adding.length > 0 && (
              <details className="min-w-0">
                <summary className="cursor-pointer font-semibold">{`To be added (${preview.adding.length.toLocaleString('en-US')})`}</summary>
                <ListRows ariaLabel="To be added" rows={preview.adding.slice(0, 500)} keyOf={(r) => r.row}
                  primary={(r) => r.name ?? ''} secondary={(r) => `${r.town ? `${r.town}, ` : ''}${r.state} · ${upper(rowLabel(fileRow(r.row)))}`} />
                {preview.adding.length > 500 && <p className="byline mt-1">{`And ${(preview.adding.length - 500).toLocaleString('en-US')} more.`}</p>}
              </details>
            )}
            {error && <Alert intent="negative" title="Not loaded">{error}</Alert>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon="check" loading={busy} busyLabel="Loading" disabled={preview.to_add === 0 || counting} onClick={() => void load()}>
                {preview.to_add === 0 ? 'Nothing to add' : `Load ${plural(preview.to_add, 'office', 'offices')}`}
              </Button>
              <Button variant="secondary" onClick={() => setStep('columns')}>Back to the columns</Button>
              {leftOut(preview).length > 0 && (
                <Button variant="ghost" icon="download" onClick={() => saveLeftOut(preview)}>Download the rows to fix</Button>
              )}
            </div>
          </div>
        </Panel>
      )}

      {step === 'done' && result && (
        <Panel title={<span ref={heading} tabIndex={-1} className="!outline-none">Loaded</span>} meta={fileName} icon="check-circle">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
            <Alert intent="positive" title={`${plural(result.added, 'office', 'offices')} added to your directory`}>
              {`They are marked not checked yet.${leftOut(result).length ? ` ${plural(leftOut(result).length, 'row was', 'rows were')} left out.` : ''}`}
            </Alert>
            <ul className="grid gap-2">
              <li>See them in <Link className="font-semibold text-[var(--accent)] hover:underline" to="/">Find an office</Link>, or each one’s entry, “Added from your list”, in <Link className="font-semibold text-[var(--accent)] hover:underline" to="/history">Directory history</Link>.</li>
              <li>To take this load back, open <Link className="font-semibold text-[var(--accent)] hover:underline" to="/catalog?tab=history">Undo history</Link> and restore “Added from a spreadsheet”. It removes these offices, except any someone has changed since.</li>
              {leftOut(result).length > 0 && <li>Fix the rows left out in the file below, then load it here again: offices already added are found and not added twice.</li>}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              {leftOut(result).length > 0 && (
                <Button variant="primary" icon="download" onClick={() => saveLeftOut(result)}>
                  {`Download the ${plural(leftOut(result).length, 'row', 'rows')} left out`}
                </Button>
              )}
              <Button variant="secondary" onClick={startOver}>Load another spreadsheet</Button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
