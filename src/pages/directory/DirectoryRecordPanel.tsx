import { useEffect, useState, type MouseEvent } from 'react'
import Icon from '../../ui/Icon'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import GroupRecord from './GroupRecord'
import PlaceRecord from './PlaceRecord'
import PersonRecord from './PersonRecord'
import { splitStreet } from './splitStreet'
import { GroupRecordSuggest, PlaceRecordSuggest, PracticeRecordSuggest } from '../SuggestNodeChange'
import type {
  DirectoryKind, DirectoryLoaders, GroupRecordData, PersonRecordData, PlaceRecordData,
} from '../../lib/directory'

type RecordData = GroupRecordData | PlaceRecordData | PersonRecordData

interface Stop {
  kind: DirectoryKind
  id: number
  title: string
}

interface Props {
  kind: DirectoryKind
  id: number
  loaders: DirectoryLoaders
  onClose?: () => void
  className?: string
}

/** The trail's name for a stop: the name its record's heading prints (an
 *  unnamed place's street, as `PlaceRecord` titles it). */
const titleOf = (kind: DirectoryKind, data: RecordData): string => {
  if (kind === 'person') return (data as PersonRecordData).display
  if (kind === 'place') {
    const place = data as PlaceRecordData
    return place.name.trim() || splitStreet(place.address_line).street
  }
  return (data as GroupRecordData).name
}

const load = (loaders: DirectoryLoaders, kind: DirectoryKind, id: number): Promise<RecordData> => {
  if (kind === 'group') return loaders.loadGroup(id)
  if (kind === 'place') return loaders.loadPlace(id)
  return loaders.loadPerson(id)
}

/** Parses "/directory/{kind}/{id}" -- the one shape every record link the
 *  directory pages print (the group, place and person routes). */
function parseDirectoryHref(href: string): { kind: DirectoryKind; id: number } | null {
  const m = /^\/directory\/(group|place|person)\/(\d+)$/.exec(href)
  if (!m) return null
  return { kind: m[1] as DirectoryKind, id: Number(m[2]) }
}

/**
 * The dock or drawer the office record uses, for a group, place or person
 * It keeps its own trail of visited records and intercepts a plain
 * click on one of the directory's own record links, opening the next record in
 * the same panel instead of navigating the page away -- while every other
 * link (an external site, an office's `/offices/:id`) still navigates
 * normally. No leaf component (`GroupRecord`, `PlaceRecord`, `PersonRecord`)
 * has to know it is embedded here, so each also works stand-alone, as
 * `DirectoryRecordPage` uses them.
 */
