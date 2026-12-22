/**
 * The built demo on this computer, through the same Worker code Cloudflare
 * runs (handler.mjs), with no account: the site from dist-demo/ and the map
 * from a file on disk, read in place.
 *
 *   VITE_APP_ORIGIN=http://localhost:8788 VITE_CONTACT_EMAIL=help@example.org npm run build:demo
 *   npm run demo:serve                       # the sample map of Milwaukee
 *   DEMO_MAP_FILE=/path/to/us.pmtiles npm run demo:serve
 *
 * Then open http://localhost:8788. PORT changes the port; BASE_PATH (as the
 * demo was built with, such as /map/) serves it under that path. Answers this
 * computer only.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHandler } from './handler.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.pbf': 'application/x-protobuf', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
}

/** The static assets, as Cloudflare serves them: a file, else index.html (single-page application). */
export function localAssets(dir) {
  return {
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      let file = normalize(join(dir, path))
      if (!file.startsWith(dir) || path.split('/').some(p => p.startsWith('_'))) file = join(dir, 'index.html')
      if (!existsSync(file) || statSync(file).isDirectory()) file = join(dir, 'index.html')
      const body = request.method === 'HEAD' ? null : readFileSync(file)
      return new Response(body, { status: 200, headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' } })
    },
  }
}

/** One file standing in for the storage bucket, under `key`, read in place. */
export function localBucket(key, file) {
  const stat = statSync(file)
  const head = { size: stat.size, httpEtag: `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`, uploaded: stat.mtime }
  return {
    async head(k) { return k === key ? head : null },
    async get(k, options) {
      if (k !== key) return null
      const range = options?.range
      const stream = createReadStream(file, range ? { start: range.offset, end: range.offset + range.length - 1 } : {})
      return { ...head, body: Readable.toWeb(stream) }
    },
  }
}

export function startLocal({ port = 8788, dir = join(root, 'dist-demo'), map = join(root, 'sample-map', 'milwaukee.pmtiles'), base = '/' } = {}) {
  if (!existsSync(join(dir, 'index.html'))) throw new Error(`no demo build in ${dir}; run npm run build:demo first`)
  if (!existsSync(map)) throw new Error(`no map file at ${map}`)
  const headersFile = join(dir, '_headers')
  const handler = createHandler({ siteHeaders: existsSync(headersFile) ? readFileSync(headersFile, 'utf8') : '' })
  const env = { ASSETS: localAssets(dir), MAP: localBucket('local', map), MAP_KEY: 'local', NOINDEX: '1', BASE_PATH: base }
  const server = createServer(async (req, res) => {
    try {
      const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers })
      const answer = await handler.fetch(request, env)
      res.writeHead(answer.status, Object.fromEntries(answer.headers))
      if (answer.body && req.method !== 'HEAD') Readable.fromWeb(answer.body).pipe(res)
      else res.end()
    } catch (err) {
      res.writeHead(500)
      res.end(String(err))
    }
  })
  return new Promise(done => server.listen(port, '127.0.0.1', () => done(server)))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8788)
  const map = process.env.DEMO_MAP_FILE ? resolve(process.env.DEMO_MAP_FILE) : undefined
  const base = process.env.BASE_PATH || '/'
  startLocal({ port, map, base }).then(() => console.log(`demo: http://localhost:${port}${base} (map ${map ?? 'sample-map/milwaukee.pmtiles'})`))
}
