import { afterEach, describe, expect, it, vi } from 'vitest'
import { BASE, DEMO, EMBED, sitePath, telHref } from './site'
import { basePath, fillManifestBase } from '../../vite.plugins.ts'

describe('the base path', () => {
  it('is the root in tests and every ordinary build: addresses are left as they are', () => {
    expect(BASE).toBe('')
    expect(sitePath('/map/outlines.json')).toBe('/map/outlines.json')
    expect(sitePath('https://tiles.example.org/us.pmtiles')).toBe('https://tiles.example.org/us.pmtiles')
    expect(sitePath('//cdn.example.org/x')).toBe('//cdn.example.org/x')
  })

  it('the setting: "/" by default; one path like /map/ for the demo only', () => {
    expect(basePath('production', undefined)).toBe('/')
    expect(basePath('production', '/')).toBe('/')
    expect(basePath('demo', '/map/')).toBe('/map/')
    expect(() => basePath('production', '/map/')).toThrow(/demo build only/)
    for (const bad of ['map', '/map', '/Map/', '/a b/']) expect(() => basePath('demo', bad)).toThrow(/BASE_PATH/)
  })

  it('puts the manifest\'s own addresses under the base, and leaves it alone at the root', () => {
    const text = JSON.stringify({ id: '/', start_url: '/', scope: '/', icons: [{ src: '/app-icon-192.png' }], related_applications: [{ platform: 'webapp', url: '/app.webmanifest' }] })
    expect(fillManifestBase(text, '/')).toBe(text)
    const m = JSON.parse(fillManifestBase(text, '/map/'))
    expect([m.id, m.start_url, m.scope]).toEqual(['/map/', '/map/', '/map/'])
    expect(m.icons[0].src).toBe('/map/app-icon-192.png')
    expect(m.related_applications[0].url).toBe('/map/app.webmanifest')
  })
})

describe('phone numbers', () => {
  it('are call links outside the demo', () => {
    expect(DEMO).toBe(false)
    expect(EMBED).toBe(false)
    expect(telHref('(262) 555-0110')).toBe('tel:+12625550110')
    expect(telHref('1-855-555-0179')).toBe('tel:+18555550179')
    expect(telHref('')).toBe('')
    expect(telHref(null)).toBe('')
    expect(telHref('none')).toBe('')
  })
})

describe('in the demo build', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); window.history.replaceState(null, '', '/') })

  it('no phone number is a call link', async () => {
    vi.stubEnv('MODE', 'demo')
    vi.resetModules()
    const demo = await import('./site')
    expect(demo.DEMO).toBe(true)
    expect(demo.telHref('(262) 555-0110')).toBe('')
  })

  it('?embed=1 marks the frame, and only in the demo', async () => {
    window.history.replaceState(null, '', '/?embed=1')
    vi.resetModules()
    expect((await import('./site')).EMBED).toBe(false)
    vi.stubEnv('MODE', 'demo')
    vi.resetModules()
    expect((await import('./site')).EMBED).toBe(true)
  })
})
