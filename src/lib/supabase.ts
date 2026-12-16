import { createClient } from '@supabase/supabase-js'
import { emailFreeStorage } from '../auth/emailFreeStorage'

const url = import.meta.env.VITE_SUPABASE_URL as string
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !anonKey) {
  throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set (check .env)')
}

// PKCE rather than the implicit default. What it
// changes and what it does not, verified against the installed SDK's
// callback dispatch (_initialize -> _isImplicitGrantCallback/_isPKCECallback,
// which detect by URL content, not by this setting):
//
// - Password sign-in (the primary flow: temporary password, forced change,
//   2FA enrollment) involves no callback URL and is untouched.
// - Flows THIS client initiates (resetPasswordForEmail behind
//   EMAIL_RESET_ENABLED, any future OAuth) now redirect back with a one-time
//   ?code= exchanged against a verifier held only in the initiating browser
//   -- no session tokens in the URL, and the SDK cleans the address bar with
//   replaceState, leaving no token-bearing history entry.
// - Setup links the API mints for a new account carry a
//   hashed token, `#setup_token=…&type=…`, that AuthProvider exchanges
//   with verifyOtp; that works whatever the flow type.
// - An implicit-grant link (`#access_token=…&refresh_token=…`, e.g. a default
//   Supabase dashboard invite or a generate_link action_link used as is) is
//   NOT consumed under PKCE: auth-js rejects it ("Not a valid PKCE flow url")
//   and leaves the hash in place. So such a fragment is dropped, unread,
//   before this client exists (auth/authFragment.ts, imported by main.tsx).
//   Every server-generated link must use the
//   setup_token handoff.
//
// The session is stored through emailFreeStorage (ZAP rule 120001): the
// same session in localStorage, with no email in it.
export const supabase = createClient(url, anonKey, {
  auth: { flowType: 'pkce', storage: emailFreeStorage },
})
