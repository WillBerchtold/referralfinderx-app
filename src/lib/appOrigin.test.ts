import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_APP_ORIGIN, resolveAppOrigin } from '../../vite.plugins.ts'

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
})
