import type { ToastOptions } from '../../ui/Toast'

/**
 * The notice a catalog add shows when the API answers 200: the name was
 * already there, so nothing was made and the list shows the one existing
 * entry. Neutral, not a problem.
 */
export const ALREADY_IN_LIST: ToastOptions = { intent: 'neutral', title: 'Already in your list' }
