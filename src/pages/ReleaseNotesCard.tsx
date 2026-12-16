import { formatDay } from '../lib/dates'
import { RELEASE_NOTES, RELEASE_SECTIONS, currentRelease, releaseName, sectionLines, type ReleaseNotes } from '../lib/releaseNotes'
import { APP_NAME } from '../lib/appName'

/**
 * What's new in the app itself: the release card at the top of Guides. It is the
 * page's one loud object -- the accent plate carries the release's name,
 * "1.1 Avocet" -- and the guides card below it stays for guide changes.
 *
 * The newest minor or major release prints its sections (New, Improved,
 * Fixed, Security, Directory; an empty one is absent), and each patch since
 * then adds one dated line under them. Every level reads it, Lite included:
 * the notes are about the product, which every level uses.
 *
 * The sections sit in two columns at a desk so eight lines do not push the
 * shelf below the fold on a 768-tall laptop; one column on a phone.
 */
export default function ReleaseNotesCard({ notes = RELEASE_NOTES }: { notes?: ReleaseNotes }) {
  const current = currentRelease(notes)
  if (!current) return null
  const { release, patches } = current
  const name = releaseName(release)
  const sections = RELEASE_SECTIONS.map((s) => ({ ...s, lines: sectionLines(release, s.key) })).filter((s) => s.lines.length > 0)

  return (
    /* The plate carries the name, so the visible heading does not repeat it;
       the region's own name has both, read as one line. */
    <section
      aria-label={`What’s new in ${APP_NAME} ${name}`}
      className="rounded-[var(--r-l)] border border-[var(--line)] bg-[var(--surface)] p-[var(--panel-pad)]"
    >
      <div className="flex flex-wrap items-center gap-x-[var(--space-5)] gap-y-[var(--space-3)]">
        <span className="num inline-flex h-7 shrink-0 items-center rounded-[var(--r-s)] bg-[var(--accent)] px-2 text-[length:var(--fs-12)] text-[var(--accent-ink)]">
          {name}
        </span>
        <h2 id="release-whats-new" className="t-heading-03 min-w-0 text-[var(--ink)]">
          What&rsquo;s new in {APP_NAME}
        </h2>
        <span className="byline">
          <time dateTime={release.date}>{formatDay(release.date)}</time>
        </span>
      </div>

      {release.summary && (
        <p className="t-body-01 mt-[var(--space-4)] max-w-[72ch] text-[var(--muted)]">{release.summary}</p>
      )}

      <div className="mt-[var(--space-6)] grid grid-cols-1 gap-x-[var(--space-8)] gap-y-[var(--space-6)] lg:grid-cols-2">
        {sections.map((section) => (
          <div key={section.key} className="min-w-0">
            <h3 id={`release-${section.key}`} className="region-title">{section.title}</h3>
            <ul aria-labelledby={`release-${section.key}`} className="mt-[var(--space-3)] space-y-[var(--space-3)]">
              {section.lines.map((line) => (
                <li key={line} className="t-body-01 max-w-[72ch] text-[var(--ink)]">{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {patches.length > 0 && (
        <div className="mt-[var(--space-6)] border-t border-[var(--line)] pt-[var(--space-5)]">
          <h3 id="release-since" className="region-title">Since {name}</h3>
          <ul aria-labelledby="release-since" className="mt-[var(--space-3)] space-y-[var(--space-3)]">
            {[...patches].reverse().map((patch) => (
              <li key={patch.version} className="t-body-01 max-w-[72ch] text-[var(--ink)]">
                <span className="num text-[var(--muted)]">
                  {patch.version} · <time dateTime={patch.date}>{formatDay(patch.date)}</time>
                </span>{' '}
                {patch.line}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
