import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findSample, sampleMarkers } from './check-no-sample.mjs'

test('a build with an invented office name fails; one without passes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'no-sample-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'assets', 'app.js'), 'const a = 1')
  assert.deepEqual(findSample(dir), [])
  writeFileSync(join(dir, 'assets', 'more.js'), `const n = ${JSON.stringify(sampleMarkers()[0])}`)
  assert.equal(findSample(dir).length, 1)
})
