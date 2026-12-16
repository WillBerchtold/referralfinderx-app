import { resolveAuthEmailDomain } from './authEmailDomain'

// The sign-in domain of username-only accounts (see authEmailDomain.ts): a
// reserved `.internal` name by default, never a real deliverable domain.
const AUTH_EMAIL_DOMAIN = resolveAuthEmailDomain(import.meta.env.VITE_AUTH_EMAIL_DOMAIN)

/** A login field's value could be a real email (legacy accounts, or ones
 * created with SUPABASE_EMAIL_PROVISIONING on) or a username (the default
 * for new accounts) -- disambiguate by whether it looks like an email. */
export function resolveAuthEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase()
  return trimmed.includes('@') ? trimmed : `${trimmed}@${AUTH_EMAIL_DOMAIN}`
}
