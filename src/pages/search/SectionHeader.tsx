import type { CSSProperties } from 'react'
import DirGlyph from '../directory/DirGlyph'
import type { AgeSection, SectionTone } from './sections'

/** The spec's status colours (`.status.ok` / `.warn` / `.no` / plain), as the
 *  `--s` a dot and a rule read. */
const TONE_VAR: Record<SectionTone, string> = {
  ok: 'var(--ok)',
  warn: 'var(--warn)',
  no: 'var(--no)',
  unknown: 'var(--unknown)',
}

/** The spec's status dot (`.status::before`): 8 round in the tone, with its
 *  3px halo at 22%. */
export function SectionDot({ tone, className = '' }: { tone: SectionTone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`size-2 shrink-0 rounded-full bg-[var(--s)] shadow-[0_0_0_0.1875rem_color-mix(in_srgb,var(--s)_22%,transparent)] ${className}`}
      style={{ '--s': TONE_VAR[tone] } as CSSProperties}
    />
  )
}

export interface SectionHeaderProps {
  section: AgeSection
  /** What the section holds, on this page and the others -- offices in Every
   *  office, groups and offices on their own in By group. */
  count: number
  /** The count's noun for screen readers, singular and plural. */
  noun: readonly [string, string]
  /** 1-based place of this section among the list's sections. */
  index: number
  total: number
  /** The first on this page, which sits close to the results line: the list's first unless said. */
  first?: boolean
  id: string
}

/**
 * One section's heading, for a patient's age or the picked plans, shared by By group and Every office:
 * the design's kicker ("Section 2 of 4" on its glyph tile), then the status dot,
 * the tier's divider words and the count at the 19 size, then a rule in the
 * section's tone that fades into the line color. Generous space above, so a
 * new section reads as a new section even mid-scroll. Not sticky: `main` is
 * the one scroller, and a pinned heading over the cards would need a solid
 * band across the page's glass background.
 */
export default function SectionHeader({ section, count, noun, index, total, first = index === 1, id }: SectionHeaderProps) {
  return (
    <div
      className={first ? 'pt-1' : 'pt-8 max-[47.5rem]:pt-6'}
      data-age-tier={section.key}
      data-tone={section.tone}
      style={{ '--s': TONE_VAR[section.tone] } as CSSProperties}
    >
      {/* The spec's kicker on its glyph tile, as the tree's "Place 1 of 2". */}
      <span className="kicker">
        <span className="k-ico">
          <DirGlyph name={section.about === 'plan' ? 'check' : 'person'} />
        </span>
        Section <span className="num">{index}</span> of <span className="num">{total}</span>
      </span>
      {/* The dot sits on the first line's centre; the words and the count
          wrap as one run of text, so a phone never strands the dot or the
          count on a line of its own. */}
      <div className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-0.5 text-[length:var(--fs-19)] leading-[1.25]">
        <SectionDot tone={section.tone} className="mt-[0.46875rem] size-2.5" />
        <div className="min-w-0">
          <h2 id={id} className="inline font-bold tracking-[-.01em] text-[var(--ink)] [font-size:inherit] [line-height:inherit]">
            {section.label}
          </h2>
          <span className="font-semibold whitespace-nowrap text-[var(--muted)]">
            <span aria-hidden="true">{' · '}</span>
            <span className="num">{count.toLocaleString()}</span>
            <span className="sr-only"> {count === 1 ? noun[0] : noun[1]}</span>
          </span>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mt-3 h-px bg-[linear-gradient(90deg,color-mix(in_srgb,var(--s)_70%,transparent),var(--line-strong)_28%,transparent)]"
      />
    </div>
  )
}
