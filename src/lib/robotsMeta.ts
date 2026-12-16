/**
 * Only the sign-in page at `/sign-in` may show in search results.
 *
 * The header does the work: `_headers` sends X-Robots-Tag: noindex everywhere but the exact `/sign-in` path
 * (scripts/security-headers.mjs). This tag says the
 * same thing per route for crawlers that render the page. It is added at run time, never written into
 * index.html: every route serves that file, and a static noindex there could stop a crawler from ever running the
 * script that lifts it on `/sign-in`.
 */
const MARK = 'data-robots-route'
const INDEXABLE = new Set(['/sign-in'])

/** Adds `<meta name="robots" content="noindex">` on every path but `/sign-in`; there, removes it. */
export function applyRobotsMeta(pathname: string, doc: Document = document) {
  const existing = doc.head.querySelector<HTMLMetaElement>(`meta[name="robots"][${MARK}]`)
  if (INDEXABLE.has(pathname)) {
    existing?.remove()
    return
  }
  if (existing) return
  const el = doc.createElement('meta')
  el.name = 'robots'
  el.content = 'noindex'
  el.setAttribute(MARK, '')
  doc.head.appendChild(el)
}
