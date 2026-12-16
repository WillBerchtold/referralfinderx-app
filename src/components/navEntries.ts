import type { Role } from '../lib/types'
import type { IconName } from '../ui/Icon'

/**
 * The destinations, and how a route names itself in the top bar.
 *
 * Data, not components: AppShell, PhoneBar, AvatarMenu and the command
 * palette all read the same list, and a module that exported a component
 * beside it would make every one of them a fast-refresh boundary.
 */

/** The side menu's groups: Directory, Your work, Help and settings, Master. */
export type NavGroup = 'directory' | 'work' | 'help' | 'master'

export interface NavEntry {
  to: string
  icon: IconName
  label: string
  /** Minimum role, omitted when every role sees it. */
  min?: Role
  /**
   * Where the entry's count comes from, drawn beside its label. A name, not a
   * number: this module is data, and the shell reads the count.
   */
  badge?: NavBadgeSource
  /** The side menu group it sits in. Omitted on the phone bar's own list. */
  group?: NavGroup
}

/** The counts an entry may carry. Tickets carries the For me count. */
export type NavBadgeSource = 'tickets_for_me'

/** The words a counted destination says to a screen reader: "Tickets, 3
 *  need you". The drawn number is hidden from it, so the fact is said once. */
export function countedLabel(label: string, count: number): string {
  if (count <= 0) return label
  return `${label}, ${count} need${count === 1 ? 's' : ''} you`
}

/** The Tickets page. Named once, so nothing spells the path by hand. */
export const TICKETS_ROUTE = '/tickets'

/** The shelf of job aids. Named once, so nothing spells the path by hand. */
export const DOCS_ROUTE = '/docs'

/** What the menu, the top bar and the reader's way back call it. */
export const GUIDES_LABEL = 'Guides'

/** The heading each side menu group carries: "Directory" over Search alone, "Your work" over
 *  Tickets and Updates and data (and, for Advanced and up, Directory history),
 *  then "Help and settings". */
export const NAV_GROUP_LABEL: Record<NavGroup, string | null> = {
  directory: 'Directory',
  work: 'Your work',
  help: 'Help and settings',
  master: 'Master',
}

/** The groups in the order the side menu draws them. */
export const NAV_GROUPS: NavGroup[] = ['directory', 'work', 'help', 'master']

/**
 * The side menu, in its order and with its names: Search, Tickets (with the For me
 * count), Updates and data, Directory history; "Help and settings":
 * Settings, Advanced settings; "Master": Dashboard, Master settings.
 *
 * The `min` gates are the ones this list has always carried: a Lite account
 * sees Search, Tickets and Settings; "Updates and data" is `min: 'staff'` (the
 * change-request queue, which Lite has no route into from either direction).
 *
 * Guides comes first under "Help and settings", help before Settings, for every
 * level -- every level has a shelf. It takes no phone-bar slot (`PHONE_NAV`
 * stays at four): on a phone the account menu carries it, with the rest of
 * what the bar leaves out (`OFF_PHONE_BAR`). Go to a page lists it as a
 * destination, as it lists every entry here.
 */
export const NAV: NavEntry[] = [
  { to: '/', icon: 'search', label: 'Search', group: 'directory' },
  { to: TICKETS_ROUTE, icon: 'ticket', label: 'Tickets', badge: 'tickets_for_me', group: 'work' },
  { to: '/requests', icon: 'updates', label: 'Updates and data', min: 'staff', group: 'work' },
  // The reviewed change trail. Named "Directory history" rather than "History"
  // so it does not read as the same thing as Advanced settings' Undo history,
  // which is a different mechanism.
  { to: '/history', icon: 'history', label: 'Directory history', min: 'steward', group: 'work' },
  { to: DOCS_ROUTE, icon: 'help', label: GUIDES_LABEL, group: 'help' },
  { to: '/settings', icon: 'cog', label: 'Settings', group: 'help' },
  { to: '/catalog', icon: 'sliders', label: 'Advanced settings', min: 'steward', group: 'help' },
  { to: '/master-dashboard', icon: 'gauge', label: 'Dashboard', min: 'owner', group: 'master' },
  { to: '/master', icon: 'shield', label: 'Master settings', min: 'owner', group: 'master' },
]

/**
 * Four is the most the phone bar holds: a fifth column makes each target
 * narrower than a thumb. Read by the test that guards it, so the number is
 * stated once rather than asserted as a literal in a file nobody reads with
 * this one.
 */
export const PHONE_BAR_MAX = 4

