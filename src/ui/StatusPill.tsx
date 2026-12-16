import type { ReactNode } from 'react'
import { PILL_STATUS, type PillIntent } from './statusIntent'

export type PillSize = 'compact' | 'record'

/* The state line (`.status` in src/styles/lists.css, the standard's `.st`): a
   dot in the state's colour and the word in the same colour -- no pill, no
   wash, no halo.
   record: the standard's 15 at 600. On a record, beside a title, in a list.
   compact: the 13 size, for a table cell or a list row. */
const SIZES: Record<PillSize, string> = {
  compact: 'text-[length:var(--fs-13)]',
  record: '',
}

interface Props {
  intent: PillIntent
  children: ReactNode
  size?: PillSize
  className?: string
  /** Hover text. Used where the word alone under-explains -- "varies" on a
   *  grouped row has to say that the detail is one click away. */
  title?: string
}

/**
 * A status is a word and a dot -- never colour alone, so it reads correctly in
 * greyscale and on a hallway display by construction. The label is never
 * optional; the dot only reinforces it. (The name keeps "pill" for the
 * vocabulary in statusIntent.ts; nothing here is drawn as a pill.)
 */
export default function StatusPill({ intent, children, size = 'compact', className = '', title }: Props) {
  return (
    <span
      className={`status ${PILL_STATUS[intent]} ${SIZES[size]} align-middle ${className}`}
      data-intent={intent}
      title={title}
    >
      {children}
    </span>
  )
}
