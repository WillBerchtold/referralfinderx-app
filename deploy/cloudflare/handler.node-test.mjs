import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAP_CACHE, MAP_PATH, basePathOf, createHandler, parseHeaders, rangeOf } from './handler.mjs'

const SITE = `# generated
/*
  Content-Security-Policy: default-src 'self'
  X-Frame-Options: DENY
  X-Robots-Tag: noindex

/sign-in
  ! X-Robots-Tag

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`
const BYTES = new TextEncoder().encode('0123456789')

function env(extra = {}) {
  const asked = []
  return {
    asked,
    // One built file; any other address answers with the app's page, as Cloudflare's single-page setting does.
    ASSETS: { fetch: async (r) => {
      const { pathname } = new URL(r.url)
      return new Response('<html>' + pathname, { headers: { 'Content-Type': pathname === '/assets/app.js' ? 'text/javascript' : 'text/html' } })
    } },
    MAP: {
      head: async (key) => { asked.push(['head', key]); return key === 'us.pmtiles' ? { size: 10, httpEtag: '"v1"', uploaded: new Date(0) } : null },
      get: async (key, opts) => {
        asked.push(['get', key, opts])
        if (key !== 'us.pmtiles') return null
        const r = opts?.range
        return { body: new Blob([r ? BYTES.slice(r.offset, r.offset + r.length) : BYTES]).stream() }
      },
    },
    MAP_KEY: 'us.pmtiles',
    ...extra,
  }
}
const site = createHandler({ siteHeaders: SITE })
const get = (path, init, e = env()) => site.fetch(new Request('https://demo.test' + path, init), e)

test('reads a _headers file', () => {
  const rules = parseHeaders(SITE)
  assert.equal(rules.length, 3)
  assert.deepEqual(rules[1], { pattern: '/sign-in', set: [], drop: ['X-Robots-Tag'] })
})

test('byte ranges: a span, an open end, a suffix, and what cannot be served', () => {
  assert.deepEqual(rangeOf('bytes=0-3', 10), { offset: 0, length: 4 })
  assert.deepEqual(rangeOf('bytes=7-', 10), { offset: 7, length: 3 })
  assert.deepEqual(rangeOf('bytes=-2', 10), { offset: 8, length: 2 })
  assert.deepEqual(rangeOf('bytes=5-99', 10), { offset: 5, length: 5 })
  assert.equal(rangeOf('bytes=10-', 10), 'unsatisfiable')
  assert.equal(rangeOf('bytes=0-1,4-5', 10), 'unsatisfiable')
  assert.equal(rangeOf(null, 10), null)
})

test('the map: a range is 206 with its bytes, ETag and long caching', async () => {
  const r = await get(MAP_PATH, { headers: { Range: 'bytes=2-5' } })
  assert.equal(r.status, 206)
  assert.equal(await r.text(), '2345')
  assert.equal(r.headers.get('Content-Range'), 'bytes 2-5/10')
  assert.equal(r.headers.get('Content-Length'), '4')
  assert.equal(r.headers.get('ETag'), '"v1"')
  assert.equal(r.headers.get('Accept-Ranges'), 'bytes')
  assert.equal(r.headers.get('Cache-Control'), MAP_CACHE)
  assert.equal(r.headers.get('X-Frame-Options'), 'DENY')
})

test('the map: whole file, HEAD, a fresh copy, a range past the end, a changed file', async () => {
  const whole = await get(MAP_PATH)
  assert.equal(whole.status, 200)
  assert.equal(await whole.text(), '0123456789')
  const head = await get(MAP_PATH, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('Content-Length'), '10')
  assert.equal(await head.text(), '')
  assert.equal((await get(MAP_PATH, { headers: { 'If-None-Match': '"v1"' } })).status, 304)
  const past = await get(MAP_PATH, { headers: { Range: 'bytes=20-30' } })
  assert.equal(past.status, 416)
  assert.equal(past.headers.get('Content-Range'), 'bytes */10')
  const changed = await get(MAP_PATH, { headers: { Range: 'bytes=0-1', 'If-Range': '"v0"' } })
  assert.equal(changed.status, 200)
})

test('only GET and HEAD; only the one map object leaves the bucket', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
    const r = await get(MAP_PATH, { method })
    assert.equal(r.status, 405)
    assert.equal(r.headers.get('Allow'), 'GET, HEAD')
  }
  const e = env()
  const other = await get('/map/other.pmtiles', undefined, e)
  assert.equal(other.status, 404)
  assert.ok(e.asked.every(([, key]) => key === 'us.pmtiles'))
  const none = await get(MAP_PATH, undefined, env({ MAP_KEY: '' }))
  assert.equal(none.status, 404)
})

test('the site: security headers, cached assets, and noindex by the setting', async () => {
  const page = await get('/tickets')
  assert.equal(page.headers.get('Content-Security-Policy'), "default-src 'self'")
  assert.equal(page.headers.get('X-Robots-Tag'), 'noindex, nofollow')
  const asset = await get('/assets/app.js')
  assert.equal(asset.headers.get('Cache-Control'), 'public, max-age=31536000, immutable')
  const open = await get('/', undefined, env({ NOINDEX: '0' }))
  assert.equal(open.headers.get('X-Robots-Tag'), null)
  assert.equal((await get('/sign-in')).headers.get('X-Robots-Tag'), 'noindex, nofollow')
})

test('a missing file is a 404 nobody keeps, never the page in its place', async () => {
  for (const path of ['/assets/gone-abc123.js', '/map/places/borders/nope.json', '/logo.svg']) {
    const r = await get(path)
    assert.equal(r.status, 404, path)
    assert.equal(r.headers.get('Cache-Control'), 'no-store')
  }
  assert.equal((await get('/offices/12')).status, 200)
})

test('under a base path: /map/… is read at the root of the files, anything else is missing', async () => {
  const e = env({ BASE_PATH: '/map/' })
  const page = await get('/map/tickets', undefined, e)
  assert.equal(page.status, 200)
  assert.equal(await page.text(), '<html>/tickets')
  assert.equal(page.headers.get('Content-Security-Policy'), "default-src 'self'")
  const asset = await get('/map/assets/app.js', undefined, e)
  assert.equal(asset.headers.get('Cache-Control'), 'public, max-age=31536000, immutable')
  const tiles = await get('/map' + MAP_PATH, { headers: { Range: 'bytes=0-3' } }, e)
  assert.equal(tiles.status, 206)
  assert.equal(await tiles.text(), '0123')
  assert.equal((await get(MAP_PATH, undefined, e)).headers.get('Accept-Ranges'), null, 'the map file is under the base path only')
  assert.equal((await get('/tickets', undefined, e)).status, 404)
  const bare = await get('/map?embed=1', undefined, e)
  assert.equal(bare.status, 301)
  assert.equal(bare.headers.get('Location'), '/map/?embed=1')
})

test('the base path setting: "/" or one path like /map/, nothing else', () => {
  assert.equal(basePathOf(undefined), '/')
  assert.equal(basePathOf(''), '/')
  assert.equal(basePathOf('/map/'), '/map/')
  for (const bad of ['map', '/map', 'map/', '/Map/', '/../', '//x/']) assert.throws(() => basePathOf(bad), /BASE_PATH/, bad)
})
