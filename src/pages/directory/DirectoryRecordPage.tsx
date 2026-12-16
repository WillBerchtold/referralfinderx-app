import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Icon from '../../ui/Icon'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import GroupRecord from './GroupRecord'
import PlaceRecord from './PlaceRecord'
import PersonRecord from './PersonRecord'
import { GroupRecordSuggest, PlaceRecordSuggest, PracticeRecordSuggest } from '../SuggestNodeChange'
import type {
  DirectoryLoaders, GroupRecordData, PersonRecordData, PlaceRecordData,
} from '../../lib/directory'

interface Props {
  loaders: DirectoryLoaders
}

type RecordData = GroupRecordData | PlaceRecordData | PersonRecordData

/**
 * The full-page route, `/directory/:kind/:id` (App.tsx). Follows
 * `pages/OfficeDetail.tsx`'s pattern one level over: it validates the params
 * itself rather than trusting the router, and reads exactly as `OfficeDetail`
 * does when the id in the address bar is not a number.
 *
 * Unlike `DirectoryRecordPanel`, this page needs no trail of its own: each
 * record's internal links are plain `/directory/:kind/:id` URLs, so the
 * browser's own history is the back button here.
 *
 * No panel around it, as on the office's own page: the page
 * is the card pulled from the menu's filed tab, so the record sits on the
 * page's own ground, under its green head rule, with nothing boxed round the
 * whole of it.
 */
export default function DirectoryRecordPage({ loaders }: Props) {
  const { kind, id } = useParams<{ kind: string; id: string }>()
  const numericId = Number(id)
  const validKind = kind === 'group' || kind === 'place' || kind === 'person'
  const valid = validKind && Number.isInteger(numericId) && numericId > 0

  const [data, setData] = useState<RecordData | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(valid)
  // A press of "Try again" bumps this, re-running the same read.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!valid) return
    let cancelled = false
    // oxlint-disable-next-line react/set-state-in-effect -- resets the previous route param's record and refusal before the async loader below runs
    setLoading(true)
    setError(false)
    setData(null)
    const request =
      kind === 'group' ? loaders.loadGroup(numericId) : kind === 'place' ? loaders.loadPlace(numericId) : loaders.loadPerson(numericId)
    request
      .then((record) => {
        if (!cancelled) setData(record)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [kind, numericId, valid, loaders, attempt])

  return (
    <div className="page">
      <Link
        to="/"
        className="focus-inset -ml-1 inline-flex w-fit items-center gap-1.5 max-[30rem]:min-h-11 rounded-[var(--ds-radius-s)] px-1 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)] hover:underline"
      >
        <Icon name="chevron-left" size="sm" />
        Back to search
      </Link>

      <div className="min-w-0" data-directory-record={valid ? kind : undefined}>
        {!valid ? (
          <EmptyState icon="alert-triangle" title="We couldn't find that record">
            <Link to="/" className="font-semibold">
              Search for it instead.
            </Link>
          </EmptyState>
        ) : loading ? (
          <div role="status" className="grid gap-3">
            <span className="sr-only">Opening the record…</span>
            <div className="grid gap-3" aria-hidden="true">
              <Skeleton width="12%" height="0.875rem" />
              <Skeleton width="45%" height="2rem" />
              <Skeleton rows={4} />
            </div>
          </div>
        ) : error || !data ? (
          <EmptyState
            icon="alert-triangle"
            title="That record couldn't be opened"
            action={
              <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            }
          >
            Check your connection, or go back to search.
          </EmptyState>
        ) : kind === 'group' ? (
          <GroupRecord
            data={data as GroupRecordData}
            /* "Suggest a change for these offices" on the group and each practice. */
            actions={<GroupRecordSuggest data={data as GroupRecordData} />}
            practiceActions={(p) => <PracticeRecordSuggest practice={p} />}
          />
        ) : kind === 'place' ? (
          <PlaceRecord data={data as PlaceRecordData} actions={<PlaceRecordSuggest data={data as PlaceRecordData} />} />
        ) : (
          <PersonRecord data={data as PersonRecordData} />
        )}
      </div>
    </div>
  )
}
