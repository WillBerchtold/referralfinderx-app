/**
 * A one-line message that must outlive the Set-password card. When the API could not be told
 * about an own-password change the person is let in anyway (the password did change), so the sentence cannot
 * live on the card that is about to unmount. SetPassword posts it here; `PasswordNotice` (mounted once, inside
 * the toast stack) shows it as a standing toast on whatever screen comes next. Module state, not storage:
 * nothing is written to the device.
 */
/** What is still true when the API was not told. Settings › Account › Password says it as the second sentence of
 *  its own "Password changed" alert, so it is not posted as a toast there. */
export const OTHER_DEVICES_MAY_STAY = 'Other devices may stay signed in until they next refresh.'

export const PASSWORD_CHANGED_NOT_TOLD = `Your password changed. ${OTHER_DEVICES_MAY_STAY}`

/**
 * Whether a failed "password changed" call is worth the notice. Only a network error (no answer), a 5xx or a 401
 * means the API may not have ended the other sessions. A 403 is an answer: a clinic that is "not open yet" has no
 * other devices, and "not proven" means the sign-in service saw no recent change; the person goes through with nothing
 * said. Any other status is a plain refusal of the call, not a failure to reach the API.
 */
export function noticeWorthy(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status !== 'number') return true
  return status >= 500 || status === 401
}

type Listener = () => void
let pending: string | null = null
const listeners = new Set<Listener>()

export function postPasswordNotice(message: string): void {
  pending = message
  listeners.forEach((l) => l())
}

/** Take the waiting message (once), or null. */
export function takePasswordNotice(): string | null {
  const m = pending
  pending = null
  return m
}

export function subscribePasswordNotice(l: Listener): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
