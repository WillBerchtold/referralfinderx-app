/**
 * Whether a signed-in account must choose a new
 * password before going on.
 *
 * `user_metadata` is writable by the account itself
 * (`auth.updateUser({ data: … })`), so on its own it cannot be what stops
 * someone holding a temporary password from skipping the change.
 * `app_metadata` can only be written with the service key, so it is the
 * server's word. The rule fails safe: either flag set means the change is
 * required, so clearing the user-writable one can never lift a flag the
 * server set. The user-writable flag still counts until the API sets
 * `app_metadata.must_change_password` itself (and clears it when the password
 * changes); see the audit-fix PR for the API field this needs.
 */
interface UserLike {
  app_metadata?: Record<string, unknown> | null
  user_metadata?: Record<string, unknown> | null
}

export function mustChangePassword(user: UserLike | null | undefined): boolean {
  if (!user) return false
  return user.app_metadata?.must_change_password === true || user.user_metadata?.must_change_password === true
}
