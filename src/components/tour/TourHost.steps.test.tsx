import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { api } from '../../lib/api'
import { DEFAULT_SETTINGS } from '../../lib/settingsStorage'
import type { CurrentUser, Role, UiPrefs } from '../../lib/types'
import { resetPrefQueueForTests, useAppearancePref, useSearchLayoutPref, useSearchViewPref } from '../../lib/uiPrefs'
import { SettingsContext, type Settings, type SettingsState } from '../../lib/useSettings'
import { ToastProvider } from '../../ui/Toast'
import TutorialHost from '../TutorialHost'
import { FRAME_MS, tick, useFakeClock, useRealClock } from '../../test/fakeTimers'

/**
 * The host's part of the tour, with the
 * real tour engine: a write step draws the in-memory sample panel while it is
 * on, the person's press shows the result there, and the only request the
 * tour makes is its own place in `ui_prefs.tour` -- `fetch` never runs. The
 * Appearance step counts as done once the person's look moves, and the look
 * is only tried: PATCH /me never carries it, and it goes back after.
 */

const person = (role: Role, prefs: UiPrefs): CurrentUser => ({
  id: 'p', username: 'pat', email: null, display_name: 'Pat Sample', role, acting_role: role,
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  ui_prefs: prefs,
})

/** What the page's look is, as the settings mirror holds it (the test reads it here). */
const look = { painted: '' }

