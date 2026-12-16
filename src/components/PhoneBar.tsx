import { Link } from 'react-router-dom'
import Icon from '../ui/Icon'
import { countedLabel, isEntryCurrent, type NavBadgeSource, type NavEntry } from './navEntries'

/**
 * The phone's destinations, along the bottom where a thumb already is
 * (shell.css `.tabbar`, at 760 wide and under): Search, Tickets, Updates (Basic and up), Settings, each a glyph
 * over its label, the current one in ink with a green glyph and a 3 px green
 * cap along its top edge, Tickets carrying the For me count as a badge on its
 * glyph. Guides never takes a slot: the account menu carries it, with
 * everything else the bar leaves out (navEntries OFF_PHONE_BAR).
 *
 * Equal columns, so a Lite bar of three spreads evenly instead of leaving a
 * gap on the right; the safe-area insets keep the labels clear of the home
 * indicator and the rounded corners. It sits below `main` in the frame rather
 * than fixed over it, so `main` stays the one scroller and nothing scrolls
 * underneath the bar.
 *
 * `pathname` is the route with the account's own `/<code>` prefix already
 * stripped (AppShell, orgPath.stripOwnCode): signed-in pages live under
 * `/<code>/…`, and the raw address would leave every tab unmarked there. For
 * the same reason a tab links under the code (`/<code>/tickets`), so a tap
 * goes straight to the page instead of through CodePrefix's redirect, which
 * draws the boot screen for a frame and mounts the whole frame again.
 */
export default function PhoneBar({ entries, counts = {}, pathname, code = null }: {
  entries: NavEntry[]
  /** An entry's count by its badge source (Tickets carries For me). */
  counts?: Partial<Record<NavBadgeSource, number>>
  /** The current route, with the account's own code prefix stripped. */
  pathname: string
  /** The account's own code, when it has one (`profile.org.code`). */
  code?: string | null
}) {
  return (
    <nav aria-label="Main" className="tabbar no-print" data-tour="side-menu">
      {entries.map((entry) => {
        const count = entry.badge ? counts[entry.badge] ?? 0 : 0
        const current = isEntryCurrent(entry.to, pathname)
        return (
          <Link
            key={entry.to}
            to={underCode(entry.to, code)}
            aria-current={current ? 'page' : undefined}
            aria-label={count > 0 ? countedLabel(entry.label, count) : undefined}
            className="focus-inset"
            data-nav={entry.to}
          >
            {/* The label never hides, so the accent is the second carrier of
                the state, not the only one. The count rides the glyph's
                corner (`.tabbar .badge`), so it follows the glyph
                when larger text moves it. */}
            <span className="tab-ico">
              <Icon name={entry.icon} size="xl" />
              {count > 0 && (
                <span className="badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>
              )}
            </span>
            {entry.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** A destination under the account's own code: `/` becomes `/<code>`. */
function underCode(to: string, code: string | null): string {
  if (!code) return to
  return to === '/' ? `/${code}` : `/${code}${to}`
}
