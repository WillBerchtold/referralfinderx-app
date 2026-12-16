import { useEffect, useId, useRef, useState, useTransition } from 'react'
import type { KeyboardEvent } from 'react'
import Icon, { type IconName } from './Icon'
import { tabId, tabPanelId } from './tabIds'
import { useStripWrapped } from './tabsWrap'

// Re-exported (rather than updating every import) because several pages --
// out of scope for this change -- import `tabId`/`tabPanelId` from this file.
// The functions now live in ./tabIds.
// oxlint-disable-next-line react/only-export-components -- pass-through re-exports; real definitions live in ./tabIds, kept here so out-of-scope pages/* importers keep working
export { tabId, tabPanelId }

export interface TabItem {
  key: string
  label: string
  icon?: IconName
  /** A count, printed after the label in tabular figures ("Insurance 7"). It is part of the tab's name. */
  count?: number
}

interface Props {
  tabs: readonly TabItem[]
  active: string
  onChange: (key: string) => void
  /** Two tab bars on one page are indistinguishable without this. */
  ariaLabel: string
  /**
   * Pass a stable base and label the matching panel with `tabPanelId(base, key)`
   * so `aria-controls` resolves; otherwise a generated id is used and the
   * relationship exists in name only.
   */
  idBase?: string
  className?: string
  /**
   * Plain (default) sits on the page over the green rule. Pinned makes the bar
   * a sticky toolbar at the top of the scroll container: the section pages'
   * chrome, so the tab you are on stays in view while its panel scrolls (from
   * 47.5rem wide; on a phone the bar scrolls away with the page). The look is
   * the same either way: the filed tabs, on the page's ground.
   *
   * `glass` is the old name for `pinned` (the pages that pass it have not been
   * changed yet; no glass is drawn). Pages should say `pinned`; `glass` goes
   * when the last of them does.
   */
  chrome?: 'plain' | 'pinned' | 'glass'
}

/* The bar wraps -- never a sideways scroller: a row of tabs that runs out of
   room starts a second row. The folder tabs are `.tabs` / `.tab`
   (src/styles/lists.css): the selected tab is the
   page's own ground with a green cap, joined to the green rule under the row.
   It is chosen by shape and edge, not by color alone.
   The pinned bar rides in a sticky holder at the top of `main`. Once pinned,
   the holder fills with the page's ground, so nothing scrolls visibly through
   the gap above the bar; at rest it stays clear. It is not a scroll container.
   Phones (under 47.5rem, 760 wide): the tabs wrap to two to six rows, and
   pinned that block would hide half the screen (292 of 655 at 360 on
   Settings, 384 on Advanced settings), so there the bar stays in the page and
   scrolls away with it, and the pinned look never applies.
   A strip that wraps keeps its rows in order and draws its plain look: the
   chosen tab bold with the green underline, no raised file edge, so no tab
   moves when another is chosen (see ui/tabsWrap). */
const HOLDER = 'sticky top-0 z-10 max-[47.5rem]:static'
const HOLDER_PINNED = 'min-[47.5rem]:bg-[var(--ds-color-sheet)]'
/* The row sits 8 closer to what is above it: the page grid's gap (20 at
   a desk, 16 on a phone) would leave 41 to 53 between an intro's "How do I…?" link
   and the tabs. A margin, not padding, so the sticky holder's own box (and the
   sheet it fills once pinned) keeps its height. */
const HOLDER_PULL = '-mt-2'

export default function Tabs({ tabs, active, onChange, ariaLabel, idBase, className = '', chrome = 'plain' }: Props) {
  const pinnedBar = chrome !== 'plain'
  const generated = useId()
  const base = idBase ?? generated
  const refs = useRef<Record<string, HTMLElement | null>>({})

  /* Smoothness: a tab switch mounts the new panel,
     often a big tree. The click's frame only moves the chosen tab (this
     bar's own state); the caller's change runs as a transition, so React
     renders the new panel in slices after the tab has painted instead of
     inside the click's frame. While it is pending the bar shows the tab you
     picked; once it settles `active` is the truth again. */
  const [isPending, startTransition] = useTransition()
  const [picked, setPicked] = useState<string | null>(null)
  const current = isPending && picked !== null ? picked : active
  const choose = (key: string) => {
    setPicked(key)
    startTransition(() => onChange(key))
  }

  /* Pinned: the holder is at the top edge of its scroller. Watching it with
     the scroller's top pulled in 1 means it reads as less than whole exactly
     when it sits on (or has slid past) that edge. Only the pinned bar pins. */
  const holderRef = useRef<HTMLDivElement | null>(null)
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    const holder = holderRef.current
    if (!pinnedBar || !holder || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const top = entry.rootBounds?.top ?? 0
        // A static holder (phones, see HOLDER) has scrolled away, not pinned.
        const sticky = getComputedStyle(holder).position === 'sticky'
        setPinned(sticky && entry.intersectionRatio < 1 && entry.boundingClientRect.top <= top + 1)
      },
      { root: holder.closest('main'), rootMargin: '-1px 0px 0px 0px', threshold: 1 },
    )
    observer.observe(holder)
    return () => observer.disconnect()
  }, [pinnedBar])

  /* A strip that wraps is marked, so it draws its plain look (ui/tabsWrap):
     the rows stay where they are and nothing moves under the pointer. */
  const barRef = useRef<HTMLDivElement | null>(null)
  useStripWrapped(barRef, [current, tabs])

  /* Roving tabindex: the tab bar is one stop, arrows move within it -- Tab must
     take you past the whole set and into the panel, not through nine tabs. */
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>, index: number) => {
    const last = tabs.length - 1
    let next = -1
    if (e.key === 'ArrowRight') next = index === last ? 0 : index + 1
    else if (e.key === 'ArrowLeft') next = index === 0 ? last : index - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next < 0) return

    e.preventDefault()
    const key = tabs[next].key
    choose(key)
    refs.current[key]?.focus()
  }

  const bar = (
    <div
      ref={barRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`tabs ${pinnedBar ? '' : className}`}
    >
      {tabs.map((tab, index) => {
        const selected = tab.key === current
        const tabProps = {
          ref: (el: HTMLElement | null) => {
            refs.current[tab.key] = el
          },
          role: 'tab',
          id: tabId(base, tab.key),
          'aria-selected': selected,
          'aria-controls': tabPanelId(base, tab.key),
          tabIndex: selected ? 0 : -1,
          onClick: () => choose(tab.key),
          onKeyDown: (e: KeyboardEvent<HTMLElement>) => handleKeyDown(e, index),
        }
        /* The label sits over an invisible bold copy of itself (lists.css), so
           choosing a tab never moves the ones beside it. */
        const content = (
          <>
            {tab.icon && <Icon name={tab.icon} size="sm" />}
            <span className="tab-label" data-text={tab.label}>
              <span>{tab.label}</span>
            </span>
            {tab.count !== undefined && <span className="n">{tab.count.toLocaleString()}</span>}
          </>
        )
        return (
          <button key={tab.key} type="button" {...tabProps} className="tab focus-inset">
            {content}
          </button>
        )
      })}
    </div>
  )

  if (!pinnedBar) return bar

  return (
    <div
      ref={holderRef}
      data-pinned={pinned || undefined}
      className={`${HOLDER} ${HOLDER_PULL} ${pinned ? HOLDER_PINNED : ''} ${className}`}
    >
      {bar}
    </div>
  )
}
