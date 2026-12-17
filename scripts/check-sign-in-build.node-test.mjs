/**
 * node --test for scripts/check-sign-in-build.mjs. Temp dirs only.
 *   node --test scripts/check-sign-in-build.node-test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strayFiles } from './check-sign-in-build.mjs'

function built(files) {
  const dir = mkdtempSync(join(tmpdir(), 'sign-in-build-'))
  mkdirSync(join(dir, 'assets'))
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  return dir
}

describe('check-sign-in-build', () => {
  it('finds the Supabase client in an OpenID Connect build', () => {
    const dir = built({ 'assets/index.js': 'class GoTrueClient{}', 'assets/oidc.js': 'No matching state found in storage' })
    try {
      const stray = strayFiles(dir, 'oidc')
      assert.equal(stray.length, 1)
      assert.equal(stray[0].word, 'GoTrueClient')
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('finds the OpenID Connect client in a Supabase build, and passes a clean one', () => {
    const dir = built({ 'assets/index.js': 'class GoTrueClient{}', 'index.html': '<p>signinRedirectCallback</p>' })
    try {
      assert.deepEqual(strayFiles(dir, 'supabase').map((s) => s.word), ['signinRedirectCallback'])
      assert.deepEqual(strayFiles(dir, 'oidc').map((s) => s.word), ['GoTrueClient'])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
