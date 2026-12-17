/**
 * Where the app goes after a sign-in: a path on this site, kept in the sign-in's own state (in this tab's
 * sessionStorage, never sent to the identity system). Anything that could leave the site -- another origin, a
 * protocol-relative `//host`, a backslash a browser reads as a slash, a scheme -- is replaced by the home page.
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  // oxlint-disable-next-line no-control-regex -- control characters are refused on purpose
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/'
  try {
    const url = new URL(value, 'https://app.invalid')
    if (url.origin !== 'https://app.invalid') return '/'
    return url.pathname + url.search
  } catch {
    return '/'
  }
}
