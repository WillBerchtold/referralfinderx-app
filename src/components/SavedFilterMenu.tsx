import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api'
import type { SavedFilter, SavedFilterPayload } from '../lib/types'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Popover from '../ui/Popover'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../ui/controlStyles'
import { useToast } from '../ui/Toast'
import SavedFilterRows from './SavedFilterRows'
import { OptCheck, POP_WIDTH } from './FiltersSection'
import Glyph from '../pages/search/glyphs'
import { FINDER_BUTTON } from '../pages/search/RecentMenu'
import { payloadSummary } from '../pages/search/summary'

/*
 * Saved searches on the Search page: the finder's
 * "Saved" button with its count, opening the list -- one row per saved
 * search, its name over what it matches -- and, at the end of the chip row,
 * "Save this search". Up to ten per person, kept on the server
 * (`/saved-filters`), so they follow the person to any computer.
 */

interface Props {
  filters: SavedFilter[]
  onChange: (next: SavedFilter[]) => void
  onApply: (filter: SavedFilter) => void
  appliedId: number | null
  currentPayload: SavedFilterPayload
  max: number
  /** True when the applied search has been changed since it was opened. */
  hasUnsavedChanges: boolean
  /** Puts the applied search back as it was saved. */
  onRevert?: () => void
}

/** The finder's count bubble (`.cnt`): 20 tall, the 11.5 size at
 *  750 in the accent on its wash, tabular. */
function Count({ n }: { n: number }) {
  return (
    <span
      className={
        'num grid h-5 min-w-5 place-items-center rounded-full bg-[var(--accent-soft)] px-1.5 ' +
        'text-[length:0.71875rem] font-[750] text-[var(--accent)]'
      }
    >
      {n}
    </span>
  )
}

