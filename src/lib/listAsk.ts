import { useAuth } from '../auth/AuthProvider'
import { hasRole } from '../auth/authAccess'
import { useAskOrReport } from './tickets'

/**
 * Who may ask for a name to be added to a standard list (an insurer, a
 * specialty, a subspecialty, a town). `POST /requests/addition` is for Advanced and Master accounts; a Lite or
 * Basic account is pointed to Ask or report instead, the way the town field worked before the request route.
 *
 * `request`: the viewer may send the request. `ask`: the Ask or report drawer, or null outside the app shell,
 * where a caller offers no button at all.
 *
 * `requestNames`: the viewer may send the several-names request a standard-list
 * picker builds (`names`, specialties and subspecialties only): Basic and up. Lite is pointed to Ask or report.
 *
 * No profile (signed out) reads as below Advanced (and below Basic), so it never offers a button the server would
 * refuse.
 */
export function useListAsk() {
  const { profile } = useAuth()
  const ask = useAskOrReport()
  return { request: hasRole(profile, 'steward'), requestNames: hasRole(profile, 'staff'), ask }
}

/** The words of the below-Advanced action, one place for every field. */
export const ASK_OR_REPORT_ACTION = 'Tell us in Ask or report'
