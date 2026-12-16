import type { HTMLAttributes, ReactNode } from 'react'

type RowTag = 'div' | 'li' | 'section' | 'header' | 'footer'

export interface ActionRowProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** The text side: a name, a line under it. Shrinks and wraps; never pushes the buttons out. */
  children: ReactNode
  /** The buttons. They sit at the right while there is room and drop under the text, in DOM order, when there is not. */
  actions?: ReactNode
  /** The element the row renders as: a list row stays an `li`. */
  as?: RowTag
  /** Classes added to the text side (spacing, type); the containment classes stay. */
  textClassName?: string
  /** Classes added to the actions side. */
  actionsClassName?: string
  /**
   * How much room the text asks for before it gives the actions the line.
   * 12rem by default; a row whose text is short and whose only action is a
   * pill or one small button (a device and its "Confirmed", a field and its
   * Remove) asks for less, so on a phone both stay on one line instead of
   * doubling the row's height. `auto` asks for the text's own one-line
   * width: a panel head keeps a short title and its actions on one line
   * whenever both fit, and wraps only when they do not.
   */
  textBasis?: TextBasis
  /** `start` lines the actions up with the top of a tall text side (a record's head). */
  align?: 'center' | 'start'
  /**
   * The space between the sides: 12 across and 8 between lines by default;
   * `panel` is the panel head's own 14 across and 6 between lines.
   */
  gap?: 'default' | 'panel'
}

/* Whole class names, so the CSS build sees each one. */
const BASIS = {
  auto: 'flex-[1_1_auto]',
  '6rem': 'flex-[1_1_6rem]',
  '8rem': 'flex-[1_1_8rem]',
  '10rem': 'flex-[1_1_10rem]',
  '12rem': 'flex-[1_1_12rem]',
} as const
type TextBasis = keyof typeof BASIS
const ALIGN = { center: 'items-center', start: 'items-start' } as const
const GAP = { default: 'gap-x-3 gap-y-2', panel: 'gap-x-3.5 gap-y-1.5' } as const

/**
 * A row of text plus buttons that never pokes past its box. The row wraps; the text side may
 * shrink to nothing (min-w-0) and breaks a long word rather than widening the
 * row; it asks for 12rem (or `textBasis`) before it gives the buttons the line. When the row is
 * too narrow for both, the buttons move to the next line, still in their DOM
 * order, and wrap among themselves there. Every "name + buttons" row is one
 * of these, never a bare flex or grid.
 */
export default function ActionRow({
  children, actions, as: Tag = 'div', className = '', textClassName = '', actionsClassName = '',
  textBasis = '12rem', align = 'center', gap = 'default', ...rest
}: ActionRowProps) {
  return (
    <Tag {...rest} className={`flex flex-wrap ${ALIGN[align]} ${GAP[gap]} ${className}`.trim()}>
      <div className={`min-w-0 ${BASIS[textBasis]} [overflow-wrap:anywhere] ${textClassName}`.trim()}>{children}</div>
      {actions != null && actions !== false && (
        <div className={`ml-auto flex max-w-full min-w-0 flex-wrap items-center gap-2 ${actionsClassName}`.trim()}>{actions}</div>
      )}
    </Tag>
  )
}
