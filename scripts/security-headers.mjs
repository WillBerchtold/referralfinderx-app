#!/usr/bin/env node
/**
 * security-headers.mjs: the security headers for a built app, as a `_headers`
 * file (the format Cloudflare Pages, Cloudflare Workers static assets and
 * Netlify read).
 *
 *   node scripts/security-headers.mjs [dir]     writes <dir>/_headers (default dir: dist)
 *   node scripts/security-headers.mjs --print   prints the policy for the current env, writes nothing
 *
 * The hosts come from the same variables the app is built with, so the policy
 * and the bundle cannot disagree:
 *
 *   VITE_API_URL            the API the app calls      (default http://localhost:8000)
 *   VITE_SUPABASE_URL       the sign-in service        (default http://localhost:54321)
 *   VITE_TURNSTILE_SITE_KEY when set, the Turnstile captcha's script and frame are allowed
 *   VITE_MAP_TILES_URL      the map's tile file; a full URL adds its origin to connect-src
 *   CSP_CONNECT_EXTRA       optional extra origins for connect-src, space-separated
 *   CSP_SELF_ONLY           "1" leaves the API and sign-in hosts out (the public demo calls neither)
 *   FRAME_SAME_SITE         "1" lets pages of the same site hold the app in a frame (the demo under
 *                           another site's /map/); otherwise no page may frame it
 *
 * Every host is pinned exactly; a wildcard is refused. The inline boot script
 * in index.html is allowed by its sha256 hash, never by 'unsafe-inline'.
 *
 * Exit codes: 0 written or printed; 1 a bad value; 2 usage or a missing index.html.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_API_URL = 'http://localhost:8000'
export const DEFAULT_SUPABASE_URL = 'http://localhost:54321'
export const CAPTCHA_HOST = 'https://challenges.cloudflare.com'
/** Turnstile's script lives under this path; the trailing slash covers what it loads beside itself. */
export const CAPTCHA_SCRIPT_SRC = `${CAPTCHA_HOST}/turnstile/v0/`

/** Headers that do not depend on hosts. No HSTS `preload`: it binds every subdomain for months. */
export const STATIC_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
  // Out of search everywhere but the sign-in page (see INDEXABLE_PATH and src/lib/robotsMeta.ts).
  'X-Robots-Tag': 'noindex',
}

/** The one path search engines may list; the app's robots meta agrees route by route. */
export const INDEXABLE_PATH = '/sign-in'

/** Vite puts a content hash in every file name under /assets, so those bytes never change. */
export const ASSET_HEADERS = { 'Cache-Control': 'public, max-age=31536000, immutable' }