/**
 * What the phone tab bar carries (shell.css `.tabbar`): Search, Tickets,
 * Updates (Basic and up), Settings -- a Lite bar is Search, Tickets,
 * Settings. The labels are the ones a 25%-wide target can hold ("Updates",
 * not "Updates and data"). A separate list from NAV, not a slice of it: that is
 * what keeps it at four when NAV grows. Everything else reaches the phone
 * through the avatar menu.
 */
export const PHONE_NAV: NavEntry[] = [
  { to: '/', icon: 'search', label: 'Search' },
  { to: TICKETS_ROUTE, icon: 'ticket', label: 'Tickets', badge: 'tickets_for_me' },
  { to: '/requests', icon: 'updates', label: 'Updates', min: 'staff' },
  { to: '/settings', icon: 'cog', label: 'Settings' },
]

/** What the phone bar leaves out, and the avatar menu therefore has to carry. */
export const OFF_PHONE_BAR: NavEntry[] = NAV.filter(
  (entry) => !PHONE_NAV.some((onBar) => onBar.to === entry.to),
)

/** A muted section, then the page. The section is omitted where there is none. */
export interface Breadcrumb {
  section?: string
  title: string
}

/**
 * The top bar's title for each route: the menu's own name for it, word for
 * word -- a page never calls itself something the menu doesn't. One
 * exception: the Search page's title is "Find an office", while its menu
 * entry says
 * "Search".
 */
export const SEARCH_PAGE_TITLE = 'Find an office'
const CRUMBS: Record<string, Breadcrumb> = {
  '/': { title: SEARCH_PAGE_TITLE },
  '/requests': { title: 'Updates and data' },
  '/history': { title: 'Directory history' },
  '/settings': { title: 'Settings' },
  '/catalog': { title: 'Advanced settings' },
  '/master-dashboard': { title: 'Dashboard' },
  '/master': { title: 'Master settings' },
  [TICKETS_ROUTE]: { title: 'Tickets' },
  [DOCS_ROUTE]: { title: GUIDES_LABEL },
  '/ui': { title: 'Component gallery' },
}

/** A record opened from Search, by the kind in `/directory/:kind/:id`. */
const RECORD_TITLE: Record<string, string> = {
  group: 'Group',
  place: 'Place',
  person: 'Person',
}

/**
 * A record opened from Search reads `Search / Office` (or Group, Place,
 * Person -- the record's own kicker, so it has one name): the section is the
 * menu name that leads there.
 *
 * `Guides / <title>` needs the object's own title, and this module is data:
 * it has never heard of a manifest and must not start now. The shell passes
 * the resolver in, the same way it passes anything else a page owns. A guide
 * this reader may open is a record opened from Guides: it draws its own name
 * as the page's h1, so the crumb carries a section and the shell draws no
 * title. Where the title does not resolve -- an object above the reader's
 * level (refused), an id the edition never had, or no resolver at all -- the
 * crumb is plain "Guides", so the shell draws that as the page's one h1 over
 * the refusal or the not-found answer, and names nothing it refused (the two
 * cases read the same from outside).
 */
export function breadcrumbFor(
  pathname: string,
  docTitle?: (id: string) => string | undefined,
): Breadcrumb {
  const crumb = CRUMBS[pathname]
  if (crumb) return crumb
  if (pathname.startsWith('/offices/')) return { section: 'Search', title: 'Office' }
  const record = /^\/directory\/([^/]+)\/[^/]+$/.exec(pathname)
  if (record) return { section: 'Search', title: RECORD_TITLE[record[1]] ?? 'Record' }
  if (pathname.startsWith(`${TICKETS_ROUTE}/`)) return { section: 'Tickets', title: 'Ticket' }
  if (pathname.startsWith(`${DOCS_ROUTE}/`)) {
    const title = docTitle?.(pathname.slice(DOCS_ROUTE.length + 1))
    return title ? { section: GUIDES_LABEL, title } : { title: GUIDES_LABEL }
  }
  // Any address no route knows lands on the 404 (App.tsx), so the bar names
  // that screen rather than repeating the brand the side menu already shows.
  return { title: 'Page not found' }
}

/** Whether a destination owns this pathname -- the same judgement NavLink makes. */
export function isDestinationActive(to: string, pathname: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
}

/**
 * Whether a menu entry draws as the current page. Search also owns the
 * records opened from it (`/offices/:id`, `/directory/:kind/:id`), the same
 * way the top bar reads `Search / Office` there.
 */
export function isEntryCurrent(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/' || pathname.startsWith('/offices/') || pathname.startsWith('/directory/')
  return isDestinationActive(to, pathname)
}
