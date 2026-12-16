/**
 * The width of the open side panels at a desk (ui/Drawer notes it): a toast
 * that comes down while a record is open centers between the side menu and
 * the panel instead of landing on its head, or comes down inside the panel
 * under its head where that gap is too narrow for it (see ui/Toast). The widest open panel wins; a
 * phone's full-screen sheet notes none, and the toast then comes down under
 * the sheet's head.
 *
 * A small store, not a CSS variable on the root: a custom property set on
 * `<html>` makes the browser restyle the whole page as a drawer opens.
 */
const widths = new Map<symbol, number>()
const listeners = new Set<() => void>()
let widest = 0

export function notePanelWidth(id: symbol, px: number | null): void {
  if (px === null) widths.delete(id)
  else widths.set(id, px)
  const next = Math.max(0, ...widths.values())
  if (next === widest) return
  widest = next
  for (const l of listeners) l()
}

/** The open panels' width in px; 0 when none is open as a panel. */
export function panelRoom(): number {
  return widest
}

export function subscribePanelRoom(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
