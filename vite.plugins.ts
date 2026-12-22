/** Small build plugins for vite.config.ts. */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'
import type { Plugin } from 'vite'
import { DEFAULT_APP_NAME, resolveAppName } from './src/lib/appNameRule.ts'
import { resolveContactEmail } from './src/lib/contactEmail.ts'
import { resolveHiddenWords } from './src/lib/engineCreditRule.ts'
import { resolveAuthEmailDomain } from './src/lib/authEmailDomain.ts'
import { settingsFrom } from './src/auth/oidc/settings.ts'

/**
 * The HTML comments in index.html stay in the source for maintainers but are
 * not served: ZAP's suspicious-comments rule (10027) reads every served HTML
 * comment. Build only (the dev server keeps them). A comment inside a
 * <script> is not an HTML comment and is never touched, so the boot script's
 * bytes -- and its CSP hash -- are unchanged.
 */
export function stripHtmlComments(html: string): string {
  // One left-to-right pass, as a browser reads it: a comment (with its own
  // line) is dropped, a script element is kept byte for byte.
  return html.replace(/[ \t]*<!--[\s\S]*?-->[ \t]*(?:\r?\n)?|<script\b[\s\S]*?<\/script>/gi, (m) =>
    m.trimStart().startsWith('<!--') ? '' : m,
  )
}

export function htmlCommentStrip(): Plugin {
  return {
    name: 'rfx-html-comment-strip',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: stripHtmlComments },
  }
}

/** The origin index.html names when `VITE_APP_ORIGIN` is not set: the dev server's own. */
export const DEFAULT_APP_ORIGIN = 'http://localhost:5173'

/**
 * The deployed app's origin (`https://app.example.com`), from `VITE_APP_ORIGIN`
 * or the default. Anything but a bare http(s) origin stops the build.
 */
export function resolveAppOrigin(value: string | undefined): string {
  const raw = (value ?? '').trim() || DEFAULT_APP_ORIGIN
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`VITE_APP_ORIGIN is not a URL: ${raw}`)
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error(`VITE_APP_ORIGIN must be a bare http(s) origin such as https://app.example.com: ${raw}`)
  }
  return url.origin
}

/**
 * index.html with its `%APP_ORIGIN%` placeholders filled in: the origin, then
 * the base path when the app is served under one (`/map/`).
 */
export function fillAppOrigin(html: string, origin: string, base: string): string {
  return html.replaceAll('%APP_ORIGIN%', origin + base.replace(/\/$/, ''))
}

/**
 * Open Graph needs absolute URLs, so index.html writes `%APP_ORIGIN%` in its
 * `og:url`, `og:image` and `twitter:image` tags and this fills it in.
 */
export function appOrigin(): Plugin {
  let origin = DEFAULT_APP_ORIGIN
  let base = '/'
  return {
    name: 'rfx-app-origin',
    configResolved(config) {
      origin = resolveAppOrigin(config.env.VITE_APP_ORIGIN as string | undefined)
      base = config.base
    },
    transformIndexHtml: { order: 'pre', handler: (html) => fillAppOrigin(html, origin, base) },
  }
}

/** index.html with its `%CONTACT_EMAIL%` placeholders filled in. */
export function fillContactEmail(html: string, email: string): string {
  return html.replaceAll('%CONTACT_EMAIL%', email)
}

/**
 * The boot screen's contact address in index.html, from `VITE_CONTACT_EMAIL`
 * (src/lib/contactEmail.ts; the React boot screen reads the same variable).
 * Anything but a plain address stops the build and the dev server.
 */
export function contactEmail(): Plugin {
  let email = ''
  return {
    name: 'rfx-contact-email',
    configResolved(config) {
      email = resolveContactEmail(config.env.VITE_CONTACT_EMAIL as string | undefined)
    },
    transformIndexHtml: { order: 'pre', handler: (html) => fillContactEmail(html, email) },
  }
}

/**
 * Checks `VITE_ENGINE_HIDDEN_WORDS` (src/lib/engineCreditRule.ts) once the
 * config is read, so a value that is not a list of plain words stops the build
 * and the dev server there, not the app in a reader's browser.
 */
