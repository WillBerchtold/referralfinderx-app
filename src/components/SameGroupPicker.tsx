import { useEffect, useMemo, useRef, useState } from 'react'
import SearchSelect, { type ComboOption } from '../ui/SearchSelect'
import Icon from '../ui/Icon'
import { api } from '../lib/api'
import { pickedText, type PickedOffice } from '../lib/sameGroup'

/** The list's id: the stylesheet turns the live 3 px row nudge off inside it (`#cl-same-listbox`). */
const SAME_LISTBOX_ID = 'cl-same-listbox'

const RESULT_LIMIT = 25
const TYPING_PAUSE_MS = 180

/**
 * "Another site of…": a box that searches only the clinic's own offices (the
 * API is tenant scoped, so `api.listOffices` can return nothing else) and
 * never offers the office being edited. It makes no new value: it returns an
 * office that exists or nothing. The picked office is shown whole, wrapped,
 * never cut (`.chip.cl-pick`), with a Remove that names it.
 *
 * Where to look, never a value: the pick only tells the server which office
 * of this clinic belongs to the same group.
 */
export default function SameGroupPicker({ officeId, value, onChange, labelledBy, describedBy }: {
  /** The office being edited: never in the list. */
  officeId: number
  value: PickedOffice | null
  onChange: (next: PickedOffice | null) => void
  labelledBy: string
  describedBy?: string
}) {
  const [query, setQuery] = useState('')
  /** The last answer, with the text it answers: rows are only ever shown as an answer to a text. */
  const [answer, setAnswer] = useState<{ q: string; rows: PickedOffice[] } | null>(null)
  // The answer to a typed text is kept only while that text is still the one in the box.
  const latest = useRef('')
  useEffect(() => { latest.current = query.trim() }, [query])
  const q = query.trim()
  /* The text in the box has not been answered yet (the typing pause plus the
     fetch). Until it is, the list never says "No matches": it keeps the last
     answer while the text grows or shrinks from it, and shows nothing for an
     unrelated text. */
  const pending = q !== '' && answer?.q !== q
  const rows = useMemo(() => {
    if (!q || !answer) return []
    if (answer.q === q) return answer.rows
    return q.startsWith(answer.q) || answer.q.startsWith(q) ? answer.rows : []
  }, [q, answer])

  useEffect(() => {
    if (!q) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      api.listOffices({ name: q, limit: RESULT_LIMIT })
        .then((page) => {
          if (cancelled || latest.current !== q) return
          setAnswer({
            q,
            rows: page.rows
              .filter((r) => r.id !== officeId)
              .map((r) => ({ id: r.id, name: r.provider_name, town: r.location ?? '' })),
          })
        })
        .catch(() => { if (!cancelled && latest.current === q) setAnswer({ q, rows: [] }) })
    }, TYPING_PAUSE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [q, officeId])

  // The server decided what matches; the box never filters its answer again (`pin`).
  const options = useMemo<ComboOption[]>(
    () => rows.map((r) => ({ value: String(r.id), label: r.name, town: r.town, pin: true })),
    [rows],
  )

  return (
    <SearchSelect
      placeholder="Search your offices…"
      options={options}
      value={value ? [String(value.id)] : []}
      multiple={false}
      showCounts={false}
      ariaLabelledBy={labelledBy}
      ariaDescribedBy={describedBy}
      listboxId={SAME_LISTBOX_ID}
      onQueryChange={setQuery}
      pending={pending}
      onChange={(v) => onChange(v[0] ? (rows.find((r) => String(r.id) === v[0]) ?? (value && String(value.id) === v[0] ? value : null)) : null)}
      renderChip={() => value && (
        <span className="chip accent cl-pick max-w-full pr-1.5">
          <span className="min-w-0 truncate" title={pickedText(value)}>{pickedText(value)}</span>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onChange(null) }}
            className="hit-24 inline-flex shrink-0 items-center justify-center rounded-[var(--ds-radius-pill)] p-0.5
              transition-colors hover:bg-[var(--ds-color-surface-2)] hover:text-[var(--ds-color-ink)]"
            aria-label={`Remove ${value.name}`}
          >
            <Icon name="x" size="sm" />
          </button>
        </span>
      )}
    />
  )
}
