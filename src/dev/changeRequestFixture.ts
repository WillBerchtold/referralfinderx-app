import { useEffect } from 'react'
import { api } from '../lib/api'
import type { Office } from '../lib/types'

/**
 * The change-request screen states, reachable by URL so screenshot captures
 * can reach them (scripts/screens/routes.json, ids `cl-*`).
 *
 *   /ui-shell?...&cl=<state>   the update drawer and the wizard
 *
 * Dev builds only: this file is imported by src/dev/ShellFixture.tsx, which
 * App.tsx loads behind `import.meta.env.DEV`,
 * so none of it reaches the production bundle. Fictional names only (`.example`
 * hosts), with worst cases: 60-character office names, a long
 * group website, 100-character addresses.
 */

export const CHANGE_REQUEST_STATES = [
  'drawer-empty', 'drawer-picker', 'drawer-filled', 'drawer-badsite', 'drawer-review',
  'wizard-locations',
] as const
export type ChangeRequestState = (typeof CHANGE_REQUEST_STATES)[number]

export function readChangeRequestState(search: string = typeof window === 'undefined' ? '' : window.location.search): ChangeRequestState | null {
  const raw = new URLSearchParams(search).get('cl')
  return (CHANGE_REQUEST_STATES as readonly string[]).includes(raw ?? '') ? (raw as ChangeRequestState) : null
}

const LONG_NAME = 'Hartlemere Lane Cardiology and Vascular Medicine of Southwyn County' // 60 characters
const HARBOR = 'Hartlemere Lane Cardiology'
const TREVOR = 'Trevor (Salem Lakes)'
const GROUP_NAME = 'Bracklewood Valley Children’s Therapy Partners'
const GROUP_SITE = 'https://www.bracklewoodvalleychildrenstherapypartners.example/our-locations/oconomowoc-and-muskego'
const BAD_SITE = 'bracklewood valley therapy' // not a web address
const WIZ_SITE = 'https://www.harborlanecardiology.example/locations/trevor-salem-lakes-medical-arts-building-c'
/** The office change beside the group lines: the phone, 262-555-0153 → 262-555-0159. */
const NEW_PHONE = '262-555-0159'
/** What the picker state types in "Another site of…" (four of the clinic's offices match). */
const PICK_TYPED = 'Pediatric'
const PICK_FIRST = 'Pediatric Rehabilitation and Sensory Integration Center East' // 60 characters

// ── The "Another site of…" picker: the clinic's own offices, in list order ──────────

type PickerRow = { id: number; provider_name: string; location: string }
const PICKER_ROWS: PickerRow[] = [
  // in the order the picker lists them
  { id: 8103, provider_name: PICK_FIRST, location: 'Muskego' },
  { id: 8105, provider_name: 'Pediatric Speech and Feeding Clinic', location: 'Delafield' },
  { id: 8106, provider_name: 'Pediatric Physical Therapy of Pellwick', location: 'Brookfield' },
  { id: 8107, provider_name: 'Pediatric Endocrinology Associates', location: 'Waukesha' },
  // and two that "Pediatric" does not find
  { id: 8101, provider_name: LONG_NAME, location: TREVOR },
  { id: 8102, provider_name: HARBOR, location: 'Muskego' },
]

/** The picker asks `listOffices({ name, limit: 25 })` and nothing else; every other read passes through. */
function wrapPickerSearch(): void {
  const original = api.listOffices.bind(api)
  api.listOffices = (async (filters: Parameters<typeof api.listOffices>[0] = {}) => {
    const keys = Object.keys(filters ?? {})
    if (filters?.name && filters.limit === 25 && keys.every((k) => k === 'name' || k === 'limit')) {
      const words = filters.name.toLowerCase().split(/\s+/).filter(Boolean)
      const rows = PICKER_ROWS.filter((r) => words.every((w) => `${r.provider_name} ${r.location}`.toLowerCase().includes(w)))
      return { rows: rows as Office[], total: rows.length }
    }
    return original(filters)
  }) as typeof api.listOffices
}

