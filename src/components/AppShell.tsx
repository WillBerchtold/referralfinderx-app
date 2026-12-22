import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { actingRole, hasRole, useAuth } from '../auth/authAccess'
import { useNotifications } from '../lib/useNotifications'
import { useMediaQuery } from '../lib/useMediaQuery'
import { PaletteContext, type PagePaletteHandlers } from '../lib/palette'
import Button from '../ui/Button'
import Drawer from '../ui/Drawer'
import Icon from '../ui/Icon'
import RfxMark from '../ui/RfxMark'
import AskOrReport from '../pages/tickets/AskOrReport'
import { AskOrReportContext, type AskOrReportSeed } from '../lib/tickets'
import AvatarMenu from './AvatarMenu'
import CommandPalette from './CommandPalette'
import NotificationBell from './NotificationBell'
import PhoneBar from './PhoneBar'
import {
  NAV, NAV_GROUPS, NAV_GROUP_LABEL, PHONE_NAV, TICKETS_ROUTE, breadcrumbFor, countedLabel,
  isEntryCurrent, type NavBadgeSource, type NavEntry,
} from './navEntries'
import { docTitleFor } from '../lib/docsSource'
import { stripOwnCode } from '../lib/orgPath'
import FaxLine from '../ui/FaxLine'
import { FaxLineContext, type FaxLineSay } from './faxLine'
import { PageHeadingContext } from './pageTitle'
import HowDoI from './HowDoI'
import GuideDrawerHost from './GuideDrawer'
import { HowDoIScreenContext } from './howDoIScreen'
import { APP_NAME } from '../lib/appName'

/** The top bar's "How do I…?" list, in the bar's own order. */
const SHELL_AIDS = ['go-to-a-page', 'filing-a-ticket', 'messages', 'notifications']

/**
 * The chip inside the Go to a page button. Read once at module load -- the
 * keyboard under the person's hands does not change mid-session.
 */
const PALETTE_SHORTCUT =
  typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent)
    ? '⌘K'
    : 'Ctrl K'

/**
 * One destination in the side menu (shell.css `.nav a`): the glyph, the
 * name, and Tickets' For me count at the end of the row. In the icon rail
 * (761-1023 wide) the name leaves the box but never the accessible name,
 * the count moves to the glyph's corner, and the browser's own tooltip says
 * the name on hover -- an icon rail whose glyphs are its only labels is a
 * memory test.
 */
function RailItem({ entry, iconRail, count, current }: {
  entry: NavEntry
  iconRail: boolean
  count: number
  current: boolean
}) {
  const named = countedLabel(entry.label, count)
  return (
    <Link
      to={entry.to}
      aria-current={current ? 'page' : undefined}
      aria-label={iconRail || count > 0 ? named : undefined}
      title={iconRail ? named : undefined}
      className="focus-inset"
      data-nav={entry.to}
    >
      <span className="nav-ico"><Icon name={entry.icon} size="lg" /></span>
      <span className="txt">{entry.label}</span>
      {count > 0 && <span className="count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </Link>
  )
}

/** What the page says in the fax header line (faxLine.ts), held outside the
 *  shell's state so publishing it re-renders the line, not the shell. */
interface FaxStore {
  publish: (say: FaxLineSay | null, over?: boolean) => void
  subscribe: (listener: () => void) => () => void
  get: () => FaxLineSay | null
}

function createFaxStore(): FaxStore {
  let say: FaxLineSay | null = null
  let sayOver: FaxLineSay | null = null
  const listeners = new Set<() => void>()
  return {
    publish: (next, over) => {
      if (over) sayOver = next
      else say = next
      for (const l of listeners) l()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    get: () => sayOver ?? say,
  }
}

const NO_SAY: FaxLineSay = {}

/** The shell's fax header line, reading the page's words from the store. Until
 *  a page says something the line holds the day and the time alone; a hidden
 *  page's words are never shown over the not-available line. */
function ShellFaxLine({ store, phone }: { store: FaxStore; phone: boolean }) {
  // Plain state fed by the store, not useSyncExternalStore: a page publishes
  // from its effects while a navigation renders in the background, and a
  // store read mid-render would make React redo that whole render at once.
  const [pageSay, setPageSay] = useState(store.get)
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- catch up with words published before this line subscribed
    setPageSay(store.get())
    return store.subscribe(() => setPageSay(store.get()))
  }, [store])
  const fromPage = Boolean(pageSay?.words)
  return <FaxLine say={pageSay ?? NO_SAY} fromPage={fromPage} phone={phone} />
}

