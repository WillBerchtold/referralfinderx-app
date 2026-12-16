import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captureInstallPrompt, installSnapshot, installWay, promptInstall, readInstallEnv, resetInstallPromptForTests,
  subscribeInstall, type InstallEnv, type InstallSnapshot,
} from './installPrompt'

/**
 * The browser's own install of the site, offered
 * by the tour's last step. Chromium's `beforeinstallprompt` is caught at
 * boot (the module listens as soon as it loads, before React), held in
 * memory, and used by the step's Install button. Nothing is stored.
 */

/** A Chromium install prompt event, as the browser fires it. */
function promptEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: ReturnType<typeof vi.fn>; userChoice: Promise<{ outcome: string; platform: string }>
  }
  e.prompt = vi.fn(() => Promise.resolve())
  e.userChoice = Promise.resolve({ outcome, platform: 'web' })
  return e
}

const UA = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  safariMacOld: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  edgeAndroid: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0',
  jsdom: 'Mozilla/5.0 (darwin) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/26.0.0',
}

const env = (ua: string, more: Partial<InstallEnv> = {}): InstallEnv => ({ ua, standalone: false, maxTouchPoints: 0, brave: false, ...more })
const none: InstallSnapshot = { event: null, installed: false, dismissed: false, prompting: false, alreadyInstalled: false }

afterEach(() => {
  resetInstallPromptForTests()
  vi.restoreAllMocks()
})

describe('the boot capture', () => {
  it('is listening as soon as the module loads: the event is kept and the browser’s own banner held back', () => {
    const e = promptEvent()
    window.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(installSnapshot().event).toBe(e)
  })

  it('is imported by main.tsx before the app, so an early event is never missed', () => {
    const main = readFileSync(resolve(__dirname, '../main.tsx'), 'utf8')
    const at = main.indexOf("import './lib/installPrompt'")
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(main.indexOf("import App from './App.tsx'"))
  })

  it('listens once per window, however often it is called', () => {
    const add = vi.spyOn(window, 'addEventListener')
    captureInstallPrompt(window)
    captureInstallPrompt(window)
    expect(add.mock.calls.filter(([type]) => type === 'beforeinstallprompt')).toHaveLength(0)
  })

  it('tells subscribers when the event arrives, and when the site is installed', () => {
    const seen = vi.fn()
    const off = subscribeInstall(seen)
    window.dispatchEvent(promptEvent())
    window.dispatchEvent(new Event('appinstalled'))
    expect(seen).toHaveBeenCalledTimes(2)
    expect(installSnapshot()).toMatchObject({ event: null, installed: true })
    off()
  })
})

describe('installed on an earlier visit', () => {
  it('asks Chromium once at boot (getInstalledRelatedApps) and marks it already installed', async () => {
    const win = new EventTarget() as unknown as Window
    Object.defineProperty(win, 'navigator', { value: { getInstalledRelatedApps: vi.fn(() => Promise.resolve([{ platform: 'webapp' }])) } })
    captureInstallPrompt(win)
    await vi.waitFor(() => expect(installSnapshot().alreadyInstalled).toBe(true))
  })

  it('a browser without it, or an empty answer, changes nothing', async () => {
    const win = new EventTarget() as unknown as Window
    Object.defineProperty(win, 'navigator', { value: { getInstalledRelatedApps: vi.fn(() => Promise.resolve([])) } })
    captureInstallPrompt(win)
    const bare = new EventTarget() as unknown as Window
    Object.defineProperty(bare, 'navigator', { value: {} })
    captureInstallPrompt(bare)
    await Promise.resolve()
    expect(installSnapshot().alreadyInstalled).toBe(false)
  })

  it('the manifest names its own install for that check', () => {
    const m = JSON.parse(readFileSync(resolve(__dirname, '../../public/app.webmanifest'), 'utf8'))
    expect(m.related_applications).toEqual([{ platform: 'webapp', url: '/app.webmanifest' }])
  })
})

