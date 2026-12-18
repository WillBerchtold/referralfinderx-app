import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * The public demo's stand-in for src/lib/supabase.ts (vite.plugins.ts,
 * demoBuild): the demo signs no one in and calls no server, so the few
 * sign-in calls its pages can make (a password check and change in
 * Settings, a session read) answer here, in the page, and the Supabase
 * client is not part of the demo's files.
 */
const ok = async () => ({ data: { user: null, session: null }, error: null })

export const supabase = {
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    signInWithPassword: ok,
    updateUser: ok,
    signOut: async () => ({ error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
  // A stand-in for the few calls above, not a whole client.
} as unknown as SupabaseClient
