import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { actingRole } from '../auth/authAccess'
import { docLevelFor, docsOpenableFrom } from '../lib/docs'
import { DOCS_MANIFEST } from '../lib/docsSource'
import { useShowHowDoI } from '../lib/uiPrefs'
import Icon from '../ui/Icon'
import { HowDoIScreenContext } from './howDoIScreen'
import { GuideDrawerContext } from './guideDrawerContext'
import Popover from '../ui/Popover'
import { OPT, OPT_HOVER } from '../ui/controlStyles'

/** The words, exactly: one ellipsis character, never three dots. */
const HOW_DO_I = 'How do I…?'

/** One aid the link can open: its reader address and its own title. */
export interface HowDoIAid {
  id: string
  title: string
  to: string
}

interface ViewProps {
  /** The aids this viewer may read, in the screen's order. None: nothing renders. */
  aids: HowDoIAid[]
  /** `end` right-aligns the list to the link, for a link near the right edge. */
  align?: 'start' | 'end'
  /** Render the list into <body>, for a link inside a box that clips. */
  portal?: boolean
  className?: string
  /**
   * Placement only: classes for the list's card, for a
   * screen whose link sits where a long list has no room on either side --
   * the record's actions row on a phone caps the list's height and lets it
   * scroll, rather than run under the record's own top bar.
   */
  listClassName?: string
  /**
   * Placement only: `row` draws the link as one more entry of the menu it
   * sits in -- the menu row's height, icon column, ink and type (`.mi`,
   * ui/Popover MenuItem) --
   * rather than as the quiet text link (`link`, the default).
   */
  look?: 'link' | 'row'
}

/*
 * Quiet on purpose: a small text link in the app's link style (the accent, no
 * box), so it reads as help beside the work rather than as one more button.
 * min-h-6 keeps the target at 24 (SC 2.5.8) at a desk; on a phone (the
 * shell's phone layout, 760 and under) it is the 44 touch target wherever it
 * is placed.
 */
const LINK =
  'focus-inset inline-flex min-h-6 items-center gap-1.5 rounded-[var(--r-xs)] whitespace-nowrap ' +
  'text-[length:var(--fs-13)] font-medium text-[var(--accent)] hover:underline ' +
  'max-[47.5rem]:min-h-[var(--ds-size-touch)]'

/* The menu-row look (`look="row"`): ui/Popover MenuItem's own classes, so
   the entry is the same 40 (48 on a phone) row as its neighbours. */
const ROW = `${OPT} ${OPT_HOVER} cursor-pointer`

/**
 * A plain click: the main button with no modifier key. A middle click or a
 * Cmd/Ctrl/Shift click keeps the browser's own meaning (a new tab or window
 * on the reader page), which is why the link keeps its real address.
 */
function plainClick(e: ReactMouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
}

/** The words and glyph of the link, in either look. */
function Face({ look, chevron }: { look: 'link' | 'row'; chevron?: ReactNode }) {
  if (look === 'row') {
    return (
      <>
        {/* MenuItem's icon column: the 17 glyph in the muted ink. */}
        <span className="shrink-0 text-[var(--ds-color-muted)]">
          <Icon name="file-text" size="md" px={17} />
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{HOW_DO_I}</span>
        {chevron}
      </>
    )
  }
  return (
    <>
      <Icon name="file-text" size="sm" />
      {HOW_DO_I}
      {chevron}
    </>
  )
}

/**
 * The link itself, given the aids already resolved for this viewer. One aid
 * links straight to it; several open a short list of their titles, each a
 * link. Separate from `HowDoI` so the component gallery, which has no
 * signed-in account, can draw both forms.
 */
