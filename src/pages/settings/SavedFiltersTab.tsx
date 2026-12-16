import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { SavedFilter } from '../../lib/types'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import SavedFilterRows from '../../components/SavedFilterRows'

const MAX_SAVED = 10

/**
 * Saved searches, away from the Search page.
 *
 * The popover on Search is for using them; this is for keeping them tidy —
 * the same question the notes tab answers, asked about a different thing:
 * "what have I got saved, and is any of it stale?"
 *
 * Update ("Update to what’s set now") is deliberately absent here: the rows
 * get no `currentPayload`, so SavedFilterRows never offers it. There are no
 * filters applied on this page for it to mean anything against, and a button
 * that silently redefines a saved filter from an empty state is a trap. The
 * page says so in its first line:
 * rename or delete here; a new one is saved with Save this search on Search.
 */
export default function SavedFiltersTab() {
  const [filters, setFilters] = useState<SavedFilter[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listSavedFilters()
      .then(setFilters)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load your saved searches. Try again."))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  return (
    <Panel
      title="Saved searches"
      icon="clipboard-list"
      meta={loading ? undefined : `${filters.length} saved · up to ${MAX_SAVED}`}
      actions={<Button size="sm" icon="refresh" onClick={load} disabled={loading}>Refresh</Button>}
    >
      <p className="text-[length:var(--fs-14)] mb-4 text-[var(--ds-color-muted)]">
        {/* The button that saves is "Save this search" ("Save" on a phone);
            Search's "Saved" only opens this list. */}
        Rename or delete your saved searches here; save a new one with{' '}
        <strong>Save this search</strong> on{' '}
        {/* On a phone its box is 44 tall round the same line (negative
            margins), so the sentence does not move.
            Underlined, as a link inside a sentence is everywhere in the app:
            its color alone is 1.04:1 against the words round it
            (WCAG 1.4.1). */}
        <Link
          to="/"
          className="focus-inset rounded-[var(--ds-radius-s)] text-[var(--ds-color-accent)] underline underline-offset-2
            max-[30rem]:inline-flex max-[30rem]:items-center max-[30rem]:justify-center max-[30rem]:min-h-[var(--ds-size-touch)]
            max-[30rem]:min-w-[var(--ds-size-touch)] max-[30rem]:-my-3 max-[30rem]:-mx-px"
        >
          Search
        </Link>
        .
      </p>

      {error && (
        <Alert
          intent="negative"
          className="mb-3"
          actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <Skeleton rows={4} />
      ) : filters.length === 0 ? (
        <EmptyState compact icon="clipboard-list" title="Nothing saved yet">
          Set up the filters you reach for most on Search, then save them with <strong>Save this search</strong>.
        </EmptyState>
      ) : (
        <SavedFilterRows filters={filters} onChange={setFilters} />
      )}
    </Panel>
  )
}