export function engineHiddenWords(): Plugin {
  return {
    name: 'rfx-hidden-words',
    configResolved(config) {
      resolveHiddenWords(config.env.VITE_ENGINE_HIDDEN_WORDS as string | undefined)
    },
  }
}

/**
 * Checks `VITE_AUTH_EMAIL_DOMAIN` (src/lib/authEmailDomain.ts) once the config
 * is read, so a value that is not a plain domain stops the build and the dev
 * server there, not the sign-in screen in a reader's browser.
 */
export function authEmailDomain(): Plugin {
  return {
    name: 'rfx-auth-email-domain',
    configResolved(config) {
      resolveAuthEmailDomain(config.env.VITE_AUTH_EMAIL_DOMAIN as string | undefined)
    },
  }
}

/** The name as HTML text or a double-quoted attribute value: only `&` needs escaping, the rule refuses the rest. */
function escapeName(name: string): string {
  return name.replaceAll('&', '&amp;')
}

/** index.html with its `%APP_NAME%` placeholders filled in. */
export function fillAppName(html: string, name: string): string {
  return html.replaceAll('%APP_NAME%', escapeName(name))
}

/**
 * The product name in index.html (title, Open Graph tags, the pre-React boot
 * screen), from `VITE_APP_NAME` (src/lib/appName.ts; the React app reads the
 * same variable). Anything but plain text stops the build and the dev server.
 */
export function appName(): Plugin {
  let name = ''
  return {
    name: 'rfx-app-name',
    configResolved(config) {
      name = resolveAppName(config.env.VITE_APP_NAME as string | undefined)
    },
    transformIndexHtml: { order: 'pre', handler: (html) => fillAppName(html, name) },
  }
}

/** The web manifest's text with `name` and `short_name` set to the product name. The default name leaves the text as it is. */
export function fillManifestName(text: string, name: string): string {
  if (name === DEFAULT_APP_NAME) return text
  const manifest = JSON.parse(text) as Record<string, unknown>
  manifest.name = name
  manifest.short_name = name
  return JSON.stringify(manifest, null, 2) + '\n'
}

/**
 * The web manifest's text with every address on the site (`id`, `start_url`,
 * `scope`, the icons, the related app) under `base` (`/map/`). The root base
 * leaves the text as it is.
 */
export function fillManifestBase(text: string, base: string): string {
  if (base === '/') return text
  const under = (value: unknown) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? base.replace(/\/$/, '') + value : value)
  const manifest = JSON.parse(text) as Record<string, unknown>
  for (const key of ['id', 'start_url', 'scope']) manifest[key] = under(manifest[key])
  for (const list of [manifest.icons, manifest.related_applications]) {
    if (!Array.isArray(list)) continue
    for (const entry of list as Record<string, unknown>[]) {
      if ('src' in entry) entry.src = under(entry.src)
      if ('url' in entry) entry.url = under(entry.url)
    }
  }
  return JSON.stringify(manifest, null, 2) + '\n'
}

/**
 * The base path a build is served under (vite.config.ts): `/` unless the
 * demo is built with `BASE_PATH` set, as `/map/` for a site that holds the
 * demo at /map/. One path, starting and ending with '/', letters, digits and
 * hyphens between.
 */
export function basePath(mode: string, value: string | undefined): string {
  const v = (value ?? '').trim()
  if (!v || v === '/') return '/'
  if (mode !== 'demo') throw new Error('BASE_PATH is for the demo build only (vite build --mode demo)')
  if (!/^\/(?:[a-z0-9-]+\/)+$/.test(v)) throw new Error(`BASE_PATH must look like /map/: ${v}`)
  return v
}

/**
 * public/app.webmanifest with the product name from `VITE_APP_NAME`: the dev
 * server answers /app.webmanifest with the filled text, and a build rewrites
 * the copy in the output folder once Vite has copied public/ there (and puts
 * its addresses under the base path, fillManifestBase).
 */
