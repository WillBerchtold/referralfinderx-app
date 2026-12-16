/**
 * node --test for scripts/check-fixed-dates.mjs (diff mode).
 *   node --test scripts/check-fixed-dates.node-test.mjs
 * Every case builds a temp git repo (with its own identity, no global config) and never touches a real repo.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./check-fixed-dates.mjs', import.meta.url))
const TODAY = '2026-11-21'
const GENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const git = (root, ...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', env: GENV })

function put(root, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true })
    writeFileSync(join(root, name), text)
  }
}
// A repo whose first commit (branch "main") holds `before`; then `after` files are written and, when `commit`, committed on a branch.
function repo(before, after = {}, { commit = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fixed-dates-'))
  git(root, 'init', '-q', '-b', 'main')
  put(root, { 'README.md': 'x\n', ...before })
  git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'base')
  git(root, 'checkout', '-q', '-b', 'work')
  put(root, after)
  if (commit) { git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'work') }
  return root
}
const run = (root, ...extra) => spawnSync('node', [SCRIPT, '--root', root, '--today', TODAY, '--base', 'main', ...extra], { encoding: 'utf8', env: GENV })

describe('check-fixed-dates (diff mode)', () => {
  // A near date a branch ADDS, in a test that does not freeze the clock, fails naming file and line.
  it('refuses an added near date, naming file and line', () => {
    const r = run(repo({}, { 'src/a.test.ts': "const x = 1\nconst d = new Date('2026-12-01T00:00:00Z')\n" }, { commit: true }))
    assert.equal(r.status, 1)
    assert.match(r.stderr, /src\/a\.test\.ts:2: 2026-12-01/)
  })

  // An older hit already on the base is information (a count), never red.
  it('prints older hits as information and stays green', () => {
    const r = run(repo({ 'src/old.test.ts': "'2026-12-01'\n'2026-12-02'\n" }, { 'src/b.test.ts': "'2024-01-01'\n" }, { commit: true }))
    assert.equal(r.status, 0)
    assert.match(r.stdout, /information only, 2 older date literal/)
  })

  // Only ADDED lines count; an edit beside an old date line does not make the old line a hit.
  it('judges added lines only, not the old lines of a changed file', () => {
    const root = repo({ 'src/c.test.ts': "const a = '2026-12-01'\nconst b = 1\n" }, { 'src/c.test.ts': "const a = '2026-12-01'\nconst b = 2\n" }, { commit: true })
    assert.equal(run(root).status, 0)
  })

  // Uncommitted and brand-new untracked files are judged too.
  it('judges uncommitted edits and untracked files', () => {
    assert.equal(run(repo({}, { 'new.test.ts': "'2026-12-01'\n" })).status, 1)
    const root = repo({ 'e.test.ts': 'a\n' }, { 'e.test.ts': "a\n'2026-12-01'\n" })
    const r = run(root)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /e\.test\.ts:2: 2026-12-01/)
  })

  // The edges. 14 days before (2026-11-07) and 60 days after (2027-01-20) are inside; one day further is outside.
  it('judges the window edges: 14 days before to 60 days after', () => {
    for (const d of ['2026-11-07', '2027-01-20']) assert.equal(run(repo({}, { 'a.test.ts': `'${d}'` })).status, 1, d)
    for (const d of ['2026-11-06', '2027-01-21', '2026-01-05', '2028-11-21']) assert.equal(run(repo({}, { 'a.test.ts': `'${d}'` })).status, 0, d)
  })

  // A real freeze passes.
  it('passes a file that really freezes the clock', () => {
    assert.equal(run(repo({}, { 'a.test.ts': "vi.useFakeTimers()\n'2026-12-01'" })).status, 0)
    assert.equal(run(repo({}, { 'a.test.tsx': "vi.setSystemTime(new Date('2026-11-21'))\n'2026-12-01'" })).status, 0)
  })

  // No comment counts as a freeze: not a marker comment, not a comment that names the call.
  it('does not accept a comment as a freeze', () => {
    for (const c of ['// clock-frozen: yes', '// vi.useFakeTimers()', '/* vi.setSystemTime(x) */', '  // vi.useFakeTimers() later']) {
      assert.equal(run(repo({}, { 'a.test.ts': `${c}\n'2026-12-01'\n` })).status, 1, c)
    }
  })

  // Only test files are read; node_modules is skipped.
  it('reads only test files and skips node_modules', () => {
    assert.equal(run(repo({}, { 'src/a.ts': "'2026-12-01'", 'node_modules/p/x.test.js': "'2026-12-01'" })).status, 0)
  })

  // A read error (no such base) counts as a hit, never a pass.
  it('counts a git failure as a hit', () => {
    const root = repo({}, { 'a.test.ts': 'x' })
    const r = spawnSync('node', [SCRIPT, '--root', root, '--today', TODAY, '--base', 'no-such-branch'], { encoding: 'utf8', env: GENV })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /could not compare/)
  })

  // --all is the whole-tree run, every hit red.
  it('--all judges the whole tree', () => {
    const root = repo({ 'src/old.test.ts': "'2026-12-01'\n" }, {}, { commit: true })
    assert.equal(run(root).status, 0)
    const r = run(root, '--all')
    assert.equal(r.status, 1)
    assert.match(r.stderr, /src\/old\.test\.ts:1: 2026-12-01/)
  })
})
