import type { CurrentUser, Role, TourPref, UiPrefs } from './types'
import { actingRole, hasRole, ROLE_RANK } from '../auth/authAccess'
import type { InstallSnapshot, InstallWay } from './installPrompt'
import { APP_NAME } from './appName'
import { USES_SETUP_LINKS } from '../auth/signInKind'

/**
 * The guided tour, as data.
 *
 * Coach marks rather than a text box: each step points at one real thing on
 * the screen -- found by its stable `data-tour="…"` attribute -- dims the rest,
 * and says in a sentence or two what it is for. The engine that draws it is
 * `components/Tutorial.tsx` (+ `components/tour/*`); this file is only what
 * the tour says, where, and for whom.
 *
 * **Chapters mirror the user guide** (`lib/docsBundle/manifest.json`): every
 * chapter lists the guide entries it stands for.
 * A person sees only the chapters their level can use, so a Lite account is
 * never shown a menu item it doesn't have.
 *
 * **Hands-on, and no record changes.** A step with `doIt` waits for the
 * person to do the thing (open a picker, open a record, start a change,
 * switch a view or the look) and offers "Show me". A step with `stopsBefore`
 * points at a real action -- Send, Submit, Save -- explains it, and blocks
 * it: the tour never presses it and never lets the press through. A step
 * that would write (add an office, approve, undo) has a
 * `sample`: the host draws the in-memory sample panel
 * (`components/tour/SamplePanel.tsx`), the person presses the sample's own
 * button and sees the result there, and no request is sent. The look is
 * tried, never saved: while the tour runs a press on Light or Dark changes
 * this page only, and the host puts the account's own look back when the
 * chapter ends (`TutorialHost`). What the tour itself saves is the person's
 * place in it (`ui_prefs.tour`), and nothing else: a results view, columns or
 * any other choice made in it is tried on the page only, and the person's
 * own setting is back when the tour ends (`lib/uiPrefs`).
 */

/**
 * The tour's mode: `required` -- the tour starts at a person's
 * first sign-in, Pause keeps their place, and it comes back at the next
 * sign-in until they have finished it once. `skippable` -- offered at the
 * first sign-in; Skip ends it for good. Replay from Settings works in both.
 */
export type TourMode = 'required' | 'skippable'
export const TOUR_MODE: TourMode = 'required'

/** The selector for one `data-tour` name. */
export const tour = (name: string): string => `[data-tour="${name}"]`

export type Side = 'right' | 'left' | 'below' | 'above'

/** A "Show me" for a hands-on step: does the thing for the person. */
export type ShowMe = () => Promise<void>

export interface TourStep {
  key: string
  title: string
  /** One or two plain sentences. */
  body: string
  /** An optional line under the body. */
  tip?: string
  /** Opened when the step starts, so the screen matches what is described. */
  route?: string
  /**
   * What the spotlight falls on: selectors, first one on screen wins. None
   * means a centered note with the whole page dimmed. A target that never
   * appears (a Lite person has no such button, the view is different) skips
   * the step rather than pointing at nothing.
   */
  target?: string[]
  /** More boxes the spotlight widens to hold while they are open (a picker). */
  also?: string[]
  /**
   * Hands-on: the step waits until `done` matches something on screen.
   * `reads`: once done, the step stays and its done line reads this
   * element's words from the page (a live count), until Next.
   */
  doIt?: { label: string; done: string; showMe?: ShowMe; reads?: string }
  /** A real action the tour points at, explains, and never presses. */
  stopsBefore?: boolean
  /** Where the note would rather sit. */
  side?: Side
  /**
   * A step with no target: the note sits clear of these rather than
   * centered over them, where it would cut a line of text in two (the
   * empty search's one line, say). Below the first that leaves it room,
   * else above one; centered when none does.
   */
  clear?: string[]
  /**
   * With `clear`: what the note never covers. When nothing leaves it room
   * below, the note sits over the first `clear` box, below these (so the
   * welcome note at 1024x768 never sits over the filters).
   */
  avoid?: string[]
  /**
   * On a phone (under 760 wide): these fields replace the step's own, or
   * `false` leaves the step out (a key the phone doesn't have).
   */
  phone?: false | Partial<Pick<TourStep, 'title' | 'body' | 'tip' | 'target' | 'also' | 'side' | 'doIt'>>
  /**
   * `false`: a step a screen 1024 or wider never shows, because it is done
   * there before it starts (the open ticket sits beside the list). Left out
   * up front, so the count doesn't shrink under the person.
   */
  wide?: false
  /**
   * The lowest and highest level (what the person acts as) that gets this
   * step, inside a chapter the level has. Only Master restores an undo point;
   * each level reads its own finish card.
   */
  min?: Role
  max?: Role
  /** A write step: it runs on the host's in-memory sample panel of this kind. */
  sample?: SampleKind
  /**
   * What the step opened (a menu, a pop-over, the Ask or report drawer)
   * closes when the tour moves on from it, so the next step never points at
   * something under it.
   */
  closeAfter?: boolean
  /**
   * The install step: the tour draws the
   * browser's Install button, or the line of clicks this browser needs
   * (`installCopy`), under the body.
   */
  install?: true
}

/** The three writes the tour shows on a sample. */
export type SampleKind = 'add' | 'approve' | 'undo'

export interface TourChapter {
  id: string
  title: string
  /** Minimum level (what the person acts as) for the chapter to exist. */
  min?: Role
  /** The user-guide entries (manifest ids) this chapter stands for. */
  guide: string[]
  /**
   * Close whatever an earlier chapter left open (a record, a change being
   * composed -- never sent) before this one starts, so its first step
   * doesn't point at something under a drawer.
   */
  closeFirst?: boolean
  steps: TourStep[]
}

// ─── Show me: small DOM helpers ────────────────────────────────────────────

const q = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector)

