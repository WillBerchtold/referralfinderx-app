import { createContext, useContext } from 'react'
import type { TicketSummary } from './ticketsApi'
import type { AppNotification } from './types'

/**
 * What the notification poller knows, for the shell: the For me count behind the Tickets entry's
 * badge and the bell's unread count. The server's lists stay the source of truth: a dismissal on another
 * device clears these at the next poll.
 */
export interface NotificationsState {
  /** `GET /tickets/summary`'s `for_me`: the badge on Tickets. */
  forMe: number
  /** Undismissed notifications: the bell's count. */
  unread: number
  /** The last summary, or null before the first poll lands. */
  summary: TicketSummary | null
  /** The last `GET /notifications` rows, as the poll read them: the Tickets
   *  page joins its unread dots from these (no read of its own). Absent in a
   *  test double that does not need them. */
  notifications?: readonly AppNotification[]
  /** Close the pop-up notices on screen (the bell opening). Closed, not
   *  dismissed: the bell still lists them, and a poll does not bring them
   *  back. Absent in a test double that does not need it. */
  hushToasts?: () => void
  /** Poll now (after the bell marked rows read, or a ticket was opened). */
  refresh: () => void
}

export const NotificationsContext = createContext<NotificationsState>({
  forMe: 0, unread: 0, summary: null, notifications: [], refresh: () => {},
})

export function useNotifications() {
  return useContext(NotificationsContext)
}
