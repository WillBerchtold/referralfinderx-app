/** The Table primitive's floor (ui/Table.tsx, `minWidth: '44rem'`). */
export const TABLE_FLOOR_REM = 44
/** A Panel's horizontal padding, both sides (`--panel-pad` = 1rem each). */
export const PANEL_PAD_REM = 2
/** The results grid's gap between the table panel and a docked column (`gap-3`). */
export const GRID_GAP_REM = 0.75
/** The Office name column's floor -- Specialty's width. It is the
 *  row's identity and the only cell that opens a record, so it is never
 *  starved below what a sized column already gets. */
export const NAME_MIN_REM = 10
/** The four panel hairlines the results grid's own content box sits inside
 *  of. */
export const PANEL_EDGE_REM = 0.25

/** Whether a table inside a Panel fits a content area this wide. 0 (unmeasured)
 *  reads as "fits". `tableRem` is what the table itself needs, defaulting to
 *  the Table primitive's own floor -- a caller with a wider need (the name
 *  floor plus its visible columns) passes it through. */
export function tableFits(contentRem: number, tableRem: number = TABLE_FLOOR_REM): boolean {
  return contentRem === 0 || contentRem >= tableRem + PANEL_PAD_REM
}

/** Whether the table panel and a docked column of `columnRem` both fit side by
 *  side. 0 (unmeasured) reads as "no". See `tableFits` for `tableRem`. */
export function columnFits(contentRem: number, columnRem: number, tableRem: number = TABLE_FLOOR_REM): boolean {
  return contentRem > 0 && contentRem >= tableRem + PANEL_PAD_REM + GRID_GAP_REM + columnRem
}
