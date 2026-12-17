import { useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api'
import { historyTimestamp } from '../../lib/history'
import type { Snapshot } from '../../lib/types'
import { useAuth, hasRole } from '../../auth/AuthProvider'
import ConfirmButton from '../../components/ConfirmButton'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import { serverDate } from '../../lib/serverTime'
import { formatDay } from '../../lib/dates'

/** Which tab a saved point's change was made on, by the thing its code
 *  names -- each under the one name its tab uses. */
const SUBJECT_TAB: [RegExp, string][] = [
  [/subspecialt/, 'Tags'],
  [/specialt/, 'Specialties'],
  [/insurance/, 'Insurance'],
  [/custom_column|custom_field/, 'Custom fields'],
  [/location|town|county/, 'Towns and counties'],
  [/closed|closure/, 'Closed offices'],
]

/** The verb the code carries, in either order ("rename_specialty" as the
 *  server writes it, "specialty_renamed" as older rows do). */
const VERBS: [RegExp, string][] = [
  [/rename/, 'Renamed'],
  [/merge/, 'Merged'],
  [/remove|delete/, 'Removed'],
  [/add|create/, 'Added'],
  [/reopen/, 'Reopened'],
  [/close/, 'Closed'],
]

/** `s.action` arrives as a raw code; the row says what was done and on which
 *  tab, e.g. "Removed in Custom fields". Nobody reading the undo list should
 *  see underscores or a second name for a tab. */
function actionWords(action: string): string {
  if (action === 'pre_restore_safety') return 'Before an undo'
  // One batch from the Standard list tab; its description is the names it added.
  if (action === 'add_standard_names') return 'Added from the standard list'
  // A Master's spreadsheet load (Master settings); restoring it removes the offices it added.
  if (action === 'clinic_list') return 'Added from a spreadsheet'
  const tab = SUBJECT_TAB.find(([re]) => re.test(action))?.[1]
  const verb = VERBS.find(([re]) => re.test(action))?.[1]
  if (tab && verb) return `${verb} in ${tab}`
  if (tab) return `Changed in ${tab}`
  const spaced = action.replace(/_/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** A saved point's description in the tab's own words: a custom column is a
 *  "field" everywhere else, so "Removed the “Parking”
 *  column" reads "Removed the “Parking” field" under "Removed in Custom
 *  fields". */
function plainDescription(text: string, action = ''): string {
  // A standard-list batch's description is standard names only: shown as written.
  if (action === 'add_standard_names') return text
  return text
    .replace(/\bColumns\b/g, 'Fields')
    .replace(/\bColumn\b/g, 'Field')
    .replace(/\bcolumns\b/g, 'fields')
    .replace(/\bcolumn\b/g, 'field')
}

/** One date form on every row, day first with the year ("25 Sep 2026"). */
function savedOn(iso: string | null): string {
  const at = serverDate(iso)
  if (!at) return 'Saved at an unrecorded time'
  return `Saved ${formatDay(at)}`
}

export default function HistoryUndoTab() {
  const { profile } = useAuth()
  const canRestore = hasRole(profile, 'owner')

  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [restoreResult, setRestoreResult] = useState('')
  const [restoringId, setRestoringId] = useState<string | null>(null)

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listSnapshots()
      .then(setSnapshots)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the saved points. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const restore = async (id: string) => {
    setError('')
    setRestoreResult('')
    setRestoringId(id)
    try {
      await api.restoreSnapshot(id)
      setRestoreResult('Restored. A point was saved first, in case you need to undo this too.')
      load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't undo. Try again.")
    } finally {
      setRestoringId(null)
    }
  }

  return (
    <div>
      <p className="text-[length:var(--fs-14)] mb-4 text-[var(--ds-color-muted)]">
        Saved points you can go back to.
      </p>

      {!canRestore && (
        <Alert intent="neutral" className="mb-3">
          Only Master can undo changes.
        </Alert>
      )}

      {/*
        Restore rewrites catalog state for the whole org. Its outcome was
        previously plain text with no live region, so the result of the most
        destructive action in the app was announced to nobody.
      */}
      <div aria-live="polite">
        {error && (
          <Alert
            intent="negative"
            className="mb-3"
            actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
          >
            {error}
          </Alert>
        )}
        {restoreResult && <Alert intent="positive" className="mb-3">{restoreResult}</Alert>}
      </div>

      {loading ? (
        <Skeleton rows={4} rowHeight="var(--row-h)" />
      ) : error ? null : snapshots.length === 0 ? (
        <EmptyState icon="clock" title="No saved points yet">
          A point is saved before you rename, merge or remove a list entry, or add names from the standard list,
          and kept for 7 days. Adding one entry saves no point.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-[var(--ds-color-line)]">
          {snapshots.map((s) => (
            <li key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="min-w-[12rem] flex-1">
                <p className="text-[length:var(--fs-14)] font-medium text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">{actionWords(s.action)}</p>
                {s.description && (
                  <p className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">{plainDescription(s.description, s.action)}</p>
                )}
                <p className="byline tabular-nums" title={historyTimestamp(s.created_at)}>
                  {savedOn(s.created_at)}
                </p>
              </div>
              {canRestore && (
                <ConfirmButton
                  label="Restore"
                  confirmLabel="Undo back to this point"
                  yesLabel="Restore"
                  keepLabel="Keep"
                  variant="danger"
                  icon="refresh"
                  disabled={restoringId !== null}
                  onConfirm={() => restore(s.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
