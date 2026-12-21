import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_APP_ORIGIN, checkDemoSettings, demoBuild, fillAppOrigin, resolveAppOrigin } from '../../vite.plugins.ts'

// index.html's Open Graph tags take their origin from VITE_APP_ORIGIN at
// build time, so no deployment's host is written in the source.
describe('resolveAppOrigin', () => {
  it('falls back to the dev server when unset or blank', () => {
    expect(resolveAppOrigin(undefined)).toBe(DEFAULT_APP_ORIGIN)
    expect(resolveAppOrigin('  ')).toBe(DEFAULT_APP_ORIGIN)
  })

  it('keeps a bare http(s) origin and drops a trailing slash', () => {
    expect(resolveAppOrigin('https://app.example.com')).toBe('https://app.example.com')
    expect(resolveAppOrigin('https://app.example.com/')).toBe('https://app.example.com')
    expect(resolveAppOrigin('http://localhost:4173')).toBe('http://localhost:4173')
  })

  it('stops the build on anything else', () => {
    for (const bad of ['app.example.com', 'ftp://app.example.com', 'https://app.example.com/path',
      'https://user:pw@app.example.com', 'https://app.example.com/?q=1', 'javascript:alert(1)']) {
      expect(() => resolveAppOrigin(bad), bad).toThrow(/VITE_APP_ORIGIN/)
    }
  })
})

describe('index.html', () => {
  const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')

  it('names no host of its own: the Open Graph URLs carry the build placeholder', () => {
    expect(html).toContain('content="%APP_ORIGIN%/"')
    expect(html).toContain('content="%APP_ORIGIN%/og-app.png"')
    expect(html).not.toMatch(/content="https?:\/\//)
  })

  it('serves tags that name the page and its picture where they are, at the root and under a path', () => {
    const tags = (base: string) => {
      const doc = new DOMParser().parseFromString(fillAppOrigin(html, 'https://www.example.org', base), 'text/html')
      return ['meta[property="og:url"]', 'meta[property="og:image"]', 'meta[name="twitter:image"]']
        .map((tag) => doc.querySelector(tag)?.getAttribute('content'))
    }
    expect(tags('/')).toEqual(['https://www.example.org/', 'https://www.example.org/og-app.png', 'https://www.example.org/og-app.png'])
    expect(tags('/map/')).toEqual(['https://www.example.org/map/', 'https://www.example.org/map/og-app.png', 'https://www.example.org/map/og-app.png'])
  })
})

describe('the public demo\'s build', () => {
  const both = { VITE_APP_ORIGIN: 'https://www.example.org', VITE_CONTACT_EMAIL: 'help@example.org' }

  it('stops when the address or the mailbox is missing or blank, and names each one missing', () => {
    expect(() => checkDemoSettings(both)).not.toThrow()
    expect(() => checkDemoSettings({ ...both, VITE_APP_ORIGIN: undefined })).toThrow(/needs VITE_APP_ORIGIN \([^)]*\)\. See/)
    expect(() => checkDemoSettings({ ...both, VITE_CONTACT_EMAIL: ' ' })).toThrow(/needs VITE_CONTACT_EMAIL \([^)]*\)\. See/)
    expect(() => checkDemoSettings({})).toThrow(/VITE_APP_ORIGIN .* and VITE_CONTACT_EMAIL /)
  })

  it('is the only one that does: a clinic\'s build and the development server may leave both out', () => {
    const start = demoBuild().configResolved as (config: unknown) => void
    const config = (mode: string, command: string, env = {}) => () => start({ root: '/', mode, command, env })
    expect(config('demo', 'build')).toThrow(/The demo build needs/)
    expect(config('demo', 'build', both)).not.toThrow()
    expect(config('demo', 'serve')).not.toThrow()
    expect(config('production', 'build')).not.toThrow()
  })
})
