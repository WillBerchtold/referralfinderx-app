/**
 * Password rules, in one place.
 *
 * There are two forms that set a password -- the invite/recovery gate and the
 * self-service change in Settings -- and they must not disagree about what is
 * acceptable. A minimum enforced by one and not the other reads to the user as
 * the app changing its mind.
 *
 * This is the *client's* floor and it must not drop below the Supabase
 * project's own "Minimum password length", which is the one that actually
 * decides. They are currently both 12. If you raise it there, raise it here in
 * the same change: the only thing worse than a rejected password is one
 * rejected after the form said it was fine.
 *
 * 12 also happens to be the length of the temporary passwords a Master hands
 * out (made by the API), so account
 * provisioning sits exactly at the limit rather than under it. Raising the
 * server minimum past 12 without lengthening those would break user creation.
 */
export const MIN_PASSWORD_LENGTH = 12
