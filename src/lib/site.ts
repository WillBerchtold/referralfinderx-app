/**
 * Where the app is served from, and what the public demo changes.
 *
 * The app normally sits at the root of its address. The demo build can sit
 * under a path of a larger site instead (`BASE_PATH`, see vite.config.ts and
 * deploy/cloudflare/README.md): every file the app fetches itself, and the
 * router, then follow `import.meta.env.BASE_URL`. In every other build the
 * base is `/` and nothing here changes an address.
 */

/** The public demo build (`npm run build:demo`). */
export const DEMO = import.meta.env.MODE === 'demo'

/** The base path without its trailing slash: '' at the root, '/map' under /map/. */
export const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')

/** A path on this site (starting with '/') under the base path. A full URL is left as it is. */
export function sitePath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path
  return BASE + path
}

/**
 * A phone number as a call link (`tel:+1…`), or '' for no link: when the
 * number has no digits, and always in the public demo, where every number is
 * invented and nobody should dial one.
 */
export function telHref(phone: string | null | undefined): string {
  if (DEMO || !phone) return ''
  const digits = phone.replace(/\D/g, '')
  if (!digits) return ''
  return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`
}

/**
 * The demo inside another page of the same site (in a frame, or `?embed=1` when it opens; a browser going back may
 * reopen the frame at its last address, without the flag):
 * the map page alone, scrolled past with the page (cooperative gestures), in
 * the page's own look. Read once, when the app starts.
 */
export const EMBED = DEMO && typeof window !== 'undefined'
  && (window.self !== window.top || new URLSearchParams(window.location.search).get('embed') === '1')
