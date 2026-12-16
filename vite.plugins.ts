/** Small build plugins for vite.config.ts. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { DEFAULT_APP_NAME, resolveAppName } from './src/lib/appNameRule.ts'
import { resolveContactEmail } from './src/lib/contactEmail.ts'
import { resolveHiddenWords } from './src/lib/engineCreditRule.ts'
import { resolveAuthEmailDomain } from './src/lib/authEmailDomain.ts'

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
 * or the default. Open Graph needs absolute URLs, so index.html writes
 * `%APP_ORIGIN%` in its `og:url`, `og:image` and `twitter:image` tags and this
 * fills it in. Anything but a bare http(s) origin stops the build.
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

export function appOrigin(): Plugin {
  let origin = DEFAULT_APP_ORIGIN
  return {
    name: 'rfx-app-origin',
    configResolved(config) {
      origin = resolveAppOrigin(config.env.VITE_APP_ORIGIN as string | undefined)
    },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%APP_ORIGIN%', origin) },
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
 * public/app.webmanifest with the product name from `VITE_APP_NAME`: the dev
 * server answers /app.webmanifest with the filled text, and a build rewrites
 * the copy in the output folder once Vite has copied public/ there.
 */
export function manifestName(): Plugin {
  let name = DEFAULT_APP_NAME
  let publicDir = ''
  let outDir = ''
  return {
    name: 'rfx-manifest-name',
    configResolved(config) {
      name = resolveAppName(config.env.VITE_APP_NAME as string | undefined)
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
      if (name === DEFAULT_APP_NAME) return
      const file = join(outDir, 'app.webmanifest')
      writeFileSync(file, fillManifestName(readFileSync(file, 'utf8'), name))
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
