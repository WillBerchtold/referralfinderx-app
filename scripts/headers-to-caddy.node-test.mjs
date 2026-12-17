/**
 * node --test for scripts/headers-to-caddy.mjs. No network.
 *   node --test scripts/headers-to-caddy.node-test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { caddySnippet, parseHeaders } from './headers-to-caddy.mjs'
import { buildCsp, headersFile, hostsFrom } from './security-headers.mjs'

describe('headers-to-caddy', () => {
  it('turns every block of the real _headers file into the snippet, in order', () => {
    const csp = buildCsp(hostsFrom({ VITE_API_URL: 'https://referrals.example.org/api', VITE_AUTH_PROVIDER: 'oidc',
      VITE_OIDC_ISSUER: 'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0' }), [])
    const blocks = parseHeaders(headersFile(csp))
    assert.deepEqual(blocks.map((b) => b.path), ['/*', '/sign-in', '/assets/*'])
    const snippet = caddySnippet(blocks)
    assert.match(snippet, /^\(rfx_headers\) \{$/m)
    assert.ok(snippet.includes(`\t\tContent-Security-Policy "${csp}"`))
    assert.match(snippet, /\t@rfx_headers_1 path \/sign-in\n\theader @rfx_headers_1 \{\n\t\t-X-Robots-Tag\n\t\}/)
    assert.match(snippet, /\t@rfx_headers_2 path \/assets\/\*\n\theader @rfx_headers_2 \{\n\t\tCache-Control "public, max-age=31536000, immutable"/)
    assert.ok(snippet.indexOf('X-Robots-Tag "noindex"') < snippet.indexOf('-X-Robots-Tag'))
  })

  it('keeps a value with double quotes whole', () => {
    const snippet = caddySnippet(parseHeaders('/*\n  Clear-Site-Data: "cache"\n'))
    assert.ok(snippet.includes('\t\tClear-Site-Data `"cache"`'))
  })

  it('refuses a line it cannot read', () => {
    assert.throws(() => parseHeaders('  X-A: b\n'), /before any path/)
    assert.throws(() => parseHeaders('/*\n  not a header\n'), /Name: value/)
    assert.throws(() => parseHeaders('assets\n'), /start with \//)
  })
})
