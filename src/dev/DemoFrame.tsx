import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import './demo.css'
import { BASE, EMBED, sitePath } from '../lib/site'
import { APP_NAME } from '../lib/appName'
import { useSettings } from '../lib/SettingsProvider'
import { leavingFrame, useBackToSearch } from '../lib/backToSearch'
import { SOURCE_URL } from '../map/MapDirectory'
import { Icon } from '../map/Icon'

/** The strip's words: on every screen of the demo, never hidden. */
export const DEMO_WARNING = 'Every office here is fictional. Do not use for referrals.'

/**
 * The address the demo was opened at, without `embed=1`: the flag is read
 * once (src/lib/site.ts) and leaves the address before the router starts, so
 * the map page opens as it would at its own address.
 */
function dropEmbedFlag() {
  if (!EMBED) return
  const url = new URL(window.location.href)
  url.searchParams.delete('embed')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  document.documentElement.classList.add('demo-embed')
}
dropEmbedFlag()

/**
 * The fixed strip at the top of every screen of the demo: the warning, what
 * the map is (a small dialog), and on the other pages the way back to the map.
 * Its height is kept in `--demo-strip` on the root, which the pages below make
 * room for (demo.css).
 */
export function DemoStrip() {
  const { pathname } = useLocation()
  const back = useBackToSearch()
  const [open, setOpen] = useState(false)
  // A new page closes the note, adjusted while rendering rather than in an effect.
  const [openOn, setOpenOn] = useState(pathname)
  if (openOn !== pathname) {
    setOpenOn(pathname)
    setOpen(false)
  }
  const strip = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return undefined
    const root = document.documentElement
    root.classList.add('demo')
    const set = () => root.style.setProperty('--demo-strip', `${el.offsetHeight}px`)
    set()
    if (typeof ResizeObserver !== 'function') return undefined
    const watch = new ResizeObserver(set)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return <div className="demo-strip" ref={strip} role="region" aria-label="About this demo">
    <div className="demo-strip-in" ref={box} onKeyDown={e => {
      if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); button.current?.focus() }
    }}>
      <p className="demo-warning"><strong>{DEMO_WARNING}</strong></p>
      <span className="demo-links">
        <button type="button" ref={button} aria-expanded={open} aria-controls="demo-about" onClick={() => setOpen(!open)}>About this map</button>
        {pathname !== '/' && <Link to="/" onClick={back}>Back to the map</Link>}
      </span>
      {open && <div className="demo-about" id="demo-about" role="dialog" aria-label="About this map">
        <p>{APP_NAME} is a free, open-source referral directory for clinics. It holds offices, never patients. Made by Will Berchtold, who works in community health.</p>
        {/* Under a path of a larger site, that site's home says the rest. */}
        {BASE && <a href="/" target="_top">What {APP_NAME} does <Icon name="right" size={14} /></a>}
        <p>Every office, phone and fax number here is invented. The streets and places are real, from OpenStreetMap.</p>
        <p>A clinic’s own copy also has a search page with a filter bar: <Link className="demo-inline" to="/#view=list" target={EMBED ? '_top' : undefined} onClick={() => setOpen(false)}>see it here</Link>.</p>
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">The code on GitHub <Icon name="right" size={14} /></a>
        <Link to="/tickets">Explore the full app <Icon name="right" size={14} /></Link>
        <p className="small">Changes you make there stay in this browser tab.</p>
      </div>}
    </div>
  </div>
}

/**
 * Inside another page of the same site (`?embed=1`), the frame shows the map
 * page only. A link to any other page opens it at its own address in the top
 * window, and the frame stays on the map where it was.
 */
export function EmbedOnlyMap() {
  const location = useLocation()
  const navigate = useNavigate()
  const lastMap = useRef('/')
  // Under a base path the router writes the map page as "/map?…"; the address
  // keeps its slash ("/map/?…"), the form the site serves the demo at.
  useLayoutEffect(() => {
    const { pathname, search, hash } = window.location
    if (BASE && pathname === BASE) window.history.replaceState(window.history.state, '', BASE + '/' + search + hash)
  }, [location])
  useEffect(() => {
    if (!EMBED) return
    const { pathname, search, hash } = location
    if (pathname === '/') {
      lastMap.current = pathname + search + hash
      return
    }
    leavingFrame(sitePath(pathname))
    try {
      window.top!.location.assign(sitePath(pathname) + search + hash)
    } catch {
      window.open(sitePath(pathname) + search + hash, '_blank', 'noopener')
    }
    navigate(lastMap.current, { replace: true })
  }, [location, navigate])
  return null
}

/** The page holding the frame: its `data-theme`, else the device's setting. */
function parentAppearance(): 'light' | 'dark' | 'system' | null {
  try {
    const value = window.parent.document.documentElement.getAttribute('data-theme')
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return null
  }
}

/**
 * In a frame, the map takes the look of the page around it, and follows it
 * when that page's theme switch is used. The page is on the same site, so its
 * root element is read directly; nothing is posted between the two.
 */
export function EmbedTheme() {
  const settings = useSettings()
  const latest = useRef(settings)
  useLayoutEffect(() => { latest.current = settings })
  useEffect(() => {
    if (!EMBED || window.parent === window) return undefined
    const follow = () => {
      const next = parentAppearance()
      if (next && next !== latest.current.appearance) latest.current.update({ appearance: next })
    }
    follow()
    let root: HTMLElement
    try {
      root = window.parent.document.documentElement
    } catch {
      return undefined
    }
    const watch = new MutationObserver(follow)
    watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => watch.disconnect()
  }, [])
  return null
}

/** The base path, for the router (`basename`); undefined at the root. */
export const ROUTER_BASE = BASE || undefined
