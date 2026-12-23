import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { ListImportState, ListLoadBody, ListLoadName, ListLoadResult, StandardPlan } from '../../lib/types'
import { SpreadsheetError, readWorkbook, type Workbook } from '../../lib/spreadsheet'
import {
  FIELD_LABEL, FIELD_ORDER, FORMAT_LABEL, MANY, MAX_BODY_BYTES, STATE_NAMES, allSheets, buildList, filesNeeded, findHeader, insurerWords, isTaken,
  jsonBytes, leftOutCsv, looksLikePatientInformation, missingColumns, planOfColumn, readColumns, senseLabel, YES_NO, yesMeans, type Doubtful, tagWords, rowWords, sampleCsv, type Column, type Evidence,
  type Field, type Note, type ShortZip,
} from '../../lib/listColumns'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import FormField from '../../ui/Field'
import Select from '../../ui/Select'
import Panel from '../../ui/Panel'
import ListRows from '../../ui/ListRows'
import Skeleton from '../../ui/Skeleton'
import Checkbox from '../../ui/Checkbox'
import { MapSwitchSection } from './MapTab'

type Step = 'choose' | 'columns' | 'review' | 'done'

/** One column of theirs: the standard's card -- the 6 corner on the surface inside the hairline, as on Users. */
const CARD =
  'grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-3.5 ' +
  'sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center'

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function download(name: string, content: string | Blob) {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type: 'text/csv' }) : content)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Whether an insurance column's heading names this plan: by its words, and in the clinic's own download by the whole
 *  name ("Harbor A" and "Harbor A+" are two plans). */
function answersPlan(c: Column, name: string): boolean {
  const plan = planOfColumn(c)
  return c.ownPlan ? plan.toLowerCase() === name.toLowerCase() : words(plan) === words(name)
}

/** The clinic's plan an insurance column's heading already names, as a choice; '' (the default) is the clinic's
 *  own plan under the heading, found by name or added. */
