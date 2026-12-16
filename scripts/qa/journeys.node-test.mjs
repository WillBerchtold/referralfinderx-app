// node --test scripts/qa/journeys.node-test.mjs  (no browser, no dependencies)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { distFileFor, liveSafeProblems, parseSize, renderReport, selectorFor, stepApplies, validateJourneys } from './journeys.mjs'

test('sizes: phone below 768 wide', () => {
  assert.deepEqual(parseSize('390x844'), { w: 390, h: 844, tag: '390x844', phone: true })
  assert.equal(parseSize('1280x960').phone, false)
  assert.throws(() => parseSize('390'))
})

test('selectors: role+name, name, text, css; nothing else', () => {
  assert.equal(selectorFor({ role: 'button', name: 'Copy fax' }), '::-p-aria([name="Copy fax"][role="button"])')
  assert.equal(selectorFor({ name: 'Specialty' }), '::-p-aria(Specialty)')
  assert.equal(selectorFor({ text: '73 offices' }), '::-p-text(73 offices)')
  assert.equal(selectorFor({ css: '[data-qa=x]' }), '[data-qa=x]')
  assert.throws(() => selectorFor({}))
})

test('steps limited to phone or desktop', () => {
  const phone = parseSize('390x844'); const desk = parseSize('1280x960')
  assert.equal(stepApplies({ only: 'phone' }, phone), true)
  assert.equal(stepApplies({ only: 'phone' }, desk), false)
  assert.equal(stepApplies({ only: 'desktop' }, desk), true)
  assert.equal(stepApplies({}, phone), true)
})

test('dist files: assets served, routes fall back to index.html, no climbing out', () => {
  const d = mkdtempSync(join(tmpdir(), 'qa-dist-'))
  writeFileSync(join(d, 'index.html'), '<html>')
  mkdirSync(join(d, 'assets'))
  writeFileSync(join(d, 'assets', 'a.js'), '1')
  assert.equal(distFileFor(d, 'http://qa.localhost/assets/a.js'), join(d, 'assets', 'a.js'))
  assert.equal(distFileFor(d, 'http://qa.localhost/ui-shell?role=owner'), join(d, 'index.html'))
  assert.equal(distFileFor(d, 'http://qa.localhost/assets/'), join(d, 'index.html'))
  // The URL parser folds a bare %2e%2e segment away (it stays inside the build); an encoded slash survives it.
  assert.equal(distFileFor(d, 'http://qa.localhost/%2e%2e/etc/passwd'), join(d, 'index.html'))
  assert.equal(distFileFor(d, 'http://qa.localhost/assets/..%2f..%2fetc%2fpasswd'), null)
  assert.equal(distFileFor(d, 'http://qa.localhost/bad%E0%A4%A'), null)
  assert.equal(distFileFor(d, 'http://qa.localhost/a%00b'), null)
})

test('journey spec: ids, one action per step, plain words required', () => {
  assert.deepEqual(validateJourneys({ journeys: [{ id: 'J01', name: 'x', start: '/ui-shell', steps: [{ expect: { text: 'a' }, says: 'see a' }] }] }), [])
  const p = validateJourneys({ journeys: [
    { id: 'J1', name: 'x', start: 'ui', steps: [{ click: { text: 'a' }, expect: { text: 'b' } }] },
    { id: 'J02', name: '', start: '/x', steps: [] },
  ] })
  assert.ok(p.some((s) => s.includes('bad id J1')))
  assert.ok(p.some((s) => s.includes('start must be a path')))
  assert.ok(p.some((s) => s.includes('exactly one of')))
  assert.ok(p.some((s) => s.includes('"says"')))
  assert.ok(p.some((s) => s.includes('J02: no name')))
  assert.ok(p.some((s) => s.includes('J02: no steps')))
})

test('the shipped journey files are valid', () => {
  for (const f of ['journeys.json', 'live.json', 'stack.json']) {
    const spec = JSON.parse(readFileSync(new URL(`./${f}`, import.meta.url), 'utf8'))
    assert.deepEqual(validateJourneys(spec), [], f)
  }
})

test('report: first line is the verdict, one line per failure', () => {
  const ok = { id: 'J01', name: 'Sign in', size: '390x844', ok: true }
  const bad = { id: 'J02', name: 'Search', size: '1280x960', ok: false, failedStep: { n: 3, says: 'pick Cardiology', why: 'not found within 10 s', shot: '/s/03-FAIL.png' } }
  const pass = renderReport({ label: 'release head', head: 'abc123', runs: [ok], blocked: [], startedAt: 't' })
  assert.match(pass.split('\n')[0], /^PASS: 1 of 1 journeys/)
  const fail = renderReport({ label: 'release head', runs: [ok, bad], blocked: ['https://x.example/'], startedAt: 't' })
  const lines = fail.split('\n')
  assert.match(lines[0], /^FAIL: 1 of 2 journeys broke/)
  assert.ok(lines.some((l) => l.startsWith('- J02 Search, 1280x960: step 3 "pick Cardiology": not found')))
  assert.ok(lines.some((l) => l.startsWith('- Network: 1 request')))
})

