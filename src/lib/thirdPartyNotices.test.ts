import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildNotices, packageRootOf, readLicenseText, runtimePackageRoots } from '../../vite.plugins.ts'

// The build writes THIRD-PARTY-NOTICES.txt from the packages in the bundle.
describe('packageRootOf', () => {
  it('finds the package folder of a bundled module, scoped or not', () => {
    expect(packageRootOf('/w/app/node_modules/react/cjs/react.production.js')).toBe('/w/app/node_modules/react')
    expect(packageRootOf('/w/app/node_modules/@supabase/auth-js/dist/module/index.js')).toBe('/w/app/node_modules/@supabase/auth-js')
    expect(packageRootOf('C:\\w\\app\\node_modules\\scheduler\\index.js')).toBe('C:/w/app/node_modules/scheduler')
  })

  it('takes the innermost node_modules folder', () => {
    expect(packageRootOf('/w/node_modules/a/node_modules/b/x.js')).toBe('/w/node_modules/a/node_modules/b')
  })

  it('is null for the app\'s own code and for virtual modules', () => {
    expect(packageRootOf('/w/app/src/main.tsx')).toBeNull()
    expect(packageRootOf('\0vite/preload-helper.js')).toBeNull()
  })
})

describe('buildNotices', () => {
  it('lists each package once, by name, with its full license text', () => {
    const text = buildNotices([
      { name: 'zeta', version: '1.0.0', license: 'MIT', text: 'MIT License\n\nCopyright (c) Zeta\n' },
      { name: '@scope/alpha', version: '2.1.0', license: '0BSD', text: 'Copyright (c) Alpha' },
    ])
    expect(text.indexOf('@scope/alpha 2.1.0 (0BSD)')).toBeLessThan(text.indexOf('zeta 1.0.0 (MIT)'))
    expect(text).toContain('Copyright (c) Zeta')
    expect(text).toContain('Copyright (c) Alpha')
    expect(text).toContain('fonts/LICENSE-familjen-grotesk.txt')
    expect(text).not.toContain('LICENSE-inter')
  })
})

describe('readLicenseText', () => {
  it('reads LICENSE, LICENSE.md or LICENSE.txt, and is null without one', () => {
    for (const name of ['LICENSE', 'LICENSE.md', 'license.txt', 'LICENCE']) {
      const dir = mkdtempSync(join(tmpdir(), 'notices-'))
      writeFileSync(join(dir, name), `text of ${name}`)
      expect(readLicenseText(dir)).toBe(`text of ${name}`)
    }
    expect(readLicenseText(mkdtempSync(join(tmpdir(), 'notices-')))).toBeNull()
  })

  it('falls back to the text kept for a package that ships none, and only then', () => {
    const kept = mkdtempSync(join(tmpdir(), 'notices-kept-'))
    writeFileSync(join(kept, 'bare.txt'), 'kept text')
    writeFileSync(join(kept, '@scope__bare.txt'), 'kept scoped text')
    const bare = mkdtempSync(join(tmpdir(), 'notices-'))
    expect(readLicenseText(bare, 'bare', kept)).toBe('kept text')
    expect(readLicenseText(bare, '@scope/bare', kept)).toBe('kept scoped text')
    expect(readLicenseText(bare, 'other', kept)).toBeNull()
    const own = mkdtempSync(join(tmpdir(), 'notices-'))
    writeFileSync(join(own, 'LICENSE'), 'own text')
    expect(readLicenseText(own, 'bare', kept)).toBe('own text')
  })

  it('has a kept text for every runtime package in the lockfile that ships no license file', () => {
    const appRoot = join(import.meta.dirname, '..', '..')
    const lock = readFileSync(join(appRoot, 'package-lock.json'), 'utf8')
    const missing = runtimePackageRoots(appRoot, lock)
      .filter((dir) => existsSync(join(dir, 'package.json')))
      .map((dir) => ({ dir, name: (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string }).name }))
      .filter(({ dir, name }) => readLicenseText(dir, name, join(appRoot, 'licenses')) === null)
      .map(({ name }) => name)
    expect(missing).toEqual([])
  })
})

describe('runtimePackageRoots', () => {
  it('lists the lockfile\'s runtime packages and skips dev-only ones', () => {
    const lock = JSON.stringify({ packages: {
      '': { name: 'app' },
      'node_modules/react': { version: '19.0.0' },
      'node_modules/@supabase/auth-js': { version: '2.0.0' },
      'node_modules/vitest': { version: '5.0.0', dev: true },
      'node_modules/fsevents': { version: '2.0.0', devOptional: true },
    } })
    expect(runtimePackageRoots('/w/app', lock)).toEqual(['/w/app/node_modules/react', '/w/app/node_modules/@supabase/auth-js'])
  })
})
