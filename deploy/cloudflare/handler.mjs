/**
 * The demo's Worker, apart from its bindings so it can be tested: the built
 * site from the static assets, and the map file from a storage bucket at
 * MAP_PATH on the same address. Only GET and HEAD are answered, and the
 * bucket gives out the one map file and nothing else.
 */

/** Where the app reads the map (VITE_MAP_TILES_URL in .env.demo). */
export const MAP_PATH = '/map/us.pmtiles'

/** The map file's caching: a week, then checked against its ETag. A new map is a new object (MAP_KEY). */
export const MAP_CACHE = 'public, max-age=604800'

/**
 * The rules of a `_headers` file (scripts/security-headers.mjs writes the
 * app's): a path pattern line, then indented `Name: value` lines, or
 * `! Name` to drop one the pattern above set.
 */
export function parseHeaders(text) {
  const rules = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line || line.trimStart().startsWith('#')) continue
    if (!/^\s/.test(line)) { rules.push({ pattern: line.trim(), set: [], drop: [] }); continue }
    const rule = rules[rules.length - 1]
    if (!rule) continue
    const body = line.trim()
    if (body.startsWith('!')) rule.drop.push(body.slice(1).trim())
    else {
      const at = body.indexOf(':')
      if (at > 0) rule.set.push([body.slice(0, at).trim(), body.slice(at + 1).trim()])
    }
  }
  return rules
}

function matches(pattern, path) {
  if (pattern.endsWith('*')) return path.startsWith(pattern.slice(0, -1))
  return path === pattern
}

/** Applies the rules for `path` to `headers`, in file order. */
export function applyRules(rules, path, headers) {
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue
    for (const [name, value] of rule.set) headers.set(name, value)
    for (const name of rule.drop) headers.delete(name)
  }
}

/**
 * One `Range` header against a file of `size` bytes: `{ offset, length }`,
 * 'unsatisfiable', or null to send the whole file. Several ranges at once
 * are refused: the map never asks for them, and the answer to one would be
 * the whole file.
 */
export function rangeOf(header, size) {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return 'unsatisfiable'
  if (m[1] === '') {
    const suffix = Math.min(Number(m[2]), size)
    return suffix > 0 ? { offset: size - suffix, length: suffix } : 'unsatisfiable'
  }
  const start = Number(m[1])
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size || end < start) return 'unsatisfiable'
  return { offset: start, length: end - start + 1 }
}

/** True for an address that names a file (a built asset, a map or place file), not a page. */
export function isFile(path) {
  return /^\/(assets|map)\//.test(path) || (/\.[a-z0-9]{2,6}$/i.test(path) && !path.endsWith('.html'))
}

async function mapFile(request, env) {
  const key = env.MAP_KEY
  const head = key ? await env.MAP.head(key) : null
  if (!head) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const etag = head.httpEtag
  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': MAP_CACHE,
    ETag: etag,
  })
  if (head.uploaded) headers.set('Last-Modified', new Date(head.uploaded).toUTCString())
  const none = request.headers.get('If-None-Match')
  if (none && none.split(',').some(t => t.trim() === etag || t.trim() === '*')) return new Response(null, { status: 304, headers })
  // A range asked against another version of the file gets the whole file (If-Range).
  const ifRange = request.headers.get('If-Range')
  const range = ifRange && ifRange !== etag ? null : rangeOf(request.headers.get('Range'), head.size)
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${head.size}`)
    return new Response(null, { status: 416, headers })
  }
  const length = range ? range.length : head.size
  headers.set('Content-Length', String(length))
  if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`)
  const status = range ? 206 : 200
  if (request.method === 'HEAD') return new Response(null, { status, headers })
  const object = await env.MAP.get(key, range ? { range } : undefined)
  if (!object) return new Response('Not found', { status: 404 })
  return new Response(object.body, { status, headers })
}

/**
 * The base path the demo was built for (`BASE_PATH`, "/" by default): "/" or
 * one path such as "/map/". Anything else is refused, so a mistyped setting
 * fails loudly rather than serving the wrong files.
 */
export function basePathOf(value) {
  const v = (value ?? '').trim()
  if (!v || v === '/') return '/'
  if (!/^\/(?:[a-z0-9-]+\/)+$/.test(v)) throw new Error(`BASE_PATH must look like /map/: ${v}`)
  return v
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

/**
 * The Worker. `siteHeaders`: the build's `_headers` text, applied to every
 * answer (the app's security headers). `NOINDEX` ("1" by default) keeps the
 * whole site out of search engines; "0" lets them in. `BASE_PATH` ("/" by
 * default) is the path the demo was built for: under "/map/", another site
 * passes it every address under /map/ unchanged, and this Worker reads each
 * one as the same address at the root of its files.
 */
export function createHandler({ siteHeaders = '' } = {}) {
  const rules = parseHeaders(siteHeaders)
  return {
    async fetch(request, env) {
      const url = new URL(request.url)
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' } })
      }
      const base = basePathOf(env.BASE_PATH)
      let path = url.pathname
      if (base !== '/') {
        const root = base.slice(0, -1)
        if (path === root) return new Response(null, { status: 301, headers: { Location: base + url.search, 'Cache-Control': 'no-store' } })
        if (!path.startsWith(base)) return notFound()
        path = path.slice(root.length)
        request = new Request(new URL(path + url.search, url), request)
      }
      const answer = path === MAP_PATH ? await mapFile(request, env) : await env.ASSETS.fetch(request)
      // Any address opens the app, but a file that is not there is missing: the
      // page in its place would be kept for a year under /assets/.
      if (isFile(path) && (answer.headers.get('Content-Type') ?? '').startsWith('text/html')) return notFound()
      const headers = new Headers(answer.headers)
      applyRules(rules, path, headers)
      // The map file keeps its own caching, not the hashed assets'.
      if (path === MAP_PATH) headers.set('Cache-Control', MAP_CACHE)
      headers.delete('X-Robots-Tag')
      if (env.NOINDEX !== '0') headers.set('X-Robots-Tag', 'noindex, nofollow')
      return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers })
    },
  }
}