export default function DirectoryRecordPanel({ kind, id, loaders, onClose, className = '' }: Props) {
  const [trail, setTrail] = useState<Stop[]>([{ kind, id, title: '' }])
  // Keyed to the stop it was loaded for, so a render that lands between the
  // trail changing and the effect below resolving never shows one stop's
  // data under another's kind -- the crash a plain `data` state had, where a
  // group record briefly rendered as `PlaceRecord` and read `.offices` off
  // an object that has none.
  const [loaded, setLoaded] = useState<{ kind: DirectoryKind; id: number; record: RecordData } | null>(null)
  const [error, setError] = useState(false)
  // A press of "Try again" bumps this, re-running the read for the same stop.
  const [attempt, setAttempt] = useState(0)

  const current = trail[trail.length - 1]
  const showing = loaded && loaded.kind === current.kind && loaded.id === current.id ? loaded.record : null

  useEffect(() => {
    let cancelled = false
    // oxlint-disable-next-line react/set-state-in-effect -- clears a stale refusal from a previous stop before the async loader below runs
    setError(false)
    load(loaders, current.kind, current.id)
      .then((record) => {
        if (cancelled) return
        setLoaded({ kind: current.kind, id: current.id, record })
        setTrail((t) => {
          const next = [...t]
          next[next.length - 1] = { ...next[next.length - 1], title: titleOf(current.kind, record) }
          return next
        })
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [current.kind, current.id, loaders, attempt])

  const goTo = (index: number) => setTrail((t) => t.slice(0, index + 1))
  const goBack = () => {
    if (trail.length > 1) goTo(trail.length - 2)
  }

  /**
   * Capture phase, deliberately: `Link`'s own click handler is a plain
   * (bubble-phase) `onClick` that skips navigating once it sees
   * `event.defaultPrevented`, and React runs every capture-phase handler
   * before any bubble-phase one, regardless of DOM depth. Catching the click
   * on the bubble phase instead would run after `Link` had already pushed a
   * history entry, too late to stop it.
   */
  const handleClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const anchor = (e.target as HTMLElement).closest('a')
    if (!anchor) return
    const parsed = parseDirectoryHref(anchor.getAttribute('href') ?? '')
    if (!parsed) return
    e.preventDefault()
    setTrail((t) => [...t, { ...parsed, title: '' }])
  }

  const ICON_BUTTON = 'iconbtn sm focus-inset'

  return (
    <div className={`grid gap-4 ${className}`}>
      {/* One stop needs no trail: the record's own heading names it. */}
      {(trail.length > 1 || onClose) && (
        <div className="flex items-center gap-2.5">
          {trail.length > 1 && (
            <button type="button" onClick={goBack} aria-label="Back" className={ICON_BUTTON}>
              <Icon name="chevron-left" size="sm" />
            </button>
          )}
          {trail.length > 1 ? (
            <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
              <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
                {trail.map((stop, i) => (
                  <li key={`${stop.kind}-${stop.id}`} className="flex min-w-0 items-center gap-1.5">
                    {i > 0 && (
                      <span aria-hidden="true" className="flex text-[var(--ds-color-muted)]">
                        <Icon name="chevron-right" size="sm" />
                      </span>
                    )}
                    {i === trail.length - 1 ? (
                      <span aria-current="page" className="min-w-0 font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
                        {stop.title || '…'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => goTo(i)}
                        className="focus-inset min-h-8 min-w-0 rounded-[var(--ds-radius-s)] border-0 bg-transparent p-0 text-left font-semibold text-[var(--ds-color-accent)] [overflow-wrap:anywhere] hover:underline"
                      >
                        {stop.title || '…'}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          ) : (
            <span className="flex-1" />
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close" className={ICON_BUTTON}>
              <Icon name="x" size="sm" />
            </button>
          )}
        </div>
      )}

      {/* Click delegation on a non-interactive wrapper is intentional: it
          only ever acts on a real <a> it finds inside, and every record
          stays keyboard- and screen-reader-navigable through its own links. */}
      <div onClickCapture={handleClickCapture}>
        {!showing ? (
          error ? (
            <EmptyState
              icon="alert-triangle"
              title="That record couldn't be opened"
              action={
                <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              }
            >
              Check your connection, or go back to the search results.
            </EmptyState>
          ) : (
            <div role="status" className="grid gap-3">
              <span className="sr-only">Opening the record…</span>
              <div className="grid gap-3" aria-hidden="true">
                <Skeleton width="30%" height="0.875rem" />
                <Skeleton width="60%" height="1.75rem" />
                <Skeleton rows={3} />
              </div>
            </div>
          )
        ) : current.kind === 'group' ? (
          <GroupRecord
            data={showing as GroupRecordData}
            /* "Suggest a change for these offices" on the group and each practice. */
            actions={<GroupRecordSuggest data={showing as GroupRecordData} />}
            practiceActions={(p) => <PracticeRecordSuggest practice={p} />}
          />
        ) : current.kind === 'place' ? (
          <PlaceRecord data={showing as PlaceRecordData} actions={<PlaceRecordSuggest data={showing as PlaceRecordData} />} />
        ) : (
          <PersonRecord data={showing as PersonRecordData} />
        )}
      </div>
    </div>
  )
}
