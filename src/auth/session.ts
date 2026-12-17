/**
 * The sign-in interface the API clients use: the signed-in person's access token, and an id for what this browser
 * keeps per person. This file is the Supabase build's. An OpenID Connect build replaces it with
 * src/auth/oidc/session.ts (vite.plugins.ts, signInChoice), so the Supabase client is never part of that build.
 */
import { supabase } from '../lib/supabase'

/** The access token to send as the bearer, or null when nobody is signed in. Reads the stored session only. */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

/** The signed-in person's id at the sign-in service, or null. Reads the stored session only (no network call). */
export async function signedInId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user?.id ?? null
}
