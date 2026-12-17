/**
 * The sign-in interface the API clients use (an OpenID Connect build's; the Supabase build's is
 * src/auth/session.ts): the access token for this API, and an id for what this browser keeps per person.
 */
import type { User } from 'oidc-client-ts'
import { userManager } from './config'

/**
 * The signed-in user, renewed first when the access token has run out. Null when nobody is signed in or the renewal
 * was refused (the sign-in at the identity system has ended); the dead copy is then dropped.
 */
export async function currentUser(): Promise<User | null> {
  const mgr = userManager()
  const user = await mgr.getUser()
  if (!user) return null
  if (!user.expired) return user
  try {
    return await mgr.signinSilent()
  } catch {
    await mgr.removeUser()
    return null
  }
}

/** The access token to send as the bearer, or null when nobody is signed in. */
export async function accessToken(): Promise<string | null> {
  return (await currentUser())?.access_token ?? null
}

/** The signed-in person's id at the identity system, or null. Reads this tab's stored sign-in only. */
export async function signedInId(): Promise<string | null> {
  return (await userManager().getUser())?.profile.sub ?? null
}
