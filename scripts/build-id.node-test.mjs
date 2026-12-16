/**
 * node --test for scripts/build-id.mjs. Temp dirs only, no network.
 *   node --test scripts/build-id.node-test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildId } from './build-id.mjs'

const SCRIPT = fileURLToPath(new URL('./build-id.mjs', import.meta.url))

/** A fresh dir holding files ({relpath: content}), written in the order given. */
function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'build-id-'))
  for (const [rel, content] of Object.entries(files)) {
    const p = join(dir, rel)
    mkdirSync(join(p, '..'), { recursive: true })
    writeFileSync(p, content)
  }
  return dir
}
const FILES = { 'index.html': '<html>', 'assets/index-A.js': 'a()', 'assets/fonts/x.woff2': 'woff', '_headers': '/*\n' }

describe('buildId', () => {
  it('is 64 hex and the same for the same files', () => {
    const a = tree(FILES), b = tree(FILES)
    try {
      assert.match(buildId(a), /^[0-9a-f]{64}$/)
      assert.equal(buildId(a), buildId(b))
    } finally { rmSync(a, { recursive: true }); rmSync(b, { recursive: true }) }
  })
  it('does not depend on the order files were written', () => {
    const a = tree(FILES)
    const b = tree(Object.fromEntries(Object.entries(FILES).reverse()))
    try { assert.equal(buildId(a), buildId(b)) } finally { rmSync(a, { recursive: true }); rmSync(b, { recursive: true }) }
  })
  it('changes when one byte changes, a file is renamed or a file is added', () => {
    const base = tree(FILES)
    const byte = tree({ ...FILES, 'assets/index-A.js': 'b()' })
    const renamed = tree({ ...Object.fromEntries(Object.entries(FILES).filter(([k]) => k !== '_headers')), '_headers2': '/*\n' })
    const added = tree({ ...FILES, 'robots.txt': '' })
    try {
      const id = buildId(base)
      for (const d of [byte, renamed, added]) assert.notEqual(buildId(d), id)
    } finally { for (const d of [base, byte, renamed, added]) rmSync(d, { recursive: true }) }
  })
  it('ignores build-id.txt at the root only', () => {
    const a = tree(FILES)
    const b = tree({ ...FILES, 'build-id.txt': 'anything\n' })
    const nested = tree({ ...FILES, 'assets/build-id.txt': 'anything\n' })
    try {
      assert.equal(buildId(a), buildId(b))
      assert.notEqual(buildId(a), buildId(nested))
    } finally { for (const d of [a, b, nested]) rmSync(d, { recursive: true }) }
  })
})

describe('build-id.mjs CLI', () => {
  it('writes <dir>/build-id.txt, and a second run gives the same id', () => {
    const d = tree(FILES)
    try {
      execFileSync(process.execPath, [SCRIPT, d], { stdio: 'pipe' })
      const first = readFileSync(join(d, 'build-id.txt'), 'utf8')
      assert.equal(first, `${buildId(d)}\n`)
      execFileSync(process.execPath, [SCRIPT, d], { stdio: 'pipe' })
      assert.equal(readFileSync(join(d, 'build-id.txt'), 'utf8'), first)
    } finally { rmSync(d, { recursive: true }) }
  })
  it('exits 2 without a dir or on a missing one', () => {
    for (const args of [[], [join(tmpdir(), 'build-id-missing-xyz')]]) {
      assert.throws(() => execFileSync(process.execPath, [SCRIPT, ...args], { stdio: 'pipe' }), (e) => e.status === 2)
    }
  })
})
