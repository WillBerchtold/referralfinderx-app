import { useState } from 'react'
import { Link } from 'react-router-dom'
import { layerHeading, phoneText, whyListed, type LayerMatch, type OfficeNode } from '../../lib/directory'
import DirGlyph from './DirGlyph'

interface Props {
  results: LayerMatch[]
  /** The specialty in the search box, for the layer's own sentence. */
  searched: string
  /**
   * True on page 1 of the office results, where the full block shows; false
   * on a later page, where only the muted summary line stays.
   */
  firstPage?: boolean
  className?: string
}

/** The first 3 layer results show; "Show all {n}" expands the rest. */
const SHOWN_AT_FIRST = 3
/** At most 10 context offices arrive per layer node; only those show. */
const CONTEXT_SHOWN = 10

function kicker(result: LayerMatch): string {
  if (result.layer === 'group') return 'Group'
  const label = result.layer === 'place' ? 'Place' : 'Practice'
  return result.group ? `${label} · ${result.group.name}` : label
}

const GLYPH = { group: 'group', place: 'pin', practice: 'practice' } as const

function ContextOffice({ office }: { office: OfficeNode }) {
  return (
    <li className="text-[length:var(--fs-13)] text-[var(--muted)]">
      <span>{office.name}</span>
      {office.location && <span> · {office.location}</span>}
      <span className="tabular-nums">
        {office.phone && ` · ${phoneText(office.phone)}`}
        {office.fax ? ` · Fax ${phoneText(office.fax)}` : ''}
      </span>
    </li>
  )
}

function LayerResultRow({ result, searched }: { result: LayerMatch; searched: string }) {
  const shown = result.offices.slice(0, CONTEXT_SHOWN)
  // Only place and group each have a record page; a practice has no
  // record route, so its name prints plain.
  const recordTo = result.layer === 'practice' ? null : `/directory/${result.layer}/${result.id}`
  return (
    <li
      className="grid gap-2 rounded-[1.25rem] border border-[var(--ds-color-line)] bg-[var(--card-2)] p-4.5 max-[47.5rem]:p-3.5"
      data-layer={`${result.layer}-${result.id}`}
    >
      <span className="kicker">
        <span className="k-ico">
          <DirGlyph name={GLYPH[result.layer]} />
        </span>
        <span className="min-w-0 truncate">{kicker(result)}</span>
      </span>
      {recordTo ? (
        <Link to={recordTo} className="w-fit text-[length:var(--fs-17)] leading-[1.3] font-bold">
          {result.name}
        </Link>
      ) : (
        <span className="text-[length:var(--fs-17)] leading-[1.3] font-bold text-[var(--ink)]">{result.name}</span>
      )}
      <span className="text-[length:var(--fs-14)] text-[var(--ink)]">{whyListed(result.match, searched)}</span>
      {shown.length > 0 && (
        <ul className="grid gap-1" aria-label="Offices to call">
          {shown.map((o) => (
            <ContextOffice key={o.id} office={o} />
          ))}
        </ul>
      )}
      {result.offices_total > CONTEXT_SHOWN &&
        (recordTo ? (
          <Link to={recordTo} className="w-fit text-[length:var(--fs-13)] font-semibold">
            Show all {result.offices_total}
          </Link>
        ) : (
          <span className="text-[length:var(--fs-13)] text-[var(--muted)]">{result.offices_total} offices in all</span>
        ))}
      {result.offices_in_results > 0 && (
        <span className="text-[length:var(--fs-13)] text-[var(--muted)]">
          {result.offices_in_results} of its offices are in the results
        </span>
      )}
    </li>
  )
}

/**
 * "Also offered by this group": a place,
 * practice or group whose own label stands for the searched specialty, with
 * none of its offices themselves marked as offering it. Takes
 * `GET /directory/layer-matches` data as a prop; Search mounts it above the
 * office rows.
 */
export default function LayerResults({ results, searched, firstPage = true, className = '' }: Props) {
  const [expanded, setExpanded] = useState(false)

  if (results.length === 0) return null

  if (!firstPage) {
    return (
      <p className={`text-[length:var(--fs-13)] text-[var(--muted)] ${className}`}>
        {layerHeading(results)}: {results.length} on page 1.
      </p>
    )
  }

  const shown = expanded ? results : results.slice(0, SHOWN_AT_FIRST)

  return (
    <section className={`grid gap-3 ${className}`} aria-label={layerHeading(results)}>
      <h2 className="text-[length:var(--fs-15)] font-bold">{layerHeading(results)}</h2>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18.75rem),1fr))] items-start gap-3.5">
        {shown.map((r) => (
          <LayerResultRow key={`${r.layer}-${r.id}`} result={r} searched={searched} />
        ))}
      </ul>
      {!expanded && results.length > SHOWN_AT_FIRST && (
        <button type="button" className="btn btn-ghost w-fit" onClick={() => setExpanded(true)}>
          Show all {results.length}
        </button>
      )}
    </section>
  )
}