export function manifestName(): Plugin {
  let name = DEFAULT_APP_NAME
  let base = '/'
  let publicDir = ''
  let outDir = ''
  return {
    name: 'rfx-manifest-name',
    configResolved(config) {
      name = resolveAppName(config.env.VITE_APP_NAME as string | undefined)
      base = config.base
      publicDir = config.publicDir
      outDir = join(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/app.webmanifest', (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json')
        res.end(fillManifestName(readFileSync(join(publicDir, 'app.webmanifest'), 'utf8'), name))
      })
    },
    closeBundle() {
      if (name === DEFAULT_APP_NAME && base === '/') return
      const file = join(outDir, 'app.webmanifest')
      writeFileSync(file, fillManifestBase(fillManifestName(readFileSync(file, 'utf8'), name), base))
    },
  }
}

/** The file name of the third-party notices the build writes next to index.html. */
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt'

/**
 * The package folder a bundled module comes from, or null for the app's own
 * code: the path up to and including the package name after the last
 * `node_modules/` (a scoped name takes two segments).
 */
export function packageRootOf(moduleId: string): string | null {
  const path = moduleId.replace(/\\/g, '/').split('?')[0]
  if (path.startsWith('\0')) return null
  const at = path.lastIndexOf('/node_modules/')
  if (at === -1) return null
  const rest = path.slice(at + '/node_modules/'.length).split('/')
  const name = rest[0]?.startsWith('@') ? rest.slice(0, 2).join('/') : rest[0]
  if (!name || name.endsWith('/')) return null
  return path.slice(0, at + '/node_modules/'.length) + name
}

export interface NoticePackage {
  name: string
  version: string
  license: string
  /** The full text of the package's own license file. */
  text: string
}

/**
 * The notices text: one section per package, sorted by name, each with the
 * package's license file as the package ships it. The font is listed too,
 * because its license file ships beside it in the same folder.
 */
export function buildNotices(packages: NoticePackage[]): string {
  const rule = '-'.repeat(72)
  const sorted = [...packages].sort((a, b) => a.name.localeCompare(b.name))
  const head = [
    'Third-party software in this web app',
    '',
    'The app\'s JavaScript bundles the npm packages below. Each is used under',
    'its own license, reproduced in full. The Familjen Grotesk font is under',
    'the SIL Open Font License 1.1; its license is in',
    'fonts/LICENSE-familjen-grotesk.txt.',
    '',
  ]
  const body = sorted.flatMap((p) => [rule, `${p.name} ${p.version} (${p.license})`, rule, '', p.text.trim(), ''])
  return [...head, ...body].join('\n')
}

/**
 * A package folder's license file, by the usual names; when it has none, the
 * text kept for it in `fallbackDir` as `<package-name>.txt` (scoped names with
 * `/` as `__`); null when neither exists.
 */
export function readLicenseText(dir: string, name?: string, fallbackDir?: string): string | null {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f))
  if (file) return readFileSync(join(dir, file), 'utf8')
  if (!name || !fallbackDir) return null
  const kept = join(fallbackDir, `${name.replace('/', '__')}.txt`)
  return existsSync(kept) ? readFileSync(kept, 'utf8') : null
}

/**
 * The package folders of every runtime (not dev-only) package in a
 * package-lock.json, as absolute paths under `root`.
 */
export function runtimePackageRoots(root: string, lockText: string): string[] {
  const lock = JSON.parse(lockText) as { packages?: Record<string, { dev?: boolean; devOptional?: boolean }> }
  return Object.entries(lock.packages ?? {})
    .filter(([key, p]) => key.startsWith('node_modules/') && !p.dev && !p.devOptional)
    .map(([key]) => join(root, key).replace(/\\/g, '/'))
}

/**
 * Writes THIRD-PARTY-NOTICES.txt into the build, with each package's license
 * text: every runtime package in package-lock.json, plus any other package
 * whose code is in the bundle. Both lists are read at build time, so a new
 * dependency is picked up without a list to keep. A package without a
 * license file, and without a text kept in `licenses/`, stops the build.
 */
