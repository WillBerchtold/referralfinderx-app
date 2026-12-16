/**
 * Where a pick list opens (the standard's `.pop`): at the left edge of the
 * field, at least the popover width (`--ds-size-popover`, 290) wide and as wide
 * as its longest row, never past the screen. Shared by ui/Select and
 * ui/SearchSelect so the two lists open the same way.
 */

/** `--ds-size-popover` (tokens.css). */
export const POP_MIN_WIDTH = 290

/**
 * The box a list hangs from. A field drawn as a form cell is the cell (the
 * label row and the box edge included), not the bare control inside it, so the
 * list starts at the box's own left edge, 12 px outside the value.
 */
export function anchorRect(el: Element | null | undefined): DOMRect | undefined {
  if (!el) return undefined
  return (el.closest('.field-cell, .dmy-cell') ?? el).getBoundingClientRect()
}

/** The list's column: its left edge and width limits, for `position: fixed`. */
export function popColumn(r: DOMRect): { left: number; minWidth: number; width: 'max-content'; maxWidth: number } {
  const edge = 8
  const room = window.innerWidth - 2 * edge
  const minWidth = Math.min(Math.max(r.width, POP_MIN_WIDTH), room)
  const left = Math.max(edge, Math.min(r.left, window.innerWidth - edge - minWidth))
  return { left, minWidth, width: 'max-content', maxWidth: window.innerWidth - edge - left }
}
