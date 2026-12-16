import { createContext } from 'react'

/**
 * One "How do I…?" per screen. A screen that places its own link says so here while that link is
 * drawn, and the shell leaves its top-bar copy out for as long as it does:
 * the page's link is the one the screen keeps. A role refusal
 * (RequireRole's "This page needs ... access") claims too, with no link of
 * its own: aids beside a screen the viewer cannot use serve nobody. The
 * shell provides the
 * function; it counts the page links on screen and returns the release.
 * Chrome links (the top bar's own, the account menu's) never claim. Outside
 * the shell (a test, the gallery) there is nothing to tell.
 */
export type ClaimHowDoIScreen = () => () => void

export const HowDoIScreenContext = createContext<ClaimHowDoIScreen | null>(null)