/** The origin of a URL, or an Error naming the variable. Refuses wildcards and non-http schemes. */
export function originOf(name, value) {
  if (value.includes('*')) return new Error(`${name} must name one host, not a wildcard: ${value}`)
  let url
  try {
    url = new URL(value)
  } catch {
    return new Error(`${name} is not a URL: ${value}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return new Error(`${name} must be http or https: ${value}`)
  return url.origin
}

/**
 * The origin the map's tile file is read from, for connect-src: null when the
 * setting is empty or a path on this site (`/map/sample.pmtiles`, covered by
 * 'self'); the origin of a full http(s) URL; an Error for anything else.
 */
export function tilesOrigin(value) {
  const raw = (value || '').trim()
  if (!raw) return null
  if (raw.startsWith('/') && !raw.startsWith('//')) return null
  return originOf('VITE_MAP_TILES_URL', raw)
}

/** The hosts the policy allows, read from env (a plain object). Throws on a bad value. */
export function hostsFrom(env) {
  const check = (name, value) => {
    const origin = originOf(name, value)
    if (origin instanceof Error) throw origin
    return origin
  }
  const api = check('VITE_API_URL', env.VITE_API_URL || DEFAULT_API_URL)
  // An OpenID Connect build talks to its issuer (discovery, keys, token, sign-out) and to nothing of Supabase's:
  // the issuer's own origin, and nothing wider. A Supabase build keeps its project and the project's socket.
  const oidc = env.VITE_AUTH_PROVIDER === 'oidc'
  if (oidc && !env.VITE_OIDC_ISSUER) throw new Error('VITE_AUTH_PROVIDER=oidc needs VITE_OIDC_ISSUER')
  const auth = oidc
    ? check('VITE_OIDC_ISSUER', env.VITE_OIDC_ISSUER)
    : check('VITE_SUPABASE_URL', env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL)
  const extra = (env.CSP_CONNECT_EXTRA || '').split(/\s+/).filter(Boolean).map((v) => check('CSP_CONNECT_EXTRA', v))
  const tiles = tilesOrigin(env.VITE_MAP_TILES_URL)
  if (tiles instanceof Error) throw tiles
  // Supabase's live updates use a web socket on the same host.
  const authHosts = oidc ? [auth] : [auth, auth.replace(/^http/, 'ws')]
  // The public demo calls no API and no sign-in service: its own address only.
  const services = env.CSP_SELF_ONLY === '1' ? [] : [api, ...authHosts]
  const connect = [...new Set(["'self'", ...services, ...(tiles ? [tiles] : []), ...extra])]
  return { connect, captcha: Boolean(env.VITE_TURNSTILE_SITE_KEY), ...(env.FRAME_SAME_SITE === '1' ? { frameSelf: true } : {}) }
}

/** sha256 of every inline <script> in index.html, as CSP sources. Line endings count, so LF first. */
export function inlineScriptHashes(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n/g, '\n'), 'utf8').digest('base64')}'`,
  )
}

/**
 * The Content-Security-Policy. `style-src-attr 'unsafe-inline'` stays because React sets style
 * attributes (positions, durations); a style attribute cannot run script, while style-src stays strict.
 *
 * The map: its worker is a module file from our own origin (src/map/engine.ts), so `worker-src 'self'`
 * and no `blob:` for workers or scripts. `img-src` allows `blob:` because maplibre's image decoder falls
 * back to an `<img>` on a blob URL where `createImageBitmap` is missing; an image cannot run script. The
 * tile file's host is in connect-src (`tilesOrigin`).
 */
export function buildCsp({ connect, captcha, frameSelf = false }, scriptHashes) {
  const script = ["'self'", ...scriptHashes, ...(captcha ? [CAPTCHA_SCRIPT_SRC] : [])]
  return [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect.join(' ')}`,
    "worker-src 'self'",
    `frame-src ${captcha ? CAPTCHA_HOST : "'none'"}`,
    "object-src 'none'",
    `frame-ancestors ${frameSelf ? "'self'" : "'none'"}`,
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ')
}

/**
 * The `_headers` file: every path gets the policy and the static headers, the sign-in page drops the
 * noindex, and /assets/* is cached for good.
 */
export function headersFile(csp, { frameSelf = false } = {}) {
  const lines = (entries) => entries.map(([name, value]) => `  ${name}: ${value}`)
  const statics = { ...STATIC_HEADERS, ...(frameSelf ? { 'X-Frame-Options': 'SAMEORIGIN' } : {}) }
  return [
    '# Generated by scripts/security-headers.mjs. Edit the script, not this file.',
    '/*',
    ...lines([['Content-Security-Policy', csp], ...Object.entries(statics)]),
    '',
    INDEXABLE_PATH,
    '  ! X-Robots-Tag',
    '',
    '/assets/*',
    ...lines(Object.entries(ASSET_HEADERS)),
    '',
  ].join('\n')
}

function main(argv) {
  const print = argv.includes('--print')
  const dirs = argv.filter((a) => !a.startsWith('--'))
  if (dirs.length > 1) {
    console.error('usage: node scripts/security-headers.mjs [dir] | --print')
    return 2
  }
  const dir = resolve(dirs[0] ?? 'dist')
  const indexPath = join(dir, 'index.html')
  let hosts
  try {
    hosts = hostsFrom(process.env)
  } catch (err) {
    console.error(err.message)
    return 1
  }
  if (!existsSync(indexPath)) {
    if (!print) {
      console.error(`no index.html in ${dir}; build first`)
      return 2
    }
    console.log(buildCsp(hosts, []))
    return 0
  }
  const csp = buildCsp(hosts, inlineScriptHashes(readFileSync(indexPath, 'utf8')))
  if (print) {
    console.log(csp)
    return 0
  }
  writeFileSync(join(dir, '_headers'), headersFile(csp, { frameSelf: hosts.frameSelf }))
  console.log(`security headers: ${join(dir, '_headers')} (connect-src ${hosts.connect.join(' ')})`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)))
}
