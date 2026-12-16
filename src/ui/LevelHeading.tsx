import type { ReactNode } from 'react'

export type HeadingLevel = 1 | 2 | 3 | 4

/**
 * A heading at a level the page decides (the page-title contract,
 * components/pageTitle.ts): a record's name is the page's h1 on a page of its
 * own and an h2 under another page's title, and its parts follow from there.
 * Written as a plain choice between the four tags so no component is made
 * during render.
 */
export default function LevelHeading({ level, className, children }: {
  level: HeadingLevel
  className?: string
  children: ReactNode
}) {
  switch (level) {
    case 1: return <h1 className={className}>{children}</h1>
    case 2: return <h2 className={className}>{children}</h2>
    case 3: return <h3 className={className}>{children}</h3>
    default: return <h4 className={className}>{children}</h4>
  }
}
