import { Fragment, memo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Skeleton from '../../ui/Skeleton'
import Icon from '../../ui/Icon'
import { placeRefLine, type OfficeDirectoryData } from '../../lib/directory'
import DirGlyph from './DirGlyph'
import { AfterShell, PeopleList, RecordSection, TagsByType } from './RecordParts'

interface Props {
  data: OfficeDirectoryData | null
  loading?: boolean
  className?: string
  /**
   * Given, the host stages this block itself: the people and labels draw
   * when it turns true, inside the host's own update, with no frame-later
   * update of their own. The office record passes its last stage here: this
   * block's own frame-later transition landed while the record drew its next
   * stage and restarted that render (seen opening a place from search).
   * Left out, the people and labels follow a frame after the "Part of" line.
   */
  bodyShown?: boolean
}

const CRUMB_LINK =
  'inline-flex max-w-full min-w-0 items-center gap-1.5 font-semibold text-[var(--accent)] hover:underline'

/**
 * Mounts directly under `OfficeDetailPanel`'s header, when the office has a
 * group or people listed at it: where the office sits (group, practice, place), the people
 * listed there and what is offered there. Takes `GET /directory/offices/{id}`
 * data as a prop rather than fetching it, so this file has no dependency on
 * `lib/api.ts`.
 *
 * An unlinked office with no people, or a refused call, renders nothing -- the record then
 * looks exactly as it does without it.
 *
 * Memoized: the office record re-renders for every read that lands after it
 * opens (its later stages, the catalogs, the sibling count), and this
 * section's data is the same object each time. Unmemoized, each of those
 * redraws the people and labels below, a dropped frame when a place opens
 * from search.
 */
export default memo(function OfficeDirectorySection({ data, loading = false, className = '', bodyShown }: Props) {
  if (loading) {
    return (
      <div className={`grid gap-2 py-3 ${className}`} aria-hidden="true">
        <Skeleton width="60%" />
        <Skeleton width="40%" />
      </div>
    )
  }

  if (!data || (!data.group && !data.practice && !data.place && data.people_count === 0)) return null

  // Group > practice > place. A practice has no record of its own (the
  // routes are group, place and person), so its name prints plain while the
  // group and place link out. The place route sends a building name and
  // town, never the street.
  const crumbs: { key: string; node: ReactNode }[] = []
  if (data.group) {
    crumbs.push({
      key: 'group',
      node: (
        <Link to={`/directory/group/${data.group.id}`} className={CRUMB_LINK}>
          <DirGlyph name="group" className="size-[0.9375rem] flex-none" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{data.group.name}</span>
        </Link>
      ),
    })
  }
  if (data.practice) {
    crumbs.push({
      key: 'practice',
      node: (
        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ink)]">
          <DirGlyph name="practice" className="size-[0.9375rem] flex-none text-[var(--accent)]" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{data.practice.name}</span>
        </span>
      ),
    })
  }
  if (data.place) {
    crumbs.push({
      key: 'place',
      node: (
        <Link to={`/directory/place/${data.place.id}`} className={CRUMB_LINK}>
          <DirGlyph name="pin" className="size-[0.9375rem] flex-none" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{placeRefLine(data.place)}</span>
        </Link>
      ),
    })
  }

  const body = (
    <>
      <RecordSection title="People" count={data.people_count} level={3}>
        {data.people.length === 0 ? (
          <p className="text-[length:var(--fs-14)] text-[var(--muted)]">No people are linked to this office yet.</p>
        ) : (
          <PeopleList people={data.people} total={data.people_count} label="People at this office" />
        )}
      </RecordSection>

      {data.tags.length > 0 && (
        <RecordSection title="Offered here" level={3}>
          <TagsByType tags={data.tags} />
        </RecordSection>
      )}
    </>
  )

  return (
    <div className={`grid gap-5 py-3 ${className}`} data-office-directory>
      {crumbs.length > 0 && (
        <nav aria-label="Part of">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[length:var(--fs-14)]">
            {crumbs.map((c, i) => (
              <Fragment key={c.key}>
                {i > 0 && (
                  <li aria-hidden="true" className="flex text-[var(--muted)]">
                    <Icon name="chevron-right" size="sm" />
                  </li>
                )}
                <li className="flex min-w-0">{c.node}</li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}

      {/* The people and labels a frame after the "Part of" line, so the
          office record's own open never mounts them in one go -- or when
          the host's stages say (`bodyShown`). */}
      {bodyShown === undefined ? (
        <AfterShell className="gap-5">{body}</AfterShell>
      ) : (
        bodyShown && <div className="rise grid gap-5">{body}</div>
      )}
    </div>
  )
})
