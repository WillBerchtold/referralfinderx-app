import { createContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { CurrentUser } from '../lib/types'

export interface AuthState {
  session: Session | null
  profile: CurrentUser | null
  loading: boolean
  /** Set when a session exists but no `users` row was provisioned for this email. */
  unprovisioned: boolean
  /**
   * With `unprovisioned`: the server's own sentence when the 403 was its sign-in hold or its closed organization
   * ("ReferralFinderX is closed for your organisation. …"), shown in place of "no account
   * has been set up". Null or absent for any other 403.
   */
  signinRefusal?: string | null
  /** Set when the session came from a password-recovery or invite link -- the user must set a password before entering the app. */
  passwordRecovery: boolean
  clearPasswordRecovery: () => void
  /** Set when a setup link's one-time token was refused -- expired or already
   *  used. There is no session in that state, so SetPassword shows this
   *  instead of a form whose submit could only fail. */
  setupLinkError: string | null
  /**
   * Supabase's assurance level for this session. `current` is what the session
   * has cleared; `next` is what it could reach -- so `aal1`/`aal2` means a
   * factor is enrolled and the code has not been entered yet, while
   * `aal1`/`aal1` means nothing is enrolled.
   *
   * Null until it has been read once. The server is what actually enforces this
   * (`mfa_required` on the profile); these values only decide which screen to
   * show, because a hidden button is not an access control.
   */
  aal: { current: string | null; next: string | null } | null
  refreshAal: () => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

export const AuthContext = createContext<AuthState | undefined>(undefined)