test('live specs: nothing typed, no sign-in; the shipped live.json is safe', () => {
  const live = JSON.parse(readFileSync(new URL('./live.json', import.meta.url), 'utf8'))
  assert.deepEqual(liveSafeProblems(live), [])
  const stack = JSON.parse(readFileSync(new URL('./stack.json', import.meta.url), 'utf8'))
  assert.ok(liveSafeProblems(stack).length > 0)
  assert.ok(validateJourneys({ journeys: [{ id: 'J01', name: 'x', start: '/', steps: [{ type: { css: 'input' }, says: 'type nothing' }] }] })
    .some((s) => s.includes('needs "text" or "env"')))
})

test('report: no runs, or a refused request, is never a PASS', () => {
  assert.match(renderReport({ label: 'x', runs: [], blocked: [] }).split('\n')[0], /^FAIL: no journey ran/)
  const ok = { id: 'J01', name: 'a', size: '390x844', ok: true }
  assert.match(renderReport({ label: 'x', runs: [ok], blocked: ['https://x.example/'] }).split('\n')[0], /^FAIL: every journey passed, but 1 request/)
})

test('fixture build: the committed fixture is fictional and complete; anything else is refused', async () => {
  const { fixtureProblems, loadFixture, NAMES, FIXTURE } = await import('./build-fixture.mjs')
  const fx = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  assert.deepEqual(fixtureProblems(fx), [])
  assert.deepEqual(Object.keys(loadFixture()), NAMES)
  assert.ok(fixtureProblems({ ...fx, VITE_API_URL: 'https://api.example.com' }).some((p) => p.includes('.example')))
  assert.ok(fixtureProblems({ ...fx, VITE_SUPABASE_ANON_KEY: 'eyJhbGciOi' }).some((p) => p.includes('qa-fixture-')))
  assert.ok(fixtureProblems({ ...fx, VITE_EXTRA: 'x' }).some((p) => p.includes('not a value')))
  const { VITE_API_URL: _drop, ...missing } = fx
  assert.ok(fixtureProblems(missing).some((p) => p.includes('missing')))
  assert.throws(() => loadFixture(join(mkdtempSync(join(tmpdir(), 'qa-fx-')), 'none.json')), /missing/)
  const bad = join(mkdtempSync(join(tmpdir(), 'qa-fx-')), 'bad.json'); writeFileSync(bad, '{not json')
  assert.throws(() => loadFixture(bad), SyntaxError)
  for (const v of ['http://api.qa-fixture.example', 'file://x.example/', 'https://u:p@api.qa-fixture.example', 'https://evil.invalid/.example'])
    assert.ok(fixtureProblems({ ...fx, VITE_API_URL: v }).length, v)
})

test('fixture build: only a new, empty or self-made folder may be emptied', async () => {
  const { outDirProblem, MARKER } = await import('./build-fixture.mjs')
  const d = mkdtempSync(join(tmpdir(), 'qa-fx-od-'))
  assert.equal(outDirProblem(join(d, 'new')), '')
  assert.equal(outDirProblem(d), '')
  writeFileSync(join(d, 'work.txt'), 'x')
  assert.match(outDirProblem(d), /not made by this build/)
  writeFileSync(join(d, MARKER), '')
  assert.equal(outDirProblem(d), '')
  assert.match(outDirProblem(join(import.meta.dirname, '../..')), /not made by this build/)
  assert.match(outDirProblem(join(import.meta.dirname, '../..').toUpperCase()), /not made by this build|cannot read|not a folder/)
})

test('fixture build: usage errors and a folder it did not make exit 2 before any build', async () => {
  const { spawnSync } = await import('node:child_process')
  const script = join(import.meta.dirname, 'build-fixture.mjs')
  const full = mkdtempSync(join(tmpdir(), 'qa-fx-out-')); writeFileSync(join(full, 'keep.txt'), 'x')
  const file = join(full, 'keep.txt')
  for (const args of [[], ['--outDir'], ['--outDir', '--x'], ['--outDir', full], ['--outDir', full + '/'], ['--outDir', file]]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
    assert.equal(r.status, 2, args.join(' '))
  }
})
