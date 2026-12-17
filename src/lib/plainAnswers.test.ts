import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isBinary, notPlain, planEntry, plainAnswer, type AnswerKind } from './plainAnswers'

// The cases both suites read: the server's copy is tests/data/plain-answers.json, and the same hash is in its test
// (tests/test_list_load_negation.py). Change both copies together.
const FIXTURE = resolve(__dirname, '../test/plain-answers.json')
const FIXTURE_SHA256 = '3f4a87dbde57220f99253955d5d4b3fad29d5447f708760e71ba42adc3759803'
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

  it.each(CASES.insurance_entries.map((e) => [e.entry, e] as const))('the insurance entry %j', (_e, e) => {
    const got = planEntry(e.entry)
    expect(got.mark).not.toBe(OPPOSITE[e.expect] ?? '-')
    expect(got).toMatchObject({ name: e.name, mark: e.expect })
    if (e.expect === 'U') expect(got.note).toBeTruthy()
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
    expect(notPlain('Not sure', 'pedi')).toBe(true)
    expect(notPlain('Yes', 'pedi')).toBe(false)
  })
})
