import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// Drift check for the day-first rule (day-first dates everywhere). Every date a person
// reads is printed by `src/lib/dates.ts`. This fails when a source file builds
// one another way -- the browser's own `toLocaleDateString`, an Intl date
// formatter, month-first option literals, a hand-written month list -- because
// those print "Sep 16, 2026" or "9/16/2026" in a US browser.
//
// Not checked, and why: tests, `src/dev` (fixtures and galleries feed the
// screens, they are not the screens), `dates.ts` itself (the one place that
// may), and clock times (`toLocaleTimeString`: a time has no month to flip).
// Machine values (`toISOString`, API parameters, `<time dateTime>`) never match
// these patterns. A new screen that needs a shape `dates.ts` lacks adds it
// there, with a test, instead of printing a date itself.

const SRC = join(__dirname, '..')

/** Source text without comments, so a sentence about `toLocaleDateString(` is not a use of it. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
}

const FORBIDDEN: Array<{ name: string; pattern: RegExp }> = [
  { name: 'toLocaleDateString(', pattern: /\.toLocaleDateString\s*\(/ },
  { name: 'toLocaleString( with date options', pattern: /\.toLocaleString\s*\([^)]*\b(?:dateStyle|month|day|year|weekday)\s*:/ },
  { name: 'Intl.DateTimeFormat', pattern: /\bIntl\.DateTimeFormat\b/ },
  { name: 'dateStyle option', pattern: /\bdateStyle\s*:/ },
  { name: "month option literal ('short', 'long', 'numeric', '2-digit')", pattern: /\bmonth\s*:\s*['"`](?:short|long|narrow|numeric|2-digit)['"`]/ },
  { name: 'toGMTString() / toUTCString()', pattern: /\.(?:toGMTString|toUTCString)\s*\(/ },
  { name: 'a hand-written month list', pattern: /['"]Jan(?:uary)?['"]\s*,\s*['"]Feb(?:ruary)?['"]/ },
]

export function driftIn(text: string): string[] {
  const code = stripComments(text)
  return FORBIDDEN.filter((f) => f.pattern.test(code)).map((f) => f.name)
}

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    const rel = relative(SRC, full).split(sep).join('/')
    if (entry.isDirectory()) {
      if (rel === 'dev') continue
      out.push(...sourceFiles(full))
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && rel !== 'lib/dates.ts') {
      out.push(full)
    }
  }
  return out
}

describe('day-first drift check', () => {
  it('no screen prints a date outside src/lib/dates.ts', () => {
    const files = sourceFiles(SRC)
    expect(files.length).toBeGreaterThan(100)
    const found = files
      .map((f) => ({ file: relative(SRC, f).split(sep).join('/'), hits: driftIn(readFileSync(f, 'utf8')) }))
      .filter((r) => r.hits.length > 0)
      .map((r) => `src/${r.file}: ${r.hits.join(', ')}`)
    expect(found, 'Print dates with formatDay / formatMonthYear / formatWeekday from src/lib/dates.ts').toEqual([])
  })

  it('the patterns do catch the shapes they exist for', () => {
    expect(driftIn("d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })")).toContain('toLocaleDateString(')
    expect(driftIn('d.toLocaleDateString()')).toContain('toLocaleDateString(')
    expect(driftIn("d.toLocaleString(undefined, { month: 'long', year: 'numeric' })")).toContain('toLocaleString( with date options')
    expect(driftIn("new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d)")).toContain('Intl.DateTimeFormat')
    expect(driftIn("const o = { month: 'short' }")).toContain("month option literal ('short', 'long', 'numeric', '2-digit')")
    expect(driftIn("const m = ['Jan', 'Feb', 'Mar']")).toContain('a hand-written month list')
  })

  it('leaves alone what is not a printed date', () => {
    expect(driftIn('n.toLocaleString()')).toEqual([])
    expect(driftIn("n.toLocaleString('en-US')")).toEqual([])
    expect(driftIn('new Date().toISOString().slice(0, 10)')).toEqual([])
    expect(driftIn('t.toLocaleTimeString(undefined, { hour: "numeric" })')).toEqual([])
    expect(driftIn('// a raw toLocaleDateString( would flip it')).toEqual([])
    expect(driftIn('/* month: "short" */ const a = 1')).toEqual([])
  })
})
