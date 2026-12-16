/**
 * One rule for every web address a clinic types
 * into a lead box (the group website, a site's own website, the single
 * website). It mirrors the API's own web address rule so the form
 * refuses exactly what the server would, and sends what the server accepts:
 * `https://` is added when no scheme was typed.
 *
 * Typed text only says where to look; nothing here makes it a value.
 */

/** The server's refused characters: controls and space, DEL, < > " ' ` and a backslash. */
const BAD_PUNCT = /[<>"'`\\]/
/** A control character, space or DEL. */
const isControl = (ch: string) => ch.charCodeAt(0) <= 0x20 || ch.charCodeAt(0) === 0x7f
const hasBadChar = (text: string) => BAD_PUNCT.test(text) || Array.from(text).some(isControl)
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
const URL_MAX = 300

export const GROUP_NAME_MIN = 2
export const GROUP_NAME_MAX = 120

/** The line under a website box the clinic cannot send. */
export const BAD_WEB_ADDRESS = 'This is not a web address. Type it like bracklewoodvalleytherapy.example, or leave it blank.'

/** The address as it will be sent (scheme added when none was typed), or null when the server would refuse it. */
export function normaliseWebAddress(text: string): string | null {
  const typed = text.trim()
  if (!typed) return null
  const url = HAS_SCHEME.test(typed) ? typed : `https://${typed}`
  if (url.length > URL_MAX || hasBadChar(url)) return null
  const scheme = url.slice(0, url.indexOf('://')).toLowerCase()
  if (scheme !== 'http' && scheme !== 'https') return null
  const rest = url.slice(url.indexOf('://') + 3)
  const authority = rest.split(/[/?#]/, 1)[0]
  if (!authority || authority.includes('@')) return null
  let host = authority
  const colon = authority.lastIndexOf(':')
  if (colon !== -1) {
    const port = authority.slice(colon + 1)
    if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) return null
    host = authority.slice(0, colon)
  }
  if (!host || host.startsWith('[')) return null
  let ascii: string
  try {
    ascii = new URL(`https://${host}`).hostname.toLowerCase()
  } catch {
    return null
  }
  const labels = ascii.replace(/\.$/, '').split('.')
  if (labels.length < 2 || ascii.length > 253 || !labels.every((l) => HOST_LABEL.test(l))) return null
  return url
}

/** True when the box holds something the server accepts as a web address (once the scheme is added). */
export const isWebAddress = (text: string): boolean => normaliseWebAddress(text) !== null

/** True when a group name is the 2 to 120 characters of plain text the server takes. */
export function isGroupName(text: string): boolean {
  const name = text.trim()
  return name.length >= GROUP_NAME_MIN && name.length <= GROUP_NAME_MAX && !Array.from(name).some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)
}

/** A failed save is a 422 (works for the real ApiError and a plain error carrying a status). */
export const isUnprocessable = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && (e as { status?: unknown }).status === 422

/**
 * The lead boxes a 422 names, read from the server's sentence ("group_website must be ...",
 * "locations.0.website must be ..."). The sentence itself is never shown.
 */
export function refusedLeadKeys(e: unknown): { groupName: boolean; groupWebsite: boolean; sites: number[]; website: boolean } {
  const text = e instanceof Error ? e.message : ''
  const sites: number[] = []
  for (const m of text.matchAll(/locations\.(\d+)\.website/g)) sites.push(Number(m[1]))
  return {
    groupName: /\bgroup_name\b/.test(text),
    groupWebsite: /\bgroup_website\b/.test(text),
    sites,
    // The single office's own website key; `locations.N.website` and `group_website` do not count.
    website: /(?<!\w)website\b/.test(text.replace(/locations\.\d+\.website/g, '')),
  }
}
