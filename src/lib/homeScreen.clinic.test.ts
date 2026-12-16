import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CLINIC_MANIFEST, installHomeScreen } from './homeScreen'

// The clinic app is installable. Every path gets
// the clinic manifest, so the browser's own install opens the clinic app.

const root = resolve(__dirname, '../..')
const publicFile = (name: string) => resolve(root, 'public', name)

function pngSize(name: string): [number, number] {
  const b = readFileSync(publicFile(name))
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG')
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

const head = () => document.head
const manifestLinks = () => [...head().querySelectorAll<HTMLLinkElement>('link[rel="manifest"]')]
const meta = (name: string) => head().querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content

afterEach(() => {
  head().querySelectorAll('[data-app-home]').forEach((el) => el.remove())
  delete document.documentElement.dataset.theme
})

describe('the manifest link, per path', () => {
  it('gives every path the clinic manifest', () => {
    for (const path of ['/', '/sign-in', '/settings', '/master', '/abc/search']) {
      installHomeScreen(path)
      expect(manifestLinks().map((l) => l.getAttribute('href')), path).toEqual([CLINIC_MANIFEST])
      // Same origin, no sign-in needed to read it: no credentials mode.
      expect(manifestLinks()[0].getAttribute('crossorigin'), path).toBeNull()
      expect(meta('apple-mobile-web-app-title'), path).toBeUndefined()
      head().querySelectorAll('[data-app-home]').forEach((el) => el.remove())
    }
  })

  it('adds the clinic link once, however often it runs', () => {
    installHomeScreen('/')
    installHomeScreen('/')
    expect(manifestLinks()).toHaveLength(1)
    expect(head().querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
  })

  it('keeps the window’s bar colour on the app’s own top bar ground, dark or light', async () => {
    const root = document.documentElement
    // No stylesheet read yet: the dark ground the manifest names.
    installHomeScreen('/')
    expect(meta('theme-color')).toBe('#111411')
    // The look changes: the sheet token the top bar is painted with.
    root.style.setProperty('--ds-color-sheet', '#ffffff')
    root.dataset.theme = 'light'
    await new Promise((r) => setTimeout(r, 0))
    expect(meta('theme-color')).toBe('#ffffff')
    root.style.removeProperty('--ds-color-sheet')
  })
})

describe('the clinic manifest', () => {
  const manifest = JSON.parse(readFileSync(publicFile(CLINIC_MANIFEST.replace(/^\//, '')), 'utf8'))

  it('is ReferralFinderX in its own window, opening at the app’s home', () => {
    expect(manifest).toMatchObject({
      id: '/',
      name: 'ReferralFinderX',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    })
  })

  // The short name is the full product name, as everywhere a person reads it, even though a home
  // screen may cut it.
  it('has the product name as its short name, never a generic word or the short brand', () => {
    expect(manifest.short_name).toBe('ReferralFinderX')
    expect(JSON.stringify(manifest)).not.toMatch(/\bRFX\b/)
  })

  it('has ground colours equal to the app’s own dark ground and the icon ground', () => {
    expect(manifest.background_color).toBe('#111411')
    expect(manifest.theme_color).toBe('#111411')
  })

  it('names the mark at 192 and 512, and a maskable 512, each at the size it claims', () => {
    const icons = manifest.icons as { src: string; sizes: string; type: string; purpose?: string }[]
    for (const icon of icons) {
      expect(icon.type).toBe('image/png')
      const [w, h] = pngSize(icon.src.replace(/^\//, ''))
      expect(`${w}x${h}`).toBe(icon.sizes)
    }
    expect(icons.some((i) => i.sizes === '192x192' && !i.purpose)).toBe(true)
    expect(icons.some((i) => i.sizes === '512x512' && !i.purpose)).toBe(true)
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true)
  })

  it('carries no address off this site and no data: its one address is its own manifest', () => {
    const { related_applications: related, ...rest } = manifest
    expect(JSON.stringify(rest)).not.toMatch(/https?:\/\//)
    expect(related).toEqual([{ platform: 'webapp', url: '/app.webmanifest' }])
    expect(Object.keys(manifest).sort()).toEqual(
      ['background_color', 'display', 'icons', 'id', 'name', 'related_applications', 'scope', 'short_name', 'start_url', 'theme_color'])
  })

  it('needs no service worker: none is registered for the clinic app', () => {
    const main = readFileSync(resolve(root, 'src/main.tsx'), 'utf8')
    expect(main).not.toMatch(/serviceWorker/)
  })
})
