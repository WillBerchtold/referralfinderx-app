import { useId, useState } from 'react'
import Icon from '../ui/Icon'
import { techLines, type TechDetails } from '../lib/techDetails'

/**
 * The technical details a new ticket carries, as plain words.
 *
 * In a ticket form: the collapsed "Technical details sent with this ticket" section beside its Send, holding
 * exactly the values Send sends (the same object). Where a sent ticket is read (its detail, the ticket inbox):
 * the same lines under another `title`. Spans only, so it also sits inside a hint line (the town and specialty
 * requests). The values are outside text: React text only, never markup, never a link.
 */
export default function TechDetailsNote({ details, title = 'Technical details sent with this ticket' }: {
  details: TechDetails | null | undefined
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const regionId = useId()
  const lines = techLines(details)
  if (!lines.length) return null
  return (
    <span className="block min-w-0" data-tech-details="">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? regionId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="focus-inset inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--ds-radius-s)] text-[length:var(--fs-13)] font-[650] text-[var(--ds-color-muted)] max-[30rem]:min-h-[var(--ds-size-touch)]"
      >
        <Icon name="info-circle" size="sm" />
        {title}
        <Icon name="chevron-down" size="sm" className={`transition-transform duration-[var(--t-mid)] ease-[var(--ease)]${open ? ' rotate-180' : ''}`} />
      </button>
      {open && <span
        id={regionId}
        className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] px-3 py-2 text-[length:var(--fs-13)] sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-3"
      >
        {lines.map(([term, value]) => (
          <span key={term} className="contents" data-tech-line="">
            <span className="text-[var(--ds-color-muted)]">{term}</span>
            <span className="min-w-0 break-words text-[var(--ds-color-ink)]">{value}</span>
          </span>
        ))}
      </span>}
    </span>
  )
}
