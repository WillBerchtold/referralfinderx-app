import { createContext } from 'react'

/**
 * Opens a job aid in the guide panel over the current screen, rather than
 * navigating to `/docs/<id>`, which would unmount the screen behind it --
 * Search would lose its filters and results, a record card would close,
 * typed text would be gone. The shell provides the function
 * (`GuideDrawerHost`); `returnTo` is the control that focus goes back to when
 * the panel closes. Outside the shell (a test, the gallery) there is no host,
 * and the link navigates as it always did.
 */
export type OpenGuide = (id: string, returnTo: HTMLElement | null) => void

export const GuideDrawerContext = createContext<OpenGuide | null>(null)
