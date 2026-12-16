import { Link } from 'react-router-dom'
import { actingRole, useAuth } from '../auth/authAccess'
import {
  DOC_LEVEL_LABEL,
  docColumns,
  docLevelFor,
  docShelfGroups,
  docsWhatsNewLink,
  type DocEntry,
  type DocGroup,
  type DocsManifest,
} from '../lib/docs'
import { DOCS_MANIFEST } from '../lib/docsSource'
import { useAskOrReport } from '../lib/tickets'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import EmptyState from '../ui/EmptyState'
import ListRows from '../ui/ListRows'
import Panel from '../ui/Panel'
import ReleaseNotesCard from './ReleaseNotesCard'
import { APP_NAME } from '../lib/appName'

/**
 * Guides -- the shelf of job aids.
 *
 * Open to every level, Lite included: the account with the least of the app
 * around it is the one most likely to need the written answer.
 *
 * One loud object and then quiet: the release card (What's new in
 * ReferralFinderX 1.1 Avocet) carries the page's only accent plate; the
 * guides' own What's new sits under it with a quiet plate, and everything
 * below is a hairline card of rows. Nothing here
 * names material above the reader, not as a group, not as a count, not as a
 * placeholder. No printed page count: the PDFs are retired.
 *
 * No page title here: the shell's header already carries "Guides" as the one
 * h1 on the route.
 */

/** The manifest, from the app's one docs seam (`lib/docsSource.ts`). */
const MANIFEST: DocsManifest = DOCS_MANIFEST

/**
 * The guides' own What's new: full width, `--r-l`, the edition on a quiet
 * plate (the accent plate is the release card's, above it). Three or four
 * lines from the edition's own what's-new, then one link into the chapter that
 * changed. Its heading names the guides, so "1.4" is never read as the app's
 * version beside the release card's "1.1 Avocet".
 *
 * The link is resolved against what this reader may open before it is drawn.
 * A Lite account reads no chapters, so it is shown no chapter's name either --
 * the lines stand on their own, which they were written to do.
 */
function WhatsNew({ manifest, link }: { manifest: DocsManifest; link: { id: string; title: string; to?: string } | null }) {
  return (
    <section
      aria-labelledby="docs-whats-new"
      className="rounded-[var(--r-l)] border border-[var(--line)] bg-[var(--surface)] p-[var(--panel-pad)]"
    >
      <div className="flex items-center gap-[var(--space-5)]">
        {/* A tile rather than a button: the edition is the news, and the link
            below is a link. Quiet, because the release card owns the accent. */}
        <span className="num inline-flex h-7 shrink-0 items-center rounded-[var(--r-s)] border border-[var(--line)] bg-[var(--ds-color-surface-2)] px-2 text-[length:var(--fs-12)] text-[var(--ink)]">
          {manifest.edition}
        </span>
        <h2 id="docs-whats-new" className="t-heading-03 min-w-0 text-[var(--ink)]">
          What&rsquo;s new in the guides
        </h2>
      </div>

      {/* The standard's own body role on each line, and a measure cap so four
          lines do not run the width of a 1920 monitor. */}
      <ul className="mt-[var(--space-6)] space-y-[var(--space-4)]">
        {manifest.whatsNew.lines.map((line) => (
          <li key={line} className="t-body-01 max-w-[72ch] text-[var(--ink)]">
            {line}
          </li>
        ))}
      </ul>

      {link?.to && (
        <p className="mt-[var(--space-6)]">
          <Link
            to={link.to}
            className="focus-inset rounded-[var(--r-xs)] text-[length:var(--fs-14)] font-medium text-[var(--accent)] hover:underline"
          >
            {link.title}
          </Link>
        </p>
      )}
    </section>
  )
}

/**
 * One kind, as a card of rows. The heading is the `region-title` small-caps
 * voice `Panel` already prints; the count beside it is the mono meta.
 *
 * Dense, two lines a row:
 * the name, with the level chip and the word "Updated" at the end of the same
 * line, and the one-line answer beneath it. The chip is dropped when every row
 * on the shelf is at the reader's own level (a Lite shelf would otherwise
 * repeat "Lite" down every row and tell the reader nothing).
 *
 * A row this edition changed carries a hairline accent rule on its leading
 * edge, drawn over the row's own edge rather than in a reserved gutter, so the
 * rows line up with the card's heading; the word, not the color, is what
 * says it (WCAG 1.4.1).
 *
 * The answer is one line cut with "..." at a desk, its whole text on hover
 * (the title sits on the line that is cut). Under 30rem, where there is no
 * hover, it wraps to two lines instead.
 */
