import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { insurerWords, isInsurer } from './listColumns'
import { isBinary, notPlain, planEntry, plainAnswer, type AnswerKind } from './plainAnswers'

// The cases both suites read: the server's copy is tests/data/plain-answers.json, and the same hash is in its test
// (tests/test_list_load_negation.py). Change both copies together.
const FIXTURE = resolve(__dirname, '../test/plain-answers.json')
const FIXTURE_SHA256 = '06a5535f5dfbe545c2359b69320b3dce6d3561ef4934114404174f8f3d351015'
interface Cases {
  cells: { cell: string; kind: AnswerKind; expect: 'Y' | 'N' | 'U' | ''; binary?: boolean }[]
  headings: { heading: string; field: string | null; read: string; preselect: string }[]
  insurance_entries: { entry: string; name: string; expect: 'Y' | 'N' | 'U' }[]
}
const CASES = JSON.parse(readFileSync(FIXTURE, 'utf-8')) as Cases
const OPPOSITE: Record<string, string> = { Y: 'N', N: 'Y' }

describe('the closed yes or no rule', () => {
  it('reads the same cases as the server', () => {
    expect(createHash('sha256').update(readFileSync(FIXTURE)).digest('hex')).toBe(FIXTURE_SHA256)
    expect(CASES.cells.length).toBeGreaterThanOrEqual(150)
    expect(CASES.headings.length).toBeGreaterThanOrEqual(60)
  })

  it.each(CASES.cells.map((c) => [c.kind, c.cell, c] as const))('%s %j', (_k, _c, c) => {
    const got = plainAnswer(c.cell, c.kind, !!c.binary)
    // Never the opposite; a doubtful cell is unknown.
    expect(got).not.toBe(OPPOSITE[c.expect] ?? '-')
    expect(got).toBe(c.expect)
  })

  // The standard list's insurers, as the screen has them.
  const known = insurerWords(['Aetna', 'Cigna', 'Medicaid', 'BCBS', 'Tufts'])
  const isKnown = (n: string) => isInsurer(n, known)

  it.each(CASES.insurance_entries.map((e) => [e.entry, e] as const))('the insurance entry %j', (_e, e) => {
    const got = planEntry(e.entry, isKnown)
    expect(got.mark).not.toBe(OPPOSITE[e.expect] ?? '-')
    expect(got).toMatchObject({ name: e.name, mark: e.expect })
    if (e.expect === 'U') expect(got.note).toBeTruthy()
  })

  it('a plain answer with anything after it is never stored: thousands of combinations', () => {
    const PLAIN = ['Y', 'y', 'Yes', 'YES', 'N', 'no', 'No', 'x', 'X', 'true', 'False', 'Sí', 'si', 'S', 'accepting', 'Open',
      'closed', 'Full', 'taken', 'Not taken', 'accepted', 'declined', 'In network', 'termed', 'Kids only', 'Adults only',
      'Spanish', '1', '0', '✓']
    const SEPARATORS = [' - ', '-', ' – ', ' — ', ': ', ':', ', ', ',', '; ', ' (', '(', ' / ', '/', ' [', ' + ', ' & ', '. ',
      '! ', ' -- ', '\n']
    const WORDS = ['3 month wait', '18 and up', 'dropped 2025', 'existing patients only', 'solo ingles', 'not', 'no', 'yes',
      'accepting', 'taken', 'kids', 'adults', 'full', 'until Feb', 'HMO', 'except Medicaid', 'N', 'Y', 'open', 'closed',
      'pending', 'call', 'in network', '0', '1', 'only', 'ok', 'x', '18+', 'si', '?', ')']
    let seed = 20261217
    const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    const pick = <T,>(xs: T[]) => xs[Math.floor(next() * xs.length)]
    let tried = 0
    for (let i = 0; i < 4000; i += 1) {
      const n = 1 + Math.floor(next() * 3)
      let cell = pick(PLAIN) + pick(SEPARATORS) + Array.from({ length: n }, () => pick(WORDS)).join(' ')
      if (next() < 0.3) cell += pick([')', ']', '.', ''])
      for (const kind of ['insurer', 'new_patients', 'pedi', 'spanish'] as AnswerKind[]) {
        for (const binary of [false, true]) {
          expect([cell, kind, plainAnswer(cell, kind, binary)]).toEqual([cell, kind, 'U'])
          tried += 1
        }
      }
    }
    expect(tried).toBeGreaterThanOrEqual(4000)
  })

  it('a lone 0 or 1 is an answer only in a column of 0 and 1', () => {
    expect(isBinary(['0', '1', '', '1'])).toBe(true)
    expect(isBinary(['0', '1', 'yes'])).toBe(false)
    expect(isBinary(['', ' '])).toBe(false)
  })

  it('a cell that says plainly it is unknown is not counted as unclear', () => {
    expect(notPlain('U', 'insurer')).toBe(false)
    expect(notPlain('Unknown', 'new_patients')).toBe(false)
    expect(notPlain('N/A', 'new_patients')).toBe(true)
    // The words the downloaded list writes for it.
    expect(notPlain('Not sure', 'pedi')).toBe(false)
    expect(notPlain('Unsure', 'pedi')).toBe(true)
    expect(notPlain('Yes', 'pedi')).toBe(false)
  })
})
