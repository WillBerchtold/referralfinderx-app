import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { api } from '../../lib/api'
import { captureInstallPrompt, resetInstallPromptForTests } from '../../lib/installPrompt'
import { DEFAULT_SETTINGS } from '../../lib/settingsStorage'
import type { CurrentUser, Role, UiPrefs } from '../../lib/types'
import { resetPrefQueueForTests } from '../../lib/uiPrefs'
import { SettingsContext, type Settings, type SettingsState } from '../../lib/useSettings'
import { ToastProvider } from '../../ui/Toast'
import { useTutorial } from '../tutorialContext'
import TutorialHost from '../TutorialHost'

/**
 * The tour's last step offers the browser's own
 * install of the site, with the real tour engine. Chromium with its prompt
 * event gets an Install button; a browser that cannot prompt gets its exact
 * clicks, a quiet already-installed line, or the one-browser advice; the
 * app's own window gets no step. Never a dead button.
 */

const person = (role: Role, prefs: UiPrefs): CurrentUser => ({
  id: 'p', username: 'pat', email: null, display_name: 'Pat Sample', role, acting_role: role,
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  ui_prefs: prefs,
})

function SettingsHost({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>({ ...DEFAULT_SETTINGS, appearance: 'light' })
  const value: SettingsState = { ...s, theme: 'light', update: (patch) => setS((cur) => ({ ...cur, ...patch })) }
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

/** What Settings' replay list offers (the test reads it here). */
const replayList = { ids: [] as string[] }
function ReplayList() {
  const { chapters } = useTutorial()
  useEffect(() => { replayList.ids = chapters.map((c) => c.id) }, [chapters])
  return null
}

function renderHost(p: CurrentUser) {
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
            <TutorialHost><p>page</p><ReplayList /></TutorialHost>
          </MemoryRouter>
        </SettingsHost>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

const UA = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
}

function browser(ua: string, standalone = false) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true })
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: standalone && q === '(display-mode: standalone)',
    media: q, addEventListener: () => {}, removeEventListener: () => {},
  }) as unknown as MediaQueryList)
}

function offerPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: ReturnType<typeof vi.fn>; userChoice: Promise<unknown> }
  e.prompt = vi.fn(() => Promise.resolve())
  e.userChoice = Promise.resolve({ outcome, platform: 'web' })
  act(() => { window.dispatchEvent(e) })
  return e
}

let updateMe: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  updateMe = vi.spyOn(api, 'updateMe').mockResolvedValue(person('lite', {}))
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('the tour sent a request'))))
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetPrefQueueForTests()
  resetInstallPromptForTests()
  Reflect.deleteProperty(window.navigator, 'userAgent')
})

const INSTALL_TITLE = 'Install ReferralFinderX'
const WHY = 'Install it once and open it from your desktop or taskbar, like any other program. You stay signed in.'
const FINISH = 'You have seen it all'

/** Resumed at the finish card; the install step is the one before it. */
async function toInstallStep(title = INSTALL_TITLE) {
  expect(await screen.findByRole('heading', { name: FINISH })).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Back' }, { timeout: 4000 }))
  expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
}

const note = () => document.querySelector('[data-tour-note]')
const isPrimary = (name: string) => screen.getByRole('button', { name }).className.includes('btn-primary')

