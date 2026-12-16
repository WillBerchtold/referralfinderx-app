/**
 * The address the boot screen's help line names ("Still not loading? Email …"),
 * in the React screen and in index.html's pre-React screen alike.
 *
 * Set it at build time with `VITE_CONTACT_EMAIL`. Unset or blank, the app shows
 * the placeholder below, which reaches no one: a deployment sets its own.
 */
export const DEFAULT_CONTACT_EMAIL = 'hello@example.com'

/**
 * One plain address: a local part, one `@`, and a dotted domain, with no space
 * and none of the characters that would need escaping in HTML or a mailto link.
 * index.html receives the value as is, so anything else is refused.
 */
const PLAIN_ADDRESS = /^[^\s@<>"'`&()]+@[^\s@<>"'`&()]+\.[^\s@<>"'`&().]+$/

/** The address to show: the trimmed value, or the placeholder when unset or blank. Throws on anything but a plain address. */
export function resolveContactEmail(value: string | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return DEFAULT_CONTACT_EMAIL
  if (!PLAIN_ADDRESS.test(raw)) {
    throw new Error(`VITE_CONTACT_EMAIL must be a plain address such as hello@example.com: ${raw}`)
  }
  return raw
}
