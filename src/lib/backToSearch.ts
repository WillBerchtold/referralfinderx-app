import type { MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/** The link state of an office opened from the search: the step before it is the search, as the person left it. */
export const FROM_SEARCH = { fromSearch: true } as const

const KEY = 'office-opened-from-frame'

/**
 * The map inside another page of the site is about to open `address` in that
 * page's window (src/dev/DemoFrame.tsx). Remembered for this tab, so the way
 * back from there leads to that page and not to a map page of its own.
 */
export function leavingFrame(address: string): void {
  try { sessionStorage.setItem(KEY, address) } catch { /* no storage: the link goes to the search */ }
}

function openedFromFrame(): boolean {
  try {
    return window.history.length > 1 && sessionStorage.getItem(KEY) === window.location.pathname
  } catch { return false }
}

/**
 * What a "Back to search" link does on a plain click: one step back when that
 * step is the search (its words, filters and place on the map are still
 * there), or the page that held the map. Otherwise the link goes where it
 * says, as it does in a new tab.
 */
export function useBackToSearch(): (e: MouseEvent) => void {
  const { state } = useLocation() as { state: { fromSearch?: boolean } | null }
  const navigate = useNavigate()
  return e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (state?.fromSearch) {
      e.preventDefault()
      navigate(-1)
    } else if (openedFromFrame()) {
      e.preventDefault()
      window.history.back()
    }
  }
}
