import { createContext, useContext } from 'react'

/**
 * The page-title contract: every page has exactly one
 * h1, at every size.
 *
 * AppShell draws the h1 for a destination ("Tickets", "Settings") in
 * `.page-head`; the page's own headings then start at h2. A record opened as a
 * page of its own (an office at `/offices/:id`, a group, a ticket under 1024)
 * draws no title from the shell, so its name is the page's h1 and its other
 * headings follow from h2.
 *
 * The shell says which by providing the level a page's top heading takes:
 * `1` when the shell drew no title, `2` when it drew one. A record renders its
 * name at the level it is given (`usePageHeadingLevel()`), so a record opened
 * in a drawer or a panel over Search (where Search's h1 stands) stays an h2
 * and a record page gets the h1, with no flag passed down by hand. Outside the
 * shell (the sign-in screens, a component test) there is no h1 from the shell
 * and the level is 2, the record's old heading.
 */
export type PageHeadingLevel = 1 | 2

export const PageHeadingContext = createContext<PageHeadingLevel>(2)

/** The level the page's top heading (a record's name) takes here. */
export function usePageHeadingLevel(): PageHeadingLevel {
  return useContext(PageHeadingContext)
}