function KindGroup({ group, showLevel }: { group: DocGroup; showLevel: boolean }) {
  const anyUpdated = group.entries.some((entry) => entry.updated)
  return (
    <Panel title={group.title} meta={String(group.entries.length)}>
      <ListRows<DocEntry>
        rows={group.entries}
        keyOf={(entry) => entry.id}
        ariaLabel={group.title}
        rowClassName={(entry) =>
          entry.updated
            ? 'relative before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-[var(--accent)]'
            : ''
        }
        primary={(entry) => entry.title}
        secondary={(entry) => (
          <span className="max-[30rem]:line-clamp-2 max-[30rem]:whitespace-normal">{entry.answers}</span>
        )}
        secondaryTitle={(entry) => entry.answers}
        meta={showLevel || anyUpdated ? (entry) => (
          <span className="inline-flex items-center gap-2">
            {entry.updated && <span className="byline">Updated</span>}
            {showLevel && <Chip size="sm">{DOC_LEVEL_LABEL[entry.minLevel]}</Chip>}
          </span>
        ) : undefined}
        /* A link, not a button: a chapter is a place, and people send each
           other its address. An entry with no `to` has nothing published to
           open yet and renders as a plain row -- absent, never dead, and
           never a control that answers with an error. */
        to={(entry) => entry.to}
      />
    </Panel>
  )
}

/**
 * A shelf with nothing on it for this level. Its way out is the Ask or report
 * drawer, asking a question (the old `/help` page it used to link to only
 * redirects now). Where the shell offers no drawer, the line and the button
 * are both absent, rather than a sentence pointing at a control that is not
 * there.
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
          {ask ? `Ask or report reaches the people who run ${APP_NAME}.` : undefined}
        </EmptyState>
      </div>
    </div>
  )
}

/**
 * Guides -- the shelf.
 *
 * It lists this reader's claim-checked job aids and nothing else: every
 * checked aid at or below the reader's
 * level, Lite through Master. The old chapters and the reference keep their
 * rows in the manifest, so the tour's coverage test finds them and an old
 * link still lands on the pointer, but they are never listed here. A Master
 * aid is on no shelf below Master.
 */
export default function DocsShelf() {
  const { profile } = useAuth()
  // The shelf follows the acting role, so a
  // person a ceiling holds at Basic reads the Basic shelf.
  const level = docLevelFor(actingRole(profile))
  const groups = docShelfGroups(MANIFEST.entries, level)
  const [columnA, columnB] = docColumns(groups)
  const link = docsWhatsNewLink(MANIFEST, level)
  // The level chip earns its place only where the shelf mixes levels.
  const showLevel = groups.some((group) => group.entries.some((entry) => entry.minLevel !== level))

  if (groups.length === 0) return <EmptyShelf />

  return (
    /* One motion, and it is the shared overlay enter:
       opacity and a 4px rise at 150ms, collapsed to 1ms with no translate
       under prefers-reduced-motion by index.css itself. The page arrives as
       one object -- a card-by-card stagger would be a second motion. The
       `.page` column is every page's (24/28/80, 16 on a phone). */
    <div className="page enter-overlay">
      <ReleaseNotesCard />
      <WhatsNew manifest={MANIFEST} link={link} />

      {/* Two columns at lg, one below. The second is absent, not empty, when
          this reader has only one group -- and then the first spans the page
          rather than leaving a gutter beside nothing. */}
      {/* `grid-cols-1` is load-bearing, not decoration: a grid with no declared
          track gets an `auto` one, whose automatic minimum is its content's
          min-content -- and a row of `truncate` text is `white-space: nowrap`,
          so that minimum is the longest title in the group. At 375px the
          column measured 1641px and `main` scrolled sideways by 1283. An
          explicit `minmax(0, 1fr)` track, which is what `grid-cols-*` writes,
          is what lets the rows shrink and the ellipsis do its job. */}
      <div className={`grid grid-cols-1 gap-[var(--space-7)] items-start ${columnB.length > 0 ? 'lg:grid-cols-2' : ''}`}>
        <div className="space-y-[var(--space-7)]">
          {columnA.map((group) => <KindGroup key={group.kind} group={group} showLevel={showLevel} />)}
        </div>
        {columnB.length > 0 && (
          <div className="space-y-[var(--space-7)]">
            {columnB.map((group) => <KindGroup key={group.kind} group={group} showLevel={showLevel} />)}
          </div>
        )}
      </div>
    </div>
  )
}
