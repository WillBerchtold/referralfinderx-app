import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { docEntryById, docOpensAsAid } from '../lib/docs'
import { DOCS_BODIES, DOCS_MANIFEST } from '../lib/docsSource'
import { AidBlocks, AidHead } from '../pages/DocsReader'
import Drawer from '../ui/Drawer'
import type { DocEntry } from '../lib/docs'
import { GuideDrawerContext } from './guideDrawerContext'

/**
 * Wide enough for a figure to read (a drawer at the usual 540 would
 * shrink most captures to half their size), narrow enough that the screen
 * the guide explains stays in view beside it at 1366.
 */
const GUIDE_WIDTH = 'min(46rem, 92vw)'

/** The aid's body, read from the same bundle the reader page reads. */
function GuideBody({ entry }: { entry: DocEntry }) {
  const body = DOCS_BODIES[entry.id]
  const asAid = docOpensAsAid(entry) && body !== undefined
  return (
    <div className="docs-reader">
      <AidHead entry={entry} body={asAid ? body : undefined} />
      {asAid && body && <AidBlocks body={body} />}
    </div>
  )
}

/**
 * The button of the open menu `el` sits in, if any: a link that is a row of a
 * menu (the account menu's "How do I…?") closes with the menu, so focus goes
 * back to the button that opened the menu instead. ui/Popover draws its
 * trigger beside the panel, marked `aria-expanded="true"` while it is open.
 */
function openMenuTrigger(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node && node !== document.body; node = node.parentElement) {
    const trigger = node.querySelector<HTMLElement>(':scope > [aria-expanded="true"]')
    if (trigger && !trigger.contains(el)) return trigger
  }
  return null
}

/**
 * The guide panel: a "How do I…?" link opens its job aid
 * here, over the screen, instead of navigating away from it. Non-modal, like
 * the help pop-out beside it ("Ask or report"): the screen behind stays
 * mounted, readable and usable -- filters, results, an open record card and
 * typed text are all still there when the panel closes. Esc or Close hands
 * focus back to the link that opened it (or, for a menu row, to the menu's
 * button); over the record card, Esc closes the guide first (ui/Drawer's
 * stack).
 *
 * The level check is the link's: `HowDoI` lists only aids at or below the
 * viewer's level, so the panel never shows a refusal. The Guides page in the
 * rail and a pasted `/docs/<id>` address still open the full reader page.
 *
 * Leaving the screen (another page in the rail) closes the panel: the link it
 * would hand focus back to is gone with the screen.
 */
export default function GuideDrawerHost({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const fallback = useRef<HTMLElement | null>(null)
  const { pathname } = useLocation()

  const openGuide = useCallback((next: string, from: HTMLElement | null) => {
    returnTo.current = from
    fallback.current = openMenuTrigger(from)
    setId(next)
  }, [])

  const close = useCallback(() => setId(null), [])

  /* Focus back on the link once the panel is gone. A parent's effect runs
     after the drawer's own clean-up, so this has the last word over the
     drawer's restore (which, for a link picked from a list, points at a row
     that closed with the list). */
  const wasOpen = useRef(false)
  useEffect(() => {
    if (id !== null) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const el = returnTo.current?.isConnected ? returnTo.current : fallback.current
    returnTo.current = null
    fallback.current = null
    if (el?.isConnected) el.focus({ preventScroll: true })
  }, [id])

  useEffect(() => {
    returnTo.current = null
    fallback.current = null
    // oxlint-disable-next-line react/set-state-in-effect -- a new screen closes the panel over the old one
    setId(null)
  }, [pathname])

  const entry = id === null ? undefined : docEntryById(DOCS_MANIFEST, id)

  return (
    <GuideDrawerContext.Provider value={openGuide}>
      {children}
      <Drawer open={entry !== undefined} onClose={close} title={entry?.title ?? ''} width={GUIDE_WIDTH} modal={false}>
        {/* Keyed on the aid: a second link opens its aid from the top. */}
        {entry && <GuideBody key={entry.id} entry={entry} />}
      </Drawer>
    </GuideDrawerContext.Provider>
  )
}