describe('the tour’s install step', () => {
  it('Chromium with the prompt: one sentence why, Back, Next and the one green Install; accepted, on to the finish card', async () => {
    browser(UA.chrome)
    const e = offerPrompt('accepted')
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(note()).toHaveTextContent(WHY)
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    expect(isPrimary('Install')).toBe(true)
    expect(isPrimary('Next')).toBe(false)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Install' })) })
    expect(e.prompt).toHaveBeenCalledTimes(1)
    // In Chrome and Edge the tab becomes the app window: its first screen is the finish card.
    expect(await screen.findByRole('heading', { name: FINISH })).toBeInTheDocument()
    expect(screen.queryByText(/close this tab/)).toBeNull()
  }, 10_000)

  it('Chromium: installed from the browser’s own menu while on the step (appinstalled), on to the finish card', async () => {
    browser(UA.chrome)
    offerPrompt()
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    expect(await screen.findByRole('heading', { name: FINISH })).toBeInTheDocument()
  }, 10_000)

  it('the steps hold still when the page turns into the app window mid-tour', async () => {
    browser(UA.chrome)
    offerPrompt('accepted')
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    // The tab moved into the app window: display-mode standalone from now on.
    browser(UA.chrome, true)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Install' })) })
    expect(await screen.findByRole('heading', { name: FINISH })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument()
  }, 10_000)

  it('Chromium: a turned-down prompt leaves no dead button, and says where to find it later', async () => {
    browser(UA.chrome)
    offerPrompt('dismissed')
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Install' })) })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Install' })).toBeNull())
    expect(screen.getByRole('heading', { name: INSTALL_TITLE })).toBeInTheDocument()
    expect(screen.getByText('Any time later: the install icon at the right of the address bar.')).toBeInTheDocument()
    expect(isPrimary('Next')).toBe(true)
  }, 10_000)

  it('Chromium: a prompt that arrives late turns the menu clicks into the Install button', async () => {
    browser(UA.chrome)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(screen.getByText(/In Chrome’s ⋮ menu/)).toBeInTheDocument()
    offerPrompt()
    expect(await screen.findByRole('button', { name: 'Install' })).toBeInTheDocument()
    expect(screen.queryByText(/In Chrome’s ⋮ menu/)).toBeNull()
  }, 10_000)

  it('in its own window already: no install step, Back from the finish card goes past it', async () => {
    browser(UA.chrome, true)
    offerPrompt()
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    expect(await screen.findByRole('heading', { name: FINISH })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }, { timeout: 4000 }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: FINISH })).toBeNull())
    expect(screen.queryByRole('heading', { name: INSTALL_TITLE })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Keep to one browser' })).toBeNull()
  }, 10_000)

  it('Chrome that cannot prompt (a managed computer): Chrome’s menu clicks, Next the one green button', async () => {
    browser(UA.chrome)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(screen.getByText('In Chrome’s ⋮ menu: Cast, save and share → Install page as app.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull()
    expect(isPrimary('Next')).toBe(true)
  }, 10_000)

  it('Edge that cannot prompt: Edge’s menu clicks', async () => {
    browser(UA.edge)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(screen.getByText('In Edge’s … menu: Apps → Install this site as an app.')).toBeInTheDocument()
  }, 10_000)

  it('installed on an earlier visit, opened in a tab: a quiet line, no button', async () => {
    browser(UA.chrome)
    Object.defineProperty(window.navigator, 'getInstalledRelatedApps', { value: () => Promise.resolve([{ platform: 'webapp' }]), configurable: true })
    const win2 = new EventTarget() as unknown as Window
    Object.defineProperty(win2, 'navigator', { value: window.navigator })
    await act(async () => { captureInstallPrompt(win2) })
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(note()).toHaveTextContent('ReferralFinderX is already installed in this browser.')
    expect(screen.getByText('Open it from its icon to keep it in its own window.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull()
    Reflect.deleteProperty(window.navigator, 'getInstalledRelatedApps')
  }, 10_000)

  it('Safari on a Mac: the File menu line, no Install button', async () => {
    browser(UA.safariMac)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(screen.getByText('In Safari: File → Add to Dock.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull()
  }, 10_000)

  it('iPhone: the Share line, no Install button', async () => {
    browser(UA.iphone)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    expect(screen.getByText('Tap Share, then Add to Home Screen.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull()
  }, 10_000)

  it('Firefox: the one-browser advice in the same step, no Install button', async () => {
    browser(UA.firefox)
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep('Keep to one browser')
    expect(note()).toHaveTextContent('Use Firefox every time you open ReferralFinderX, so you stay signed in.')
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull()
  }, 10_000)

  it('reaching it finishes the tour on the server, so the app’s window never starts the tour again', async () => {
    browser(UA.chrome)
    offerPrompt()
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    await waitFor(() => {
      const tours = (updateMe.mock.calls as unknown[][]).map((c) => (c[0] as { ui_prefs?: UiPrefs }).ui_prefs?.tour)
      expect(tours.some((t) => Boolean(t?.finished_at) && !t?.skipped)).toBe(true)
    })
    // Still on screen until Finish.
    expect(screen.getByRole('heading', { name: INSTALL_TITLE })).toBeInTheDocument()
  }, 10_000)

  it('is no place to resume or replay from', async () => {
    browser(UA.chrome)
    offerPrompt()
    renderHost(person('lite', { tour: { chapter: 'finish' } }))
    await toInstallStep()
    const saved = (updateMe.mock.calls as unknown[][]).map((c) => (c[0] as { ui_prefs?: UiPrefs }).ui_prefs?.tour?.chapter)
    expect(saved).not.toContain('install')
    expect(replayList.ids).not.toContain('install')
    expect(replayList.ids).not.toContain('finish')
  }, 10_000)
})