let dataApplied = false
/** Puts the state's data in the fixture's stores. Once per page load; idempotent. */
export function applyChangeRequestFromQuery(search?: string): ChangeRequestState | null {
  const state = readChangeRequestState(search)
  if (!state || dataApplied) return state
  dataApplied = true
  if (state.startsWith('drawer-') || state === 'wizard-locations') wrapPickerSearch()
  // This state shows no "This may already be in the directory" alert: the step's subject is the Website field.
  if (state === 'wizard-locations') api.similarOffices = (async () => []) as typeof api.similarOffices
  return state
}

// ── Reaching a state that needs typing and clicking ───────────────────────────────────────────────────────

/** One step: the element to wait for, and what to do with it (a click, unless said). */
type Step = { find: () => Element | null; act?: (el: HTMLElement) => void }

const byText = (root: ParentNode, selector: string, text: string, exact = true): Element | null =>
  [...root.querySelectorAll(selector)].find((el) => (exact ? el.textContent?.trim() === text : (el.textContent?.trim() ?? '').startsWith(text))) ?? null
const dialog = (): ParentNode => document.querySelector('[role="dialog"]') ?? document

/** Types into a controlled React input the way a person's keystrokes arrive. */
function typeInto(el: HTMLElement, value: string): void {
  const input = el as HTMLInputElement | HTMLTextAreaElement
  input.focus()
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const type = (find: () => Element | null, value: string): Step => ({ find, act: (el) => typeInto(el, value) })

const openDrawer: Step = { find: () => byText(document, 'button', 'Suggest a change') }
const groupBlock = (): Element | null => (dialog() as Element).querySelector?.('#ed-group_name') ?? null
const groupName = (): Element | null => groupBlock()?.closest('label')?.querySelector('input') ?? null
const groupSite = (): Element | null => document.getElementById('office-group-website')
const picker = (): Element | null => document.querySelector('input[role="combobox"][aria-labelledby="ed-same_group_office_id"]')
const firstOption = (): Element | null => {
  const opts = [...document.querySelectorAll('#cl-same-listbox [role="option"], [role="option"][title]')]
  return opts.find((o) => (o.getAttribute('title') ?? '').startsWith(PICK_FIRST)) ?? null
}
const phoneBox = (): Element | null => (dialog() as Element).querySelector?.('input[inputmode="tel"]') ?? null
const review: Step = { find: () => byText(dialog(), 'button', 'Review changes', false) }

/** Brings the block into view in the drawer (its own scroller), once it is drawn. */
const showBlock: Step = {
  find: groupBlock,
  act: (el) => { const go = () => el.scrollIntoView({ block: 'center' }); go(); for (const ms of [200, 500]) window.setTimeout(go, ms) },
}

const fillName = type(groupName, GROUP_NAME)
const fillSite = (v: string) => type(groupSite, v)
const pickOffice: Step[] = [
  { find: picker, act: (el) => { (el as HTMLElement).focus(); typeInto(el as HTMLElement, PICK_TYPED) } },
  { find: firstOption },
]
const fillPhone = type(phoneBox, NEW_PHONE)

/** The wizard's location step: its two cards. */
const wizardSteps = (): Step[] => {
  const siteInput = (i: number, sel: string) => () => document.querySelector(`[data-wizard-site='${i}'] ${sel}`)
  const townOption = () => document.querySelector('[role="listbox"] [role="option"]')
  const next: Step = { find: () => byText(dialog(), 'button', 'Next') }
  const town = (i: number, q: string): Step[] => [
    type(siteInput(i, "input[aria-labelledby='w-town-" + i + "']"), q),
    { find: townOption },
  ]
  return [
    { find: () => byText(document, 'button', 'Add an office') },
    type(() => dialog().querySelector('input'), LONG_NAME),
    next,
    type(() => dialog().querySelector('input'), 'Cardiology'),
    { find: () => [...document.querySelectorAll('[role="listbox"] [role="option"]')].find((o) => o.textContent?.trim().startsWith('Cardiology')) ?? null },
    next,
    type(siteInput(0, 'input.input'), '26211 110th Street, Medical Arts Building C, Suite 400'),
    ...town(0, 'Salem Lakes'),
    type(siteInput(0, "input[placeholder^='For example, harbor']"), WIZ_SITE),
    { find: () => byText(dialog(), 'button', 'Add another location') },
    type(siteInput(1, 'input.input'), '264 Riverside Drive, Suite 240'),
    ...town(1, 'Fort Atkinson'),
    // both cards in view: the filled Website field of the first location and the second location beneath it
    { find: siteInput(0, "input[placeholder^='For example, harbor']"), act: (el) => { (document.activeElement as HTMLElement | null)?.blur?.(); el.scrollIntoView({ block: 'center' }) } },
  ]
}

function stepsFor(state: ChangeRequestState): Step[] {
  switch (state) {
    case 'drawer-empty': return [openDrawer, showBlock]
    // Name and website typed ("2 changes"), "Pediatric" typed in the picker, its four offices listed
    case 'drawer-picker': return [openDrawer, showBlock, fillName, fillSite(GROUP_SITE), ...pickOffice.slice(0, 1),
      // the block's head at the top of the drawer, so the open list has room under the box on a phone
      { find: () => (document.querySelectorAll('#cl-same-listbox [role="option"]').length === 4 ? groupBlock()?.closest('section') ?? null : null),
        act: (el) => {
          // just under the drawer's sticky head (scrollIntoView would tuck the block's first box beneath it)
          const scroller = el.closest('.overflow-y-auto')
          const head = scroller?.querySelector('.drawer-head')
          if (scroller && head) scroller.scrollTop += el.getBoundingClientRect().top - head.getBoundingClientRect().bottom - 8
        } }]
    case 'drawer-filled': return [openDrawer, showBlock, fillName, fillSite(GROUP_SITE), ...pickOffice]
    // The name typed, an office picked, the website no web address, Review pressed
    case 'drawer-badsite': return [openDrawer, showBlock, fillName, fillSite(BAD_SITE), ...pickOffice, review]
    // The phone changed beside the three group lines
    case 'drawer-review': return [openDrawer, fillPhone, showBlock, fillName, fillSite(GROUP_SITE), ...pickOffice, review,
      { find: () => document.querySelector('[aria-label="Check your changes"]'), act: () => {} }]
    case 'wizard-locations': return wizardSteps()
    default: return []
  }
}

let driven = false
/** After the last step: the picker's typing pause and fetch, the drawer's scroll and any entry motion settle. */
const SETTLE_MS = 900
const GIVE_UP_MS = 25000
/**
 * The driver's ready mark on <html> (`data-cl-ready`): "done" once every step
 * has run and the page has settled, "timeout" when it gave up. Screenshot
 * captures wait for it on every `cl=` route (scripts/screens/browser.mjs
 * openRoute), so a shot never catches the driver mid-way.
 */
function markReady(how: 'done' | 'timeout'): void {
  document.documentElement.dataset.clReady = how
}
/**
 * Clicks and types through to the state, the way a person would. Waits for
 * each control to exist; gives up after 25 seconds and leaves the page as it is.
 */
export function useChangeRequestDriver(): void {
  useEffect(() => {
    const state = readChangeRequestState()
    if (!state || driven) return
    driven = true
    const steps = stepsFor(state)
    let index = 0
    const started = Date.now()
    const tick = window.setInterval(() => {
      if (index >= steps.length) {
        window.clearInterval(tick)
        window.setTimeout(() => markReady('done'), SETTLE_MS)
        return
      }
      if (Date.now() - started > GIVE_UP_MS) { window.clearInterval(tick); markReady('timeout'); return }
      const step = steps[index]
      const el = step.find()
      if (el instanceof HTMLElement) {
        if (step.act) step.act(el)
        else el.click()
        index += 1
      }
    }, 150)
    // No cleanup: the page is loaded once per state, and a StrictMode remount must not stop it.
  }, [])
}