export function thirdPartyNotices(): Plugin {
  let root = ''
  return {
    name: 'rfx-third-party-notices',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    generateBundle(_options, bundle) {
      const appRoot = root
      const lockFile = join(root, 'package-lock.json')
      const roots = new Set<string>(existsSync(lockFile) ? runtimePackageRoots(root, readFileSync(lockFile, 'utf8')) : [])
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk') continue
        for (const id of out.moduleIds) {
          const root = packageRootOf(id)
          if (root) roots.add(root)
        }
      }
      const packages: NoticePackage[] = []
      for (const root of roots) {
        const pkgFile = join(root, 'package.json')
        if (!existsSync(pkgFile)) continue
        const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { name?: string; version?: string; license?: string }
        if (!pkg.name) continue
        const text = readLicenseText(root, pkg.name, join(appRoot, 'licenses'))
        if (!text) this.error(`${pkg.name} is in the bundle but has no license file to include in ${NOTICES_FILE}`)
        packages.push({ name: pkg.name, version: pkg.version ?? '', license: pkg.license ?? 'see text', text })
      }
      const unique = [...new Map(packages.map((p) => [`${p.name}@${p.version}`, p])).values()]
      this.emitFile({ type: 'asset', fileName: NOTICES_FILE, source: buildNotices(unique) })
    },
  }
}

/** The folder of the sample basemap (OpenStreetMap data under the ODbL, apart from the code), and the path the development server serves it at. */
export const SAMPLE_MAP_DIR = 'sample-map'
export const SAMPLE_MAP_PATH = '/sample-map/'

/**
 * The byte range a `Range` header asks of a file `size` bytes long, or null
 * for the whole file. Only the single-range form the map reader sends
 * (`bytes=a-b`, `bytes=a-`, `bytes=-n`); `'unsatisfiable'` when it falls
 * outside the file.
 */
export function byteRange(header: string | undefined, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '')
  if (!m || (m[1] === '' && m[2] === '')) return null
  let start: number, end: number
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  return start > end || start >= size ? 'unsatisfiable' : { start, end }
}

/**
 * Sample mode's basemap: the development server serves the files in
 * `sample-map/` at `/sample-map/`, with byte ranges, so `npm run sample` draws
 * a map with no extra step and no request beyond this computer. The folder is
 * not under `public/`, so a production build never contains it.
 */
export function sampleMap(): Plugin {
  let dir = ''
  return {
    name: 'rfx-sample-map',
    apply: (_config, env) => env.command === 'serve' && env.mode === 'sample',
    configResolved(config) {
      dir = join(config.root, SAMPLE_MAP_DIR)
    },
    configureServer(server) {
      server.middlewares.use(SAMPLE_MAP_PATH, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''))
        if (!/^[a-z0-9-]+\.pmtiles$/.test(name)) return next()
        const file = join(dir, name)
        if (!existsSync(file)) return next()
        const size = statSync(file).size
        const range = byteRange(req.headers.range, size)
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Content-Type', 'application/octet-stream')
        res.setHeader('Cache-Control', 'no-cache')
        if (range === 'unsatisfiable') {
          res.statusCode = 416
          res.setHeader('Content-Range', `bytes */${size}`)
          return res.end()
        }
        const { start, end } = range ?? { start: 0, end: size - 1 }
        if (range) {
          res.statusCode = 206
          res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
        }
        res.setHeader('Content-Length', String(end - start + 1))
        if (req.method === 'HEAD') return res.end()
        createReadStream(file, { start, end }).pipe(res)
      })
    },
  }
}

/**
 * The sign-in a build carries, chosen by `VITE_AUTH_PROVIDER` at build time: `supabase` (the default) or `oidc` (the
 * clinic's own identity system over OpenID Connect).
 *
 * The sign-in interface is the set of files below. The Supabase build uses them as they are. An OpenID Connect build
 * swaps each for its counterpart in src/auth/oidc/, so no file that imports the Supabase client is part of it, and
 * src/lib/supabase.ts itself is replaced by a module that refuses to run. `scripts/check-sign-in-build.mjs` then
 * checks the built files hold none of the Supabase client.
 */
