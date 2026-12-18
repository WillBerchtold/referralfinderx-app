import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EDGE_RANGE_LIMIT, MAP_CACHE, MAP_CACHE_VERSIONED, MAP_PATH, basePathOf, createHandler, parseHeaders, rangeOf, versionedPath } from './handler.mjs'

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

/** A stand-in for Cloudflare's edge cache: entries by URL; refuses a 206 and a key with a Range header, as the real one does. */
function fakeCaches() {
  const store = new Map()
  const log = []
  return {
    store, log,
    default: {
      async match(req) {
        log.push(['match', req.url])
        const r = store.get(req.url)
        return r ? new Response(r.body, { status: r.status, headers: r.headers }) : undefined
      },
      async put(req, res) {
        if (res.status === 206) throw new TypeError('206 cannot be cached')
        assert.equal(req.headers.get('Range'), null, 'a cache key never carries a Range header')
        const body = new Uint8Array(await res.arrayBuffer())
        store.set(req.url, { body, status: res.status, headers: res.headers })
        log.push(['put', req.url])
      },
    },
  }
}
function ctx() {
  const pending = []
  return { pending, waitUntil: (p) => pending.push(p), done: () => Promise.all(pending) }
}

test('edge cache: a range is read from the bucket once, then from the cache, as a correct 206', async () => {
  const caches = fakeCaches()
  const edged = createHandler({ siteHeaders: SITE, caches })
  const e = env()
  const c1 = ctx()
  const miss = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=2-5' } }), e, c1)
  assert.equal(miss.status, 206)
  assert.equal(miss.headers.get('X-Map-Cache'), 'miss')
  assert.equal(await miss.text(), '2345')
  await c1.done()
  assert.equal(e.asked.filter(([k]) => k === 'get').length, 1)
  assert.equal(e.asked.filter(([k]) => k === 'head').length, 1)

  const c2 = ctx()
  const hit = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=2-5' } }), e, c2)
  await c2.done()
  assert.equal(hit.status, 206)
  assert.equal(hit.headers.get('X-Map-Cache'), 'hit')
  assert.equal(await hit.text(), '2345')
  assert.equal(hit.headers.get('Content-Range'), 'bytes 2-5/10')
  assert.equal(hit.headers.get('Content-Length'), '4')
  assert.equal(hit.headers.get('ETag'), '"v1"')
  assert.equal(hit.headers.get('Cache-Control'), MAP_CACHE)
  assert.equal(hit.headers.get('X-Frame-Options'), 'DENY')
  assert.equal(e.asked.filter(([k]) => k === 'get').length, 1, 'the second read never reaches the bucket')
  assert.equal(e.asked.filter(([k]) => k === 'head').length, 1, 'the size and ETag are remembered')

  // Another range is its own entry.
  const other = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-1' } }), e, ctx())
  assert.equal(other.headers.get('X-Map-Cache'), 'miss')
  assert.equal(await other.text(), '01')
})

test('edge cache: a fresh isolate takes the size and ETag from the cache, not the bucket', async () => {
  const caches = fakeCaches()
  const c1 = ctx()
  await (await createHandler({ caches }).fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3' } }), env(), c1)).text()
  await c1.done()
  const e = env()
  const r = await createHandler({ caches }).fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3' } }), e, ctx())
  assert.equal(r.headers.get('X-Map-Cache'), 'hit')
  assert.equal(await r.text(), '0123')
  assert.deepEqual(e.asked, [])
})

test('edge cache: ETag checks still hold; whole file, HEAD and a new map object skip or miss it', async () => {
  const caches = fakeCaches()
  const edged = createHandler({ caches })
  const e = env()
  const c = ctx()
  await (await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3' } }), e, c)).text()
  await c.done()
  const fresh = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3', 'If-None-Match': '"v1"' } }), e, ctx())
  assert.equal(fresh.status, 304)
  const changed = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3', 'If-Range': '"v0"' } }), e, ctx())
  assert.equal(changed.status, 200)
  assert.equal(await changed.text(), '0123456789')
  const same = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=0-3', 'If-Range': '"v1"' } }), e, ctx())
  assert.equal(same.status, 206)
  assert.equal(same.headers.get('X-Map-Cache'), 'hit')
  const head = await edged.fetch(new Request('https://demo.test' + MAP_PATH, { method: 'HEAD', headers: { Range: 'bytes=0-3' } }), e, ctx())
  assert.equal(head.status, 206)
  assert.equal(head.headers.get('X-Map-Cache'), null)
  const rangeKeys = () => [...caches.store.keys()].filter(k => k.includes('/range/'))
  assert.equal(rangeKeys().length, 1, 'the whole file is never kept')
  assert.ok(rangeKeys()[0].includes(encodeURIComponent('us.pmtiles')))
  assert.ok(EDGE_RANGE_LIMIT >= 1024 * 1024)
})

test('edge cache: a failed cache write still answers the reader', async () => {
  const broken = { default: { match: async () => undefined, put: async () => { throw new Error('cache down') } } }
  const c = ctx()
  const r = await createHandler({ caches: broken }).fetch(new Request('https://demo.test' + MAP_PATH, { headers: { Range: 'bytes=1-2' } }), env(), c)
  assert.equal(await r.text(), '12')
  await c.done()
})

test('the map at its own object name is cached for good; a name that is not a map file is not served', async () => {
  assert.equal(versionedPath('us50-20261216.pmtiles'), '/map/us50-20261216.pmtiles')
  assert.equal(versionedPath('../x.pmtiles'), null)
  assert.equal(versionedPath('us50.json'), null)
  assert.equal(versionedPath(''), null)
  const bucket = env().MAP
  const e = env({ MAP_KEY: 'us50-20261216.pmtiles', MAP: { head: async () => ({ size: 10, httpEtag: '"v2"' }), get: bucket.get.bind(null, 'us.pmtiles') } })
  const r = await get('/map/us50-20261216.pmtiles', { headers: { Range: 'bytes=0-1' } }, e)
  assert.equal(r.status, 206)
  assert.equal(r.headers.get('Cache-Control'), MAP_CACHE_VERSIONED)
  assert.match(MAP_CACHE_VERSIONED, /immutable/)
  const plain = await get(MAP_PATH, { headers: { Range: 'bytes=0-1' } }, e)
  assert.equal(plain.headers.get('Cache-Control'), MAP_CACHE)
  assert.equal((await get('/map/us50-20261215.pmtiles', undefined, e)).status, 404)
})
