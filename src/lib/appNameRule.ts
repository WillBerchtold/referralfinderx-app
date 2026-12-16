/**
 * The product name's rule, kept free of `import.meta` so the build plugin in
 * vite.plugins.ts can load it in Node as well as the browser bundle.
 */
export const DEFAULT_APP_NAME = 'ReferralFinderX'

/**
 * Plain text, 1 to 40 characters: it starts with a letter or digit and goes on
 * with letters, digits, spaces and . , ' ’ & + -. No angle bracket, quote mark
 * or other markup character can get through, so the name is safe in index.html
 * (once & is escaped) and in the app's text.
 */
const PLAIN_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,'’&+-]{0,39}$/u

/** The name to show: the trimmed value, or the default when unset or blank. Throws on anything but plain text. */
export function resolveAppName(value: string | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return DEFAULT_APP_NAME
  if (!PLAIN_NAME.test(raw)) {
    throw new Error(
      `VITE_APP_NAME must be plain text of 1 to 40 characters (letters, digits, spaces and . , ' & + -): ${raw}`,
    )
  }
  return raw
}

/**
 * A copy of bundled JSON (the in-app guide, the release notes) with the default
 * name replaced by `name`. The name is plain text, so it needs no JSON escaping.
 * With the default name the data itself is returned, untouched.
 */
export function renameIn<T>(data: T, name: string): T {
  if (name === DEFAULT_APP_NAME) return data
  return JSON.parse(JSON.stringify(data).replaceAll(DEFAULT_APP_NAME, name)) as T
}