/**
 * The frame (shell.css `.rail`, `.topbar`, `.faxline`): the side menu down the
 * left with the filed tab, the fax header line over the page, the page's
 * title as the first thing in the page, and `main`, the one scroller.
 *
 *   1024 and wider  the labelled side menu (224), in its groups, with the
 *                   account at its foot; the fax header line holds the day,
 *                   the time and the page's words, then Go to a page
 *                   (Ctrl K), Ask or report and the bell.
 *   761 to 1023     the same menu as a 76-wide icon rail; counts become
 *                   corner badges.
 *   760 and under   no side menu: the phone top (the mark and the name, the
 *                   bell and the avatar), the fax header line as a 32-tall
 *                   row under it, and the phone bar along the bottom (Ask or
 *                   report is on the Tickets tab).
 *
 * There is one frame. Top-rail navigation is retired: an account still set
 * to `navigation: 'top'` (saved by earlier versions) gets this side menu,
 * with nothing written back.
 *
 * `main` sits at the same place in the same element at every width, so React
 * reconciles rather than remounts when the window crosses a breakpoint, and
 * a page's own state (filters, the selected row, an open drawer, the scroll
 * position) survives it.
 */
export default function AppShell() {
  const { profile } = useAuth()
  const { pathname: fullPath } = useLocation()
  // Signed-in pages live under `/<code>/…`. The title and the current menu
  // entry name the route, so they read the path with the account's own code
  // prefix stripped -- otherwise every coded page reads "Page not found".
  const pathname = stripOwnCode(fullPath, profile?.org?.code ?? null)
  const navigate = useNavigate()
  // The For me count behind the Tickets entry's badge; it rides the
  // notification poll.
  const { forMe } = useNotifications()
  const counts: Partial<Record<NavBadgeSource, number>> = useMemo(
    () => ({ tickets_for_me: forMe }),
    [forMe],
  )
  const countOf = (entry: NavEntry) => (entry.badge ? counts[entry.badge] ?? 0 : 0)

  /* The breakpoints are asked in JS, not written as CSS classes: two navigation
     landmarks in the DOM with one of them display:none is still two landmarks
     to anything reading the page, and a hidden rail would ship the whole
     phone bar to a desktop. One chrome exists at a time. The icon rail's look
     (761-1023) is shell.css's; JS only needs to know it for the labels. */
  const phone = !useMediaQuery('(min-width: 761px)')
  const wide = useMediaQuery('(min-width: 1024px)')
  const iconRail = !phone && !wide

  // Ask or report: one drawer, opened from the top
  // bar on a computer, from the Tickets page and from an office panel. Each
  // opening mounts it fresh with its seed.
  const [ask, setAsk] = useState<{ n: number; seed?: AskOrReportSeed } | null>(null)
  const openAsk = useCallback((seed?: AskOrReportSeed) => setAsk((cur) => ({ n: (cur?.n ?? 0) + 1, seed })), [setAsk])
  const askContext = useMemo(() => ({ open: openAsk }), [openAsk])
  const onTickets = pathname === TICKETS_ROUTE || pathname.startsWith(`${TICKETS_ROUTE}/`)
  /* One "How do I…?" per screen: a screen's own link counts itself in while it is drawn
     (HowDoIScreenContext), and the top bar's copy steps aside for it. */
  const [pageHowDoI, setPageHowDoI] = useState(0)
  const claimHowDoIScreen = useCallback(() => {
    setPageHowDoI((n) => n + 1)
    return () => setPageHowDoI((n) => n - 1)
  }, [])
  const onDocs = pathname === '/docs' || pathname.startsWith('/docs/')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const paletteHandlers = useRef<PagePaletteHandlers>({})

  // The title names the route with the menu's own words. A guide still takes
  // its own title through the manifest's resolver, which takes the role: a
  // chapter this account cannot read must not be named in the bar above
  // the refusal either.
  const crumb = breadcrumbFor(pathname, (id) => docTitleFor(id, actingRole(profile)))
  const visible = NAV.filter((entry) => !entry.min || hasRole(profile, entry.min))
  const phoneEntries = PHONE_NAV.filter((entry) => !entry.min || hasRole(profile, entry.min))

  // What the page says in the fax header line (faxLine.ts): the search in
  // words and the count. Until a page says something the line holds the day
  // and the time alone -- never the page's name, which is the title 40 px
  // below it (the line is never a second title). Held in a small store, not in the shell's state: a page saying its
  // search re-draws the line alone, never the shell and the page under it
  // (in the shell's state, each search would re-draw the whole Search page
  // twice more, in one piece, as the words and the count changed).
  const [faxStore] = useState(createFaxStore)

  // The page's title (the page-title contract, pageTitle.ts: one h1 per page).
  // A destination says its name. A record opened from one
  // (an office, a group, a guide, a ticket on its own page) draws its own way
  // back and its own name, so the shell adds nothing over it: no crumb
  // repeating where you are. At a desk an open ticket sits beside the list,
  // still the Tickets page, so it keeps that page's title. Where the shell
  // draws no title, the record's name is the page's h1: the shell tells the
  // page so through PageHeadingContext (1 here, 2 under a title it drew).
  const pageTitle: string | null = crumb.section
    ? (wide && onTickets ? crumb.section : null)
    : crumb.title

  // The browser tab names the page, then the product, so a screen reader
  // announces where a move landed (WCAG 2.4.2).
  const documentTitle = [crumb.title, crumb.section, APP_NAME].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = documentTitle
    return () => { document.title = APP_NAME }
  }, [documentTitle])

  // Every page opens at its top. `main` is the one scroller and it outlives
  // the pages, so without this a page opened from halfway down another one
  // (Settings from a long search) started where that one left off, its first
  // card under the sticky bar. Only a new page resets it: a query or hash
  // change, or a record's drawer, stays where the person is. The open ticket
  // beside the list (1024 and up) is still the Tickets page -- the list keeps
  // its place; under 1024 the ticket is a page of its own. A layout effect,
  // so the new page never paints at the old offset, and a page's own effect
  // (a linked ticket scrolled into view) still runs after it.
  const mainRef = useRef<HTMLElement>(null)
  const pageKey = wide && onTickets ? TICKETS_ROUTE : pathname
  useLayoutEffect(() => {
    const main = mainRef.current
    if (main && main.scrollTop !== 0) main.scrollTop = 0
  }, [pageKey])

  // The palette answers from anywhere, including inside a page's own field --
  // that is the point of a global shortcut. Alt is excluded so it does not
  // swallow the composed characters some keyboard layouts put on Ctrl+Alt+K.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      if (e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setPaletteOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    /*
      Exactly one viewport tall, and it never scrolls itself: `main` is the only
      scroll container in the app. `dvh` rather than `vh` so a mobile toolbar
      sliding away doesn't leave a strip of canvas below the fold.
      `overflow-clip`, not `overflow-hidden`: a hidden box is still a scroll
      container, and focus or scrollIntoView will quietly scroll it -- which
      slid the whole frame (bar, rail and all) up past the viewport on a long
      review queue. A clipped box cannot be scrolled by anything.
    */
    <HowDoIScreenContext.Provider value={claimHowDoIScreen}>
    <GuideDrawerHost>
    <AskOrReportContext.Provider value={askContext}>
    <PaletteContext.Provider value={paletteHandlers}>
    <FaxLineContext.Provider value={faxStore.publish}>
    <PageHeadingContext.Provider value={pageTitle === null ? 1 : 2}>
      <div className="h-dvh flex flex-col overflow-clip text-[var(--ink)] print:h-auto print:overflow-visible">
        {/* The first Tab stop: past the menu and the bar to the page (WCAG
            2.4.1). Unseen until it has focus. Focus is
            moved by hand: a bare #main would be a route change on the
            fixture's hash routes. */}
        <a
          href="#main"
          className="skip-link sr-only no-print"
          onClick={(e) => { e.preventDefault(); mainRef.current?.focus() }}
        >
          Skip to the page
        </a>

        {/* min-h-0 is what keeps `main`'s overflow honest: without it the row's
            min-content height is its content's full height, so `overflow-y-auto`
            below never has a bounded box to scroll in. */}
        <div className="flex flex-1 min-h-0">
          {!phone && (
            /* Not a scroller: the destinations fit at 768 tall at every level
               (scripts/screens checks it), and the account
               menu opens upwards out of its foot, so nothing here is clipped
               or scrolls beside `main`. */
            <aside className="rail no-print" data-tour="side-menu">
              <div className="brand">
                <RfxMark size={32} />
                <span>{APP_NAME}</span>
              </div>
              <nav aria-label="Main" className="nav">
                {NAV_GROUPS.map((group) => {
                  const entries = visible.filter((entry) => entry.group === group)
                  if (entries.length === 0) return null
                  const heading = NAV_GROUP_LABEL[group]
                  return (
                    <div key={group} className="nav-group">
                      {heading && <div className="nav-label">{heading}</div>}
                      {entries.map((entry) => (
                        <RailItem
                          key={entry.to}
                          entry={entry}
                          iconRail={iconRail}
                          count={countOf(entry)}
                          current={isEntryCurrent(entry.to, pathname)}
                        />
                      ))}
                    </div>
                  )
                })}
              </nav>
              <div className="rail-foot">
                <AvatarMenu place="rail" />
              </div>
            </aside>
          )}

          <div className="fcol flex min-h-0 min-w-0 flex-1 flex-col">
            {/* The fax header line: the top bar, with no glass. The day and the
                time, the page's words and count, then the app's own controls:
                Go to a page, Ask or report, the bell. A page's actions are the
                page's business and stand in its own toolbar row -- the bar
                offers no slot for them, so nothing a page holds can widen it.
                The page's title is not here: it is the first thing in the
                page (`.page-head` below). On a phone the bar is the phone
                top bar: the mark and the name, the bell and
                the account; the fax header line is its own row under it. */}
            <header className="topbar no-print" data-shell-bar="">
              {phone ? (
                <>
                  <RfxMark className="brand-mini" size={28} />
                  <span className="word">{APP_NAME}</span>
                  <span className="spacer" />
                </>
              ) : (
                <ShellFaxLine store={faxStore} phone={false} />
              )}
              {!phone && (
                <button
                  type="button"
                  className="jump focus-inset"
                  data-tour="jump"
                  onClick={() => setPaletteOpen(true)}
                  aria-expanded={paletteOpen}
                  aria-haspopup="dialog"
                  aria-keyshortcuts="Control+K Meta+K"
                >
                  <Icon name="search" size="md" />
                  Go to a page
                  <kbd>{PALETTE_SHORTCUT}</kbd>
                </button>
              )}
              {/* The shell's one "How do I…?": between Go to a page and Ask
                  or report, the aids for the controls on this bar -- going to
                  a page, a ticket, the messages, the bell. One link per
                  screen, so not on a screen that places its own, nor on
                  /docs, where these links lead; and only on the full desk bar
                  (1024 and up): beside the icon rail the bar has no room for
                  it and the fax line's count would be pushed out of its box.
                  A phone and a tablet read these
                  aids from the shelf. */}
              {wide && !onDocs && pageHowDoI === 0 && (
                <HowDoI ids={SHELL_AIDS} align="end" className="shrink-0" chrome />
              )}
              {/* A toggle, not a link: the drawer opens over the current view
                  and is non-modal, so nobody loses their place to report on it.
                  Desk only: the phone bar holds the
                  logo, the name, the bell and the avatar, and a phone asks or
                  reports from the Tickets tab (and an office's own panel). */}
              {/* Not on Tickets itself, whose own intro line holds the
                  button. */}
              {!phone && !onTickets && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="chat"
                  aria-label="Ask or report"
                  data-tour="ask-or-report"
                  aria-expanded={ask !== null}
                  aria-haspopup="dialog"
                  onClick={() => (ask ? setAsk(null) : openAsk())}
                  className="shrink-0"
                >
                  Ask or report
                </Button>
              )}
              <NotificationBell />
              {phone && <AvatarMenu place="phone" />}
            </header>
            {/* A named region: outside the top bar and outside main, the
                line would be content in no landmark. */}
            {phone && (
              <div className="faxbar no-print" data-shell-bar="" role="region" aria-label="Page summary">
                <ShellFaxLine store={faxStore} phone />
              </div>
            )}

            {/* tabIndex -1 so focus has somewhere sane to land when an overlay
                closes and its opener has gone with it. `relative` makes `main`
                the containing block of every absolutely placed thing a page
                draws (the sr-only live regions and captions above all): without
                it they are placed against the frame outside `main`, escape its
                clip, and a 700-row queue's labels stretched the frame 24,000px
                past the viewport -- the second scrollbar. `overflow-x-hidden`: never a
                sideways scrollbar. A page wider than its column is a bug in the
                page (scripts/screens/containment.mjs measures every clipping box,
                `main` included, run by layout-check and ui-check), not
                something to scroll to. `scrollbar-gutter: stable`: the
                scrollbar's lane is kept whether or not a page is long enough to
                need it, so switching between a long tab and a short one never
                moves the column sideways. */}
            <main ref={mainRef} id="main" className="relative flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]" tabIndex={-1}>
              {/* The page's title, in the page: the first thing
                  in the column, at the page role, for a destination
                  ("Tickets"). A record has none from the shell (see
                  pageTitle). It wraps rather than cuts; the
                  full name is also its hover text at a desk. */}
              {pageTitle !== null && (
                /* A page may put one quiet aside on its title row
                   (`[data-head-aside]`, Settings' "How do I…?"): then the
                   row is a line,
                   the title first and the aside at its end on the title's
                   baseline. A page with none keeps the plain block. */
                <div className="page-head [&:has(>[data-head-aside])]:flex [&:has(>[data-head-aside])]:flex-wrap [&:has(>[data-head-aside])]:items-baseline [&:has(>[data-head-aside])]:justify-between [&:has(>[data-head-aside])]:gap-x-4 [&:has(>[data-head-aside])]:gap-y-1 [&:has(>[data-head-aside])>.page-title]:min-w-0">
                  <h1 className="page-title" title={phone ? undefined : pageTitle}>
                    {pageTitle}
                  </h1>
                </div>
              )}
              <Outlet />
            </main>
          </div>
        </div>

        {phone && (
          <PhoneBar entries={phoneEntries} counts={counts} pathname={pathname} code={profile?.org?.code ?? null} />
        )}

        {/* Ask or report, in a record card over whatever the user was doing.
            Non-modal on purpose -- the page behind stays readable, so a wrong
            fax can be described while looking at it. Esc, the close button and
            the top-bar control all pull it back in. */}
        <Drawer
          open={ask !== null}
          onClose={() => setAsk(null)}
          title="Ask or report"
          width="min(36rem, 94vw)"
          modal={false}
        >
          {ask && <AskOrReport key={ask.n} seed={ask.seed} onClose={() => setAsk(null)} />}
        </Drawer>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          destinations={visible}
          tickets={{
            master: hasRole(profile, 'owner'),
            ask: () => openAsk(),
            openNumber: (n: number) => navigate(TICKETS_ROUTE, { state: { findNumber: n } }),
          }}
        />
      </div>
    </PageHeadingContext.Provider>
    </FaxLineContext.Provider>
    </PaletteContext.Provider>
    </AskOrReportContext.Provider>
    </GuideDrawerHost>
    </HowDoIScreenContext.Provider>
  )
}
