import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { InsurerLine, ListImportState, ListLoadBody, ListLoadResult, StandardPlan } from '../../lib/types'
import { SpreadsheetError, readWorkbook, type Workbook } from '../../lib/spreadsheet'
import {
  FIELD_LABEL, FIELD_ORDER, MANY, MAX_BODY_BYTES, STATE_NAMES, buildList, findHeader, jsonBytes, leftOutCsv,
  looksLikePatientInformation, readColumns, rowWords, sampleCsv, type Column, type Field, type Note,
} from '../../lib/listColumns'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import FormField from '../../ui/Field'
import Select from '../../ui/Select'
import Panel from '../../ui/Panel'
import ListRows from '../../ui/ListRows'
import Skeleton from '../../ui/Skeleton'

type Step = 'choose' | 'columns' | 'review' | 'done'

/** One column of theirs: the standard's card -- the 6 corner on the surface inside the hairline, as on Users. */
const CARD =
  'grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-3.5 ' +
  'sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center'

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** The plan an insurance column's name already names: one of the clinic's plans, else one line of the list. */
function planFor(name: string, plans: StandardPlan[], lines: InsurerLine[]): string {
  const w = words(name)
  const plan = plans.find((p) => words(p.name) === w)
    ?? (plans.filter((p) => p.insurer && words(p.insurer) === w).length === 1 ? plans.find((p) => p.insurer && words(p.insurer) === w) : undefined)
  if (plan) return `plan:${plan.id}`
  const named = lines.filter((l) => words(l.name) === w)
  const byInsurer = lines.filter((l) => words(l.insurer) === w)
  const line = named.length === 1 ? named[0] : byInsurer.length === 1 ? byInsurer[0] : undefined
  return line ? `ref:${line.ref_id}` : ''
}

/** The cells shown beside a column: a cell that looks like patient information is never shown. */
function sampleWords(samples: string[]): string {
  if (!samples.length) return 'Empty'
  return samples.map((s) => (looksLikePatientInformation(s) ? '(hidden)' : s.length > 40 ? `${s.slice(0, 39)}…` : s)).join(' · ')
}

/** Rows by their number in the file, each with its reason in full: a reason is what a person acts on, so it wraps
 *  rather than being cut (ListRows' lines are cut to one). The same hairline-divided rows. */
