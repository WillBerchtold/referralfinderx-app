/** Where the served sample opens when its address names no page: the search, in the town the sample map covers. */
export const SAMPLE_OPENING = '/?locations=town%3A5507953000'

/** The fixture's first route: the page the address's fragment names, else the opening. */
export function initialRoute(): string {
  const hash = window.location.hash.slice(1)
  if (hash.startsWith('/')) return hash
  return window.location.pathname === '/ui-shell' ? SAMPLE_OPENING : '/'
}