export default function SavedFilterMenu({
  filters, onChange, onApply, appliedId, currentPayload, max, hasUnsavedChanges, onRevert,
}: Props) {
  const [open, setOpen] = useState(false)
  // "Rename or delete" turns the list into the managing rows.
  const [managing, setManaging] = useState(false)
  const applied = filters.find((f) => f.id === appliedId) ?? null
  const close = () => { setOpen(false); setManaging(false) }

  return (
    <div className="min-w-0">
      <Popover
        open={open}
        onClose={close}
        align="end"
        ariaLabel="Saved searches"
        className={POP_WIDTH}
        trigger={
          <button
            type="button"
            className={FINDER_BUTTON}
            data-search-tool="saved"
            aria-label={`Saved searches, ${filters.length} of ${max}`}
            onClick={() => (open ? close() : setOpen(true))}
          >
            <Glyph name="bookmark" />
            Saved
            {filters.length > 0 && <Count n={filters.length} />}
            <Glyph name="chev" className="chev" />
          </button>
        }
      >
        <div className="pop-h">
          {managing ? 'Rename or delete' : 'Saved searches'}
          <span className="num">{filters.length} of {max}</span>
        </div>

        {managing ? (
          <div className="max-h-[min(22rem,52vh)] overflow-x-hidden overflow-y-auto overscroll-contain px-1.5">
            <SavedFilterRows
              filters={filters}
              onChange={onChange}
              appliedId={appliedId}
              currentPayload={currentPayload}
            />
          </div>
        ) : filters.length === 0 ? (
          <p className="px-3 pt-1 pb-2.5 text-[length:var(--fs-14)] text-[var(--muted)]">
            Nothing saved yet. Set up a search, then press Save this search.
          </p>
        ) : (
          <>
            {applied && hasUnsavedChanges && (
              <div className="mx-1 mb-1 flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-s)] bg-[var(--warn-soft)] px-3 py-2 text-[length:var(--fs-13)] text-[var(--ink)]">
                <span className="min-w-0">You changed “{applied.name}” since opening it.</span>
                {onRevert && (
                  <Button size="sm" variant="ghost" onClick={() => { onRevert(); close() }}>Put it back</Button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 max-h-[min(22rem,52vh)] overflow-x-hidden overflow-y-auto overscroll-contain">
              {filters.map((f) => {
                const on = f.id === appliedId
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => { onApply(f); close() }}
                    className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''}`}
                  >
                    {on ? (
                      <OptCheck on />
                    ) : (
                      <Glyph name="bookmark" className="!size-4 text-[var(--accent)]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{f.name}</span>
                      <small className="block truncate text-[length:var(--fs-12)] text-[var(--muted)]">
                        {payloadSummary(f.filters)}
                      </small>
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}

        <div className="pop-foot">
          {managing ? (
            <button type="button" className="text-[var(--accent)]" onClick={() => setManaging(false)}>
              Done
            </button>
          ) : filters.length > 0 ? (
            <>
              Open one to load its filters.{' '}
              <button type="button" className="text-[var(--accent)]" onClick={() => setManaging(true)}>
                Rename or delete
              </button>
            </>
          ) : (
            <>Up to {max}, kept on your account.</>
          )}
        </div>
      </Popover>
    </div>
  )
}

interface SaveProps {
  filters: SavedFilter[]
  onChange: (next: SavedFilter[]) => void
  onApply: (filter: SavedFilter) => void
  currentPayload: SavedFilterPayload
  max: number
  /** The search open now, when there is one: its name is offered first. */
  appliedName?: string
  /** False while nothing is set: there is no search to save. */
  canSave: boolean
  /** The page's one green button (Search's title row). */
  primary?: boolean
}

/**
 * "Save this search" at the end of the chip row: names what is set now and
 * keeps it with the person's saved searches. Saving under a name already in
 * use replaces that search (the server upserts by name and does not count it
 * against the ten), which the form says before it happens.
 */
export function SaveSearchButton({ filters, onChange, onApply, currentPayload, max, appliedName, canSave, primary = false }: SaveProps) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { toast } = useToast()

  const trimmed = name.trim()
  const existing = filters.find((f) => f.name.toLowerCase() === trimmed.toLowerCase())
  const atCap = filters.length >= max && !existing

  const openForm = () => {
    setName(appliedName ?? '')
    setError('')
    setOpen((o) => !o)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!trimmed || atCap) return
    setBusy(true)
    setError('')
    try {
      const saved = await api.saveFilter(trimmed, currentPayload)
      onChange([...filters.filter((f) => f.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)))
      onApply(saved)
      toast({ intent: 'positive', title: `Saved as “${saved.name}”` })
      setName('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t save this search. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="end"
      ariaLabel="Save this search"
      className="w-[min(22.5rem,calc(100vw-2rem))]"
      trigger={
        <Button variant={primary ? 'primary' : 'secondary'} icon="plus" disabled={!canSave} onClick={openForm} data-search-tool="save" data-tour="save-search">
          {/* On a phone the button shows "Save" and keeps "this search" for a
              screen reader (compact.css `.cr-save-rest`): the whole label
              breaks onto two lines at 360 and at 125 % text. Its name is "Save this search" everywhere. */}
          <span>Save<span className="cr-save-rest"> this search</span></span>
        </Button>
      }
    >
      <div className="pop-h">Save this search<span className="num">{filters.length} of {max}</span></div>
      <form onSubmit={save} className="grid gap-2 px-3 pt-1 pb-2.5">
        <div className="flex items-center gap-2">
          <Input
            size="sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name it, for example Children’s ENT"
            aria-label="Name for this search"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="primary" loading={busy} disabled={atCap || !trimmed}>
            {existing ? 'Replace' : 'Save'}
          </Button>
        </div>
        <p className="hint break-words">{payloadSummary(currentPayload)}</p>
        {existing && !atCap && (
          <p className="text-[length:var(--fs-13)] text-[var(--warn)]">
            This replaces what “{existing.name}” finds now.
          </p>
        )}
        {atCap && (
          <p className="text-[length:var(--fs-13)] text-[var(--warn)]">
            All {max} are used. Delete one under Saved, or reuse a name to replace it.
          </p>
        )}
        {error && <p role="alert" className="text-[length:var(--fs-13)] text-[var(--no)]">{error}</p>}
      </form>
    </Popover>
  )
}