/** Resolves with the first match once one exists, or null after `ms`. */
export function waitForSelector(selector: string, ms = 2000): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const found = q(selector)
    if (found) return resolve(found)
    const until = performance.now() + ms
    const tick = () => {
      const el = q(selector)
      if (el) return resolve(el)
      if (performance.now() > until) return resolve(null)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

async function clickWhenReady(selector: string, ms = 2000): Promise<boolean> {
  const el = await waitForSelector(selector, ms)
  el?.click()
  return Boolean(el)
}

const PICKER = `${tour('filter-specialty')} [role="dialog"]`

/** How long Show me waits for results to load (Tutorial.tsx waits as long). */
const RESULTS_WAIT_MS = 15_000

const CHOICE = `${PICKER} button[aria-pressed]`

/** Specialty holds a choice: the hands-on pick is done the moment it is made,
 *  not when the results have loaded (a search can take seconds; the next
 *  step waits for them itself, saying so). */
const SPECIALTY_CHOSEN = `${tour('filter-specialty')}[data-set]`

/** Each choice ends with its count of offices, while no specialty is chosen. */
const officesIn = (b: HTMLElement) => Number(b.lastElementChild?.textContent?.replace(/\D/g, '') || 0)

/** Every choice in the open list, which draws a few rows a frame: read once it stops growing. */
async function allChoices(): Promise<HTMLElement[]> {
  if (!(await waitForSelector(CHOICE))) return []
  let seen = -1
  for (;;) {
    const choices = [...document.querySelectorAll<HTMLElement>(CHOICE)]
    if (choices.length === seen) return choices
    seen = choices.length
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
}

/**
 * Opens Specialty (if it isn't open) and presses the choice with the most
 * offices -- the one most likely to have groups to show -- unless it is
 * pressed already. A choice already made hides the counts, so it comes off
 * first; without counts the first name in the list would win.
 */
async function pickFullestSpecialty(): Promise<void> {
  if (!q(PICKER)) await clickWhenReady(`${tour('filter-specialty')} button`)
  let choices = await allChoices()
  const chosen = choices.find((b) => b.getAttribute('aria-pressed') === 'true')
  if (chosen && !choices.some(officesIn)) {
    chosen.click()
    const until = performance.now() + 2000
    while (!choices.some(officesIn) && performance.now() < until) {
      if (!q(PICKER)) await clickWhenReady(`${tour('filter-specialty')} button`)
      choices = await allChoices()
    }
  }
  if (!choices.length) return
  const best = choices.reduce((a, b) => (officesIn(b) > officesIn(a) ? b : a))
  if (best.getAttribute('aria-pressed') !== 'true') best.click()
}

/**
 * Gets an office on screen whichever view the results are in, then opens it
 * by its name (`office-open`, the link to its record). Groups start open
 * by default, so a group's name folds it: it is pressed only when
 * no office is on the page and the first group is shut.
 */
async function openFirstOffice(): Promise<void> {
  if (!q(tour('office-open'))) {
    if (!q(tour('group-toggle'))) {
      await pickFullestSpecialty()
      // Up to the tour's own wait for results: a live search can take seconds.
      await waitForSelector(`${tour('office-open')}, ${tour('group-toggle')}`, RESULTS_WAIT_MS)
    }
    if (!q(tour('office-open')) && q(tour('group-toggle'))?.getAttribute('aria-expanded') === 'false') {
      await clickWhenReady(tour('group-toggle'))
    }
  }
  await clickWhenReady(tour('office-open'), 3000)
}

const clickFirst = (selector: string): ShowMe => async () => { await clickWhenReady(selector) }

/** The first button under `scope` whose words start with `words`. */
function buttonByWords(scope: string, words: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`${scope} button`)]
    .find((b) => (b.textContent ?? '').trim().startsWith(words)) ?? null
}

/** Presses the button under `scope` that starts with `words`, once it is there. */
const clickWords = (scope: string, words: string): ShowMe => async () => {
  if (!(await waitForSelector(`${scope} button`))) return
  buttonByWords(scope, words)?.click()
}

/** Each office in the results, by its row or card (compact/OfficeRow, PhoneOfficeCard). */
const OFFICE_ROW = '[data-office-card]'
/**
 * A row or card not checked yet: its Last checked reads "Not yet"
 * (compact/faceParts CheckedCell), or its seal is the empty outline (SealCell,
 * on a phone's card too). Mark verified shows on its record.
 */
const NOT_YET = '.cr-none, [data-seal="off"]'

/**
 * Opens an office whose record has Mark verified on it: one nobody has
 * checked yet (Last checked reads "Not yet"), else, at a desk, each office
 * in turn until a record shows the button (a check over 90 days old shows
 * Re-verify), else the first. Opening the first office alone could land
 * on a checked one, where the step would name a button that isn't there.
 */
async function openOfficeToVerify(): Promise<void> {
  if (!q(tour('office-open'))) await openFirstOffice()
  const rows = [...document.querySelectorAll<HTMLElement>(OFFICE_ROW)].filter((r) => r.querySelector(tour('office-open')))
  const due = rows.find((r) => r.querySelector(NOT_YET))
  if (due) {
    due.querySelector<HTMLElement>(tour('office-open'))?.click()
    return
  }
  const desk = !window.matchMedia?.('(max-width: 47.5rem)').matches
  for (const row of desk ? rows.slice(0, 8) : []) {
    row.querySelector<HTMLElement>(tour('office-open'))?.click()
    if (await waitForSelector(tour('mark-verified'), 1500)) return
  }
  if (!q(RECORD)) await clickWhenReady(tour('office-open'))
}

/**
 * One side of the Show results switch: 1 is By group, 2 is Every office.
 * Rooted at the switch's own radio group, so no other radio near it (the
 * Cards / List control, `results-layout`) can ever be the one pressed.
 * `busy`: only while the results are loading (Search marks `data-busy`).
 */
const viewSwitch = (n: 1 | 2, busy = false): string =>
  `${tour('results-view')}${busy ? '[data-busy]' : ''} [role="radiogroup"][aria-label="Show results"] [role="radio"]:nth-of-type(${n})`

/**
 * Presses one side of the Show results switch. If that view still has
 * nothing to show (no filter set, or a specialty with no groups), it adds
 * the specialty with the most offices and closes the list again, so
 * `shown` -- what the view draws -- turns up.
 */
const switchView = (n: 1 | 2, shown: string): ShowMe => async () => {
  if (q(viewSwitch(n))?.getAttribute('aria-checked') !== 'true') await clickWhenReady(viewSwitch(n))
  if (await waitForSelector(shown, 1500)) return
  // Pressed, and its results are still loading: that is the step done.
  if (q(`${tour('results-view')}[data-busy]`)) return
  await pickFullestSpecialty()
  if (q(PICKER)) q(`${tour('filter-specialty')} button`)?.click()
}

// ─── The chapters ──────────────────────────────────────────────────────────

const t = (...names: string[]) => names.map(tour)

/** Where every record step looks: the record, in the drawer or on its page. */
const RECORD = tour('record')

const openRecordStep = (key: string): TourStep => ({
  key,
  title: 'Open an office',
  body: 'Press any office’s name in your results. Its record opens beside the list, or on its own page on a small screen.',
  tip: 'No results yet? Pick a specialty first.',
  route: '/',
  // The name the step says to press, not the whole card: a card at 1024
  // wide leaves the note no room beside it, and it covered the card's top.
  target: t('office-open', 'finder'),
  doIt: { label: 'Open any office', done: RECORD, showMe: openFirstOffice },
})

/** Specialty's own button, the one that opens and shuts its list. */
const SPECIALTY_BUTTON = `${tour('filter-specialty')} button`
/**
 * Spanish spoken, on (Search's switches under the filters, FilterChips'
 * `.ff-tgl`: Taking new patients is a switch with a menu, in its own span,
 * so Spanish spoken is the first plain switch). Not "any switch on": Taking
 * new patients is often on already, and the step skipped itself unseen.
 */
