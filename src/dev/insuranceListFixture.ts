import type { api } from '../lib/api'
import type { AdditionRequest, InsuranceLine, InsurancePlan, InsurerLine, StandardPlan } from '../lib/types'

/**
 * The standard insurance list in `/ui-shell` (dev only): the Insurance tab's
 * reads and writes over a small in-page list, so the tab can be tried and
 * shot with no backend. Fictional states only; a request goes nowhere.
 *
 * `?sli=1` also adds the standard-list insurers to the plan list every screen
 * reads, so the results column and the office record show "Not yet checked"
 * Without it the shared plan list is the fixture's own.
 */

const LATENCY_MS = 120
const delay = <T>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const ref = (insurer: string, line: InsuranceLine | null, states: string[] = []): InsurerLine => ({
  ref_id: `${slug(insurer)}.${line ? line.toLowerCase() : 'program'}`,
  insurer,
  line,
  name: line ? `${insurer} — ${line}` : insurer,
  states,
})

/** The list the picker offers, in-state insurers first (as the API orders it). */
const REFERENCE: InsurerLine[] = [
  ref('Bramblecote Health Plan of Wisconsin', 'Commercial', ['WI']),
  ref('Bramblecote Health Plan of Wisconsin', 'Medicare', ['WI']),
  ref('Northfield Health Plan of Wisconsin', 'Commercial', ['WI']),
  ref('Northfield Health Plan of Wisconsin', 'Medicaid', ['WI']),
  ref('Northfield Health Plan of Wisconsin', 'Duals', ['WI']),
  ref('Tarnwell Health Plan', 'Commercial', ['OR', 'WI']),
  ref('Tarnwell Health Plan', 'Medicare', ['OR', 'WI']),
  ref('Ashcombe Health', 'Commercial'),
  ref('Ashcombe Health', 'Medicaid'),
  ref('Ashcombe Health', 'Medicare'),
  ref('Corvale Health', 'Commercial'),
  ref('Halvern Health Care', 'Commercial'),
  ref('Upland Crest Health', 'Commercial'),
  ref('Upland Crest Health', 'Medicaid'),
  ref('Upland Crest Health', 'Medicare'),
  ref('Upland Crest Health', 'Duals'),
  ref('Medicare', null),
  ref('Medicaid', null),
  ref('Tidewell Program', null),
]

/** What the fixture clinic has picked: one hidden, one programme. */
const PICKED: { ref_id: string; hidden?: boolean }[] = [
  { ref_id: 'ashcombe-health.commercial' },
  { ref_id: 'ashcombe-health.medicare' },
  { ref_id: 'bramblecote-health-plan-of-wisconsin.commercial' },
  { ref_id: 'bramblecote-health-plan-of-wisconsin.medicare' },
  { ref_id: 'northfield-health-plan-of-wisconsin.medicaid' },
  { ref_id: 'tarnwell-health-plan.commercial', hidden: true },
  { ref_id: 'upland-crest-health.commercial' },
  { ref_id: 'upland-crest-health.medicare' },
  { ref_id: 'medicare.program' },
]

/** `?insurers=many`: a clinic-sized list (33 lines), every reference line plus fictional regional ones. */
const MANY_EXTRA: InsurerLine[] = ['Hartlemere Valley Health', 'Corvane Care Plan', 'Graniteby Mutual'].flatMap((n) =>
  (['Commercial', 'Medicaid', 'Medicare', 'Duals'] as InsuranceLine[]).map((l) => ref(n, l, ['WI'])),
)
const withMany = (search: string = typeof window === 'undefined' ? '' : window.location.search) =>
  new URLSearchParams(search).get('insurers') === 'many'

let nextId = 500
const asPlan = (r: InsurerLine, hidden = false): StandardPlan => ({
  id: nextId++,
  name: r.name,
  sort_order: nextId,
  insurer: r.insurer,
  line: r.line,
  ref_id: r.ref_id,
  hidden,
  from_list: true,
})

/** `?insurers=mixed`: one list insurer above two plans typed before the list existed. */
const withMixed = (search: string = typeof window === 'undefined' ? '' : window.location.search) =>
  new URLSearchParams(search).get('insurers') === 'mixed'
const typed = (name: string): StandardPlan => ({
  id: nextId++, name, sort_order: nextId, insurer: null, line: null, ref_id: null, hidden: false, from_list: false,
})

let plans: StandardPlan[] | null = null
/** Built on first use, so a test that never opens the tab pays nothing. */
function state(): StandardPlan[] {
  if (!plans) {
    plans = withMany()
      ? [...REFERENCE, ...MANY_EXTRA].map((r) => asPlan(r))
      : withMixed()
      ? [asPlan(REFERENCE[0]), typed('Hartlemere Valley Select'), typed('Corvane Care Plus')]
      : PICKED.map(({ ref_id, hidden }) => asPlan(REFERENCE.find((r) => r.ref_id === ref_id)!, hidden === true))
  }
  return plans
}

const withSli = (search: string = typeof window === 'undefined' ? '' : window.location.search) =>
  new URLSearchParams(search).get('sli') === '1'

const copy = <T extends object>(rows: T[]): T[] => rows.map((r) => ({ ...r }))

export const insuranceListFixtureApi: Partial<typeof api> = {
  listInsurancePlansAll: () => delay(copy(state())),
  listInsurers: () => delay(copy(REFERENCE)),
  addInsurerLine: (refId: string) => {
    const have = state().find((p) => p.ref_id === refId)
    if (have) return delay({ item: { ...have }, created: false })
    const r = REFERENCE.find((x) => x.ref_id === refId)
    if (!r) return Promise.reject(new Error('Not on the list.'))
    const row = asPlan(r)
    state().push(row)
    return delay({ item: { ...row }, created: true })
  },
  setInsurancePlanHidden: (id: number, hidden: boolean) => {
    const row = state().find((p) => p.id === id)
    if (!row) return Promise.reject(new Error('That plan is gone. Reload the page.'))
    row.hidden = hidden
    return delay({ ...row })
  },
  requestAddition: (_body: AdditionRequest) => delay({}),
}

/** `?sli=1`: the shared plan list plus the visible standard-list insurers. */
export function insuranceListPlansRead(base: () => Promise<InsurancePlan[]>): () => Promise<InsurancePlan[]> {
  return async () => {
    const own = await base()
    if (!withSli()) return own
    return [...own, ...copy(state().filter((p) => !p.hidden))]
  }
}
