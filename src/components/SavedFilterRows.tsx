import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import type { SavedFilter, SavedFilterPayload } from '../lib/types'
import { payloadParts } from '../pages/search/summary'
import Button from '../ui/Button'
import ActionRow from '../ui/ActionRow'
import Input from '../ui/Input'
import Popover, { MenuItem, MenuRule } from '../ui/Popover'
import { useToast } from '../ui/Toast'

/**
 * The saved-filter list, with rename, redefine and delete.
 *
 * Shared between the Search popover and the Settings tab so the two can't
 * disagree about what a saved filter is or how it is changed.
 *
 * Rename is its own action: re-saving under a new name would not do, since
 * the server upserts by name -- so you would get a second filter, or
 * overwrite the definition of an existing one. Both are surprises, and
 * neither is recoverable from the UI.
 */
interface Props {
  filters: SavedFilter[]
  onChange: (next: SavedFilter[]) => void
  /** Omitted in Settings — there is no result grid there to apply anything to. */
  onApply?: (filter: SavedFilter) => void
  appliedId?: number | null
  /**
   * The filters currently set up on Search, enabling "save over this one".
   * Omitted in Settings for the same reason as `onApply`.
   */
  currentPayload?: SavedFilterPayload
}

export default function SavedFilterRows({ filters, onChange, onApply, appliedId, currentPayload }: Props) {
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [draftName, setDraftName] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [menuId, setMenuId] = useState<number | null>(null)
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const { toast } = useToast()

  const replace = (updated: SavedFilter) =>
    onChange(filters.map((f) => (f.id === updated.id ? updated : f)))

  const startRename = (filter: SavedFilter) => {
    setRenamingId(filter.id)
    setDraftName(filter.name)
    setError('')
  }

  const submitRename = async (e: FormEvent, filter: SavedFilter) => {
    e.preventDefault()
    const name = draftName.trim()
    if (!name) {
      setError('Enter a name.')
      return
    }
    if (name === filter.name) {
      setRenamingId(null)
      return
    }
    setBusyId(filter.id)
    setError('')
    try {
      // Name only -- the definition is deliberately untouched, which is the
      // whole difference between this and re-saving under a new name.
      replace(await api.updateSavedFilter(filter.id, { name }))
      setRenamingId(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t rename that search. Try again.')
    } finally {
      setBusyId(null)
    }
  }

  const redefine = async (filter: SavedFilter) => {
    if (!currentPayload) return
    setBusyId(filter.id)
    try {
      replace(await api.updateSavedFilter(filter.id, { filters: currentPayload }))
      toast({ intent: 'positive', title: `Updated “${filter.name}”`, body: 'It now finds what is set on the page.' })
    } catch (err) {
      toast({
        intent: 'negative',
        title: 'Couldn’t update that search',
        body: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (filter: SavedFilter) => {
    try {
      await api.deleteSavedFilter(filter.id)
      onChange(filters.filter((f) => f.id !== filter.id))
      toast({ intent: 'positive', title: `Deleted “${filter.name}”` })
    } catch {
      toast({
        intent: 'negative',
        title: 'Couldn’t delete that search',
        body: 'It may already be gone. Reload the page to check.',
      })
    }
  }

  return (
    /* One row per saved search: its name over what it finds, with Rename,
       Update and Delete behind the row's own menu -- never on the primary
       click. Deleting still asks once more. On the same card surface as a
       note (NoteList) or a record card (RECORD_CARD): a bare text row
       here would be the odd one out in a settings page that otherwise puts every
       list on a card. One shrinkable track, a name that wraps and rows that
       wrap: a long name or a long summary never
       pushes the menu button past the card. */
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {filters.map((f) => {
        const applied = appliedId === f.id
        return (
          <li
            key={f.id}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] px-3.5 py-3 transition-colors duration-[var(--ds-motion-fast)] hover:border-[color-mix(in_srgb,var(--ds-color-accent)_30%,transparent)]"
          >
            {renamingId === f.id ? (
              <form onSubmit={(e) => void submitRename(e, f)} className="flex flex-wrap items-center gap-1.5">
                <Input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  aria-label={`New name for ${f.name}`}
                  size="sm"
                  className="min-w-0 flex-[1_1_10rem]"
                />
                <Button type="submit" size="sm" variant="primary" loading={busyId === f.id}>Save</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setRenamingId(null)}>Cancel</Button>
              </form>
            ) : confirmingId === f.id ? (
              <ActionRow
                actions={
                  <>
                    <Button size="sm" variant="danger-solid" onClick={() => { setConfirmingId(null); void remove(f) }}>
                      Delete
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmingId(null)}>
                      Cancel
                    </Button>
                  </>
                }
              >
                <span className="hint">Delete “{f.name}”?</span>
              </ActionRow>
            ) : (
              <>
                {/* An ActionRow: the name wraps beside the
                    menu button, which drops under it, at the right, only
                    when the row is too narrow for both. The name asks for
                    6rem, so on a phone at 125 % text the button stays beside
                    it, level with its first line. Only on a phone, where
                    names wrap: on a wider screen the one-line name is
                    centered on the button, not 4 above its center. */}
                <ActionRow
                  textBasis="6rem"
                  className="max-[47.5rem]:items-start"
                  actions={
                    <Popover
                      open={menuId === f.id}
                      onClose={() => setMenuId(null)}
                      align="end"
                      ariaLabel={`Actions for ${f.name}`}
                      className="w-52"
                      trigger={
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="more-horizontal"
                          iconOnly
                          aria-label={`Actions for ${f.name}`}
                          loading={busyId === f.id}
                          onClick={() => setMenuId((m) => (m === f.id ? null : f.id))}
                        />
                      }
                    >
                      <MenuItem icon="pencil" onClick={() => { setMenuId(null); startRename(f) }}>
                        Rename
                      </MenuItem>
                      {currentPayload && (
                        <MenuItem icon="refresh" onClick={() => { setMenuId(null); void redefine(f) }}>
                          Update to what’s set now
                        </MenuItem>
                      )}
                      <MenuRule />
                      <MenuItem icon="trash" destructive onClick={() => { setMenuId(null); setConfirmingId(f.id) }}>
                        Delete…
                      </MenuItem>
                    </Popover>
                  }
                >
                  {onApply ? (
                    <button
                      type="button"
                      onClick={() => onApply(f)}
                      className="focus-inset group flex max-w-full min-w-0 items-baseline gap-2.5 rounded-[var(--ds-radius-xs)] text-left"
                    >
                      <span
                        className={`min-w-0 [overflow-wrap:anywhere] text-[length:var(--fs-15)] font-semibold ${applied ? 'text-[var(--ds-color-accent)]' : 'text-[var(--ds-color-ink)]'}`}
                      >
                        {f.name}
                      </span>
                      <span className="shrink-0 text-[length:var(--fs-12)] font-bold text-[var(--ds-color-accent)] opacity-0 transition-opacity duration-[var(--ds-motion-fast)] group-hover:opacity-100 group-focus-visible:opacity-100">
                        Open
                      </span>
                    </button>
                  ) : (
                    <span className="block min-w-0 [overflow-wrap:anywhere] text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">
                      {f.name}
                    </span>
                  )}
                </ActionRow>
                {/* What it finds. Without this the name is the only thing
                    describing the search, and a name is its author's
                    shorthand rather than a description. */}
                <p className="mt-0.5 text-[length:var(--fs-12)] text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">
                  {payloadParts(f.filters).join(' · ') || 'Every office'}
                </p>
              </>
            )}
          </li>
        )
      })}
      {error && (
        <li role="alert" className="text-[length:var(--fs-12)] text-[var(--ds-color-no)]">
          {error}
        </li>
      )}
    </ul>
  )
}
