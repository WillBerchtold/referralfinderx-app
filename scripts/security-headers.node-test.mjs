/**
 * node --test for scripts/security-headers.mjs. Temp dirs only, no network.
 *   node --test scripts/security-headers.node-test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCsp, headersFile, hostsFrom, inlineScriptHashes, originOf, tilesOrigin } from './security-headers.mjs'

const SCRIPT = fileURLToPath(new URL('./security-headers.mjs', import.meta.url))
const directive = (csp, name) => csp.split('; ').find((d) => d.startsWith(`${name} `))

describe('hosts', () => {
  it('defaults to local services when nothing is set', () => {
    assert.deepEqual(hostsFrom({}).connect, ["'self'", 'http://localhost:8000', 'http://localhost:54321', 'ws://localhost:54321'])
    assert.deepEqual(hostsFrom({ CSP_SELF_ONLY: '1', VITE_MAP_TILES_URL: '/map/us.pmtiles' }).connect, ["'self'"])
  })

  it('reads the API and sign-in hosts from the build variables, as origins', () => {
    const { connect } = hostsFrom({ VITE_API_URL: 'https://api.example.org/v1', VITE_SUPABASE_URL: 'https://auth.example.org' })
    assert.deepEqual(connect, ["'self'", 'https://api.example.org', 'https://auth.example.org', 'wss://auth.example.org'])
  })

  it('allows the OpenID Connect issuer, as its origin only, and nothing of Supabase in that build', () => {
    const { connect } = hostsFrom({
      VITE_AUTH_PROVIDER: 'oidc',
      VITE_API_URL: 'https://api.example.org',
      VITE_OIDC_ISSUER: 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000001/v2.0',
      VITE_SUPABASE_URL: 'https://auth.example.org',
    })
    assert.deepEqual(connect, ["'self'", 'https://api.example.org', 'https://login.microsoftonline.com'])
  })

  it('refuses an OpenID Connect build without its issuer, or with a wildcard one', () => {
    assert.throws(() => hostsFrom({ VITE_AUTH_PROVIDER: 'oidc' }), /VITE_OIDC_ISSUER/)
    assert.throws(() => hostsFrom({ VITE_AUTH_PROVIDER: 'oidc', VITE_OIDC_ISSUER: 'https://*.example.org' }), /wildcard/)
  })

  it('adds extra origins once each', () => {
    const { connect } = hostsFrom({ CSP_CONNECT_EXTRA: 'https://tiles.example.org  https://tiles.example.org' })
    assert.equal(connect.filter((c) => c === 'https://tiles.example.org').length, 1)
  })

  it('refuses a wildcard, a non-URL and a non-http scheme', () => {
    assert.throws(() => hostsFrom({ VITE_API_URL: 'https://*.example.org' }), /wildcard/)
    assert.throws(() => hostsFrom({ VITE_SUPABASE_URL: 'not a url' }), /not a URL/)
    assert.ok(originOf('X', 'ftp://example.org') instanceof Error)
  })
})

describe('the map', () => {
  it('adds the tile file’s origin to connect-src when it is a full URL, once', () => {
    const { connect } = hostsFrom({ VITE_MAP_TILES_URL: 'https://tiles.example.org/maps/sample.pmtiles', CSP_CONNECT_EXTRA: 'https://tiles.example.org' })
    assert.equal(connect.filter((c) => c === 'https://tiles.example.org').length, 1)
  })

  it('adds nothing for a path on this site or an empty setting', () => {
    const base = hostsFrom({}).connect
    assert.deepEqual(hostsFrom({ VITE_MAP_TILES_URL: '/map/sample.pmtiles' }).connect, base)
    assert.deepEqual(hostsFrom({ VITE_MAP_TILES_URL: '  ' }).connect, base)
    assert.equal(tilesOrigin('/map/sample.pmtiles'), null)
  })

  it('refuses a wildcard, a protocol-relative address and a non-http scheme for the tiles', () => {
    assert.throws(() => hostsFrom({ VITE_MAP_TILES_URL: 'https://*.example.org/a.pmtiles' }), /VITE_MAP_TILES_URL.*wildcard/)
    assert.throws(() => hostsFrom({ VITE_MAP_TILES_URL: '//tiles.example.org/a.pmtiles' }), /VITE_MAP_TILES_URL/)
    assert.throws(() => hostsFrom({ VITE_MAP_TILES_URL: 'pmtiles://tiles.example.org/a.pmtiles' }), /VITE_MAP_TILES_URL/)
  })

  it('lets workers come from our own origin only, and blob: only for images', () => {
    const csp = buildCsp(hostsFrom({}), [])
    assert.equal(directive(csp, 'worker-src'), "worker-src 'self'")
    assert.equal(directive(csp, 'img-src'), "img-src 'self' data: blob:")
    assert.ok(!directive(csp, 'script-src').includes('blob:'))
    assert.ok(!directive(csp, 'default-src').includes('blob:'))
  })
})

describe('the policy', () => {
  const hashes = inlineScriptHashes('<script>boot()</script><p></p><script>\r\nmore()\r\n</script>')

  it('hashes each inline script, with CRLF read as LF', () => {
    assert.equal(hashes.length, 2)
    assert.deepEqual(inlineScriptHashes('<script>\nmore()\n</script>')[0], hashes[1])
    assert.match(hashes[0], /^'sha256-[A-Za-z0-9+/]+=*'$/)
  })

  it('never allows inline or eval script', () => {
    const csp = buildCsp(hostsFrom({}), hashes)
    assert.doesNotMatch(directive(csp, 'script-src'), /unsafe-inline|unsafe-eval|strict-dynamic/)
    assert.equal(directive(csp, 'style-src'), "style-src 'self'")
  })

  it('locks framing, plugins, base and forms', () => {
    const csp = buildCsp(hostsFrom({}), [])
    for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'"]) {
      assert.ok(csp.includes(d), d)
    }
  })

  it('allows the captcha only when a site key is set', () => {
    const off = buildCsp(hostsFrom({}), [])
    const on = buildCsp(hostsFrom({ VITE_TURNSTILE_SITE_KEY: 'x' }), [])
    assert.doesNotMatch(off, /challenges\.cloudflare\.com/)
    assert.equal(directive(off, 'frame-src'), "frame-src 'none'")
    assert.match(directive(on, 'script-src'), /https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\//)
    assert.equal(directive(on, 'frame-src'), 'frame-src https://challenges.cloudflare.com')
  })

  it('lets the same site frame the app only with FRAME_SAME_SITE=1', () => {
    const off = buildCsp(hostsFrom({}), [])
    assert.equal(directive(off, 'frame-ancestors'), "frame-ancestors 'none'")
    assert.match(headersFile(off), /^ {2}X-Frame-Options: DENY$/m)
    const hosts = hostsFrom({ FRAME_SAME_SITE: '1' })
    const on = buildCsp(hosts, [])
    assert.equal(directive(on, 'frame-ancestors'), "frame-ancestors 'self'")
    assert.equal(directive(on, 'frame-src'), "frame-src 'none'")
    const file = headersFile(on, { frameSelf: hosts.frameSelf })
    assert.match(file, /^ {2}X-Frame-Options: SAMEORIGIN$/m)
    assert.doesNotMatch(file, /DENY/)
  })

  it('writes one block for every path, lifts noindex on /sign-in and caches /assets for good', () => {
    const file = headersFile("default-src 'self'")
    assert.match(file, /^\/\*\n {2}Content-Security-Policy: default-src 'self'\n/m)
    assert.match(file, /^ {2}X-Robots-Tag: noindex$/m)
    assert.match(file, /^\/sign-in\n {2}! X-Robots-Tag$/m)
    assert.match(file, /^\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable$/m)
    for (const line of file.split('\n')) assert.ok(line.length < 2000)
  })
})

describe('the command', () => {
  it('writes dist/_headers from the built index.html and the env', () => {
    const dir = mkdtempSync(join(tmpdir(), 'headers-'))
    try {
      writeFileSync(join(dir, 'index.html'), '<html><script>boot()</script></html>')
      const env = { PATH: process.env.PATH, VITE_API_URL: 'https://api.example.org' }
      execFileSync(process.execPath, [SCRIPT, dir], { env })
      const file = readFileSync(join(dir, '_headers'), 'utf8')
      assert.match(file, /connect-src 'self' https:\/\/api\.example\.org http:\/\/localhost:54321/)
      assert.ok(file.includes(inlineScriptHashes('<script>boot()</script>')[0]))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails on a bad value and on a missing build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'headers-'))
    try {
      const run = (env) => {
        try {
          execFileSync(process.execPath, [SCRIPT, dir], { env: { PATH: process.env.PATH, ...env }, stdio: 'pipe' })
          return 0
        } catch (err) {
          return err.status
        }
      }
      assert.equal(run({}), 2)
      writeFileSync(join(dir, 'index.html'), '<html></html>')
      assert.equal(run({ VITE_API_URL: 'https://*.example.org' }), 1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
