import type { RefObject } from 'react'
import { useElementRemWidth, useMediaQuery } from './useMediaQuery'
import { columnFits, tableFits } from './fit'

interface Options {
  /** A docked side column's width in rem; omit when the page docks nothing. */
  columnRem?: number
  /** The first-frame answer for the column, before the box has been measured (a media query). */
  viewportRoomy?: boolean
  /** What the table itself needs, in rem; omit to use the Table primitive's own floor. */
  tableRem?: number
}

/**
 * The rule: the list pattern wherever the table would
 * not fit, and a docked column only when both fit, measured on the content
 * width in rem. Below `sm` the list applies at once from the media query, so
 * a phone never paints a table; above it the measured box decides, and 0
 * (unmeasured, or jsdom) reads as room for the table and none for a column.
 */
export function useTableFit(ref: RefObject<HTMLElement | null>, { columnRem, viewportRoomy = false, tableRem }: Options = {}) {
  const phone = !useMediaQuery('(min-width: 640px)')
  const contentRem = useElementRemWidth(ref)
  const listPattern = phone || !tableFits(contentRem, tableRem)
  const roomForColumn = columnRem === undefined
    ? false
    : !phone && (contentRem === 0 ? viewportRoomy : columnFits(contentRem, columnRem, tableRem))
  return { phone, contentRem, listPattern, roomForColumn }
}
