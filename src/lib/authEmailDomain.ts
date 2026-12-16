/**
 * The sign-in domain of username-only accounts.
 *
 * The API gives an account made with a username (no email) a sign-in
 * identity of `<username>@<domain>` in Supabase Auth. When the API's sign-in
 * lookup does not answer, the sign-in screen adds the same domain to a bare
 * username itself (`authEmail.ts`), so the value must equal the one the API
 * uses.
 *
 * The default is the domain the API uses unless it is told otherwise. It sits
 * under `.internal`, a top-level name reserved for private use that never
 * resolves on the internet: no host answers it and no mail is ever sent to it.
 * Set `VITE_AUTH_EMAIL_DOMAIN` at build time only if your API uses another.
 */
export const DEFAULT_AUTH_EMAIL_DOMAIN = 'users.referralfinderx.internal'

/** Two or more dot-separated labels of lowercase letters, digits and inner hyphens. */
const DOMAIN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

/** The domain to use: the trimmed, lowercased value, or the default when unset or blank. Throws on anything but a plain domain. */
export function resolveAuthEmailDomain(value: string | undefined): string {
  const raw = (value ?? '').trim().toLowerCase()
  if (!raw) return DEFAULT_AUTH_EMAIL_DOMAIN
  if (!DOMAIN.test(raw)) {
    throw new Error(`VITE_AUTH_EMAIL_DOMAIN must be a plain domain such as users.example.internal: ${raw}`)
  }
  return raw
}
