import { actingRole, useAuth } from '../auth/authAccess'
import { DOCS_SHELF_TITLE, DOC_LEVEL_LABEL, docLevelFor, docsOnShelf, type DocEntry } from '../lib/docs'
import { DOCS_MANIFEST } from '../lib/docsSource'
import { useAskOrReport } from '../lib/tickets'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import EmptyState from '../ui/EmptyState'
import ListRows from '../ui/ListRows'
import Panel from '../ui/Panel'
import ReleaseNotesCard from './ReleaseNotesCard'

/**
 * Guides -- the shelf of job aids.
 *
 * Open to every level, Lite included: the account with the least of the app
 * around it is the one most likely to need the written answer.
 *
 * One loud object and then quiet: the release card (What's new in the app)
 * carries the page's only accent plate, and the guides below it are a hairline
 * card of rows. Nothing here names material above the reader, not as a count
 * and not as a placeholder.
 *
 * No page title here: the shell's header already carries "Guides" as the one
 * h1 on the route.
 */

/**
 * The guides, as a card of rows. The heading is the `region-title` small-caps
 * voice `Panel` already prints; the count beside it is the mono meta.
 *
 * Dense, two lines a row: the name, with the level chip at the end of the same
 * line, and the one-line answer beneath it. The chip is dropped when every row
 * on the shelf is at the reader's own level (a Lite shelf would otherwise
 * repeat "Lite" down every row and tell the reader nothing).
 *
 * The answer is one line cut with "..." at a desk, its whole text on hover
 * (the title sits on the line that is cut). Under 30rem, where there is no
 * hover, it wraps to two lines instead.
 */
function Shelf({ entries, showLevel }: { entries: DocEntry[]; showLevel: boolean }) {
  return (
    <Panel title={DOCS_SHELF_TITLE} meta={String(entries.length)}>
      <ListRows<DocEntry>
        rows={entries}
        keyOf={(entry) => entry.id}
        ariaLabel={DOCS_SHELF_TITLE}
        primary={(entry) => entry.title}
        secondary={(entry) => (
          <span className="max-[30rem]:line-clamp-2 max-[30rem]:whitespace-normal">{entry.answers}</span>
        )}
        secondaryTitle={(entry) => entry.answers}
        meta={showLevel ? (entry) => <Chip size="sm">{DOC_LEVEL_LABEL[entry.minLevel]}</Chip> : undefined}
        /* A link, not a button: a guide is a place, and people send each other
           its address. An entry with no `to` renders as a plain row -- absent,
           never dead, and never a control that answers with an error. */
        to={(entry) => entry.to}
      />
    </Panel>
  )
}

/**
 * A shelf with nothing on it for this level. Its way out is the Ask or report
 * drawer, asking a question. Where the shell offers no drawer, the line and
 * the button are both absent, rather than a sentence pointing at a control
 * that is not there.
 */
function EmptyShelf() {
  const ask = useAskOrReport()
  return (
    <div className="page">
      {/* The release notes are about the product, which every level uses,
          so an empty shelf still carries them. */}
      <ReleaseNotesCard />
      <div className="max-w-[36rem]">
        <EmptyState
          icon="file-text"
          title="No job aids for your level yet"
          action={ask ? (
            <Button variant="secondary" icon="life-buoy" onClick={() => ask.open({ category: 'question' })}>
              Ask or report
            </Button>
          ) : undefined}
        >
          {ask ? 'Ask or report reaches the people who run this directory at your clinic.' : undefined}
        </EmptyState>
      </div>
    </div>
  )
}

/** The Guides page: this reader's guides, every one at or below their level. */
export default function DocsShelf() {
  const { profile } = useAuth()
  // The shelf follows the acting role, so a
  // person a ceiling holds at Basic reads the Basic shelf.
  const level = docLevelFor(actingRole(profile))
  const entries = docsOnShelf(DOCS_MANIFEST.entries, level)
  // The level chip earns its place only where the shelf mixes levels.
  const showLevel = entries.some((entry) => entry.minLevel !== level)

  if (entries.length === 0) return <EmptyShelf />

  return (
    /* One motion, and it is the shared overlay enter:
       opacity and a 4px rise at 150ms, collapsed to 1ms with no translate
       under prefers-reduced-motion by index.css itself. The page arrives as
       one object -- a card-by-card stagger would be a second motion. The
       `.page` column is every page's (24/28/80, 16 on a phone). */
    <div className="page enter-overlay">
      <ReleaseNotesCard />
      {/* `grid-cols-1` is load-bearing, not decoration: a grid with no declared
          track gets an `auto` one, whose automatic minimum is its content's
          min-content -- and a row of `truncate` text is `white-space: nowrap`,
          so that minimum is the longest title on the shelf. At 375px the
          column measured 1641px and the page scrolled sideways. An explicit
          `minmax(0, 1fr)` track, which is what `grid-cols-*` writes, is what
          lets the rows shrink and the ellipsis do its job. */}
      <div className="grid grid-cols-1 items-start">
        <Shelf entries={entries} showLevel={showLevel} />
      </div>
    </div>
  )
}
