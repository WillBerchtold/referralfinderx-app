import { describe, expect, it } from 'vitest'
import { fixtureApi } from './fixtureApi'
import type { ChangeRequest } from '../lib/types'

// The guided tour's fixture API returns a real-shaped `verification` and the
// sender's `state_line` (dev only, never in the production bundle), and
// nothing that ships reaches the fixture except through a literal
// `import.meta.env.DEV` gate.
//
// Shapes, as the API returns them:
//   verification { state, checked_at, credit_date, late, fields[{ field, status, value, typed, reported_month? }] }
//   state_line   one of the sender's four sentences
// Every name here is fictional.

type Loose = Record<string, unknown>
const asLoose = (r: ChangeRequest) => r as unknown as Loose

const SENDER_LINES = [
  'Received. We aim to check it within 1 business day.',
  'Checked by the data hygiene engine. Waiting for a reviewer.',
  'Taking longer than usual.',
  'Your update request was approved.',
]

const all = () => fixtureApi.listChangeRequests!('all') as Promise<ChangeRequest[]>
const mine = () => fixtureApi.myChangeRequests!() as Promise<ChangeRequest[]>

describe('the fixture API returns a checked request for the tour', () => {
  it('a pending request carries a real-shaped verification, with one value that differs from what was typed', async () => {
    const withCheck = (await all()).filter((r) => r.status === 'Pending' && asLoose(r).verification)
    expect(withCheck.length).toBeGreaterThan(0)
    for (const r of withCheck) {
      const v = asLoose(r).verification as Loose
      expect(['queued', 'checking', 'returned']).toContain(v.state)
      expect(typeof v.late).toBe('boolean')
      if (v.state === 'returned') {
        expect(Number.isNaN(Date.parse(String(v.checked_at)))).toBe(false)
        expect(Number.isNaN(Date.parse(String(v.credit_date)))).toBe(false)
      }
      for (const f of v.fields as Loose[]) {
        expect(typeof f.field).toBe('string')
        expect(['verified', 'differs', 'could_not_verify', 'clinic_reported']).toContain(f.status)
        expect(typeof f.value).toBe('string')
        expect(typeof f.typed).toBe('string')
      }
    }
    const differs = withCheck.some((r) =>
      ((asLoose(r).verification as Loose).fields as Loose[]).some((f) => f.status === 'verified' && f.value && f.typed && f.value !== f.typed))
    expect(differs, 'the tour needs one value that differs, to show the two choices').toBe(true)
  })

  it('the sender\'s own requests carry state_line, one of the four sentences', async () => {
    const own = await mine()
    expect(own.length).toBeGreaterThan(0)
    for (const r of own) expect(SENDER_LINES, r.id).toContain(asLoose(r).state_line)
  })
})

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
