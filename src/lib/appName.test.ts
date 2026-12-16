import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { DEFAULT_APP_NAME, renameIn, resolveAppName } from './appNameRule'
import { fillAppName, fillManifestName } from '../../vite.plugins.ts'

describe('resolveAppName', () => {
  it('falls back to ReferralFinderX when unset or blank', () => {
    expect(DEFAULT_APP_NAME).toBe('ReferralFinderX')
    expect(resolveAppName(undefined)).toBe('ReferralFinderX')
    expect(resolveAppName('')).toBe('ReferralFinderX')
    expect(resolveAppName('   ')).toBe('ReferralFinderX')
  })

  it('uses the name a deployment sets, trimmed', () => {
    expect(resolveAppName('Example Referrals')).toBe('Example Referrals')
    expect(resolveAppName('  St. Mary’s & Sons-Care 2 \n')).toBe('St. Mary’s & Sons-Care 2')
    expect(resolveAppName('Société Référence')).toBe('Société Référence')
    expect(resolveAppName('x'.repeat(40))).toHaveLength(40)
  })

  it('refuses markup, quotes, odd starts and long names', () => {
    for (const bad of ['<b>Care</b>', 'Care"', 'Care<script>', 'a>b', '`Care`', 'Care\nLine', '-Care', '.Care',
      'Care;drop', 'Care/Refer', 'Care%20', 'x'.repeat(41)]) {
      expect(() => resolveAppName(bad), bad).toThrow(/VITE_APP_NAME/)
    }
  })
})

describe('APP_NAME', () => {
  it('is the default when the setting is absent, and the override when set', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_APP_NAME', '')
    expect((await import('./appName')).APP_NAME).toBe('ReferralFinderX')
    vi.resetModules()
    vi.stubEnv('VITE_APP_NAME', 'Example Referrals')
    expect((await import('./appName')).APP_NAME).toBe('Example Referrals')
    vi.unstubAllEnvs()
    vi.resetModules()
  })
})

describe('the build fills', () => {
  const fromDisk = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8')

  it('index.html: every placeholder, with & escaped', () => {
    const source = fromDisk('../../index.html')
    expect(source.match(/%APP_NAME%/g)).toHaveLength(5)
    expect(source).not.toContain('ReferralFinderX')
    const served = fillAppName(source, 'Smith & Sons Referrals')
    expect(served).not.toContain('%APP_NAME%')
    expect(served).toContain('<title>Smith &amp; Sons Referrals</title>')
    expect(served).toContain('<p class="boot__title">Loading Smith &amp; Sons Referrals</p>')
    expect(fillAppName(source, DEFAULT_APP_NAME)).toContain('<title>ReferralFinderX</title>')
  })

  it('app.webmanifest: name and short_name, and the file as is for the default', () => {
    const text = fromDisk('../../public/app.webmanifest')
    expect(fillManifestName(text, DEFAULT_APP_NAME)).toBe(text)
    const filled = JSON.parse(fillManifestName(text, 'Example Referrals'))
    expect(filled.name).toBe('Example Referrals')
    expect(filled.short_name).toBe('Example Referrals')
    expect(filled.icons).toEqual(JSON.parse(text).icons)
  })

  it('the bundled guide: the name replaced everywhere, the data untouched for the default', () => {
    const data = { a: ['Open ReferralFinderX now'], b: { c: 'ReferralFinderX and ReferralFinderX' } }
    expect(renameIn(data, DEFAULT_APP_NAME)).toBe(data)
    expect(renameIn(data, 'Example Referrals')).toEqual({
      a: ['Open Example Referrals now'],
      b: { c: 'Example Referrals and Example Referrals' },
    })
    expect(data.a[0]).toContain('ReferralFinderX')
  })
})
