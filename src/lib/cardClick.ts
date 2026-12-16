import type { MouseEvent as ReactMouseEvent } from 'react'

/**
 * Click anywhere on an office card to open it. The card's name stays the one real control -- keyboard and screen reader
 * reach the office through it, unchanged -- and a plain click on the rest of
 * the card does what that name does. Clicks that belong to something else on
 * the card are left alone: anything interactive (copy buttons, links, the
 * people toggle, Suggest a change, a tooltip's trigger), a click that ends a
 * text selection, a modified click (a new tab is the name's own job), and a
 * click something already handled.
 */
const INTERACTIVE =
  'a,button,input,select,textarea,label,summary,details,[role="button"],[role="link"],[role="menuitem"],' +
  '[role="tooltip"],[role="dialog"],[tabindex],[contenteditable="true"]'

/** True when a click on a card should open the card's office. */
export function isCardOpenClick(e: ReactMouseEvent<HTMLElement>): boolean {
  if (e.defaultPrevented || e.button !== 0) return false
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  const card = e.currentTarget as Element
  const target = e.target as Element | null
  // Only what is inside the card: a portalled pop-over's click bubbles
  // through React, not through the card's own boxes.
  if (!target || !card.contains(target)) return false
  // Anything interactive between the click and the card -- never above it
  // (`main` carries a tabindex for the skip link).
  for (let el: Element | null = target; el && el !== card; el = el.parentElement) {
    if (el.matches(INTERACTIVE)) return false
  }
  // Dragging over the name or a number to copy it is not a click on the card.
  const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
  if (selection && !selection.isCollapsed && selection.toString().trim()) return false
  return true
}