export function HowDoILinks({ aids, align = 'start', portal = false, className = '', listClassName = '', look = 'link' }: ViewProps) {
  const base = look === 'row' ? ROW : LINK
  const [open, setOpen] = useState(false)
  const [upward, setUpward] = useState(false)
  // The list's height cap in px when it is taller than its room; cleared
  // whenever the list opens or closes, so each opening measures afresh.
  const [listCap, setListCap] = useState<number | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // The shell's guide panel: with one, a plain click opens
  // the aid over the screen instead of navigating away from it.
  const openGuide = useContext(GuideDrawerContext)
  const openInPlace = (e: ReactMouseEvent, aid: HowDoIAid, returnTo: HTMLElement | null) => {
    if (!openGuide || !plainClick(e)) return
    e.preventDefault()
    openGuide(aid.id, returnTo)
  }

  /*
   * A link low on the screen opens its list upwards when the list, as drawn,
   * does not fit between the link and the foot of the screen -- the top of
   * the phone tab bar where that bar shows -- and there is more room above
   * (the account menu does the same from the rail's foot). Measured once the
   * list is open, so a title that wraps to two or three lines counts; a
   * layout effect, so it flips before the browser paints rather than after.
   * A portalled list is pinned under its link by Popover and is left alone.
   *
   * The room also stops at the box the link scrolls in, and above at the
   * bottom of that box's sticky title band: in the search drawer the record
   * scrolls under a band holding the office's name and the close button, and
   * a list drawn over it (or off the top of a short laptop window) would hide
   * its first titles. A list taller than the room on the side it opens is
   * capped to that room and scrolls inside itself; one that fits is drawn
   * at its natural height, with no cap.
   */
  useLayoutEffect(() => {
    if (!open || portal) return
    const place = () => {
      const button = buttonRef.current
      const list = listRef.current
      const panel = list?.closest<HTMLElement>('[role="dialog"]')
      if (!button || !list || !panel) return
      const r = button.getBoundingClientRect()
      const bar = document.querySelector('.tabbar')?.getBoundingClientRect()
      let floor = bar && bar.height > 0 ? Math.min(window.innerHeight, bar.top) : window.innerHeight
      let ceiling = 0
      const scroller = scrollBox(button)
      if (scroller) {
        const box = scroller.getBoundingClientRect()
        floor = Math.min(floor, box.bottom)
        ceiling = Math.max(ceiling, box.top)
        for (const child of scroller.children) {
          if (getComputedStyle(child).position === 'sticky') ceiling = Math.max(ceiling, Math.ceil(child.getBoundingClientRect().bottom))
        }
      }
      // The card's height as it would be drawn uncapped: the card's own
      // padding plus the list's full height (a capped list's scrollHeight).
      const capped = list.style.maxHeight !== ''
      const chrome = panel.offsetHeight - list.offsetHeight
      const natural = capped ? chrome + list.scrollHeight : panel.offsetHeight
      const below = floor - r.bottom - 8
      // Whole pixels, rounded toward the link: at 125 % text the band ends
      // between pixels and the list's top would otherwise sit on its green rule.
      const above = Math.floor(r.top - 8 - ceiling)
      const up = natural > below && above > below
      const room = up ? above : below
      setUpward(up)
      setListCap(natural > room ? Math.max(120, room - chrome) : null)
    }
    place()
    window.addEventListener('resize', place)
    // Measured again when anything scrolls (capture): opening the list moves
    // focus into it, and in the drawer that scrolls the record, so the link is
    // no longer where the first measure found it.
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, portal])

  if (aids.length === 0) return null

  if (aids.length === 1) {
    const [aid] = aids
    // A plain router Link: it files nothing, which is what the claim check
    // proves of it. Inside the shell a plain click opens the aid in the guide
    // panel; anywhere else it navigates.
    return (
      <Link
        to={aid.to}
        title={aid.title}
        className={`${base} ${className}`}
        data-how-do-i=""
        onClick={(e) => openInPlace(e, aid, e.currentTarget)}
      >
        <Face look={look} />
      </Link>
    )
  }

  // Arrow keys walk the list (wrapping), Home and End jump to its ends. Tab
  // still leaves it; Esc closes it and puts focus back on the link (Popover).
  const onListKeyDown = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    const links = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>('a[href]')]
    if (links.length === 0) return
    const at = links.indexOf(document.activeElement as HTMLAnchorElement)
    let next = -1
    if (e.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % links.length
    else if (e.key === 'ArrowUp') next = at < 0 ? links.length - 1 : (at - 1 + links.length) % links.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = links.length - 1
    if (next < 0) return
    e.preventDefault()
    links[next].focus()
  }

  return (
    <Popover
      open={open}
      onClose={() => { setOpen(false); setListCap(null) }}
      align={align}
      portal={portal}
      ariaLabel={HOW_DO_I}
      className={'w-[min(20rem,calc(100vw-2rem))] ' + (upward ? '!top-auto bottom-full !mt-0 mb-2 ' : '') + listClassName}
      trigger={
        <button
          ref={buttonRef}
          type="button"
          onClick={() => { setOpen((o) => !o); setListCap(null) }}
          className={`${base} cursor-pointer ${className}`}
          data-how-do-i=""
        >
          {/* The chevron points the way the list opens. */}
          <Face look={look} chevron={<Icon name={open && upward ? 'chevron-up' : 'chevron-down'} size="sm" />} />
        </button>
      }
    >
      {/* Titles wrap rather than cut: a long one keeps every word. One column. */}
      <ul
        ref={listRef}
        className="m-0 grid list-none grid-cols-1 gap-0.5 p-0"
        style={listCap === null ? undefined : { maxHeight: listCap, overflowY: 'auto' }}
        onKeyDown={onListKeyDown}
      >
        {aids.map((aid) => (
          <li key={aid.id}>
            <Link
              to={aid.to}
              onClick={(e) => {
                setOpen(false)
                setListCap(null)
                // Focus goes back to "How do I…?" itself: the row closes with the list.
                openInPlace(e, aid, buttonRef.current)
              }}
              className={`${OPT} ${OPT_HOVER} !items-start transition-colors duration-[var(--t-fast)]`}
            >
              {/* On the title's first line, however many lines it wraps to. */}
              <span className="mt-0.5 shrink-0 text-[var(--accent)]">
                <Icon name="file-text" size="md" />
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{aid.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Popover>
  )
}

/**
 * The nearest box the element scrolls in (its own overflow set to scroll),
 * or null when only the page itself scrolls.
 */
function scrollBox(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const y = getComputedStyle(node).overflowY
    if (y === 'auto' || y === 'scroll' || y === 'overlay') return node
  }
  return null
}

/*
 * The tour's own flag: `Tutorial.tsx` sets `data-touring` on <html> for as
 * long as a run is on screen (Toast reads the same flag to hold notices). Read
 * through an observer, so a link hides the moment a step appears and comes
 * back when the tour ends, without TutorialHost carrying a second signal.
 */
function subscribeTouring(fn: () => void) {
  const observer = new MutationObserver(fn)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-touring'] })
  return () => observer.disconnect()
}
const readTouring = () => document.documentElement.hasAttribute('data-touring')
const readTouringOnServer = () => false

interface Props extends Omit<ViewProps, 'aids'> {
  /** The job aid ids for this screen, in the order the list prints them. */
  ids: string[]
  /**
   * The shell's own links (the top bar's, the account menu's). Every other
   * link is the screen's own, and while it is drawn the shell leaves its
   * top-bar copy out (`HowDoIScreenContext`): one link per screen.
   */
  chrome?: boolean
}

/**
 * "How do I…?" on a screen: a way from the screen to the short job aid that
 * explains it. One link on a screen; when the screen has
 * several aids it opens a short list of them.
 *
 * Renders nothing when:
 * - this person turned the links off (Settings → Appearance, saved on the
 *   account as `ui_prefs.show_how_do_i === false`; a missing key is on);
 * - a tour step is on screen;
 * - none of the aids is at or below this person's level -- an aid above it is
 *   left out of the list, so a Lite person never reads a Basic aid's name;
 * - an id is not in the published manifest, is not a job aid, has not passed
 *   the claim check (an unchecked aid's body is only its "being rewritten"
 *   pointer), or has no reader page.
 *
 * Not placed on `/docs`: the reader is where these links lead.
 *
 * A screen's own link (not `chrome`) tells the shell it is there, for as
 * long as it draws, so the top bar's copy steps aside (one per screen).
 */
export default function HowDoI({ ids, chrome = false, ...view }: Props) {
  const { profile } = useAuth()
  const { shown } = useShowHowDoI()
  const touring = useSyncExternalStore(subscribeTouring, readTouring, readTouringOnServer)
  const claimScreen = useContext(HowDoIScreenContext)

  // The acting role, as the shelf reads it (Docs.tsx): a person their team
  // caps at Basic reads the Basic aids.
  const level = docLevelFor(actingRole(profile))
  // Checked job aids readable at this level, in the screen's order (the same
  // rule the shelf uses); then only those with a reader page, each once.
  const aids: HowDoIAid[] = []
  for (const entry of docsOpenableFrom(DOCS_MANIFEST, ids, level)) {
    if (!entry.to || aids.some((a) => a.id === entry.id)) continue
    aids.push({ id: entry.id, title: entry.title, to: entry.to })
  }
  const drawn = shown && !touring && aids.length > 0
  // Before paint, so the top bar's copy never flashes beside the page's.
  useLayoutEffect(() => {
    if (chrome || !drawn || !claimScreen) return undefined
    return claimScreen()
  }, [chrome, drawn, claimScreen])

  if (!drawn) return null

  return <HowDoILinks aids={aids} {...view} />
}
