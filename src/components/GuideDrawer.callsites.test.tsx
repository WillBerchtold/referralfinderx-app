import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import ShellFixture from '../dev/ShellFixture'
import { tick, useFakeClock, useRealClock } from '../test/fakeTimers'

/**
 * Every "How do I…?" in the app opens its aid in the guide
 * panel over the screen, and closing the panel leaves the screen exactly as it
 * was -- the route, the filters and results, an open record card, typed text
 * -- with focus back on the link. One test per call site, each against the
 * real page inside the real AppShell (the shell fixture: src/dev/ShellFixture,
 * which mocks nothing but the data).
 */

/*
 * A 1366 desk: the tests have no matchMedia, which reads every breakpoint as a
 * phone; the desk is where the top bar's own link and the desk Search link
 * live. Width queries are answered for 1366 px at a 16 px rem; every other
 * media feature (reduced motion, dark scheme) is off.
 */
const DESK_PX = 1366
function deskMatch(query: string): boolean {
  const parts = [...query.matchAll(/\((min|max)-width:\s*([\d.]+)(rem|px)\)/g)]
  if (parts.length === 0) return false
  return parts.every(([, side, n, unit]) => {
    const px = Number(n) * (unit === 'rem' ? 16 : 1)
    return side === 'min' ? DESK_PX >= px : DESK_PX <= px
  })
}
const realMatchMedia = window.matchMedia
beforeEach(() => {
  // Timers, frames and the fixtures' answer delays run on a fake clock the
  // test moves (src/test/fakeTimers.ts): waitFor and findBy* move it as they
  // poll, and every pause below is a move of the clock, not real waiting.
  useFakeClock()
  window.matchMedia = ((query: string) => ({
    matches: deskMatch(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

const start = window.location.href
afterEach(() => {
  cleanup()
  useRealClock()
  window.matchMedia = realMatchMedia
  window.history.replaceState(null, '', start)
})

function renderAt(route: string, role = 'owner') {
  // map=0: the organization without the map, so Search is the directory these cases read.
  window.history.replaceState(null, '', `/ui-shell?role=${role}&map=0#${route}`)
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

/** The guide panel, when one is open: the dialog holding the reader body. */
const guidePanel = () =>
  screen.queryAllByRole('dialog').find((d) => d.querySelector('.docs-reader') !== null) ?? null

/**
 * Opens an aid from `link` (a single link, or the button of a several-aid
 * list, whose first aid is picked), checks the panel is over the screen with
 * the route unchanged, closes it with `how`, and checks focus is back on the
 * link. Returns the aid title the panel showed.
 */
async function openAndClose(link: HTMLElement, how: 'escape' | 'close' = 'escape'): Promise<string> {
  const route = window.location.hash
  fireEvent.click(link)
  if (link.tagName === 'BUTTON') {
    const first = await waitFor(() => {
      const a = document.querySelector<HTMLElement>('[role="dialog"] ul a[href^="/docs/"]')
      expect(a).not.toBeNull()
      return a!
    })
    fireEvent.click(first)
  }
  const panel = await waitFor(() => {
    const p = guidePanel()
    expect(p).not.toBeNull()
    return p!
  })
  const title = within(panel).getByRole('heading', { level: 2 }).textContent ?? ''
  expect(title.length).toBeGreaterThan(0)
  // The screen did not move: same route, and the panel sits over it.
  expect(window.location.hash).toBe(route)
  expect(panel.querySelector('.docs-reader__standfirst')).not.toBeNull()

  if (how === 'escape') fireEvent.keyDown(document, { key: 'Escape' })
  else fireEvent.click(within(panel).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(guidePanel()).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(link))
  expect(window.location.hash).toBe(route)
  return title
}

/** The first "How do I…?" inside `scope`. */
async function howDoIIn(scope: () => HTMLElement | null | undefined): Promise<HTMLElement> {
  return waitFor(() => {
    const el = scope()?.querySelector<HTMLElement>('[data-how-do-i]')
    expect(el).toBeTruthy()
    return el!
  })
}
const main = () => document.querySelector<HTMLElement>('main')

/**
 * What Search shows, in short: the count line, the filter bar's words and the
 * first rows. (The full list keeps drawing more rows in the background, so
 * the whole text is not a stable comparison.)
 */
function searchState() {
  const text = main()?.textContent ?? ''
  const rows = text.indexOf('Last checked')
  return {
    count: text.match(/\d+ offices?, \d+ taking new patients/)?.[0] ?? null,
    specialty: /SpecialtyCardiology/.test(text),
    firstRows: rows < 0 ? null : text.slice(rows, rows + 600),
  }
}
/** Search has loaded: the count line and the first rows are drawn. */
const searchLoaded = (s: ReturnType<typeof searchState>) => s.count !== null && s.firstRows !== null

/**
 * The screen's state, as a person would see it changed: every field's value
 * or tick, and every pressed, selected, checked or expanded control. Paired
 * with a node captured before the guide opened, which must still be the same
 * node after (the screen was never unmounted and redrawn).
 */
function fingerprint(scope: HTMLElement | null = main()) {
  if (!scope) return null
  const fields = [...scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea')]
    .map((f) => (f instanceof HTMLInputElement && (f.type === 'checkbox' || f.type === 'radio') ? String(f.checked) : f.value))
  const marks = [...scope.querySelectorAll('[aria-pressed],[aria-selected],[aria-checked],[aria-expanded],[aria-current]')]
    .map((e) => ['aria-pressed', 'aria-selected', 'aria-checked', 'aria-expanded', 'aria-current'].map((a) => e.getAttribute(a) ?? '').join('|'))
  return { route: window.location.hash, fields, marks }
}

/**
 * A reading once the screen has stopped changing: the same value several
 * times running, a beat apart, and `ready` (the data is loaded). A screen
 * still drawing what it loaded (Search draws its count line after the rows)
 * would otherwise be read half-drawn, and a slower machine shows the rest only
 * after the guide opens.
 * `differsFrom` also waits for the reading to differ from an earlier one.
 * Every reading this file compares goes through here.
 */
async function steady<T>(read: () => T, ready: (v: T) => boolean = () => true, differsFrom?: T): Promise<T> {
  const STEADY = 4
  const GAP_MS = 100
  let last = ''
  let same = 0
  for (let tries = 0; tries < 200; tries++) {
    const now = read()
    const key = JSON.stringify(now)
    const ok = ready(now) && (differsFrom === undefined || key !== JSON.stringify(differsFrom))
    same = ok && key === last ? same + 1 : 0
    last = key
    if (same >= STEADY) return now
    await tick(GAP_MS)
  }
  throw new Error(`the screen never settled: ${last.slice(0, 300)}`)
}
/** The fingerprint of `scope` on a settled screen. */
const settled = (scope: () => HTMLElement | null, differsFrom?: ReturnType<typeof fingerprint>) =>
  steady(() => fingerprint(scope()), undefined, differsFrom)

/**
 * The shared shape of one call site: `arrange` changes the screen's state
 * from its default and returns the node that must survive; then the aid opens
 * from `link()`, closes, and the state and the node are unchanged. Both
 * readings are taken on a settled screen.
 */
async function keepsState(
  arrange: () => Promise<HTMLElement>,
  link: () => Promise<HTMLElement>,
  how: 'escape' | 'close' = 'escape',
  scope: () => HTMLElement | null = main,
) {
  const initial = await settled(scope)
  const kept = await arrange()
  const before = await settled(scope, initial)
  await openAndClose(await link(), how)
  expect(kept.isConnected).toBe(true)
  expect(await settled(scope)).toEqual(before)
}

/** A control by its words or its label: a button, a segment, a tab. */
async function control(scope: () => HTMLElement | null, name: RegExp): Promise<HTMLElement> {
  return waitFor(() => {
    const all = [...(scope()?.querySelectorAll<HTMLElement>('button,[role="radio"],[role="tab"],[role="option"]') ?? [])]
    const hit = all.find((e) => name.test((e.getAttribute('aria-label') ?? '').trim()) || name.test((e.textContent ?? '').trim()))
    expect(hit, String(name)).toBeTruthy()
    return hit!
  })
}

/** A field by its label or placeholder. */
async function field(scope: () => HTMLElement | null, name: RegExp): Promise<HTMLInputElement | HTMLTextAreaElement> {
  return waitFor(() => {
    const all = [...(scope()?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea') ?? [])]
    const hit = all.find((e) => name.test(e.getAttribute('aria-label') ?? '') || name.test(e.getAttribute('placeholder') ?? '')
      || name.test(e.labels?.[0]?.textContent ?? ''))
    expect(hit, String(name)).toBeTruthy()
    return hit!
  })
}

/** Types into a field the way React sees a person type. */
function type(input: HTMLInputElement | HTMLTextAreaElement, text: string) {
  fireEvent.change(input, { target: { value: text } })
}

describe('How do I…? opens over the screen and closing leaves it as it was', () => {
  it('Search: filters, results and the typed name survive the guide', async () => {
    renderAt('/?specialty=Cardiology')
    const nameBox = await screen.findByPlaceholderText('Type a name') as HTMLInputElement
    const unfiltered = await steady(searchState, searchLoaded)
    type(nameBox, 'Brindle')
    // The name applies after its search delay, so the reading waits for the
    // narrower count, not merely a steady screen (a slow runner can hold the
    // old count steady for longer than the delay).
    const before = await steady(searchState, (s) => searchLoaded(s) && s.count !== unfiltered.count)

    await openAndClose(await howDoIIn(main))

    expect(nameBox.isConnected).toBe(true)
    expect(nameBox.value).toBe('Brindle')
    expect(window.location.hash).toBe('#/?specialty=Cardiology')
    expect(await steady(searchState, searchLoaded)).toEqual(before)
  }, 30000)
  it('Search, record card: the open office card and its typed note survive; Esc closes the guide only', async () => {
    renderAt('/?specialty=Cardiology')
    await waitFor(() => expect(main()!.textContent).toMatch(/\d+ offices?/))
    const card = () => screen.queryAllByRole('dialog').find((d) => d.querySelector('.docs-reader') === null && d.querySelector('[data-how-do-i]')) ?? null
    await keepsState(
      async () => {
        fireEvent.click(await screen.findByText('Barrowby Cardiology'))
        const dialog = await waitFor(() => { const d = card(); expect(d).not.toBeNull(); return d! })
        const note = await field(() => dialog, /personal note/i)
        type(note, 'Call before faxing')
        return note
      },
      () => howDoIIn(card),
      'escape',
      card,
    )
    // The card is still open under where the guide was.
    expect(card()).not.toBeNull()
    expect(window.location.hash).toBe('#/?specialty=Cardiology')
  }, 30000)

  it('Updates and data (ReviewQueue): the chosen filter survives', async () => {
    renderAt('/requests')
    await keepsState(
      async () => {
        const b = await control(main, /^Pending$/)
        fireEvent.click(b)
        return b
      },
      () => howDoIIn(main),
    )
  }, 30000)

  it('Directory history: an expanded entry stays expanded', async () => {
    renderAt('/history')
    await keepsState(
      async () => {
        const b = await control(main, /^Show details of/)
        fireEvent.click(b)
        return b
      },
      () => howDoIIn(main),
      'close',
    )
  }, 30000)

  it('Settings: the open tab and unsaved typed text survive', async () => {
    renderAt('/settings')
    await keepsState(
      async () => {
        fireEvent.click(await within(main()!).findByRole('tab', { name: 'My notes' }))
        const field = await waitFor(() => {
          const f = main()!.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input:not([type])')
          expect(f).not.toBeNull()
          return f!
        })
        type(field, 'Half typed, not saved')
        return field
      },
      () => howDoIIn(main),
      'close',
    )
  }, 30000)

  it('Advanced settings (CatalogAdmin): the open tab survives', async () => {
    renderAt('/catalog')
    await keepsState(
      async () => {
        const t = await within(main()!).findByRole('tab', { name: 'Custom fields' })
        fireEvent.click(t)
        return t
      },
      () => howDoIIn(main),
    )
  }, 30000)

  it('Master dashboard: the chosen period survives', async () => {
    renderAt('/master-dashboard')
    await keepsState(
      async () => {
        const b = await control(main, /^90 days$/)
        fireEvent.click(b)
        return b
      },
      () => howDoIIn(main),
    )
  }, 30000)

  it('Master settings: the typed user search survives', async () => {
    renderAt('/master')
    await keepsState(
      async () => {
        const f = await within(main()!).findByPlaceholderText('Find a user') as HTMLInputElement
        type(f, 'jordan')
        return f
      },
      () => howDoIIn(main),
      'close',
    )
  }, 30000)

  it('Tickets list: the typed page filter survives', async () => {
    renderAt('/tickets')
    await keepsState(
      async () => {
        const f = await within(main()!).findByPlaceholderText('Filter this page') as HTMLInputElement
        type(f, 'fax')
        return f
      },
      () => howDoIIn(main),
    )
  }, 30000)

  it('Ticket detail: a half-written reply survives', async () => {
    renderAt('/tickets/fx-ticket-236')
    await keepsState(
      async () => {
        const f = await field(main, /reply/i)
        type(f, 'Checking with the office now')
        return f
      },
      async () => {
        // The detail's own link: the last one on the screen (the list's sits above it).
        const all = await waitFor(() => {
          const l = [...main()!.querySelectorAll<HTMLElement>('[data-how-do-i]')]
          expect(l.length).toBeGreaterThan(0)
          return l
        })
        return all[all.length - 1]
      },
    )
  }, 30000)

  it('Top bar (a screen with no link of its own): the guide opens over it and the route holds', async () => {
    renderAt('/directory/organization/1')
    const link = await howDoIIn(() => document.querySelector<HTMLElement>('header'))
    const route = window.location.hash
    await openAndClose(link)
    expect(window.location.hash).toBe(route)
  }, 30000)

  it('Account menu: the guide opens over the screen, the route holds, and focus returns to the menu button', async () => {
    renderAt('/master-dashboard')
    fireEvent.click(await control(main, /^90 days$/))
    const before = await settled(main)
    // The row closes with the menu, so focus goes back to the menu's own button.
    const avatar = (await screen.findAllByRole('button', { name: 'Account menu' }))[0]
    fireEvent.click(avatar)
    const row = await howDoIIn(() => document.querySelector<HTMLElement>('[role="menu"], [role="dialog"]'))
    const route = window.location.hash
    fireEvent.click(row)
    if (row.tagName === 'BUTTON') {
      fireEvent.click(await waitFor(() => {
        const a = document.querySelector<HTMLElement>('[role="dialog"] ul a[href^="/docs/"]')
        expect(a).not.toBeNull()
        return a!
      }))
    }
    await waitFor(() => expect(guidePanel()).not.toBeNull())
    expect(window.location.hash).toBe(route)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(guidePanel()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(avatar))
    expect(window.location.hash).toBe(route)
    expect(await settled(main)).toEqual(before)
  }, 30000)
})