export const SIGN_IN_SWAPS: Record<string, string> = {
  'src/auth/session.ts': 'src/auth/oidc/session.ts',
  'src/auth/AuthProvider.tsx': 'src/auth/oidc/AuthProvider.tsx',
  'src/auth/Login.tsx': 'src/auth/oidc/Login.tsx',
  'src/auth/MfaGate.tsx': 'src/auth/oidc/MfaGate.tsx',
  'src/auth/SetPassword.tsx': 'src/auth/oidc/SetPassword.tsx',
  'src/pages/settings/SignInCards.tsx': 'src/auth/oidc/SignInCards.tsx',
}
const NO_SUPABASE = '\0rfx-no-supabase'

/** Which sign-in a build's environment asks for; anything but `supabase`, `oidc` or unset stops the build. */
export function signInKind(value: string | undefined): 'supabase' | 'oidc' {
  const v = (value ?? '').trim()
  if (v === '' || v === 'supabase') return 'supabase'
  if (v === 'oidc') return 'oidc'
  throw new Error(`VITE_AUTH_PROVIDER must be supabase or oidc, not ${v}`)
}

export function signInChoice(): Plugin {
  let oidc = false
  let root = process.cwd()
  let swaps = new Map<string, string>()
  return {
    name: 'rfx-sign-in-choice',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
      oidc = signInKind(config.env.VITE_AUTH_PROVIDER as string | undefined) === 'oidc'
      // The settings are checked here, so a missing issuer stops the build, not the sign-in page.
      if (oidc) settingsFrom(config.env as Record<string, string | undefined>)
      swaps = new Map(Object.entries(SIGN_IN_SWAPS).map(([from, to]) => [resolvePath(root, from), resolvePath(root, to)]))
    },
    async resolveId(source, importer, options) {
      if (!oidc || source === NO_SUPABASE) return source === NO_SUPABASE ? NO_SUPABASE : null
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found) return null
      const id = found.id.split('?')[0]
      if (id === resolvePath(root, 'src/lib/supabase.ts')) return NO_SUPABASE
      return swaps.get(id) ?? null
    },
    load(id) {
      if (id !== NO_SUPABASE) return null
      return "throw new Error('This build signs in with OpenID Connect; the Supabase client is not part of it.')\nexport const supabase = undefined\n"
    },
  }
}

/**
 * The public demo's build (Vite's `demo` mode) swaps these files for its own, the way signInChoice swaps the sign-in:
 *
 * - App.tsx for src/dev/DemoRoot.tsx, so none of the sign-in or the clinic app's routes are built into the demo;
 * - src/lib/supabase.ts for src/dev/demoSupabase.ts, which answers in the page, so the demo carries none of the
 *   Supabase client (the demo signs no one in and calls no server).
 *
 * `scripts/check-map-chunk.mjs --demo` then fails the demo build if any built file holds the Supabase client.
 */
export const DEMO_SWAPS: Record<string, string> = {
  'src/App.tsx': 'src/dev/DemoRoot.tsx',
  'src/lib/supabase.ts': 'src/dev/demoSupabase.ts',
}

/**
 * The settings the public demo's build must be given. Any other build may leave them out; the demo is a public page,
 * and their defaults (the development server's address, a mailbox that reaches no one) would be shown to its readers.
 */
export function checkDemoSettings(env: Record<string, string | undefined>): void {
  const needed = {
    VITE_APP_ORIGIN: 'the address it will be served from, such as https://directory.example.org',
    VITE_CONTACT_EMAIL: 'the address its loading screen offers for help',
  }
  const missing = Object.entries(needed).filter(([name]) => !env[name]?.trim())
  if (missing.length === 0) return
  throw new Error(`The demo build needs ${missing.map(([name, what]) => `${name} (${what})`).join(' and ')}. See deploy/cloudflare/README.md.`)
}

export function demoBuild(): Plugin {
  let on = false
  let swaps = new Map<string, string>()
  return {
    name: 'rfx-demo-build',
    enforce: 'pre',
    configResolved(config) {
      on = config.mode === 'demo'
      if (on && config.command === 'build') checkDemoSettings(config.env as Record<string, string | undefined>)
      swaps = new Map(Object.entries(DEMO_SWAPS).map(([from, to]) => [resolvePath(config.root, from), resolvePath(config.root, to)]))
    },
    async resolveId(source, importer, options) {
      if (!on) return null
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found || found.id.includes('?')) return null
      return swaps.get(found.id) ?? null
    },
  }
}