function planFor(c: Column, plans: StandardPlan[]): string {
  const plan = plans.find((p) => answersPlan(c, p.name))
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
/** A field in a question: "Type of Doctor: is this the specialty?" */
const FIELD_QUESTION: Record<Field, string> = {
  skip: 'something not to load', name: 'the office name', doctor: 'a doctor', nameOrDoctor: 'an office or a doctor, row by row', doctorFirst: 'the doctor’s first name',
  doctorLast: 'the doctor’s last name', doctorCredentials: 'the doctor’s credentials', specialty: 'the specialty', subspecialty: 'the subspecialty', tags: 'a list of tags',
  tagYN: 'a tag (Y or N)', address: 'the full address', street: 'the street', street2: 'the suite', townState: 'the town and state',
  town: 'the town', state: 'the state', county: 'the county', postal: 'the ZIP code', phone: 'the phone', fax: 'the fax',
  phoneFax: 'the phone and fax', website: 'the website', newPatients: 'taking new patients', waitTime: 'the wait time',
  children: 'sees children', agesSeen: 'the range of ages seen',
  spanish: 'Spanish spoken', insurer: 'an insurance plan (Y or N)', insuranceList: 'a list of insurance plans',
}
/** An answer in the review, by the entry's own key (`ref`): one covers every row with that value. */
type Answer = { kind: ListLoadName['kind']; typed: string; choice: string }
/** Three or more values with one suggestion each get one control that accepts them all. */
const MIN_USE_ALL = 3

/** The cells shown beside a column: a cell that looks like patient information is never shown. */
function sampleWords(samples: string[]): string {
  if (!samples.length) return 'Empty'
  return samples.map((s) => (looksLikePatientInformation(s) ? '(hidden)' : s.length > 40 ? `${s.slice(0, 39)}…` : s)).join(' · ')
}

const LIST_FILE = 'referralfinderx-offices.csv'

/** The clinic's whole list back out, as a file "Choose a spreadsheet" reads again. A server too old to load wait times
 *  and ages (`columns` does not name them) leaves them out of the file too. */
function DownloadList({ columns }: { columns: readonly string[] | undefined }) {
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  // The button's width at rest, kept while it says "Downloading".
  const [width, setWidth] = useState<number>()
  const save = async (button: HTMLButtonElement) => {
    setWidth(button.offsetWidth)
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      download(LIST_FILE, await api.exportList())
      setSaved(true)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The download stopped before it finished. Try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title="Download your list" icon="download">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
        <p>
          {`Every open office with its street, phone, fax, doctors${isTaken('agesSeen', columns) ? ', wait time, ages seen' : ''} `}
          and insurance, as a CSV file. You can load the file here again.
        </p>
        <p>
          {`Not in the file: notes, ${isTaken('agesSeen', columns) ? 'ages for one program or one doctor' : 'wait times, ages seen'}, `}
          an office’s second and later specialties, site labels, NPI and license numbers, links to a group or practice,
          closed offices, hidden plans, your own columns and check dates. This is not a backup.
        </p>
        <div className="grid justify-items-start gap-2">
          <Button icon="download" loading={saving} busyLabel="Downloading" style={{ minWidth: saving ? width : undefined }}
            onClick={(e) => void save(e.currentTarget)}>Download your list</Button>
          {saved && <p role="status" className="byline">Saved as {LIST_FILE}.</p>}
        </div>
        {error && <Alert intent="negative" title="The list was not downloaded">{error}</Alert>}
      </div>
    </Panel>
  )
}

interface ReviewProps {
  names: ListLoadName[]
  formats: ReturnType<typeof buildList>['formats']
  answers: ReadonlyMap<string, Answer>
  /** Insurance columns the review asks the lines of (an insurer the list does not know), each with its offices. */
  askLines: { name: string; offices: number }[]
  lineChoice: ReadonlyMap<string, Line[]>
  lineRefs: ReadonlyMap<string, string[]>
  onAnswer: (n: ListLoadName, value: string) => void
  onAnswers: (picked: ListLoadName[]) => void
  onLines: (name: string, lines: Line[]) => void
  onLineRefs: (name: string, refs: string[]) => void
  /** Values that were not a plain yes or no, and the person's answers to them. */
  doubtful: Doubtful[]
  /** ZIP codes too short to be one, whose state does not say which they are. */
  shortZips: ShortZip[]
  decided: ReadonlyMap<string, 'Y' | 'N'>
  onDecide: (key: string, value: 'Y' | 'N' | '') => void
}

/** Rows of a list (insurers, answers, ages) shown before "Show the rest". */
const FIRST_INSURERS = 8
const ROW = 'grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 px-2.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]'
const LIST = 'divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]'

/** Which of the four lines a line of the insurance list is ("Aetna — Medicare Advantage" is Medicare). */
function lineOf(label: string): Line | null {
  const tail = (label.split(' — ')[1] ?? label).toLowerCase()
  if (/dual/.test(tail)) return 'duals'
  if (/medicaid|chip/.test(tail)) return 'medicaid'
  if (/medicare/.test(tail)) return 'medicare'
  if (/commercial|marketplace|exchange|employer|individual/.test(tail)) return 'commercial'
  return null
}

/** A value read another way: what it was, what it becomes, on how many offices. */
function ValueLine({ n }: { n: ListLoadName }) {
  const where = n.kind === 'town' ? `, ${n.state}` : ''
  return (
    <div className="min-w-0">
      <p className="text-[var(--ink)]">
        <span className="byline mr-1.5">{KIND_LABEL[n.kind]}</span>
        {n.outcome === 'standard'
          ? <>{`${n.typed}${where}`} <span aria-hidden="true">→</span><span className="sr-only">becomes</span> <b>{n.standard}</b>{n.subspecialty && <>{', '}<b>{n.subspecialty}</b></>}</>
          : <>{`${n.typed}${where}`}</>}
      </p>
      <p className="byline">{`${n.read_as && n.read_as !== n.typed ? `Read as “${n.read_as}” · ` : ''}${n.subspecialty ? `${n.subspecialty} is kept as the subspecialty · ` : ''}${plural(n.offices, 'office', 'offices')}${n.outcome === 'suggest' ? (n.kind === 'town' ? ' · more than one town has this name, or it is close to one' : n.kind === 'insurance' ? ' · close to a line on the insurance list' : n.suggestions.length > 1 ? ' · fits more than one standard name' : ' · close to a standard name') : ''}`}</p>
    </div>
  )
}

/**
 * "Your choice": only the values with a real decision. A close or shared spelling is offered (applied only if
 * accepted); an insurer's lines are one compact row each, a tick per line, the most common insurer first. The
 * defaults are already chosen, so a person can load without touching any of it.
 */
function Choices({ names, answers, askLines, lineChoice, lineRefs, onAnswer, onAnswers, onLines, onLineRefs, doubtful, shortZips, decided, onDecide }: ReviewProps) {
  const [all, setAll] = useState(false)
  const [allDoubts, setAllDoubts] = useState(false)
  const [allZips, setAllZips] = useState(false)
  const doubts = allDoubts ? doubtful : doubtful.slice(0, FIRST_INSURERS)
  const zips = allZips ? shortZips : shortZips.slice(0, FIRST_INSURERS)
  const suggest = names.filter((n) => n.outcome === 'suggest' && !n.ask_lines)
  // A name whose meaning depends on the state, used by offices in several ("Medicaid"): asked once.
  const byState = names.filter((n) => n.kind === 'insurance' && n.ask_state)
  const singles = suggest.filter((n) => n.suggestions.length === 1)
  const open = singles.filter((n) => answers.get(n.ref)?.choice !== n.suggestions[0].value)
  // One row per insurer: those the list knows (their own lines) and those it does not (the four lines).
  const insurers = [
    ...names.filter((n) => n.ask_lines).map((n) => ({ key: n.ref, name: n.typed, offices: n.offices, known: n })),
    ...askLines.map((a) => ({ key: `lines-${a.name}`, name: a.name, offices: a.offices, known: null as ListLoadName | null })),
  ].sort((a, b) => b.offices - a.offices || a.name.localeCompare(b.name))
  const shown = all ? insurers : insurers.slice(0, FIRST_INSURERS)
  const count = suggest.length + byState.length + insurers.length + doubtful.length + shortZips.length
  if (!count) return null
  return (
    <section aria-label="Your choice" className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="label">{`Your choice (${count})`}</h3>
        {singles.length >= MIN_USE_ALL && (
          <Button variant="ghost" size="sm" disabled={!open.length} onClick={() => onAnswers(open)}>
            {open.length ? `Use all ${open.length} suggestions` : 'All suggestions used'}
          </Button>
        )}
      </div>
      <p className="byline">One answer covers every row with that value. Each already has a choice, so nothing here needs an answer to load.</p>
      {suggest.length > 0 && (
        <ul className={LIST}>
          {suggest.map((n) => {
            const value = answers.get(n.ref)?.choice ?? ''
            const where = n.kind === 'town' ? `, ${n.state}` : ''
            return (
              <li key={n.ref} className={ROW}>
                <ValueLine n={n} />
                <Select aria-label={`${n.typed}${where}: use`} value={value === KEEP ? '' : value} onChange={(e) => onAnswer(n, e.target.value)}>
                  <option value="">{`Keep “${n.typed}” as written`}</option>
                  {n.suggestions.map((o) => <option key={o.value} value={o.value}>{`Use ${o.label}`}</option>)}
                </Select>
              </li>
            )
          })}
        </ul>
      )}
      {byState.length > 0 && (
        <ul aria-label="Plans by state" className={LIST}>
          {byState.map((n) => {
            const value = answers.get(n.ref)?.choice ?? ''
            const name = n.read_as || n.typed
            return (
              <li key={n.ref} className={ROW}>
                <div className="min-w-0">
                  <p className="min-w-0 text-[var(--ink)]">{`Your offices are in ${n.ask_state} states. Which ${name} is this?`}</p>
                  <p className="byline">{`${plural(n.offices, 'office', 'offices')} · ${(n.states ?? []).join(', ')}`}</p>
                </div>
                <Select aria-label={`Which ${name} is this?`} value={value === KEEP ? '' : value} onChange={(e) => onAnswer(n, e.target.value)}>
                  <option value="">{`Keep “${name}” as written`}</option>
                  {n.suggestions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </li>
            )
          })}
        </ul>
      )}
      {doubtful.length > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <p className="byline">These answers are not a plain yes or no. Each is left unknown unless you say what it means.</p>
          <ul aria-label="Answers to check" className={LIST}>
            {doubts.map((d) => (
              <li key={d.key} className={ROW}>
                <div className="min-w-0">
                  <p className="min-w-0 text-[var(--ink)]">{`${d.column}: ‘${looksLikePatientInformation(d.text) ? '(hidden)' : d.text}’, ${plural(d.count, 'office', 'offices')}`}</p>
                  <p className="byline">{`Yes means: ${yesMeans(d)}`}</p>
                </div>
                <Select aria-label={`${d.column}: ${d.text}`} value={decided.get(d.key) ?? ''} onChange={(e) => onDecide(d.key, e.target.value as 'Y' | 'N' | '')}>
                  <option value="">Leave unknown</option>
                  <option value="Y">Yes</option>
                  <option value="N">No</option>
                </Select>
              </li>
            ))}
          </ul>
          {doubtful.length > FIRST_INSURERS && (
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAllDoubts((x) => !x)}>
              {allDoubts ? 'Show fewer' : `Show the rest (${doubtful.length - FIRST_INSURERS})`}
            </Button>
          )}
        </div>
      )}
      {shortZips.length > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <p className="byline">These ZIP codes are too short. Choose the right one, or leave it blank.</p>
          <ul aria-label="ZIP codes to check" className={LIST}>
            {zips.map((z) => {
              const where = z.state ? `, ${z.state}` : ''
              return (
                <li key={z.key} className={ROW}>
                  <div className="min-w-0">
                    <p className="min-w-0 text-[var(--ink)]">{`${z.column}: ‘${z.text}’${where}, ${plural(z.count, 'office', 'offices')}`}</p>
                    <p className="byline">{z.state ? `${z.zip} is not a ZIP code in ${STATE_NAMES[z.state] ?? z.state}` : 'These offices give no state to check it by'}</p>
                  </div>
                  <Select aria-label={`${z.column}: ${z.text}${where}`} value={decided.get(z.key) ?? ''} onChange={(e) => onDecide(z.key, e.target.value as 'Y' | '')}>
                    <option value="">Leave it blank</option>
                    <option value="Y">{`Use ${z.zip}`}</option>
                  </Select>
                </li>
              )
            })}
          </ul>
          {shortZips.length > FIRST_INSURERS && (
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAllZips((x) => !x)}>
              {allZips ? 'Show fewer' : `Show the rest (${shortZips.length - FIRST_INSURERS})`}
            </Button>
          )}
        </div>
      )}
      {insurers.length > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <p className="byline">Which lines does each insurance column cover? Not sure keeps it as one plan of your own.</p>
          <ul aria-label="Insurance lines" className={LIST}>
            {shown.map((row) => {
              if (row.known) {
                const n = row.known
                const chosen = lineRefs.get(n.typed) ?? []
                const toggle = (ref: string, on: boolean) => onLineRefs(n.typed, on ? [...chosen, ref] : chosen.filter((r) => r !== ref))
                return (
                  <li key={row.key} className="grid min-w-0 items-center gap-x-4 gap-y-1.5 px-2.5 py-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                    <p className="min-w-0 text-[var(--ink)]"><b>{n.typed}</b> <span className="byline">{plural(n.offices, 'office', 'offices')}</span></p>
                    <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5" role="group" aria-label={`Lines ${n.typed} covers`}>
                      {n.suggestions.map((o) => {
                        const line = lineOf(o.label)
                        const short = line ? LINES.find((l) => l.value === line)!.label : (o.label.split(' — ')[1] ?? o.label)
                        return (
                          <Checkbox key={o.value} label={`${short}${o.in_state === false ? ((n.states?.length ?? 0) > 1 ? ' (not in your offices’ states)' : ' (not in your state)') : ''}`}
                            checked={chosen.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} />
                        )
                      })}
                      <Checkbox label="Not sure" checked={chosen.length === 0} disabled={chosen.length === 0} onChange={() => onLineRefs(n.typed, [])} />
                    </div>
                    {chosen.length > 0 && (
                      <p className="byline sm:col-span-2">{`Each becomes a plan of its own, matched to the insurance list: ${n.suggestions.filter((o) => chosen.includes(o.value)).map((o) => o.label).join(', ')}.`}</p>
                    )}
                  </li>
                )
              }
              const chosen = lineChoice.get(row.name) ?? []
              const toggle = (line: Line, on: boolean) => onLines(row.name, on ? [...chosen, line] : chosen.filter((l) => l !== line))
              return (
                <li key={row.key} className="grid min-w-0 items-center gap-x-4 gap-y-1.5 px-2.5 py-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                  <p className="min-w-0 text-[var(--ink)]"><b>{row.name}</b> <span className="byline">{plural(row.offices, 'office', 'offices')}</span></p>
                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5" role="group" aria-label={`Lines ${row.name} covers`}>
                    {LINES.map((l) => (
                      <Checkbox key={l.value} label={l.label} checked={chosen.includes(l.value)} onChange={(e) => toggle(l.value, e.target.checked)} />
                    ))}
                    <Checkbox label="Not sure" checked={chosen.length === 0} disabled={chosen.length === 0} onChange={() => onLines(row.name, [])} />
                  </div>
                  <p className="byline sm:col-span-2">{chosen.length ? `Each becomes a plan of its own: ${chosen.map((c) => `${row.name} ${LINES.find((l) => l.value === c)?.label}`).join(', ')}.` : `Kept as one plan, “${row.name}”.`}</p>
                </li>
              )
            })}
          </ul>
          {insurers.length > FIRST_INSURERS && (
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAll((x) => !x)}>
              {all ? 'Show fewer' : `Show the rest (${insurers.length - FIRST_INSURERS})`}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

/** "1 town, 7 specialties, 5 tags": what was tidied, by kind (each kind as [one, many]). */
function tidiedWords(byKind: [[string, string], number][]): string {
  return byKind.filter(([, n]) => n > 0).map(([[one, many], n]) => plural(n, one, many)).join(', ')
}

/**
 * "Tidied": values read as their standard name, cells written one way, values kept as the clinic's own. One closed
 * line per kind, opened to see them; a town or insurance line can be kept as written.
 */
function Tidied({ names, formats, answers, lineChoice, onAnswer }: ReviewProps) {
  // A heading already written as the list's name ("TennCare") changes nothing to show.
  const changed = names.filter((n) => n.outcome === 'standard' && !n.ask_lines && n.standard !== n.typed)
  // An insurance column split into lines is said by its line question, not again as kept.
  const own = names.filter((n) => n.outcome === 'own' && !n.ask_state && !(n.kind === 'insurance' && (lineChoice.get(n.typed) ?? []).length))
  const formatRows = Object.entries(formats) as [keyof typeof FORMAT_LABEL, { count: number; from: string; to: string }][]
  const total = changed.length + formatRows.length + own.length
  if (!total) return null
  const kinds: [ListLoadName['kind'], [string, string]][] = [['town', ['town', 'towns']], ['specialty', ['specialty', 'specialties']],
    ['subspecialty', ['subspecialty', 'subspecialties']], ['tag', ['tag', 'tags']], ['insurance', ['insurer', 'insurers']]]
  const summary = tidiedWords([
    ...kinds.map(([k, w]) => [w, changed.filter((n) => n.kind === k).length] as [[string, string], number]),
    [['format', 'formats'], formatRows.length], [['value kept as your own', 'values kept as your own'], own.length],
  ])
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer font-semibold">{`Tidied (${total})`} <span className="byline font-normal">{summary}</span></summary>
      <section aria-label="How your values were read" className="mt-2 grid min-w-0 gap-2">
        <ul className={LIST}>
          {changed.map((n) => {
            const where = n.kind === 'town' ? `, ${n.state}` : ''
            return (
              <li key={n.ref} className={ROW}>
                <ValueLine n={n} />
                {(n.kind === 'town' || n.kind === 'insurance') && (
                  <Select aria-label={`${n.typed}${where}: use`} value={answers.get(n.ref)?.choice ?? ''} onChange={(e) => onAnswer(n, e.target.value)}>
                    <option value="">{`Use “${n.standard}”`}</option>
                    <option value={KEEP}>{`Keep “${n.typed}”`}</option>
                  </Select>
                )}
              </li>
            )
          })}
          {formatRows.map(([kind, f]) => (
            <li key={`format-${kind}`} className={ROW}>
              <div className="min-w-0">
                <p className="text-[var(--ink)]">
                  <span className="byline mr-1.5">{FORMAT_LABEL[kind]}</span>
                  {f.from} <span aria-hidden="true">→</span><span className="sr-only">becomes</span> <b>{f.to}</b>
                </p>
                <p className="byline">{`${plural(f.count, 'cell', 'cells')} written this way or another, all in one form`}</p>
              </div>
            </li>
          ))}
        </ul>
        {own.length > 0 && (
          <p className="byline">
            {`Kept as written, as your own: ${own.slice(0, 12).map((n) => `${n.typed}${n.kind === 'town' ? `, ${n.state}` : ''}`).join(' · ')}${own.length > 12 ? ` and ${own.length - 12} more` : ''}.`}
          </p>
        )}
      </section>
    </details>
  )
}

/** How each different ages cell was read, the most offices first: "0 to 3" is read as Children under 3. A cell already
 *  in the words an office page uses says nothing new and is not listed. */
function AgesRead({ readings }: { readings: NonNullable<ListLoadResult['ages_read']> }) {
  const [all, setAll] = useState(false)
  const other = readings.filter((r) => r.typed.toLowerCase() !== r.read_as.toLowerCase())
  if (!other.length) return null
  return (
    <section aria-label="Ages seen" className="grid min-w-0 gap-1.5">
      <h3 className="label">{`Ages seen (${other.length})`}</h3>
      <p className="byline">How the ages in your spreadsheet are read. If one is not what you meant, change it in the spreadsheet and choose the file again.</p>
      <ul aria-label="How ages are read" className={LIST}>
        {(all ? other : other.slice(0, FIRST_INSURERS)).map((r) => (
          <li key={r.typed} className="px-2.5 py-2 text-[var(--ink)]">
            {`“${looksLikePatientInformation(r.typed) ? '(hidden)' : r.typed}” is read as `}<b>{r.read_as}</b>{' '}
            <span className="byline">{`(${plural(r.offices, 'office', 'offices')})`}</span>
          </li>
        ))}
      </ul>
      {other.length > FIRST_INSURERS && (
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAll((x) => !x)}>
          {all ? 'Show fewer' : `Show the rest (${other.length - FIRST_INSURERS})`}
        </Button>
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
          <p className="text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">{`${upper(rowLabel(n.row))}${n.name ? ` · ${n.name}` : ''}`}</p>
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
  /** The person's answers to values that were not a plain yes or no, by `doubtKey`. */
  const [decided, setDecided] = useState<ReadonlyMap<string, 'Y' | 'N'>>(new Map())
  const [lineChoice, setLineChoice] = useState<ReadonlyMap<string, Line[]>>(new Map())
  // Per insurance column headed by an insurer the insurance list knows alone ("Aetna"): the lines it covers.
  const [lineRefs, setLineRefs] = useState<ReadonlyMap<string, string[]>>(new Map())
  const [evidence, setEvidence] = useState<Evidence>({})
  // The person said the file has no specialty column.
  const [noSpecialty, setNoSpecialty] = useState(false)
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
        setEvidence({ tags: tagWords(got.tags ?? []), insurers: insurerWords(got.insurers ?? []),
          specialties: tagWords(got.specialties ?? []), columns: got.columns })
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
    // A plan heading is sure when the whole heading is a plan the standard list knows, or one of the clinic's own.
    const cols = readColumns(r, h, { ...evidence, insurers: new Set([...(evidence.insurers ?? []), ...plans.map((x) => words(x.name))]) })
    setSheetAt(at)
    setHeaderRow(h)
    setColumns(cols)
    setPlanChoice(Object.fromEntries(cols.filter((c) => c.field === 'insurer').map((c) => [c.index, planFor(c, plans)])))
    setAnswers(new Map())
    setLineChoice(new Map())
    setDecided(new Map())
    setLineRefs(new Map())
    setStateChoice('')
    setNoSpecialty(false)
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
  // The state for rows that give none: the person's choice, else the state most rows give, else the clinic's own.
  const ownState = info?.states.length === 1 ? info.states[0] : ''
  const listWith = useCallback((answered: ReadonlyMap<string, 'Y' | 'N'>, state: string) => (book
    ? buildList(rows, headerRow, effective, sheet?.rowNumbers, { decided: answered, insurers: evidence.insurers, stateFor: (common) => state || common || ownState })
    : null), [book, rows, headerRow, effective, sheet, evidence.insurers, ownState])
  const built = useMemo(() => listWith(decided, stateChoice), [listWith, decided, stateChoice])
  const twice = FIELD_ORDER.filter((f) => !MANY.has(f) && columns.filter((c) => c.field === f).length > 1)
  const insurerCols = effective.filter((c) => c.field === 'insurer')
  // Columns matched to one of the clinic's plans: two matched to the same plan answer it together.
  const samePlan = [...new Set(insurerCols.map((c) => planChoice[c.index]).filter((p) => p && p !== 'skip'))]
    .map((p) => ({ plan: plans.find((x) => `plan:${x.id}` === p)?.name ?? '', columns: insurerCols.filter((c) => planChoice[c.index] === p).map((c) => c.header) }))
    .filter((x) => x.columns.length > 1)
  const together = [...(built?.combined ?? []), ...samePlan]
  const stateFor = stateChoice || built?.commonState || ownState
  const noState = built?.noState.length ?? 0
  // Columns with something in them that are not loaded (a notes column, a column left out).
  const notLoaded = columns.filter((c) => (c.locked || c.field === 'skip') && c.samples.length > 0).map((c) => c.header)
  // The columns it is sure of are one line; above them, each column it is not sure of is a question.
  const unsure = columns.filter((c) => !c.sure)
  const matched = columns.filter((c) => c.sure)
  // A list needs an office name (or a doctor) and a specialty: one missing is asked for before the review.
  const missing = missingColumns(columns).filter((m) => !(m === 'specialty' && noSpecialty))
  // Every insurance column as sent (a Y or N column, or a name from a column that lists plans).
  const insurerNames = built ? built.columns.filter((c) => c.startsWith('insurer:')).map((c) => c.slice(8)) : []
  // Y and N columns come first in what is sent, in order; then the names a list column holds.
  // A heading the review read as a line of the insurance list, or as an insurer whose lines it asks, is not asked here.
  const readAsList = new Set((preview?.names ?? []).filter((n) => n.kind === 'insurance' && (n.outcome !== 'own' || n.ask_state)).map((n) => words(n.typed)))
  /** The Y/N column a plan sent comes from (by its plain heading), if any. */
  const columnOf = (name: string) => insurerCols.find((c) => answersPlan(c, name))
  const askLines = insurerNames.filter((n) => {
    const col = columnOf(n)
    return !LINE_WORDS.test(n) && !col?.ownPlan && !(col && planChoice[col.index]) && !readAsList.has(words(n))
  }).map((name) => {
    // How many offices the column answers: the review's count for it, else the rows with an answer.
    const k = built ? built.columns.indexOf(`insurer:${name}`) : -1
    const counted = (preview?.names ?? []).find((n) => n.kind === 'insurance' && n.typed === name)?.offices
    return { name, offices: counted ?? (built?.rows.filter((r) => r[k] === 'Y' || r[k] === 'N').length ?? 0) }
  })

  const body = (given: ReadonlyMap<string, Answer> = answers, givenLines: ReadonlyMap<string, Line[]> = lineChoice,
    givenRefs: ReadonlyMap<string, string[]> = lineRefs, givenState: string = stateFor, list = built): ListLoadBody | null => {
    if (!list) return null
    return {
      columns: list.columns,
      rows: list.rows,
      state: noState > 0 && givenState ? givenState : undefined,
      plans: list.columns.filter((c) => c.startsWith('insurer:')).map((c) => c.slice(8)).map((name) => {
        const col = columnOf(name)
        const [kind, id] = ((col && planChoice[col.index]) ?? '').split(/:(.*)/)
        if (kind === 'plan') return { column: name, plan_id: Number(id) }
        const refs = givenRefs.get(name)
        if (refs?.length) return { column: name, ref_ids: refs }
        return { column: name, lines: givenLines.get(name) ?? [] }
      }),
      answers: [...given].map(([ref, a]) => ({ kind: a.kind, typed: a.typed, ref, choice: a.choice })),
      own_list: list.ownList || undefined,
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
    nextRefs: ReadonlyMap<string, string[]> = lineRefs, nextState: string = stateFor, nextDecided: ReadonlyMap<string, 'Y' | 'N'> = decided) => {
    setAnswers(nextAnswers)
    setLineChoice(nextLines)
    setLineRefs(nextRefs)
    setStateChoice(nextState)
    setDecided(nextDecided)
    // An answer to a value that was not plain, or the state of the rows without one, changes the rows sent: they are
    // built again with it.
    const list = nextDecided === decided && nextState === stateFor ? built : listWith(nextDecided, nextState)
    const b = body(nextAnswers, nextLines, nextRefs, nextState, list)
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
      row: fileRow(l.row), name: l.name,
      reason: `${l.typed ? `${upper(l.field ?? '')}: “${looksLikePatientInformation(l.typed) ? '(hidden)' : l.typed}”. ` : ''}${
        l.reason ? inFile(l.reason) : `The ${l.field} could not be read, so the office is added without it.`}`,
    }))].sort((a, b) => a.row - b.row)

  /** The added offices with a cell to check. The review and the page after the load show the same list. */
  const addedWithNote = (r: ListLoadResult) => notes(r).length > 0 && (
    <section aria-label="Added with a change" className="min-w-0">
      <h3 className="label mb-1">Added, with a note</h3>
      <RowNotes label="Added with a note" notes={notes(r)} rowLabel={rowLabel} />
    </section>
  )

  /** Rows the server set aside as the same office as an earlier row of this spreadsheet, not as one already here. */
  const repeats = (r: ListLoadResult) => r.already.filter((a) => /^Same office as row \d+/.test(a.reason ?? '')).length
  /** Rows that joined an office above them and added its doctor: not lost, not a repeat. */
  const joined = (r: ListLoadResult) => r.joined ?? r.already.filter((a) => /^Same office as row \d+, with another doctor/.test(a.reason ?? '')).length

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


  /** One column of theirs beside the field it fills. A column it is not sure of is a question, its likeliest
   *  answer first ("Type of Doctor: is this the specialty?"). */
  const columnCard = (c: Column, asking: boolean) => {
    // A heading with a doubtful sense ("Closed to new patients") puts what a Y means first, with nothing chosen.
    const sense = c.doubt ? (c.likely ?? []).filter((f) => YES_NO.has(f)) : []
    const likely = sense.length ? [...sense, 'skip' as Field] : c.likely
    const offered = FIELD_ORDER.filter((f) => isTaken(f, info?.columns))
    const order = asking && likely ? [...likely, ...offered.filter((f) => !likely.includes(f))] : offered
    const first = c.likely?.[0] ?? 'skip'
    const plan = `“${planOfColumn(c)}”`
    // A yes or no field is offered both ways round: "Y is loaded as: taking new patients" or "not taking".
    const options = order.flatMap((f) => (YES_NO.has(f)
      ? [{ value: f, label: senseLabel(f, false, plan) }, { value: `${f}:reversed`, label: senseLabel(f, true, plan) }]
      : [{ value: f, label: FIELD_LABEL[f] }]))
    const question = sense.length ? (sense[0] === 'insuranceList' ? `“${c.header}”: what does a plan named here mean?` : `“${c.header}”: what is a Y?`)
      : first === 'skip' ? `What does “${c.header}” hold?`
      : `“${c.header}”: is this ${FIELD_QUESTION[first]}?`
    return (
      <div role="listitem" key={c.index} className={CARD}>
        <div className="min-w-0">
          <p className="truncate text-[length:var(--fs-15)] font-semibold text-[var(--ink)]" title={c.header}>{asking ? question : c.header}</p>
          {c.locked
            ? <p className="byline">{c.locked}</p>
            : <p className="byline truncate" title={sampleWords(c.samples)}>{sampleWords(c.samples)}</p>}
          {(c.negated || c.doubt) && !c.locked && YES_NO.has(c.field) && (
            <p className="byline">{senseLabel(c.field, !!c.negated, plan)}</p>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          <Select
            aria-label={`What ${c.header} fills`}
            value={c.negated && YES_NO.has(c.field) ? `${c.field}:reversed` : c.field}
            disabled={!!c.locked}
            onChange={(e) => {
              const [field, way] = e.target.value.split(':') as [Field, string?]
              setColumns((all) => all.map((x) => (x.index === c.index ? { ...x, field, negated: way === 'reversed' } : x)))
              if (field === 'insurer' && !planChoice[c.index]) {
                setPlanChoice((p) => ({ ...p, [c.index]: planFor(c, plans) }))
              }
            }}
          >
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          {c.field === 'insurer' && (
            <Select
              aria-label={`The plan ${c.header} answers`}
              value={planChoice[c.index] ?? ''}
              onChange={(e) => setPlanChoice((p) => ({ ...p, [c.index]: e.target.value }))}
            >
              {/* The default: the clinic's own plan by this heading, added if it is not there yet. */}
              {!plans.some((p) => answersPlan(c, p.name)) && <option value="">{`Your plan “${planOfColumn(c)}”`}</option>}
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
    )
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
              <Button variant="ghost" icon="download" onClick={() => download('sample-offices.csv', sampleCsv(info.columns))}>
                Download a sample
              </Button>
            </div>
            {fileError && <Alert intent="negative" title="This file could not be read">{fileError}</Alert>}
          </div>
        </Panel>
      )}
      {step === 'choose' && info.offices > 0 && <DownloadList columns={info.columns} />}

      {step === 'columns' && book && built && (
        <Panel
          title={<span ref={heading} tabIndex={-1} className="!outline-none">Match the columns</span>}
          meta={fileName}
          icon="file-text"
        >
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            <p className="text-[length:var(--fs-15)] text-[var(--ink)]">
              {unsure.length || missing.length
                ? 'Check the columns below; every other column was matched.'
                : 'Every column was matched. Open the list to check what each one fills, then review.'}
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
                    <option value="-1">No column names: the first row is an office</option>
                    {rows.slice(0, 20).map((r, i) => (
                      <option key={i} value={String(i)}>{`Row ${sheet?.rowNumbers?.[i] ?? i + 1}${r.some((c) => c.trim()) ? `: ${r.filter((c) => c.trim()).slice(0, 2).join(', ').slice(0, 40)}` : ''}`}</option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>

            {missing.map((m) => (
              <FormField key={m} label={m === 'name' ? 'Which column holds the office name (or the doctor)?' : 'Which column holds the specialty?'}
                hint={m === 'name' ? 'Every office needs a name: the practice, or the doctor seen there.' : 'Each office is found by its specialty. If your file has none, say so.'}>
                {(f) => (
                  <Select {...f} value="" invalid onChange={(e) => {
                    const v = e.target.value
                    if (v === 'none') { setNoSpecialty(true); return }
                    const at = Number(v)
                    setColumns((all) => all.map((x) => (x.index === at ? { ...x, field: m } : x)))
                  }}>
                    <option value="">Choose a column</option>
                    {[...columns].filter((c) => !c.locked && c.samples.length > 0)
                      .sort((a, b) => Number(!!b.likely?.includes(m)) - Number(!!a.likely?.includes(m)))
                      .map((c) => <option key={c.index} value={String(c.index)}>{`${c.header}: ${sampleWords(c.samples)}`}</option>)}
                    {m === 'specialty' && <option value="none">This file has no specialty column</option>}
                  </Select>
                )}
              </FormField>
            ))}

            {unsure.length > 0 && (
              <div role="list" aria-label="Columns to check" className="grid gap-2.5">
                {unsure.map((c) => columnCard(c, true))}
              </div>
            )}

            <details className="min-w-0" open={unsure.length === 0 && missing.length === 0 ? undefined : undefined}>
              <summary className="cursor-pointer font-semibold">{`${plural(matched.length, 'column', 'columns')} matched`}</summary>
              <div role="list" aria-label="Your columns" className="mt-2 grid gap-2.5">
                {matched.map((c) => columnCard(c, false))}
              </div>
            </details>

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
            {tooBig && !built.problem && (
              <Alert intent="caution" title="Too much to send at once">
                Choose Do not load for the columns you do not need, or split the spreadsheet into {filesNeeded(built)} files.
              </Alert>
            )}
            {error && <Alert intent="negative" title="Not checked">{error}</Alert>}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon="check"
                loading={busy}
                busyLabel="Checking"
                disabled={!!built.problem || twice.length > 0 || missing.length > 0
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
              {(preview.doctors ?? 0) > 0 && <li>{`${plural(preview.doctors ?? 0, 'doctor', 'doctors')} will be listed at their offices${preview.doctors_added && preview.doctors_added < (preview.doctors ?? 0) ? `, ${plural(preview.doctors_added, 'new one', 'new ones')}` : ''}.`}</li>}
              {built.zeros && <li>{`${plural(built.zeros.count, 'ZIP code was', 'ZIP codes were')} missing zeros at the front, now put back: ${built.zeros.from} is ${built.zeros.to}.`}</li>}
              {preview.towns_added > 0 && <li>{`${plural(preview.towns_added, 'town', 'towns')} will be added to your town list.`}</li>}
              {preview.insurance_answers > 0 && <li>{`${plural(preview.insurance_answers, 'insurance answer', 'insurance answers')} will be kept${preview.plans_added ? `, with ${plural(preview.plans_added, 'new plan', 'new plans')}` : ''}.`}</li>}
              {preview.no_town.length > 0 && <li>{`${plural(preview.no_town.length, 'office has', 'offices have')} no town and will be added without one.`}</li>}
              {joined(preview) > 0 && (
                <li className="text-[var(--muted)]">{`${plural(joined(preview), 'row joined an office above it and added its doctor', 'rows joined an office above them and added their doctors')}.`}</li>
              )}
              {repeats(preview) - joined(preview) > 0 && (
                <li className="text-[var(--muted)]">{`${plural(repeats(preview) - joined(preview), 'row repeats', 'rows repeat')} an office above it in the spreadsheet; each office is added once.`}</li>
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
            </ul>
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
            <Choices
              names={preview.names} formats={built.formats} answers={answers} askLines={askLines} lineChoice={lineChoice}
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
              doubtful={built.doubtful} shortZips={built.shortZips} decided={decided}
              onDecide={(key, value) => {
                const next = new Map(decided)
                if (value) next.set(key, value)
                else next.delete(key)
                void answer(answers, lineChoice, lineRefs, stateFor, next)
              }}
            />
            <Tidied
              names={preview.names} formats={built.formats} answers={answers} askLines={askLines} lineChoice={lineChoice}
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
              doubtful={built.doubtful} shortZips={built.shortZips} decided={decided}
              onDecide={(key, value) => {
                const next = new Map(decided)
                if (value) next.set(key, value)
                else next.delete(key)
                void answer(answers, lineChoice, lineRefs, stateFor, next)
              }}
            />
            <AgesRead readings={preview.ages_read ?? []} />
            {leftOut(preview).length > 0 && (
              <section aria-label="Rows that need a look" className="min-w-0">
                <h3 className="label mb-1">{`Need a look (${leftOut(preview).length})`}</h3>
                <RowNotes label="Rows that need a look" notes={leftOut(preview)} rowLabel={rowLabel} />
              </section>
            )}
            {notLoaded.length > 0 && (
              <section aria-label="Not loaded" className="min-w-0">
                <h3 className="label mb-1">{`Not loaded (${notLoaded.length})`}</h3>
                <p className="byline">{`${notLoaded.join(', ')}. These columns are not loaded; go back to the columns to load one.`}</p>
              </section>
            )}
            {addedWithNote(preview)}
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
            {addedWithNote(result)}
          </div>
        </Panel>
      )}
      {step === 'done' && result && (
        <Panel title="The map" icon="map-pin">
          <MapSwitchSection compact />
        </Panel>
      )}
    </div>
  )
}
