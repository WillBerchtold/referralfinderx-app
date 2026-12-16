/**
 * node --test for scripts/audit-high.mjs and scripts/audit-passes.json.
 *   node --test scripts/audit-high.node-test.mjs
 * No network: `npm audit --json` is a saved file.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./audit-high.mjs', import.meta.url))
const REAL_LIST = fileURLToPath(new URL('./audit-passes.json', import.meta.url))
const DIR = mkdtempSync(join(tmpdir(), 'audit-high-'))
const save = (name, obj) => { const p = join(DIR, name); writeFileSync(p, JSON.stringify(obj)); return p }

const ID = 'GHSA-fc5q-39xc-vjpf'
const vuln = (pkg, id, fixAvailable = false) => ({ name: pkg, severity: 'high', via: [{ severity: 'high', url: `https://github.com/advisories/${id}`, range: '<=4.0.7', title: 't' }], fixAvailable })
const audit = (vulns) => ({ vulnerabilities: vulns, metadata: { vulnerabilities: { high: Object.keys(vulns).length, critical: 0 } } })
const CLEAN = { vulnerabilities: {}, metadata: { vulnerabilities: { high: 0, critical: 0 } } }
const entry = (o = {}) => ({ id: ID, package: 'picomatch', reason: 'build and test tools only', added: '2030-01-02', ends: '2030-01-16', ...o })

function run({ passes, report = audit({ picomatch: vuln('picomatch', ID) }), runtime = CLEAN, now = '2030-01-05T12:00:00Z' }) {
  return spawnSync('node', [SCRIPT, '--from', save('r.json', report), '--runtime-from', save('rt.json', runtime), '--passes', save('p.json', passes), '--now', now], { encoding: 'utf8' })
}

describe('the pass list', () => {
  // The checked-in list is well formed, and with a clean audit it passes on a pinned day.
  it('the checked-in list is well formed and holds no pass today', () => {
    const list = JSON.parse(readFileSync(REAL_LIST, 'utf8'))
    assert.ok(Array.isArray(list.passes))
    assert.equal(list.passes.length, 0)
    const r = spawnSync('node', [SCRIPT, '--from', save('clean.json', CLEAN), '--runtime-from', save('clean-rt.json', CLEAN), '--passes', REAL_LIST, '--now', '2030-01-05T12:00:00Z'], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
  })

  // a valid pass lets the advisory through until its end date, and says so.
  it('passes a listed advisory until the end of its last day (Eastern), then blocks', () => {
    const ok = run({ passes: [entry()] })
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /GHSA-fc5q-39xc-vjpf/)
    assert.match(ok.stdout, /2030-01-16/)
    assert.equal(run({ passes: [entry()], now: '2030-01-17T04:59:00Z' }).status, 0)
    const late = run({ passes: [entry()], now: '2030-01-17T05:01:00Z' })
    assert.equal(late.status, 1)
    assert.match(late.stderr, /blocking/)
  })

  // an advisory not on the list still fails.
  it('blocks an advisory that is not on the list', () => {
    assert.equal(run({ passes: [] }).status, 1)
  })

  // an entry that ends more than 14 days after it was added is refused.
  it('refuses an entry that ends more than 14 days after it was added', () => {
    const r = run({ passes: [entry({ ends: '2030-01-17' })] })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /14 days/)
    assert.equal(run({ passes: [entry({ added: '2030-01-02', ends: '2030-01-16' })] }).status, 0)
  })

  // an entry naming a package that ships is refused (runtime audit must stay clean).
  it('refuses an entry whose package ships', () => {
    const r = run({ passes: [entry()], runtime: audit({ picomatch: vuln('picomatch', ID) }) })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /ships/)
  })

  // an entry whose advisory has a patched release is refused.
  it('refuses an entry that has a patched release', () => {
    const r = run({ passes: [entry()], report: audit({ picomatch: vuln('picomatch', ID, { name: 'picomatch', version: '4.0.8' }) }) })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /patched/)
  })

  // an entry missing a field is refused.
  it('refuses an entry with a missing field', () => {
    for (const k of ['id', 'package', 'reason', 'added', 'ends']) {
      const e = entry(); delete e[k]
      assert.equal(run({ passes: [e] }).status, 1, k)
    }
  })

  // An entry added later than today is refused (names the entry).
  it('refuses an entry whose added date is later than today', () => {
    const r = run({ passes: [entry({ added: '2030-01-06', ends: '2030-01-10' })] })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /GHSA-fc5q-39xc-vjpf/)
    assert.match(r.stderr, /later than today/)
  })

  // A critical can never be passed, whether the entry says so or the advisory is critical.
  it('refuses an entry whose severity is not high', () => {
    const r = run({ passes: [entry({ severity: 'critical' })] })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /GHSA-fc5q-39xc-vjpf/)
    assert.match(r.stderr, /severity/)
    assert.equal(run({ passes: [entry({ severity: 'high' })] }).status, 0)
  })

  it('refuses an entry whose advisory is critical in the audit', () => {
    const v = vuln('picomatch', ID); v.via[0].severity = 'critical'
    const r = run({ passes: [entry()], report: audit({ picomatch: v }) })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /severity/)
  })

  // A package in package.json dependencies is a runtime package, even if the audit does not show it.
  it('refuses an entry whose package is a runtime dependency in package.json', () => {
    const pkgPath = save('package.json', { dependencies: { picomatch: '^4.0.0' }, devDependencies: {} })
    const r = spawnSync('node', [SCRIPT, '--from', save('r.json', audit({ picomatch: vuln('picomatch', ID) })), '--runtime-from', save('rt.json', CLEAN), '--passes', save('p.json', [entry()]), '--package', pkgPath, '--now', '2030-01-05T12:00:00Z'], { encoding: 'utf8' })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /GHSA-fc5q-39xc-vjpf/)
    assert.match(r.stderr, /runtime dependency/)
  })

  // another advisory is not covered by an entry for a different id.
  it('does not pass a different advisory on the same package', () => {
    const r = run({ passes: [entry()], report: audit({ picomatch: vuln('picomatch', 'GHSA-aaaa-bbbb-cccc') }) })
    assert.equal(r.status, 1)
  })
})