describe('promptInstall', () => {
  it('shows the browser’s prompt once and reads an accept as installed', async () => {
    const e = promptEvent('accepted')
    window.dispatchEvent(e)
    await expect(promptInstall()).resolves.toBe('accepted')
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(installSnapshot()).toEqual({ ...none, installed: true })
    // The event is spent: a second press has nothing to show.
    await expect(promptInstall()).resolves.toBe('unavailable')
  })

  it('reads a dismissal as dismissed, with no button left to press', async () => {
    window.dispatchEvent(promptEvent('dismissed'))
    await expect(promptInstall()).resolves.toBe('dismissed')
    expect(installSnapshot()).toEqual({ ...none, dismissed: true })
  })

  it('has nothing to show before the browser offers it', async () => {
    await expect(promptInstall()).resolves.toBe('unavailable')
  })
})

describe('installWay: which form the last step takes', () => {
  const held = (): InstallSnapshot => ({ ...none, event: promptEvent() as unknown as InstallSnapshot['event'] })

  it('Chromium with the event: the Install button', () => {
    expect(installWay(held(), env(UA.chromeMac))).toBe('prompt')
    expect(installWay(held(), env(UA.edgeWin))).toBe('prompt')
  })

  it('keeps the step while the browser asks and after, so it can say it is done', () => {
    expect(installWay({ ...none, prompting: true }, env(UA.chromeMac))).toBe('prompt')
    expect(installWay({ ...none, installed: true }, env(UA.chromeMac))).toBe('prompt')
    expect(installWay({ ...none, dismissed: true }, env(UA.chromeMac))).toBe('prompt')
  })

  it('already installed (opened in its own window): no step at all', () => {
    expect(installWay(held(), env(UA.chromeMac, { standalone: true }))).toBe('none')
    expect(installWay(none, env(UA.iphone, { standalone: true }))).toBe('none')
    expect(installWay(none, env(UA.safariMac, { standalone: true }))).toBe('none')
  })

  it('Safari on a Mac (17 and later): the File menu line; older Safari: one-browser advice', () => {
    expect(installWay(none, env(UA.safariMac))).toBe('safari-mac')
    expect(installWay(none, env(UA.safariMacOld))).toBe('other')
  })

  it('iPhone and iPad (an iPad reads as a Mac with touch): the Share line', () => {
    expect(installWay(none, env(UA.iphone))).toBe('ios')
    expect(installWay(none, env(UA.iphoneChrome))).toBe('ios')
    expect(installWay(none, env(UA.safariMac, { maxTouchPoints: 5 }))).toBe('ios')
  })

  it('Chrome or Edge that cannot prompt (a managed computer): that browser’s own menu clicks', () => {
    expect(installWay(none, env(UA.chromeMac))).toBe('chrome')
    expect(installWay(none, env(UA.edgeWin))).toBe('edge')
    expect(installWay(none, env(UA.chromeAndroid))).toBe('android')
  })

  it('installed on an earlier visit, opened in a tab: the quiet already-installed line', () => {
    expect(installWay({ ...none, alreadyInstalled: true }, env(UA.chromeMac))).toBe('installed')
    // In its own window it is still no step.
    expect(installWay({ ...none, alreadyInstalled: true }, env(UA.chromeMac, { standalone: true }))).toBe('none')
  })

  it('Firefox, Brave with no prompt and anything else: the one-browser advice, never a dead button', () => {
    expect(installWay(none, env(UA.firefoxMac))).toBe('firefox')
    expect(installWay(none, env(UA.firefoxWin))).toBe('firefox')
    expect(installWay(none, env(UA.chromeMac, { brave: true }))).toBe('other')
    expect(installWay(none, env(UA.edgeAndroid))).toBe('other')
    expect(installWay(none, env(UA.jsdom))).toBe('other')
  })

  it('reads the window: display-mode standalone, or Safari’s navigator.standalone', () => {
    const mm = vi.fn((q: string) => ({ matches: q === '(display-mode: standalone)' }) as MediaQueryList)
    vi.stubGlobal('matchMedia', mm)
    expect(readInstallEnv(window).standalone).toBe(true)
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false }) as unknown as MediaQueryList))
    expect(readInstallEnv(window).standalone).toBe(false)
    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
    expect(readInstallEnv(window).standalone).toBe(true)
    Reflect.deleteProperty(window.navigator, 'standalone')
    vi.unstubAllGlobals()
  })
})

describe('no storage', () => {
  it('keeps the event in memory only: nothing reaches localStorage or sessionStorage', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem')
    window.dispatchEvent(promptEvent())
    await promptInstall()
    window.dispatchEvent(new Event('appinstalled'))
    expect(local).not.toHaveBeenCalled()
  })
})
