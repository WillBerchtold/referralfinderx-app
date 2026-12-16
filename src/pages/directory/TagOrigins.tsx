import { TAG_KIND_CLASS, originsText, type InheritedTag } from '../../lib/directory'

interface Props {
  tag: InheritedTag
  /** True when this tag's name is the one currently searched -- an accent
   *  outline, never a status color. */
  matchesSearch?: boolean
  className?: string
}

/**
 * One label in the design's tag style -- its kind's own shape and color
 * (subspecialty dot, procedure square, condition diamond, test triangle,
 * service ring) -- with the sentence saying where it comes from:
 * "From 2 people here: Charnwell, Lambroven", "Listed for this place", and
 * so on, one per origin, joined with " · ". A tag can be both -- inherited
 * from people here and also listed for the office itself -- so both origins
 * print. Never the page a label was read from: no address, no link.
 */
export default function TagOrigins({ tag, matchesSearch = false, className = '' }: Props) {
  return (
    <div className={`flex min-w-0 flex-col items-start gap-1 ${className}`}>
      {/* The record is where the whole label is read, on a phone too: the
          name wraps inside its pill rather than ending in "...". */}
      <span
        className={`tag py-1 ${TAG_KIND_CLASS[tag.tag.type] ?? 'k-sub'} ${matchesSearch ? 'outline-2 outline-offset-1 outline-[var(--ds-color-accent)] outline-solid' : ''}`}
      >
        <span className="shape" aria-hidden="true" />
        <span className="t whitespace-normal [overflow-wrap:anywhere]">{tag.tag.display}</span>
        {matchesSearch && <span className="sr-only">, the label you searched</span>}
      </span>
      {tag.origins.length > 0 && (
        <p className="byline text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{originsText(tag.origins)}</p>
      )}
    </div>
  )
}