const CHIP_ON = `${tour('filter-chips')} .ff-tgl > button.ff-chk:nth-of-type(1)[aria-pressed="true"]`

/** Shuts the Specialty list if it is open, then presses the Spanish spoken switch. */
const pressSpanish: ShowMe = async () => {
  if (q(PICKER)) q(SPECIALTY_BUTTON)?.click()
  await clickWords(tour('filter-chips'), 'Spanish spoken')()
}

/**
 * A hands-on step that puts the results in the view the chapter is about.
 * Done once that view's own thing (`shown`) is on screen, so a
 * person already in it, with results, skips the step without seeing it --
 * or the moment the person presses that view while its results are still
 * loading (Search marks the switch `data-busy`), so the step never waits on
 * a slow search; the next step waits for the results, saying so.
 */
const viewStep = (key: string, n: 1 | 2, shown: string, title: string, body: string, label: string, tip: string): TourStep => ({
  key,
  title,
  body,
  tip,
  route: '/',
  target: t('results-view'),
  side: 'below',
  doIt: { label, done: `${shown}, ${viewSwitch(n, true)}[aria-checked="true"]`, showMe: switchView(n, shown) },
})

/**
 * A write step's place: the in-memory sample
 * panel (`components/tour/SamplePanel.tsx`) the host draws while the step is
 * on. The person presses the sample's own button and sees the result on it;
 * nothing is sent. Done once the sample says so (`data-state="done"`), which
 * it does a stamp's hold after the result shows, so the result is read before
 * the tour moves on.
 */
export const sampleSelector = (kind: SampleKind): string => `[data-tour-sample="${kind}"]`

/** Presses the sample's next action until it is done (Undo's Restore asks once more). */
const doSample = (kind: SampleKind): ShowMe => async () => {
  for (let i = 0; i < 3; i++) {
    const act = await waitForSelector(`${sampleSelector(kind)}:not([data-state]) [data-sample-act]`, 1500)
    if (!act) return
    act.click()
    await new Promise((r) => requestAnimationFrame(r))
  }
}

const sampleStep = (kind: SampleKind, key: string, title: string, body: string, label: string, extra: Partial<TourStep> = {}): TourStep => ({
  key,
  title,
  body,
  target: [sampleSelector(kind)],
  side: 'left',
  sample: kind,
  doIt: { label, done: `${sampleSelector(kind)}[data-state="done"]`, showMe: doSample(kind) },
  ...extra,
})

/**
 * A choice in a page's own segmented control (`role="radiogroup"` with its
 * label): the `n`th option, and Show me presses it.
 */
const segment = (label: string, n: number): string =>
  `[role="radiogroup"][aria-label="${label}"] [role="radio"]:nth-of-type(${n})`

/** A tab of a page's Tabs bar, by the page's id base and the tab's key (ui/tabIds.ts). */
const tabOf = (base: string, key: string): string => `#${base}-tab-${key}`

/**
 * Picks the option labeled `label` in one of the app's lists (ui/Select: a
 * combobox button whose list opens in a pop-over), the way a person does.
 */
