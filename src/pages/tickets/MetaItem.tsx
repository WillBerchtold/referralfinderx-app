import type { ReactNode } from 'react'

const DOTSEP = 'size-0.75 flex-none rounded-[50%] bg-[var(--ds-color-muted)]'

/** One meta item with its dot before it: 10 of space, the 3 dot, 10 more,
 *  then the words, kept together so the row wraps between items and a dot
 *  never hangs at the end of a line (a lone item too long for the row wraps
 *  its own words). Every item carries the same 23 lead, and the row is
 *  pulled 23 left (`-ml-[1.4375rem]`) inside a box that clips sideways
 *  (`overflow-x-clip`), so the lead of whichever item starts a line -- dot
 *  and all -- is cut away and the line starts on the words, never on a dot.
 *  Used by the ticket cards' facts and the ticket's own head. */
export default function MetaItem({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2.5 pl-2.5">
      <span className={DOTSEP} data-sep="" aria-hidden="true" />
      {children}
    </span>
  )
}