/** A settings provider that keeps what is written, as SettingsProvider does. */
function SettingsHost({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>({ ...DEFAULT_SETTINGS, appearance: 'light' })
  useEffect(() => { look.painted = s.appearance }, [s.appearance])
  const value: SettingsState = { ...s, theme: 'light', update: (patch) => setS((cur) => ({ ...cur, ...patch })) }
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

/**
 * The Settings page's Appearance choice, as AppearanceTab draws it: a
 * SegmentedControl in its panel, in APPEARANCE_KEYS order, whose press goes
 * through the real `useAppearancePref` -- the mirror, then PATCH /me.
 */
function AppearanceChoice() {
  const { value, set } = useAppearancePref()
  return (
    <div className="panel">
      <div role="radiogroup" aria-label="Appearance">
        {(['light', 'dark', 'system'] as const).map((key) => (
          <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => set(key)}>
            {key === 'light' ? 'Light' : key === 'dark' ? 'Dark' : 'Same as computer'}
          </button>
        ))}
      </div>
    </div>
  )
}

/** What the results view reads on screen (the test reads it here). */
const shownView = { view: '', layout: '' }

/**
 * Search's Show results switch, as Search draws it, on the real
 * `useSearchViewPref` (`ui_prefs.search_group_by`) and `useSearchLayoutPref`
 * (`ui_prefs.search_layout`): By group draws a group card.
 */
function ResultsView() {
  const { view, setView } = useSearchViewPref()
  const { layout, setLayout } = useSearchLayoutPref('list')
  useEffect(() => { shownView.view = view; shownView.layout = layout }, [view, layout])
  return (
    <div data-tour="results-view">
      <div role="radiogroup" aria-label="Show results">
        <button type="button" role="radio" aria-checked={view === 'practice'} onClick={() => setView('practice')}>By group</button>
        <button type="button" role="radio" aria-checked={view === 'office'} onClick={() => setView('office')}>Every office</button>
      </div>
      <button type="button" onClick={() => setLayout(layout === 'list' ? 'cards' : 'list')}>Layout</button>
      {view === 'practice' && <div data-tour="group-card"><div data-group-summary="">Group</div><div data-group-body="open">Offices</div></div>}
    </div>
  )
}

/**
 * The review queue's header row, as ReviewQueue draws it: the count line and
 * All / Pending / Mine. Pending narrows the count line to what waits.
 */
function QueueHead() {
  const [show, setShow] = useState('All')
  return (
    <div>
      <p data-callout="queue-count">{show === 'Pending' ? '191 requests waiting for a decision.' : '700 requests · 191 waiting for a decision.'}</p>
      <div data-queue-tools="">
        <div role="radiogroup" aria-label="Show">
          {['All', 'Pending', 'Mine'].map((v) => (
            <button key={v} type="button" role="radio" aria-checked={show === v} onClick={() => setShow(v)}>{v}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Advanced settings' two tabs, as the Catalog page's Tabs bar draws them. */
function CatalogTabs() {
  const [on, setOn] = useState('lists')
  return (
    <div role="tablist" aria-label="Advanced settings sections">
      {['lists', 'quality', 'history'].map((key) => (
        <button key={key} type="button" role="tab" id={`catalog-tab-${key}`} aria-selected={on === key} onClick={() => setOn(key)}>
          {key}
        </button>
      ))}
    </div>
  )
}

function renderHost(p: CurrentUser, page: ReactNode = <p>page</p>) {
  const auth: AuthState = {
    session: { user: { last_sign_in_at: '2026-10-15T08:00:00Z' } } as unknown as Session,
    profile: p, loading: false, unprovisioned: false, passwordRecovery: false,
    clearPasswordRecovery: () => {}, setupLinkError: null, aal: { current: 'aal2', next: 'aal2' },
    refreshAal: async () => {}, signOut: async () => {}, refreshProfile: async () => {},
  }
  return render(
    <ToastProvider>
      <AuthContext.Provider value={auth}>
        <SettingsHost>
          <MemoryRouter>
            <TutorialHost>{page}</TutorialHost>
          </MemoryRouter>
        </SettingsHost>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

let updateMe: ReturnType<typeof vi.spyOn>
let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  // The tour's timers and frames run on a fake clock the test moves (src/test/fakeTimers.ts).
  useFakeClock()
  updateMe = vi.spyOn(api, 'updateMe').mockResolvedValue(person('staff', {}))
  fetchSpy = vi.fn(() => Promise.reject(new Error('the tour sent a request')))
  vi.stubGlobal('fetch', fetchSpy)
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})

afterEach(() => {
  cleanup()
  useRealClock()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetPrefQueueForTests()
  delete document.documentElement.dataset.tourTried
})

/** Every ui_prefs key the app sent through PATCH /me. */
const sentKeys = (): string[] => (updateMe.mock.calls as unknown[][]).flatMap((call) => Object.keys((call[0] as { ui_prefs?: UiPrefs }).ui_prefs ?? {}))

describe('the tour host: sample panel, tried looks and step counts', () => {
  it('runs Add an office on the sample panel for a signed-in Basic user: the result shows, and nothing is sent', async () => {
    renderHost(person('staff', { tour: { chapter: 'add' } }))
    expect(await screen.findByText('Adding offices and many at once. Step 1 of 4: Add an office')).toBeInTheDocument()
    const sample = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tour-sample="add"]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(sample).toHaveTextContent('Sample')
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    expect(sample).toHaveTextContent('Submitted for review')
    // A stamp's hold, then the tour says Done and moves on; the sample goes with its step.
    await waitFor(() => expect(document.querySelector('[data-tour-sample]')).toBeNull(), { timeout: 4000 })
    expect(screen.getByText(/^Adding offices and many at once\. Step 2 of 4: Back to By group$/)).toBeInTheDocument()
    // No request of any kind; the only write is the tour's own place.
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const call of updateMe.mock.calls) expect(Object.keys((call[0] as { ui_prefs?: UiPrefs }).ui_prefs ?? {})).toEqual(['tour'])
  }, 10_000)

  it('draws the sample only while its step is on, and a fresh one each time', async () => {
    renderHost(person('owner', { tour: { chapter: 'lists' } }))
    // The Advanced settings tabs aren't on this bare page: their steps skip, then the undo sample.
    expect(await screen.findByText(/^Advanced settings\. Step \d of \d: Put the lists back$/, {}, { timeout: 6000 })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-tour-sample="undo"]')).not.toBeNull())
    expect(document.querySelectorAll('[data-tour-sample]')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(document.querySelector('[data-tour-sample]')).toBeNull())
    expect(fetchSpy).not.toHaveBeenCalled()
  }, 10_000)

  it('marks the Appearance step done once the person picks the other look, and takes the mark off after', async () => {
    renderHost(person('lite', { tour: { chapter: 'settings' } }), <AppearanceChoice />)
    // Open Settings is done on arrival (the Appearance choice is on screen): straight to the look.
    expect(await screen.findByText(/^Settings\. Step \d of \d: Light or dark$/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(document.documentElement.dataset.tourTried).toBeUndefined()
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Dark' })) })
    expect(document.documentElement.dataset.tourTried).toBe('look')
    // Done, and on: the next step (its switch isn't on this bare page, so
    // the tour goes on to the finish card).
    await waitFor(() => expect(screen.queryByText(/: Light or dark$/)).toBeNull(), { timeout: 3000 })
    await waitFor(() => expect(document.documentElement.dataset.tourTried).toBeUndefined())
    expect(fetchSpy).not.toHaveBeenCalled()
  }, 10_000)

  it('marks the Appearance step done, and shows it done, for a look picked the moment the step is drawn', async () => {
    renderHost(person('lite', { tour: { chapter: 'settings' } }), <AppearanceChoice />)
    // The press lands in the same task that drew the step's words, before
    // anything else gets a turn: the step has to know it is on by then, and
    // the look it began with has to be the one before the press.
    let pressed = false
    const drawn = new Promise<void>((resolve) => {
      const seen = new MutationObserver(() => {
        if (!screen.queryByText(/^Settings\. Step \d of \d: Light or dark$/)) return
        seen.disconnect()
        act(() => { fireEvent.click(screen.getByRole('radio', { name: 'Dark' })) })
        pressed = true
        resolve()
      })
      seen.observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    // The clock moves a frame at a time outside act(), and React renders in
    // its own (real) task, as in a browser, so the press still lands in the
    // task that drew the words. Bounded: 6 s of fake time.
    for (let ms = 0; !pressed && ms < 6000; ms += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS)
      await new Promise<void>((r) => setImmediate(r))
    }
    await drawn
    expect(look.painted).toBe('dark')
    expect(document.documentElement.dataset.tourTried).toBe('look')
    // Finished here, not on arrival: the step says Done, mark still on,
    // before the tour moves on (it is never skipped unseen).
    await waitFor(() => {
      expect(screen.getByText(/^Settings\. Step \d of \d: Light or dark$/)).toBeInTheDocument()
      expect(screen.getByText('Done.')).toBeInTheDocument()
      expect(document.documentElement.dataset.tourTried).toBe('look')
    })
    await waitFor(() => expect(screen.queryByText(/: Light or dark$/)).toBeNull(), { timeout: 3000 })
    await waitFor(() => expect(document.documentElement.dataset.tourTried).toBeUndefined())
  }, 10_000)

  it('only tries the look: the page changes, PATCH /me never carries it, and the chapter’s end puts it back', async () => {
    renderHost(person('lite', { tour: { chapter: 'settings' } }), <AppearanceChoice />)
    expect(await screen.findByText(/^Settings\. Step \d of \d: Light or dark$/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(look.painted).toBe('light')
    // The person's own press on Dark: the page goes dark at once, the radio with it.
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Dark' })) })
    expect(look.painted).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
    // The arrow keys try a look the same way, never through the page's own save.
    await act(async () => { fireEvent.keyDown(screen.getByRole('radio', { name: 'Dark' }), { key: 'ArrowRight' }) })
    expect(look.painted).toBe('system')
    // The Settings chapter ends (on this bare page its last steps skip): the look the person had comes back.
    await waitFor(() => expect(screen.queryByText(/^Settings\./)).toBeNull(), { timeout: 6000 })
    await waitFor(() => expect(look.painted).toBe('light'))
    // Only the tour's own place was ever written; never the look.
    expect(sentKeys().length).toBeGreaterThan(0)
    expect(new Set(sentKeys())).toEqual(new Set(['tour']))
    expect(fetchSpy).not.toHaveBeenCalled()
  }, 12_000)

  it('puts a tried look back when the tour is paused mid-step, and sends no look', async () => {
    renderHost(person('lite', { tour: { chapter: 'settings' } }), <AppearanceChoice />)
    expect(await screen.findByText(/^Settings\. Step \d of \d: Light or dark$/, {}, { timeout: 4000 })).toBeInTheDocument()
    // Show me presses the other look, as the person would.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show me' })) })
    await waitFor(() => expect(look.painted).toBe('dark'))
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(look.painted).toBe('light'))
    expect(sentKeys().every((k) => k === 'tour')).toBe(true)
  }, 10_000)

  it('a view picked in the tour is tried only -- PATCH /me carries the tour alone, and the person’s own view is back when it ends', async () => {
    renderHost(person('lite', { search_group_by: 'none', search_layout: 'list', tour: { chapter: 'groups' } }), <ResultsView />)
    expect(await screen.findByText('Groups and practices. Step 1 of 3: Two ways to see results', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(document.documentElement.hasAttribute('data-touring')).toBe(true)
    expect(shownView.view).toBe('office')
    // The person presses By group, as the step asks, and changes the layout too.
    fireEvent.click(screen.getByRole('radio', { name: 'By group' }))
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }))
    await waitFor(() => expect(shownView.view).toBe('practice'))
    expect(shownView.layout).toBe('cards')
    // The step is done: the tour moves on, the tried view still on screen.
    await waitFor(() => expect(screen.queryByText('Groups and practices. Step 1 of 3: Two ways to see results')).toBeNull(), { timeout: 4000 })
    expect(document.documentElement.hasAttribute('data-touring')).toBe(true)
    expect(shownView.view).toBe('practice')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    // The tour ended: the person's own view and layout are back.
    await waitFor(() => expect(shownView.view).toBe('office'))
    expect(shownView.layout).toBe('list')
    expect(document.documentElement.hasAttribute('data-touring')).toBe(false)
    // Only the tour's own place was ever sent: no view, no layout, no old flag.
    await waitFor(() => expect(sentKeys()).toContain('tour'))
    expect(new Set(sentKeys())).toEqual(new Set(['tour']))
    for (const call of updateMe.mock.calls) expect(Object.keys(call[0] as object)).toEqual(['ui_prefs'])
    expect(fetchSpy).not.toHaveBeenCalled()
  }, 12_000)

  it('outside the tour the same view press is saved to the account as before', async () => {
    renderHost(person('lite', { search_group_by: 'none', tour: { finished_at: '2026-10-01T00:00:00Z' } }), <ResultsView />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'By group' }))
    await waitFor(() => expect(sentKeys()).toContain('search_group_by'))
  })

  it('Updates waiting for you waits for Pending, then reads the page’s own count and stays until Next', async () => {
    renderHost(person('steward', { tour: { chapter: 'review' } }), <QueueHead />)
    expect(await screen.findByText(/^Reviewing updates\. Step 1 of \d: Updates waiting for you$/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText('Your turn: Press Pending to see what waits for a decision.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Pending' }))
    expect(await screen.findByText('Done. 191 requests waiting for a decision.', {}, { timeout: 4000 })).toBeInTheDocument()
    // It stays, so the count is read; Next moves on.
    await tick(600)
    expect(screen.getByText(/^Reviewing updates\. Step 1 of \d: Updates waiting for you$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled()
  }, 10_000)

  it('counts a step Show me finished before it was drawn: Advanced settings stays 2 of 2', async () => {
    renderHost(person('steward', { tour: { chapter: 'lists' } }), <CatalogTabs />)
    // Pressed at once, before the tour has looked for the tab -- as a person
    // may while the page is still loading -- so the tab is chosen
    // before the step's first check.
    expect(screen.getByText('Advanced settings. Step 1 of 2: The lists everyone picks from')).toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show me' })) })
    expect(await screen.findByText('Advanced settings. Step 2 of 2: Undo history', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText(/Step 1 of 1: Undo history/)).toBeNull()
  }, 10_000)

  it('offers no Pause on the finish card, only Back and Finish', async () => {
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    expect(await screen.findByRole('heading', { name: 'You have seen it all' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Finish' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
  }, 10_000)
})
