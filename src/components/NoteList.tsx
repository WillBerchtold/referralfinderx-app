import { useState, type ReactNode } from 'react'
import { whenText } from '../lib/history'
import type { PersonalNote } from '../lib/types'
import Button from '../ui/Button'
import Textarea from '../ui/Textarea'
import ConfirmButton from './ConfirmButton'
import SensitiveWarning from '../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../lib/phiGuard'

/**
 * A user's own notes, with edit and delete.
 *
 * Shared between the provider detail panel and the Settings screen on purpose.
 * The two views answer different questions -- "what did I note about this
 * office" and "what have I noted about anyone" -- but a note behaves the same in
 * both, and the PHI check in particular must not exist in only one of them: a
 * note edited from Settings can leak exactly what a note typed into the panel
 * can.
 *
 * Rows are keyed by note id and edit state is held per-row, so editing one note
 * while the list refreshes underneath doesn't move the edit to a different note.
 */
interface Props<T extends PersonalNote> {
  notes: T[]
  onSave: (id: number, text: string) => Promise<void>
  onDelete: (id: number) => Promise<void>
  /** Rendered above the note body — the provider line, where there is one. */
  renderHeader?: (note: T) => ReactNode
  empty?: ReactNode
}

function timestampOf(note: PersonalNote): string {
  const written = `Written ${whenText(note.created_at)}`
  // updated_at is null until a note is actually edited, so an untouched note
  // says only when it was written rather than claiming an edit that never
  // happened.
  if (!note.updated_at) return written
  return `${written}, edited ${whenText(note.updated_at)}`
}

export default function NoteList<T extends PersonalNote>({
  notes, onSave, onDelete, renderHeader, empty,
}: Props<T>) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  const startEdit = (note: T) => {
    setEditingId(note.id)
    setDraft(note.text)
    setError('')
    setRefusal(null)
  }

  const cancel = () => {
    setEditingId(null)
    setDraft('')
    setError('')
    setRefusal(null)
  }

  const save = async (id: number) => {
    const text = draft.trim()
    if (!text) {
      setError("A note can't be empty. Delete it instead.")
      return
    }
    const found = refuse({ text })
    if (found) { setRefusal(found); return }
    setBusy(true)
    setError('')
    try {
      await onSave(id, text)
      cancel()
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setRefusal(serverRefusal); return }
      setError(e instanceof Error ? e.message : 'Could not save that change')
    } finally {
      setBusy(false)
    }
  }

  if (notes.length === 0 && empty) return <>{empty}</>

  return (
    <ul className="grid gap-2">
      {/* A note is a small card (the `.person` surface):
          the words first, when it was written and the two actions under
          them. */}
      {notes.map((note) => (
        <li
          key={note.id}
          className="grid min-w-0 gap-1 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] px-3.5 py-3
            text-[length:var(--fs-14)] text-[var(--ds-color-ink)]"
        >
          {renderHeader?.(note)}

          {editingId === note.id ? (
            <div className="grid gap-2">
              <Textarea
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setRefusal(null) }}
                rows={3}
                autoFocus
                aria-label="Edit note"
              />
              <SensitiveWarning text={draft} refusal={refusal} />
              {error && (
                <p role="alert" className="text-[length:var(--fs-12)] text-[var(--no)]">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="primary" loading={busy} onClick={() => void save(note.id)}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={cancel} disabled={busy}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              {/* Notes are free text and people write lists in them; collapsing
                  the newlines would silently reformat what they wrote.
                  break-spaces, not pre-wrap: a pre-wrap space at a line end
                  hangs past the card's edge; a long word or link breaks
                  anywhere rather than widening the card. */}
              <p className="min-w-0 whitespace-break-spaces [overflow-wrap:anywhere] text-[length:var(--fs-14)] leading-[1.55]">{note.text}</p>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-[length:var(--fs-12)] text-[var(--muted)]">{timestampOf(note)}</span>
                <span className="-mr-1.5 flex items-center gap-1">
                  {/* On a phone the short "Edit" is never narrower than the
                      touch size. */}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="max-[30rem]:min-w-[var(--ds-size-touch)]"
                    aria-label="Edit this note"
                    onClick={() => startEdit(note)}
                  >
                    Edit
                  </Button>
                  <ConfirmButton
                    label="Delete"
                    confirmLabel="Delete this note"
                    variant="danger"
                    onConfirm={() => onDelete(note.id)}
                  />
                </span>
              </div>
            </>
          )}
        </li>
      ))}
    </ul>
  )
}
