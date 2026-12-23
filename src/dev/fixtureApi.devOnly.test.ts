import { describe, expect, it } from 'vitest'

// The sample data is for development and the demo only: nothing that ships
// reaches it except through a literal `import.meta.env.DEV` gate.

describe('the fixture API is DEV-gated', () => {
  const files = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const shipped = Object.entries(files).filter(([path]) => !/\.test\.tsx?$/.test(path) && !path.startsWith('/src/dev/'))
  const DEV_IMPORT = /(?:from\s+|import\()\s*['"](?:\.{1,2}\/)+dev\//

  it('every shipped file that reaches src/dev does so only behind a literal import.meta.env.DEV (or the demo mode)', () => {
    const reaching = shipped.filter(([, source]) => DEV_IMPORT.test(source))
    expect(reaching.map(([p]) => p)).toContain('/src/App.tsx')
    for (const [path, source] of reaching) {
      // No static `import ... from './dev/...'` at all; only `import.meta.env.DEV ? lazy(() => import('./dev/...'))`.
      expect(source, `${path} imports src/dev statically`).not.toMatch(/^import\s[^\n]*from\s+['"](?:\.{1,2}\/)+dev\//m)
      const dynamic = [...source.matchAll(/import\(\s*['"](?:\.{1,2}\/)+dev\/[^'"]+['"]\s*\)/g)]
      for (const m of dynamic) {
        const before = source.slice(Math.max(0, m.index! - 120), m.index!)
        // The public demo build (`--mode demo`) is the one other literal gate; the
        // ordinary build drops it, and scripts/check-no-sample.mjs proves that.
        expect(before, `${path}: ${m[0]} is not behind import.meta.env.DEV`).toMatch(/import\.meta\.env\.(?:DEV|MODE === 'demo')\s*\?/)
      }
    }
    // The fixture API itself is imported by nothing that ships.
    expect(shipped.filter(([, s]) => /fixtureApi/.test(s) && !/^\s*(\*|\/\/)/m.test(s)).filter(([, s]) => /from\s+['"][^'"]*fixtureApi/.test(s))).toEqual([])
  })
})