async function chooseOption(trigger: string, label: string): Promise<void> {
  const button = await waitForSelector(trigger)
  if (!button) return
  if (button.getAttribute('aria-expanded') !== 'true') button.click()
  if (!(await waitForSelector('[role="listbox"] [role="option"]'))) return
  const option = [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
    .find((o) => o.textContent?.trim() === label)
  option?.click()
}

/**
 * The Appearance choice was changed while its step was on. The host
 * (`TutorialHost`) sets the mark on <html> when the account's appearance
 * moves away from the one it had when the step began, and takes it off when
 * the step ends: there is no selector for "a different radio from before".
 */
export const LOOK_TRIED = 'html[data-tour-tried~="look"]'
const APPEARANCE = '[role="radiogroup"][aria-label="Appearance"]'

/** Presses Light or Dark, whichever is not the look in use. */
const tryOtherLook: ShowMe = async () => {
  if (!(await waitForSelector(APPEARANCE))) return
  const options = [...document.querySelectorAll<HTMLElement>(`${APPEARANCE} [role="radio"]`)]
  const other = options.slice(0, 2).find((o) => o.getAttribute('aria-checked') !== 'true')
  other?.click()
}

/** The review queue's count line (ReviewQueue's intro). */
const QUEUE_COUNT = '[data-callout="queue-count"]'
/** Its view control and Refresh, beside the count line. */
const QUEUE_TOOLS = '[data-queue-tools]'
/** Pending, the second of All / Pending / Mine. */
const PENDING = `${QUEUE_TOOLS} [role="radiogroup"][aria-label="Show"] [role="radio"]:nth-of-type(2)`
const PENDING_ON = `${PENDING}[aria-checked="true"]`

/** The account menu, open (AvatarMenu's pop-over). */
const ACCOUNT_MENU = '[aria-label="Account menu"]:is([role="dialog"], [role="menu"])'
/** Columns' list, open (ColumnPicker's pop-over). */
const COLUMNS_LIST = '[role="dialog"][aria-label="Choose what each office shows"]'
/** The Ask or report form, open beside the page (AppShell's non-modal drawer; the only drawer open on Search then). */
const ASK_FORM = '.drawer[role="dialog"]'
/** The Tickets entry in the menu: the side menu at a desk, the phone bar's tab on a phone. */
const TICKETS_TAB = `${tour('side-menu')} a[href$="/tickets"]`
/** The dashboard's changes-waiting card: its Review now button (NeedsYouCard). */
const REVIEW_NOW = `${tour('dashboard-todo')} [data-todo="pending"] a`

/**
 * The finish cards' pointers: How do I…? on each page, which every level
 * has. No level's menu has Guides, so no card points at it.
 */
const FINISH_TIP_EVERYDAY = 'For the rest, How do I…? on each page opens a short job aid. Replay the tour from Settings.'
const FINISH_TIP_LEVEL = 'How do I…? on each page teaches the Lite and Basic tasks. For anything else, use Ask or report.'
const FINISH_TIP_LEVEL_PHONE = 'How do I…? on each page teaches the Lite and Basic tasks. For anything else, use Ask or report in Tickets.'

/**
 * Directory history's Outcome list: the second of its two labeled lists
 * (Change type, then Outcome), each a label beside a ui/Select combobox.
 */
const OUTCOME_FIELD = 'span:has(> label[for]) + span:has(> label[for])'
const OUTCOME = `${OUTCOME_FIELD} > .sel-wrap > [role="combobox"]`
/** The newest decision's Show details. */
const NEWEST_DETAILS = `${tour('history-list')} > li:first-child button[aria-expanded]`

/*
 * The shape: one backbone for
 * every level -- Getting around, Searching, Reading a record, Groups and
 * practices, Columns and export, Saved searches, Help and tickets, Settings
 * (the person's own look and the "How do I…?" switch, still in the Lite
 * part) -- then the level's own chapters (Basic: Keeping records right,
 * Adding offices; Advanced: Reviewing updates, Advanced settings, Directory
 * history; Master: the dashboard, Master settings), then the
 * finish card. Lite is 22 steps across its eight chapters (2-3 each) plus
 * the card; each level chapter is 2-4 steps. Every step has the person do a
 * thing or shows a real result; a step that would write (add an office,
 * approve, undo) runs on the sample panel. Each level ends with its finish
 * card.
 */
export const CHAPTERS: TourChapter[] = [
  {
    id: 'start',
    title: 'Getting around',
    guide: ['signing-in', 'clinic-sign-in', 'go-to-a-page'],
    steps: [
      {
        key: 'welcome',
        title: `Welcome to ${APP_NAME}`,
        body: 'The menu holds every page your access level can use. Try each step yourself: the tour changes no record, and anything that would save is tried on a sample marked Sample.',
        tip: 'Pause (or Esc) stops the tour. It picks up where you left off at your next sign-in.',
        route: '/',
        target: t('side-menu'),
        side: 'right',
        // A phone has no Esc key.
        phone: { tip: 'Pause stops the tour. It picks up where you left off at your next sign-in.' },
      },
      {
        key: 'account-menu',
        title: 'Your account',
        body: 'Open your account menu: your name and access level, Dark or Light, Replay the tour and Sign out. On a shared computer, sign out when you leave.',
        tip: 'Press Ctrl K (⌘ K on a Mac) to jump to any page or office.',
        target: t('account-menu'),
        // The menu, open, in the same light.
        also: [ACCOUNT_MENU],
        // A phone has no Ctrl K: the tip says what a phone does instead.
        phone: { tip: 'The app also signs you out by itself after a quiet spell.' },
        doIt: { label: 'Open your account menu', done: ACCOUNT_MENU, showMe: clickFirst(tour('account-menu')) },
        closeAfter: true,
      },
    ],
  },
  {
    id: 'search',
    title: 'Searching',
    guide: ['searching', 'using-the-map', 'filter-reference', 'no-results', 'find-a-doctor'],
    steps: [
      {
        key: 'open-specialty',
        title: 'Start with a filter',
        body: 'Results appear once you choose a filter. Each part of this bar opens a short list: open Specialty now.',
        route: '/',
        target: t('filter-specialty'),
        side: 'below',
        doIt: { label: 'Open Specialty', done: PICKER, showMe: clickFirst(`${tour('filter-specialty')} button`) },
      },
      {
        key: 'pick-specialty',
        title: 'Pick one',
        body: 'Type to narrow the list, then choose any specialty. The results load as soon as you pick.',
        // No tip: the insurance line it carried was about another field, and
        // on a phone the note must fit whole above the open sheet.
        target: t('filter-specialty'),
        also: [PICKER],
        side: 'right',
        // The whole picker is taller than the room above a phone's sheet:
        // light its search box and first rows, so the sheet covers none of it.
        phone: { also: [`${PICKER} input`, `${PICKER} [role="group"] > button:nth-of-type(3)`] },
        doIt: { label: 'Choose a specialty', done: SPECIALTY_CHOSEN, showMe: pickFullestSpecialty },
      },
      {
        key: 'chips',
        title: 'Narrow it down',
        body: 'Each switch here turns on or off with one press: press Spanish spoken now, and only offices that speak it stay. Clear all starts again.',
        tip: 'An office you expect is missing? One filter too many is the usual reason, and closed offices show only with Include closed offices.',
        target: t('filter-chips'),
        side: 'below',
        doIt: { label: 'Press Spanish spoken', done: CHIP_ON, showMe: pressSpanish },
        // On a phone the tip goes, as Pick one's did: with it the note stood
        // 412 tall at 390x844 and 125 % text, half the screen.
        phone: { tip: undefined },
      },
    ],
  },
  {
    id: 'record',
    title: 'Reading a record',
    // The picker Searching opened (a sheet on a phone) closes first.
    closeFirst: true,
    guide: ['reading-a-record', 'is-this-current', 'report-a-problem'],
    steps: [
      openRecordStep('open-record'),
      {
        key: 'record',
        title: 'The record',
        body: 'Phone and fax copy with one press. Below them: who they see, the insurance they take plan by plan, and the wait.',
        tip: 'Something wrong? Report a problem, at the foot, sends a ticket already linked to this office.',
        target: [RECORD],
        side: 'left',
        // A phone's record has no copy buttons in its body: Copy fax and
        // Call wait in the bar at the foot.
        phone: { body: 'Copy the fax or call with one press, in the bar at the foot. The record shows who they see, the insurance they take plan by plan, and the wait.' },
      },
      {
        key: 'freshness',
        title: 'Is it still true?',
        body: 'The foot says when someone last checked this record with the office, not when it was edited. Read it before you rely on a number.',
        tip: 'Not yet verified means nobody has checked it.',
        target: t('record-freshness'),
        side: 'left',
      },
    ],
  },
  {
    id: 'groups',
    title: 'Groups and practices',
    // The record Reading a record left open closes first.
    closeFirst: true,
    guide: ['results-by-group', 'directory-records'],
    steps: [
      // An account already on By group, with groups on screen, skips this
      // unseen (done on arrival). This step is where the two views are
      // explained: the switch is pointed at here, by the Every office step
      // in Columns and export, and by Adding offices' step back to By group.
      viewStep(
        'show-by-group', 1, tour('group-card'),
        'Two ways to see results',
        'Every office lists offices one by one. By group puts each under its group and practice: press By group now.',
        'Press By group',
        'The tour tries it here and leaves your own setting as it was.',
      ),
      // A look step: groups start open, so a hands-on
      // "open the group" would be done on arrival and skipped
      // (Tutorial.tsx's done-on-arrival rule). The band, not just its name.
      {
        key: 'group-open',
        title: 'Groups',
        body: 'Each band is a group. Its offices sit under it; press the group’s name to fold it away.',
        target: [`${tour('group-card')} [data-group-summary]`, tour('group-toggle')],
      },
      {
        key: 'group-inside',
        title: 'Places and offices',
        body: 'Each line is an office. Open one to see the people there. Group details opens the whole organization.',
        phone: { body: 'Each office is a card. Open one to see the people there. Group details opens the whole organization.' },
        // The group's open body (its offices), not the whole box: it scrolls
        // up to show the offices with the note above it (a group at 1024
        // wide has no room beside it).
        target: [`${tour('group-card')} [data-group-body="open"]`, tour('group-card')],
        // The band above it too (`data-group-summary`, the body's preceding
        // sibling: name, counts, Group details), so the cut-out's edge never
        // runs through the band.
        also: [`${tour('group-card')} [data-group-summary]:has(~ [data-group-body="open"])`],
        side: 'right',
      },
    ],
  },
  {
    id: 'results',
    title: 'Columns and export',
    guide: ['column-picker', 'exporting'],
    steps: [
      // Sort and Columns live in Every office; Groups and practices left the
      // results in By group, so this switches first.
      viewStep(
        'show-every-office', 2, tour('columns'),
        'Switch to Every office',
        'Columns and export work in Every office, which lists offices one by one. Press Every office now.',
        'Press Every office',
        'No results yet? Show me picks a specialty for you.',
      ),
      {
        key: 'columns',
        title: 'Choose what each office shows',
        body: 'Open Columns: it adds details such as booking delay to each office’s open view, and hides the ones you don’t need. Sort sits beside it.',
        target: t('columns'),
        // Its list, open, in the same light.
        also: [COLUMNS_LIST],
        side: 'below',
        doIt: { label: 'Open Columns', done: COLUMNS_LIST, showMe: clickWords(tour('columns'), 'Columns') },
        closeAfter: true,
      },
      {
        key: 'export',
        title: 'Export or copy',
        body: 'Export these results downloads this page’s offices as a spreadsheet, up to 100. Copy this search copies a link to it.',
        target: t('export'),
        side: 'above',
        stopsBefore: true,
      },
    ],
  },
  {
    id: 'saved',
    title: 'Saved searches',
    guide: ['saved-filters'],
    steps: [
      {
        key: 'save-search',
        title: 'Save this search',
        body: 'Save this search keeps up to ten searches you name, on your account. Saved, at the top, brings them back on any computer.',
        target: t('save-search'),
        side: 'below',
        stopsBefore: true,
      },
      {
        key: 'recent',
        title: 'Your recent searches',
        body: 'Recent keeps your last five searches on this computer, newest first, and one press runs one again. Open it now.',
        target: ['[data-search-tool="recent"]', tour('recent-saved')],
        also: ['[role="dialog"][aria-label="Recent searches"]'],
        side: 'below',
        doIt: { label: 'Open Recent', done: '[role="dialog"][aria-label="Recent searches"]', showMe: clickFirst('[data-search-tool="recent"]') },
      },
    ],
  },
  {
    id: 'help',
    title: 'Help and tickets',
    closeFirst: true,
    guide: ['filing-a-ticket', 'messages', 'notifications', 'working-tickets'],
    steps: [
      {
        key: 'ask-or-report',
        title: 'Ask or report',
        body: 'Ask a question or report a problem from any page: press Ask or report. Its form opens beside your page, so you can look while you write.',
        tip: 'The bell beside it tells you when a reply or a decision comes in. The tour closes the form unsent.',
        route: '/',
        // The button and the bell beside it, one cut-out, and the form once open.
        target: t('ask-or-report'),
        also: [tour('bell'), ASK_FORM],
        side: 'below',
        doIt: { label: 'Press Ask or report', done: `${tour('ask-or-report')}[aria-expanded="true"]`, showMe: clickFirst(tour('ask-or-report')) },
        closeAfter: true,
        // A phone has no Ask or report in its top bar: the Tickets tab holds
        // it, and the bell sits at the other end of the screen.
        phone: {
          body: 'Ask a question or report a problem from the Tickets tab: open it now. The bell at the top tells you when a reply or a decision comes in.',
          tip: 'Tickets lists what you have asked or reported, with every reply.',
          target: [TICKETS_TAB],
          also: [],
          doIt: { label: 'Open Tickets', done: `${tour('ticket-row')}, ${tour('ticket-detail')}`, showMe: clickFirst(TICKETS_TAB) },
        },
      },
      {
        key: 'ticket-open',
        title: 'Open a ticket',
        body: 'Tickets lists what you have asked or reported, with every reply. Press any ticket to read the whole conversation.',
        route: '/tickets',
        target: t('ticket-row'),
        side: 'right',
        doIt: { label: 'Open a ticket', done: tour('ticket-detail'), showMe: clickFirst(tour('ticket-row')) },
        // 1024 and up, the list's first ticket is open beside it already.
        wide: false,
      },
      {
        key: 'ticket-reply',
        title: 'Reply',
        body: 'Every reply sits in the ticket. Write yours here and press Send; the tour stops before Send, so nothing goes out.',
        tip: 'If you answer tickets for a team, its new ones have their own tab in Tickets.',
        route: '/tickets',
        target: t('ticket-composer'),
        side: 'left',
        stopsBefore: true,
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    closeFirst: true,
    guide: ['settings', 'security-overview', 'my-teams'],
    steps: [
      {
        key: 'open-settings',
        title: 'Your settings',
        // With the organization's own sign-in there is no password or second step kept here.
        body: `Settings holds your own preferences: the look, text size${USES_SETUP_LINKS ? ' and your account' : ', your account, password and two-step sign-in'}. Open it from the menu now.`,
        // The menu's own Settings entry: the side menu at a desk, the phone
        // bar's tab on a phone (both are `side-menu`).
        target: [`${tour('side-menu')} a[href$="/settings"]`],
        side: 'right',
        doIt: { label: 'Open Settings', done: APPEARANCE, showMe: clickFirst(`${tour('side-menu')} a[href$="/settings"]`) },
      },
      {
        key: 'theme',
        title: 'Light or dark',
        body: 'Press Light or Dark: every page changes at once. Outside the tour your choice is saved to your account; here it goes back when this part ends.',
        tip: 'Text size and bold text, beside it, change this computer only.',
        // On a phone the Text and density panel comes under it.
        phone: { tip: 'Text size and bold text, below it, change this computer only.' },
        route: '/settings?tab=appearance',
        target: [`.panel:has(${APPEARANCE})`, APPEARANCE],
        side: 'right',
        doIt: { label: 'Pick a look', done: LOOK_TRIED, showMe: tryOtherLook },
      },
      {
        key: 'how-do-i',
        title: 'How do I…? on each page',
        body: 'Outside the tour, each page has a How do I…? link to the short guide for that screen. Turn the links off here once you know the screens.',
        tip: 'The tour leaves the switch as it is. Replay the tour, also here, from the start or from any part.',
        target: ['.panel:has(input[type="checkbox"][aria-describedby])'],
        side: 'left',
        stopsBefore: true,
      },
    ],
  },
  {
    id: 'maintain',
    title: 'Keeping records right',
    min: 'staff',
    guide: ['proposals', 'marking-verified', 'proposing-a-correction', 'personal-notes', 'closing-an-office'],
    steps: [
      {
        ...openRecordStep('open-record-again'),
        body: 'Press the name of an office whose Last checked reads Not yet. Its record opens beside the list, or on its own page on a small screen.',
        tip: 'No results yet? Pick a specialty first.',
        doIt: { label: 'Open an office not checked yet', done: RECORD, showMe: openOfficeToVerify },
      },
      {
        key: 'mark-verified',
        title: 'Mark verified',
        body: 'Once you have checked a record with the office, Mark verified stamps today’s date and your name on it. It shows on a record nobody has checked, and as Re‑verify after 90 days.',
        tip: 'My notes, in the record, are yours alone: nobody else can read them, administrators included.',
        // The button itself: a record with no check due has none, and the
        // step then skips rather than naming a button that isn't there.
        target: t('mark-verified'),
        side: 'left',
        stopsBefore: true,
      },
      {
        key: 'suggest-change',
        title: 'Suggest a change',
        body: 'Press Suggest a change. You edit a copy; the record doesn’t change until a reviewer approves it.',
        tip: 'More actions (the ⋯ at the end of this row) copies a summary, adds an office like this one, or marks it closed. A reviewer approves a closure too.',
        target: t('suggest-change'),
        side: 'left',
        doIt: { label: 'Start a change', done: tour('suggest-form'), showMe: clickFirst(tour('suggest-change')) },
      },
      {
        key: 'review-changes',
        title: 'Change, check, then send',
        body: 'Edit what is out of date, then Review shows each change before and after. Submit for review sends it, so the tour stops here.',
        tip: 'At Advanced level your own changes wait for review too, and you can approve them yourself.',
        target: t('review-changes'),
        side: 'left',
        stopsBefore: true,
      },
    ],
  },
  {
    id: 'add',
    title: 'Adding offices and many at once',
    closeFirst: true,
    min: 'staff',
    guide: ['adding-an-office', 'multi-site-practices', 'group-suggest'],
    steps: [
      sampleStep(
        'add', 'add-office', 'Add an office',
        'Add an office, above your results, takes six short steps and checks for a duplicate as you type. Try its last step on this sample: press Submit for review.',
        'Submit the sample',
        { route: '/' },
      ),
      // Columns and export left the results in Every office; a change to
      // many offices starts from a group (one already in By group skips this).
      viewStep(
        'show-by-group-again', 1, tour('group-card'),
        'Back to By group',
        'A change to many offices starts from a group or a place, in By group. Press By group now.',
        'Press By group',
        'No results yet? Show me picks a specialty for you.',
      ),
      {
        key: 'bulk-start',
        title: 'Change many offices at once',
        body: 'Suggest a change on a group or a place edits every office under it together, up to 50. Press it now.',
        target: t('suggest-node'),
        doIt: { label: 'Start a change for many offices', done: tour('bulk-scope'), showMe: clickFirst(tour('suggest-node')) },
      },
      {
        key: 'bulk-review',
        title: 'Which offices, then review',
        body: 'Choose the offices your search showed, or every office under it, then fill in only what should change. Review changes, at the foot, lists every office affected.',
        // The choice, not the whole drawer: a cut-out from it to the button
        // at the foot is clipped to the drawer's scrolling body and leaves
        // the button dark.
        target: t('bulk-scope'),
        side: 'left',
        stopsBefore: true,
      },
    ],
  },
  {
    id: 'review',
    title: 'Reviewing updates',
    closeFirst: true,
    min: 'steward',
    guide: ['stewardship', 'reviewing-requests', 'reviewing-closures'],
    steps: [
      {
        key: 'requests',
        title: 'Updates waiting for you',
        // Every request is filed pending, an Advanced user's too.
        body: 'What a Basic user sends lands here, closures included, and a reviewer decides. Your own suggestions wait here too, and you can approve them.',
        route: '/requests',
        // The count line, the view control and the first request, not the
        // whole list: a list that fills main at 1024 wide leaves the note no
        // room beside it. The count line is there while the list loads (and
        // when it is empty); the first request joins the cut-out when it lands.
        target: [QUEUE_COUNT, tour('request-list')],
        also: [QUEUE_TOOLS, `${tour('request-list')} > ul > li:first-child`],
        side: 'right',
        // Hands-on: once Pending is on, the done
        // line reads the page's own count ("191 requests waiting for a
        // decision."), never a number written here.
        doIt: { label: 'Press Pending to see what waits for a decision', done: PENDING_ON, showMe: clickFirst(PENDING), reads: QUEUE_COUNT },
      },
      {
        key: 'request-open',
        title: 'Open a request',
        body: 'Press any request to see each office before and after.',
        target: t('request-row'),
        side: 'right',
        doIt: { label: 'Open a request', done: tour('request-detail'), showMe: clickFirst(tour('request-row')) },
      },
      sampleStep(
        'approve', 'request-approve', 'Approve it',
        'Read the request before you decide. Approve applies a change for everyone; fix a typo in place first if you need to. Try it on this sample request: press Approve.',
        'Approve the sample',
        { tip: 'Reject takes an optional reason, and the person who sent it reads it.' },
      ),
    ],
  },
  {
    id: 'lists',
    title: 'Advanced settings',
    closeFirst: true,
    min: 'steward',
    guide: ['specialty-catalog', 'insurance-and-columns', 'locations-and-quality', 'history-and-undo', 'reviewing-closures'],
    steps: [
      {
        key: 'lists-quality',
        title: 'The lists everyone picks from',
        body: 'Insurance, custom fields and your areas live here, and one change reaches every office that uses it. Open Data quality: it lists what needs a look.',
        tip: 'Offices with no town, or no insurance, are two of its lists.',
        route: '/catalog',
        target: [tabOf('catalog', 'quality')],
        also: ['[role="tablist"][aria-label="Advanced settings sections"]'],
        side: 'below',
        doIt: { label: 'Open Data quality', done: `${tabOf('catalog', 'quality')}[aria-selected="true"]`, showMe: clickFirst(tabOf('catalog', 'quality')) },
      },
      {
        key: 'lists-undo',
        title: 'Undo history',
        // Only a rename, merge or removal of a list entry
        // saves a point; adding one saves none, nor does removing a custom
        // field; and only a Master restores (HistoryUndoTab).
        body: 'Before a rename, merge or removal in these lists, a point is saved for 7 days. Open Undo history to see yours.',
        tip: 'Adding an entry saves no point, and neither does removing a custom field. Only a Master can put a point back.',
        target: [tabOf('catalog', 'history')],
        also: ['[role="tablist"][aria-label="Advanced settings sections"]'],
        side: 'below',
        doIt: { label: 'Open Undo history', done: `${tabOf('catalog', 'history')}[aria-selected="true"]`, showMe: clickFirst(tabOf('catalog', 'history')) },
      },
      sampleStep(
        'undo', 'undo-restore', 'Put the lists back',
        'Restore puts every list back as it was at that point, and saves a point first in case you change your mind. Try it on this sample: press Restore.',
        'Restore the sample',
        { min: 'owner' },
      ),
    ],
  },
  {
    id: 'history',
    title: 'Directory history',
    closeFirst: true,
    min: 'steward',
    guide: ['directory-history'],
    steps: [
      {
        key: 'history-open',
        title: 'Every decided update',
        body: 'Every approved or rejected update sits here, newest first. Press Show details on the newest to see each value before and after.',
        route: '/history',
        // The newest decision's own button, with its card lit around it.
        target: [NEWEST_DETAILS, `${tour('history-list')} > li:first-child`],
        also: [`${tour('history-list')} > li:first-child`],
        side: 'right',
        doIt: { label: 'Show the details', done: `${tour('history-list')} > li:first-child button[aria-expanded="true"]`, showMe: clickFirst(NEWEST_DETAILS) },
      },
      {
        key: 'history-filter',
        title: 'Only what was turned down',
        body: 'Pick Rejected in Outcome: the list keeps only the updates a reviewer turned down.',
        tip: 'Each office’s record shows its own part of this history.',
        target: [OUTCOME],
        // Its label beside it, and its list, open, in the same light.
        also: [OUTCOME_FIELD, '[role="listbox"]'],
        side: 'below',
        doIt: { label: 'Pick Rejected', done: `${OUTCOME}:not([data-empty])`, showMe: () => chooseOption(OUTCOME, 'Rejected') },
      },
    ],
  },
  {
    id: 'dashboard',
    title: 'The dashboard',
    closeFirst: true,
    min: 'owner',
    guide: ['master-dashboard'],
    steps: [
      {
        key: 'dashboard-period',
        title: 'A longer view',
        body: 'Press 12 months: every card redraws for the year, and each number is set against the period before it.',
        route: '/master-dashboard',
        target: [`[role="radiogroup"][aria-label="Period"]`],
        side: 'below',
        doIt: { label: 'Press 12 months', done: `${segment('Period', 4)}[aria-checked="true"]`, showMe: clickFirst(segment('Period', 4)) },
      },
      {
        // Worded from the cards themselves, and hands-on. A clinic with no
        // change waiting has no Review now: the step then skips rather than
        // naming it.
        key: 'dashboard-todo',
        title: 'What needs you',
        body: 'Needs you today lists what waits on a Master: changes waiting for review, new tickets in Master triage and offices on the data-quality lists. Press Review now.',
        tip: 'Each card’s button goes straight to its list.',
        target: [REVIEW_NOW],
        also: [tour('dashboard-todo')],
        side: 'below',
        doIt: { label: 'Press Review now', done: tour('request-list'), showMe: clickFirst(REVIEW_NOW) },
      },
    ],
  },
  {
    id: 'master-settings',
    title: 'Master settings',
    closeFirst: true,
    min: 'owner',
    guide: ['security-overview', 'master-people', 'master-teams', 'master-records-and-checks', 'loading-a-spreadsheet'],
    steps: [
      {
        key: 'master-logs',
        title: 'People, teams and the log',
        body: 'Users and Teams add people, set their access level and arrange teams. Open Logs: every sign-in and change at your clinic, newest first.',
        route: '/master?tab=users',
        target: [tabOf('master', 'logs')],
        also: ['[role="tablist"][aria-label="Master settings sections"]'],
        side: 'below',
        doIt: { label: 'Open Logs', done: `${tabOf('master', 'logs')}[aria-selected="true"]`, showMe: clickFirst(tabOf('master', 'logs')) },
      },
      {
        key: 'master-teams',
        title: 'Teams',
        body: 'Open Teams: each team, the people on it, and where its tickets go.',
        target: [tabOf('master', 'teams')],
        also: ['[role="tablist"][aria-label="Master settings sections"]'],
        side: 'below',
        doIt: { label: 'Open Teams', done: `${tabOf('master', 'teams')}[aria-selected="true"]`, showMe: clickFirst(tabOf('master', 'teams')) },
      },
    ],
  },
  {
    // The finish card: the last step, after the level's own
    // chapters, centered with nothing lit. One per level, saying what that
    // level covered; Lite and Basic point at their job aids, Advanced and
    // Master at the Lite and Basic guides and at Ask or report.
    id: 'finish',
    title: 'All done',
    guide: [],
    steps: [
      {
        key: 'finish-lite',
        max: 'lite',
        title: 'You have seen it all',
        body: 'You searched, read a record, used groups, columns and saved searches, found help and tried a look.',
        tip: FINISH_TIP_EVERYDAY,
      },
      {
        key: 'finish-basic',
        min: 'staff',
        max: 'staff',
        title: 'You have seen it all',
        body: 'You searched, read records, started a change and checked it, tried adding an office, opened a change for many offices, found help and tried a look.',
        tip: FINISH_TIP_EVERYDAY,
      },
      {
        key: 'finish-advanced',
        min: 'steward',
        max: 'steward',
        title: 'You have seen it all',
        body: 'On top of the everyday work, you approved a request, and read your lists, your undo points and the directory’s history.',
        tip: FINISH_TIP_LEVEL,
        phone: { tip: FINISH_TIP_LEVEL_PHONE },
      },
      {
        key: 'finish-master',
        min: 'owner',
        title: 'You have seen it all',
        body: 'On top of the everyday work, you approved and restored on samples, and read your history, your dashboard and the log.',
        tip: FINISH_TIP_LEVEL,
        phone: { tip: FINISH_TIP_LEVEL_PHONE },
      },
    ],
  },
]

/**
 * The install step: the browser's own install of
 * the site, just before the finish card. Not in `CHAPTERS`: the host adds it
 * (`withInstall`) everywhere but the app's own window (`lib/installPrompt`).
 * Reaching it finishes the tour (the host saves
 * the finish), so the app's window, or a tab closed here, never brings the
 * tour back. An accepted install moves on to the finish card by itself: in
 * Chrome and Edge the tab becomes the app's window, so that card is the
 * first thing the window shows. No Pause; no place to replay from. Its words
 * come from `installCopy`, per browser.
 */
export const INSTALL_CHAPTER: TourChapter = {
  id: 'install',
  title: 'Install',
  guide: [],
  steps: [{
    key: 'install',
    title: `Install ${APP_NAME}`,
    body: 'Install it once and open it from your desktop or taskbar, like any other program. You stay signed in.',
    install: true,
  }],
}

const INSTALL_BODY = INSTALL_CHAPTER.steps[0].body
const INSTALL_BODY_PHONE = 'Install it once and open it from your home screen, like any other program. You stay signed in.'

/** The install step's words for one browser: its title, its sentence, and the line under it. */
export interface InstallCopy {
  title: string
  body: string
  /** `clicks`: what to press in this browser; `done`: a check mark. */
  line: { kind: 'clicks' | 'done'; text: string } | null
}

/** The step's words: what this browser can do (`way`), what happened on this page, and the screen. */
export function installCopy(
  way: InstallWay, snap: Pick<InstallSnapshot, 'dismissed'>, opts: { phone?: boolean; ua?: string } = {},
): InstallCopy {
  const title = INSTALL_CHAPTER.steps[0].title
  const body = opts.phone ? INSTALL_BODY_PHONE : INSTALL_BODY
  const clicks = (text: string): InstallCopy => ({ title, body, line: { kind: 'clicks', text } })
  switch (way) {
    case 'prompt':
      if (snap.dismissed) {
        return /Android/.test(opts.ua ?? '')
          ? clicks('Any time later: Chrome’s ⋮ menu, Add to Home screen.')
          : clicks('Any time later: the install icon at the right of the address bar.')
      }
      return { title, body, line: null }
    case 'installed':
      return { title, body: `${APP_NAME} is already installed in this browser.`, line: { kind: 'done', text: 'Open it from its icon to keep it in its own window.' } }
    case 'chrome': return clicks('In Chrome’s ⋮ menu: Cast, save and share → Install page as app.')
    case 'edge': return clicks('In Edge’s … menu: Apps → Install this site as an app.')
    case 'android': return clicks('In Chrome’s ⋮ menu: Add to Home screen.')
    case 'safari-mac': return clicks('In Safari: File → Add to Dock.')
    case 'ios': return clicks('Tap Share, then Add to Home Screen.')
    case 'firefox':
      return { title: 'Keep to one browser', body: `Use Firefox every time you open ${APP_NAME}, so you stay signed in.`, line: null }
    case 'other':
    case 'none':
      return { title: 'Keep to one browser', body: `Use this browser every time you open ${APP_NAME}, so you stay signed in.`, line: null }
  }
}

/** The chapters with the install step just before the finish card (or last, with none); else as they are. */
export function withInstall(chapters: TourChapter[], canInstall: boolean): TourChapter[] {
  if (!canInstall || chapters.length === 0) return chapters
  const step = { ...INSTALL_CHAPTER, steps: INSTALL_CHAPTER.steps.map((s) => ({ ...s })) }
  const at = chapters.findIndex((c) => c.id === 'finish')
  return at < 0 ? [...chapters, step] : [...chapters.slice(0, at), step, ...chapters.slice(at)]
}

/** Whether a step's own level bounds hold for this person (by what they act as). */
function stepFits(profile: CurrentUser | null, s: TourStep): boolean {
  if (s.min && !hasRole(profile, s.min)) return false
  if (s.max && ROLE_RANK[actingRole(profile) ?? 'lite'] > ROLE_RANK[s.max]) return false
  return true
}

/**
 * The chapters this person can use, in order, each with the steps their
 * level gets. By what they act as. A chapter with every step bounded away
 * goes.
 */
export function chaptersFor(profile: CurrentUser | null): TourChapter[] {
  return CHAPTERS
    .filter((c) => !c.min || hasRole(profile, c.min))
    .map((c) => (c.steps.every((s) => stepFits(profile, s)) ? c : { ...c, steps: c.steps.filter((s) => stepFits(profile, s)) }))
    .filter((c) => c.steps.length > 0)
}

/**
 * The chapters as a screen this size shows them: on a phone each step takes
 * its `phone` fields, steps marked `phone: false` drop out, and a chapter
 * left empty goes. Wider screens get the chapters as they are.
 */
export function forScreen(chapters: TourChapter[], phone: boolean, wide = false): TourChapter[] {
  if (!phone && !wide) return chapters
  return chapters
    .map((c) => ({
      ...c,
      steps: c.steps.flatMap((s) => {
        if (wide && s.wide === false) return []
        if (!phone) return [s]
        return s.phone === false ? [] : [s.phone ? { ...s, ...s.phone } : s]
      }),
    }))
    .filter((c) => c.steps.length > 0)
}

/** Every step this person would see, flattened -- for tests and counts. */
export function stepsFor(profile: CurrentUser | null): TourStep[] {
  return chaptersFor(profile).flatMap((c) => c.steps)
}

// ─── Progress (ui_prefs.tour) ──────────────────────────────────────────────

/**
 * Every chapter id a saved place may hold from an earlier tour, to the
 * chapter of this one that does the same job. `team` (Your team's tickets,
 * now part of Help and tickets) and `master` (Running your clinic, now the
 * dashboard and Master settings) moved; the rest kept their ids when the
 * order changed. An id with no row is Getting around. The Master dashboard
 * reads saved places through the same table.
 */
export const OLD_CHAPTER_IDS: Readonly<Record<string, string>> = {
  start: 'start',
  search: 'search',
  results: 'results',
  saved: 'saved',
  groups: 'groups',
  record: 'record',
  maintain: 'maintain',
  add: 'add',
  help: 'help',
  team: 'help',
  review: 'review',
  lists: 'lists',
  history: 'history',
  analytics: 'history',
  master: 'dashboard',
  settings: 'settings',
}

/** A saved chapter id as a chapter of this tour: its own id, its row in the old-id table, else Getting around. */
export function tourChapterOf(id: string): string {
  if (CHAPTERS.some((c) => c.id === id)) return id
  return OLD_CHAPTER_IDS[id] ?? 'start'
}

/** The saved tour, never undefined. */
export function readTourPref(prefs: UiPrefs | null | undefined): TourPref {
  const raw = prefs?.tour
  return raw && typeof raw === 'object' ? raw : {}
}

/**
 * Whether the tour opens by itself now, and at which chapter.
 *
 * A person who has finished it once never gets it again -- the old tour's
 * finish included, whatever chapter it was saved at. A new person (no
 * finished tour and no dismissal on file from the old walkthrough) gets it,
 * and so does anyone part-way through -- except straight after pausing: a
 * pause counts until the next sign-in, which `signedInAt` (the session's own
 * sign-in time) tells apart from a reload. Without it, the host's own
 * "closed this visit" flag is what holds the pause.
 */
export function tourStart(
  profile: CurrentUser | null,
  pref: TourPref,
  opts: { signedInAt?: string | null; chapters?: TourChapter[] } = {},
): { autoStart: boolean; chapter: string | null } {
  const no = { autoStart: false, chapter: null }
  if (!profile) return no
  if (pref.finished_at) return no
  const started = Boolean(pref.chapter)
  const firstTime = !profile.tutorial_dismissed_at
  if (!started && !firstTime) return no
  if (pref.paused_at && opts.signedInAt && Date.parse(pref.paused_at) >= Date.parse(opts.signedInAt)) return no
  const chapters = opts.chapters ?? chaptersFor(profile)
  // An old chapter id resumes at the chapter that does its job now.
  const saved = pref.chapter ? tourChapterOf(pref.chapter) : null
  const chapter = saved && chapters.some((c) => c.id === saved) ? saved : null
  return { autoStart: true, chapter }
}

/**
 * The next saved value, always built on the one in hand: PATCH /me replaces
 * the whole `ui_prefs` dict, and `useUiPref` spreads the rest of it around
 * this key, so only the tour's own fields are decided here.
 */
export function nextTourPref(
  current: TourPref,
  event: { kind: 'chapter'; chapter: string } | { kind: 'pause'; chapter: string } | { kind: 'finish'; skipped?: boolean },
  now: string = new Date().toISOString(),
): TourPref {
  switch (event.kind) {
    case 'chapter':
      return { ...current, chapter: event.chapter, paused_at: null }
    case 'pause':
      return { ...current, chapter: event.chapter, paused_at: now }
    case 'finish':
      return { chapter: null, paused_at: null, finished_at: now, ...(event.skipped ? { skipped: true } : {}) }
  }
}
