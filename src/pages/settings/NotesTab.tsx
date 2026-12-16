import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import type { PersonalNoteWithOffice } from '../../lib/types'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import StatusPill from '../../ui/StatusPill'
import NoteList from '../../components/NoteList'
import { useToast } from '../../ui/Toast'
import { serverMs } from '../../lib/serverTime'

type SortKey = 'newest' | 'oldest' | 'provider'

const SORT_LABELS: Record<SortKey, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  provider: 'Office A–Z',
}

const SORT_KEYS = Object.keys(SORT_LABELS) as SortKey[]

/**
 * Every note the signed-in user has written, across every office.
 *
 * Notes were previously reachable only by opening the office they were attached
 * to -- so a note you couldn't remember writing was, in practice, gone. They
 * were also write-only: no edit, no delete, a typo permanent.
 *
 * Sorting and filtering are done in the browser deliberately. One person's notes
 * number in the tens; a single request and local filtering is both simpler and
 * faster than paging a server query, and it keeps the filter box instant. If
 * someone ever crosses a few hundred notes this becomes a server concern, and
 * the endpoint is already shaped to take query parameters.
 */
export default function NotesTab() {
  const [notes, setNotes] = useState<PersonalNoteWithOffice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [specialty, setSpecialty] = useState('')
  const [sort, setSort] = useState<SortKey>('newest')
  const { toast } = useToast()

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listMyNotes()
      .then(setNotes)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load your notes. Try again."))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const specialties = useMemo(
    () => Array.from(new Set(notes.map((n) => n.specialty).filter(Boolean))).sort(),
    [notes],
  )

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    // The provider name is searched alongside the note body: "what did I write
    // about Highbar" is the question people actually arrive with, and the
    // provider is not in the note text.
    const matches = notes.filter((n) => {
      if (specialty && n.specialty !== specialty) return false
      if (!needle) return true
      return (
        n.text.toLowerCase().includes(needle) ||
        n.provider_name.toLowerCase().includes(needle) ||
        n.location.toLowerCase().includes(needle)
      )
    })

    const sorted = [...matches]
    if (sort === 'provider') {
      sorted.sort((a, b) =>
        a.provider_name.localeCompare(b.provider_name) ||
        serverMs(b.created_at) - serverMs(a.created_at))
    } else {
      sorted.sort((a, b) => {
        const diff = serverMs(a.created_at) - serverMs(b.created_at)
        return sort === 'oldest' ? diff : -diff
      })
    }
    return sorted
  }, [notes, query, specialty, sort])

  const save = async (id: number, text: string) => {
    const updated = await api.updateNote(id, text)
    setNotes((all) => all.map((n) => (n.id === id ? { ...n, ...updated } : n)))
  }

  const remove = async (id: number) => {
    try {
      await api.deleteNote(id)
      setNotes((all) => all.filter((n) => n.id !== id))
      toast({ intent: 'positive', title: 'Note deleted' })
    } catch {
      toast({ intent: 'negative', title: "Couldn't delete that note. Try again." })
    }
  }

  const filtering = Boolean(query.trim() || specialty)

  return (
    <Panel
      title="My notes"
      icon="file-text"
      meta={loading ? undefined : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
      actions={<Button size="sm" icon="refresh" onClick={load} disabled={loading}>Refresh</Button>}
    >
      <p className="text-[length:var(--fs-14)] mb-4 text-[var(--ds-color-muted)]">
        Notes you’ve written on any office, in one place. Only you can see them, not even Master.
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
        <Skeleton rows={5} />
      ) : notes.length === 0 ? (
        <EmptyState compact icon="file-text" title="No notes yet">
          <span className="block text-balance">
            Open an office from Search and use “My notes” on the record to write one.
          </span>
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2 mb-4">
            <Field label="Search" className="flex-1 min-w-[12rem]">
              {(f) => (
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Note text, office, or town…"
                  icon="search"
                  {...f}
                />
              )}
            </Field>
            {specialties.length > 1 && (
              <Field label="Specialty" className="w-full sm:w-52">
                {(f) => (
                  <Select value={specialty} onChange={(e) => setSpecialty(e.target.value)} {...f}>
                    <option value="">All specialties</option>
                    {specialties.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <Field label="Sort" className="w-full sm:w-44">
              {(f) => (
                <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} {...f}>
                  {SORT_KEYS.map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
                </Select>
              )}
            </Field>
          </div>

          {filtering && (
            <p className="byline numeric mb-2" role="status">
              {visible.length} of {notes.length} shown
              {visible.length === 0 && ' — nothing matches those filters.'}
            </p>
          )}

          <NoteList
            notes={visible}
            onSave={save}
            onDelete={remove}
            renderHeader={(n) => (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {/* One click from the note back to the record it is about --
                    otherwise finding the note and acting on it are separate
                    hunts through Search. On a phone the link is the touch
                    size tall (44). */}
                <Link
                  to={`/offices/${n.office_id}`}
                  className="focus-inset rounded-[var(--ds-radius-s)] text-[length:var(--fs-14)] font-medium
                    text-[var(--ds-color-accent)] hover:underline
                    max-[30rem]:inline-flex max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:items-center"
                >
                  {n.provider_name}
                </Link>
                {n.office_is_closed && <StatusPill intent="declined" size="compact">Closed</StatusPill>}
                <span className="byline">
                  {[n.specialty, n.location].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          />
        </>
      )}
    </Panel>
  )
}