function RowNotes({ label, notes }: { label: string; notes: Note[] }) {
  return (
    <ul aria-label={label} className="divide-y divide-[var(--ds-color-line)]">
      {notes.map((n) => (
        <li key={`${n.row}:${n.reason}`} className="px-2.5 py-2.5">
          <p className="text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">{`Row ${n.row}`}</p>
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
  const [lines, setLines] = useState<InsurerLine[]>([])
  const [step, setStep] = useState<Step>('choose')
  const [fileName, setFileName] = useState('')
  const [book, setBook] = useState<Workbook | null>(null)
  const [sheetAt, setSheetAt] = useState(0)
  const [headerRow, setHeaderRow] = useState(0)
  const [columns, setColumns] = useState<Column[]>([])
  const [planChoice, setPlanChoice] = useState<Record<number, string>>({})
  const [stateChoice, setStateChoice] = useState('')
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
        // A clinic whose towns are all in one state: that state is the likely answer for a sheet with none.
        if (got.states.length === 1) setStateChoice((s) => s || got.states[0])
      })
      .catch((e) => setInfoError(e instanceof Error ? e.message : 'Could not load. Try again.'))
    api.listInsurancePlans().then((p) => setPlans(p as StandardPlan[])).catch(() => setPlans([]))
    api.listInsurers().then(setLines).catch(() => setLines([]))
  }, [])

  // Each step's heading takes focus, so a keyboard or screen-reader user starts at the top of the new step.
  const opened = useRef(false)
  useEffect(() => {
    // Not on opening the tab: focus stays on the tab a person chose.
    if (opened.current) heading.current?.focus()
    opened.current = true
  }, [step])

  const rows = useMemo(() => book?.sheets[sheetAt]?.rows ?? [], [book, sheetAt])

  const openSheet = (wb: Workbook, at: number, header?: number) => {
    const r = wb.sheets[at].rows
    const h = header ?? findHeader(r)
    const cols = readColumns(r, h)
    setSheetAt(at)
    setHeaderRow(h)
    setColumns(cols)
    setPlanChoice(Object.fromEntries(cols.filter((c) => c.field === 'insurer').map((c) => [c.index, planFor(c.header.replace(/^insurer\s*:\s*/i, ''), plans, lines)])))
  }

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError('')
    setReading(true)
    try {
      const wb = await readWorkbook(new Uint8Array(await file.arrayBuffer()), file.name)
      setBook(wb)
      setFileName(file.name)
      openSheet(wb, 0)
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
  const built = useMemo(() => (book ? buildList(rows, headerRow, effective) : null), [book, rows, headerRow, effective])
  const twice = FIELD_ORDER.filter((f) => !MANY.has(f) && columns.filter((c) => c.field === f).length > 1)
  const insurerCols = effective.filter((c) => c.field === 'insurer')
  const unplanned = insurerCols.filter((c) => !planChoice[c.index])
  const chosenPlans = insurerCols.map((c) => planChoice[c.index]).filter(Boolean)
  const planTwice = chosenPlans.some((p, i) => chosenPlans.indexOf(p) !== i)
  const needsState = !!built && !built.hasState && !stateChoice

  const body = (): ListLoadBody | null => {
    if (!built) return null
    const insurerNames = built.columns.filter((c) => c.startsWith('insurer:')).map((c) => c.slice(8))
    return {
      columns: built.columns,
      rows: built.rows,
      state: built.hasState ? stateChoice || undefined : stateChoice,
      plans: insurerCols.map((c, i) => {
        const [kind, id] = (planChoice[c.index] ?? '').split(/:(.*)/)
        return kind === 'plan' ? { column: insurerNames[i], plan_id: Number(id) } : { column: insurerNames[i], ref_id: id }
      }),
    }
  }
  const sent = body()
  const tooBig = !!sent && jsonBytes(sent) > MAX_BODY_BYTES

  const fileRow = (row: number) => built?.fileRows[row - 1] ?? row
  /** A server sentence that names another sent row ("Same office as row 2") names it by its row in the file. */
  const inFile = (reason: string) => reason.replace(/\b(row|Row) (\d+)\b/g, (_m, w: string, n: string) => `${w} ${fileRow(Number(n))}`)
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

  const saveLeftOut = (r: ListLoadResult | null) =>
    download(`${fileName.replace(/\.[^.]*$/, '') || 'spreadsheet'} - rows to fix.csv`, leftOutCsv(rows, effective, leftOut(r)))

  if (infoError) return <Alert intent="negative" title="This page did not load">{infoError}</Alert>
  if (!info) return <Skeleton rows={3} />
  if (!info.can_load) {
    return <Alert intent="info" title="Not available here">Only a clinic’s own directory can take a spreadsheet.</Alert>
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      {!info.towns_loaded && (
        <Alert intent="caution" title="The town list is not loaded on this server">
          No town can be found until it is, so every row would need a look. Ask the person who runs your server to
          load it.
        </Alert>
      )}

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
            <p className="text-[length:var(--fs-15)] text-[var(--ink)]">
              Each of your columns is beside the field it will fill. Change any that are wrong, or choose Do not load.
            </p>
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
                      <option key={i} value={String(i)}>{`Row ${i + 1}${r.some((c) => c.trim()) ? `: ${r.filter((c) => c.trim()).slice(0, 2).join(', ').slice(0, 40)}` : ''}`}</option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>

            <div role="list" aria-label="Your columns" className="grid gap-2.5">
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
                          setPlanChoice((p) => ({ ...p, [c.index]: planFor(c.header, plans, lines) }))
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
                        invalid={!planChoice[c.index]}
                      >
                        <option value="">Choose the plan</option>
                        <option value="skip">Do not load this column</option>
                        {plans.length > 0 && (
                          <optgroup label="Your plans">
                            {plans.map((p) => <option key={p.id} value={`plan:${p.id}`}>{p.name}</option>)}
                          </optgroup>
                        )}
                        {lines.length > 0 && (
                          <optgroup label="Add from the insurance list">
                            {lines.filter((l) => !plans.some((p) => p.ref_id === l.ref_id)).map((l) => (
                              <option key={l.ref_id} value={`ref:${l.ref_id}`}>{l.name}</option>
                            ))}
                          </optgroup>
                        )}
                      </Select>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {!built.hasState && (
              <FormField label="State for these offices" hint="Your spreadsheet has no state column. Rows written as “Town, ST” keep their own state.">
                {(f) => (
                  <Select {...f} value={stateChoice} onChange={(e) => setStateChoice(e.target.value)} invalid={!stateChoice}>
                    <option value="">Choose a state</option>
                    {Object.entries(STATE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </Select>
                )}
              </FormField>
            )}

            {twice.length > 0 && (
              <Alert intent="caution" title="Two columns fill one field">
                {`${twice.map((f) => FIELD_LABEL[f]).join(', ')}: set one of them to Do not load.`}
              </Alert>
            )}
            {unplanned.length > 0 && (
              <Alert intent="info" title="Choose a plan for each insurance column">
                Pick one of your plans, add one from the insurance list, or choose Do not load this column.
              </Alert>
            )}
            {planTwice && (
              <Alert intent="caution" title="Two insurance columns answer one plan">
                Match each column to its own plan, or leave one out.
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
                disabled={!!built.problem || twice.length > 0 || unplanned.length > 0 || planTwice || needsState
                  || built.patientRows.length > 0 || built.patientColumns.length > 0 || tooBig}
                onClick={() => void review()}
              >
                Review
              </Button>
              <Button variant="ghost" onClick={startOver}>Choose another file</Button>
            </div>
          </div>
        </Panel>
      )}

      {step === 'review' && preview && built && (
        <Panel title={<span ref={heading} tabIndex={-1} className="!outline-none">Review, then load</span>} meta={fileName} icon="check-circle">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
            <ul className="grid gap-1">
              <li><b>{plural(preview.to_add, 'office', 'offices')}</b> will be added to your directory.</li>
              {preview.already_there - repeats(preview) > 0 && (
                <li><b>{plural(preview.already_there - repeats(preview), 'row is', 'rows are')}</b> already in your directory and will not be changed.</li>
              )}
              {repeats(preview) > 0 && (
                <li><b>{plural(repeats(preview), 'row repeats', 'rows repeat')}</b> an office above it in the spreadsheet; each office is added once.</li>
              )}
              <li><b>{plural(leftOut(preview).length, 'row needs', 'rows need')}</b> a look and will be left out.</li>
              {preview.towns_added > 0 && <li>{`${plural(preview.towns_added, 'town', 'towns')} will be added to your town list.`}</li>}
              {preview.insurance_answers > 0 && <li>{`${plural(preview.insurance_answers, 'insurance answer', 'insurance answers')} will be kept${preview.plans_added ? `, with ${plural(preview.plans_added, 'new plan', 'new plans')}` : ''}.`}</li>}
            </ul>
            {leftOut(preview).length > 0 && (
              <section aria-label="Rows that need a look" className="min-w-0">
                <h3 className="label mb-1">Need a look</h3>
                <RowNotes label="Rows that need a look" notes={leftOut(preview)} />
              </section>
            )}
            {notes(preview).length > 0 && (
              <section aria-label="Added with a change" className="min-w-0">
                <h3 className="label mb-1">Added, with a note</h3>
                <RowNotes label="Added with a note" notes={notes(preview)} />
              </section>
            )}
            {preview.already.length > 0 && (
              <details className="min-w-0">
                <summary className="cursor-pointer font-semibold">{`Not added again (${preview.already.length.toLocaleString('en-US')})`}</summary>
                <ListRows ariaLabel="Not added again" rows={preview.already} keyOf={(r) => r.row}
                  primary={(r) => r.name ?? ''} secondary={(r) => `Row ${fileRow(r.row)}. ${inFile(r.reason ?? '')}`} />
              </details>
            )}
            {preview.adding.length > 0 && (
              <details className="min-w-0">
                <summary className="cursor-pointer font-semibold">{`To be added (${preview.adding.length.toLocaleString('en-US')})`}</summary>
                <ListRows ariaLabel="To be added" rows={preview.adding.slice(0, 500)} keyOf={(r) => r.row}
                  primary={(r) => r.name ?? ''} secondary={(r) => `${r.town}, ${r.state} · Row ${fileRow(r.row)}`} />
                {preview.adding.length > 500 && <p className="byline mt-1">{`And ${(preview.adding.length - 500).toLocaleString('en-US')} more.`}</p>}
              </details>
            )}
            {preview.unknown_specialties.length > 0 && (
              <p className="text-[var(--muted)]">
                {`Kept as written (not on the standard list yet): ${preview.unknown_specialties.slice(0, 8).join(', ')}${preview.unknown_specialties.length > 8 ? ' and more' : ''}.`}
              </p>
            )}
            {error && <Alert intent="negative" title="Not loaded">{error}</Alert>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon="check" loading={busy} busyLabel="Loading" disabled={preview.to_add === 0} onClick={() => void load()}>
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
              {`They are marked not checked yet. ${plural(result.already_there, 'row was', 'rows were')} already there or repeated, and ${plural(leftOut(result).length, 'row was', 'rows were')} left out.`}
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
