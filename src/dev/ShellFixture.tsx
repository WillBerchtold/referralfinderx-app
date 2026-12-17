import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { BrowserRouter, Link, MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { mapDrawable } from '../map/access'
import { SAMPLE_OPENING, initialRoute } from './sampleOpening'
import { SOURCE_URL } from '../map/MapDirectory'
import { AuthContext, type AuthState } from '../auth/authContext'
import { api, directoryApiLoaders } from '../lib/api'
import { supabase } from '../lib/supabase'
import { ticketsApi } from '../lib/ticketsApi'
import { teamsApi } from '../lib/teamsApi'
import { NotificationsProvider } from '../lib/NotificationsProvider'
import { ROLE_LABEL, ROLE_ORDER } from '../lib/roles'
import type { Role } from '../lib/types'
import { useSettings } from '../lib/SettingsProvider'
import {
  APPEARANCE_KEYS, APPEARANCE_LABELS, DENSITY_KEYS, DENSITY_LABELS, ZOOM_CHOICES,
} from '../lib/themes'
import AppShell from '../components/AppShell'
import TutorialHost from '../components/TutorialHost'
import RequireRole from '../components/RequireRole'
import UiPrefsMirror from '../components/UiPrefsMirror'
import ReleaseNotice from '../components/ReleaseNotice'
import Search from '../pages/Search'
import ReviewQueue from '../pages/ReviewQueue'
import DirectoryHistory from '../pages/DirectoryHistory'
import Settings from '../pages/Settings'
import Docs from '../pages/Docs'
import DocsReader from '../pages/DocsReader'
import OfficeDetail from '../pages/OfficeDetail'
import NotFound from '../pages/NotFound'
import DirectoryRecordPage from '../pages/directory/DirectoryRecordPage'
import TicketsPage from '../pages/tickets/TicketsPage'
import CatalogAdmin from '../pages/catalog/CatalogAdmin'
import MasterSettings from '../pages/master/MasterSettings'
import MasterDashboard from '../pages/master/MasterDashboard'
import type { OfficeFilters, UiPrefs } from '../lib/types'
import { fixtureApi, setFixtureTicketRole, shellProfile, teamsFixtureApi, ticketsFixtureApi } from './fixtureApi'
import { enableMoreSample, fixtureProfile, fixtureTicketNotifications, setFixtureTeamRole } from './fixtureData'
import { directoryFixtureApi } from './directoryFixture'
import { insuranceListFixtureApi, insuranceListPlansRead } from './insuranceListFixture'
import { COMPACT_FIXTURE_STATES, compactActiveState, compactGetOffice, compactListOffices, setCompactFixtureState, type CompactFixtureState } from './compactResultsFixture'
import { wrapFixtureReads } from './fixtureReads'
import { applyChangeRequestFromQuery, useChangeRequestDriver } from './changeRequestFixture'

/**
 * Mounts the real app shell against fixture data instead of a signed-in
 * session and a live backend -- dev builds only, see the `/ui-shell` branch
 * in App.tsx. Read App.tsx's `/ui-check` branch first; this follows the same
 * pattern one level deeper, with real pages instead of a component gallery.
 */

/**
 * The directory fixture answers the two list routes with a bare list, the
 * way the server's body reads; the real `api` methods also read the routes' count headers and hand back a page. These
 * two wrap the fixture's lists into that page shape, and are assigned after
 * `directoryFixtureApi` so they win -- the record reads need no wrapping.
 */
const directoryFixturePages = {
  directorySearch: async (filters: OfficeFilters = {}) => {
    // The whole office query: a `?fixture=` state applies its office
    // filters; the plain fixture reads only specialty and name.
    const all = await directoryFixtureApi.directorySearch(filters)
    // Paged as the route pages (by entry), so By group's page and
    // Pagination behave here as they do live.
    const offset = filters.offset ?? 0
    const rows = filters.limit ? all.slice(offset, offset + filters.limit) : all.slice(offset)
    return { rows, total: all.length, siteTotal: all.reduce((n, e) => n + e.office_matches, 0) }
  },
  directoryLayerMatches: async (filters: OfficeFilters = {}) => {
    const rows = await directoryFixtureApi.directoryLayerMatches({ specialty: filters.specialty })
    return { rows, total: rows.length }
  },
  /* `GET /offices` rows carry their group's name (`group_name`).
     The fixture's offices take it from the directory tree for the same
     search, as the server reads it from the office's own group; an office
     the tree does not reach has no key, so its card shows no line. */
  listOffices: async (filters: OfficeFilters = {}) => {
    const [page, tree] = await Promise.all([
      // A `?fixture=` state serves its own every-office rows; with no state
      // the rows come from the shell fixture.
      compactActiveState() ? compactListOffices(filters) : fixtureApi.listOffices!(filters),
      directoryFixtureApi.directorySearch(filters),
    ])
    const groupOf = new Map<number, string | null>()
    for (const e of tree) {
      if (e.kind === 'office') {
        if (e.office) groupOf.set(e.office.id, null)
        continue
      }
      const name = e.group?.name ?? null
      for (const p of e.places) for (const o of p.offices) groupOf.set(o.id, name)
      for (const o of e.offices ?? []) groupOf.set(o.id, name)
    }
    return { ...page, rows: page.rows.map((o) => (groupOf.has(o.id) ? { ...o, group_name: groupOf.get(o.id) ?? null } : o)) }
  },
  /* While a `?fixture=` state is active, full details come from the
     state's own every-office rows; with no state `getOffice` answers from
     the shell fixture. */
  getOffice: async (id: number) => (compactActiveState() ? compactGetOffice(id) : fixtureApi.getOffice!(id)),
}

/**
 * Swaps every method fixtureApi (and the directory fixture) implements onto
 * the real `api` singleton, so the first fetch any mounted page makes already
 * hits fixture data rather than a network call that could only fail with no
 * backend running.
 *
 * Run from inside the component, not at module scope, and guarded so it only
 * ever runs once. App.tsx imports this module unconditionally (the same
 * tree-shaking pattern it uses for UiGallery), and that import must never by
 * itself touch the real `api` object -- only actually rendering ShellFixture
 * should.
 */
let installed = false
function installFixtureApi() {
  if (installed) return
  Object.assign(api, fixtureApi, directoryFixtureApi, directoryFixturePages)
  // The Insurance tab's own reads and writes; `?sli=1` adds its insurers to the plan list.
  Object.assign(api, insuranceListFixtureApi, { listInsurancePlans: insuranceListPlansRead(fixtureApi.listInsurancePlans!) })
  // The multi-name request (`names`) answers from the main fixture; the single text stays as above.
  api.requestAddition = (body) => ('names' in body ? fixtureApi.requestAddition! : insuranceListFixtureApi.requestAddition!)(body)
  // Settings › Account › Password checks the current password and sets the new one through the
  // sign-in service; here both answer in the page, so the fixture never calls a real host.
  supabase.auth.signInWithPassword = (async () => ({ data: { user: null, session: null }, error: null })) as unknown as typeof supabase.auth.signInWithPassword
  supabase.auth.updateUser = (async () => ({ data: { user: null }, error: null })) as unknown as typeof supabase.auth.updateUser
  // The Tickets page, a ticket, Ask or report and the bell
  // read these two seams.
  Object.assign(ticketsApi, ticketsFixtureApi)
  Object.assign(teamsApi, teamsFixtureApi)
  // `?reads=slow|fail|ok` (stress pass only; a no-op without the query)
  wrapFixtureReads(api, Object.keys({ ...fixtureApi, ...directoryFixtureApi, ...directoryFixturePages }))
  wrapFixtureReads(api, Object.keys(insuranceListFixtureApi))
  wrapFixtureReads(ticketsApi, Object.keys(ticketsFixtureApi))
  wrapFixtureReads(teamsApi, Object.keys(teamsFixtureApi))
  installed = true
}

/**
 * Nothing downstream reads `session` directly -- every gate that does
 * (App.tsx's `Gate`) is skipped here entirely, since this route mounts the
 * shell straight past sign-in. The cast satisfies the type for the handful of
 * places that pass it through without reading it.
 */
const fixtureAuthState: AuthState = {
  // A signed-in email, so Settings › Account › Password can be tried here (AccountTab reads it).
  session: { user: { id: 'fx-shell-user', email: 'fixture.user@example.com' } } as Session,
  profile: fixtureProfile,
  loading: false,
  unprovisioned: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  setupLinkError: null,
  aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

/**
 * Where the harness handle can sit clear of both the frame and a standing
 * notice: the bottom of Toast.tsx's docked band (`[data-notice-dock]`) while
 * one is showing, else `main`'s own top (under the top bar). The handle sits in the same right-aligned gutter as the notice, so
 * the notice's own bottom edge is the place (its height added to main's top
 * would leave the handle 8-12 px up inside the notice's padding, so on a
 * title row it would overlap the band).
 *
 * `main` mounts once and is measured on a ResizeObserver, and on its scroll
 * (the band scrolls with the page, so its bottom moves). The notice comes and
 * goes with server state, so its element is looked up on every DOM mutation --
 * a cheap `querySelector`, not the `getBoundingClientRect` read this file used
 * to avoid per mutation -- and only measured (and put on its own
 * ResizeObserver) when that lookup finds a different element than last time,
 * so a busy list's own re-renders cost one selector check, and one layout read a
 * frame only while a notice is up.
 */
function useHandleTop(): number {
  const [top, setTop] = useState(0)
  useEffect(() => {
    let mainRo: ResizeObserver | null = null
    let noticeRo: ResizeObserver | null = null
    let noticeEl: HTMLElement | null = null
    let mainEl: HTMLElement | null = null
    let mainTop = 0
    const read = () => {
      const noticeBottom = noticeEl ? noticeEl.getBoundingClientRect().bottom : 0
      setTop(Math.max(mainTop, noticeBottom))
    }
    const checkNotice = () => {
      const notice = document.querySelector<HTMLElement>('[data-notice-dock]')
      if (notice === noticeEl) return
      noticeRo?.disconnect()
      noticeEl = notice
      read()
      if (notice && typeof ResizeObserver !== 'undefined') {
        noticeRo = new ResizeObserver(read)
        noticeRo.observe(notice)
      }
    }
    const attachMain = (): boolean => {
      const main = document.querySelector<HTMLElement>('main')
      if (!main) return false
      mainEl = main
      const readMain = () => { mainTop = main.getBoundingClientRect().top; read() }
      readMain()
      main.addEventListener('scroll', read, { passive: true })
      // jsdom (the unit tests) has no ResizeObserver: one read is enough there.
      if (typeof ResizeObserver !== 'undefined') {
        mainRo = new ResizeObserver(readMain)
        mainRo.observe(main)
      }
      return true
    }
    let mainFound = attachMain()
    checkNotice()
    // A page that mounts moves the band without resizing it, so while a band
    // is showing its bottom is read again after a DOM change, once a frame.
    let frame = 0
    const mo = new MutationObserver(() => {
      if (!mainFound) mainFound = attachMain()
      checkNotice()
      if (noticeEl && !frame && typeof requestAnimationFrame !== 'undefined') {
        frame = requestAnimationFrame(() => { frame = 0; read() })
      }
    })
    mo.observe(document.body, { childList: true, subtree: true })
    return () => {
      mo.disconnect(); mainRo?.disconnect(); noticeRo?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      mainEl?.removeEventListener('scroll', read)
    }
  }, [])
  return top
}

/**
 * Drives useSettings() with native <select>s rather than the app's own
 * Select -- this panel is a harness for testing the shell, not a piece of the
 * product it is testing, and it should never be mistaken for one.
 *
 * Folded to a small "Fx" handle at the top right of the page, inside the
 * page column's top padding (16 high, 26 wide), clear of main's scrollbar. A
 * standing notice (Toast.tsx's docked band) used to sit right under the same
 * corner; the handle now rides below it (`useHandleTop`) while one is
 * showing, rather than covering it -- left open at the bottom-left it sat on
 * the rail's foot and the phone tab bar in every screenshot. Click the
 * handle for the controls; they open downwards.
 */
function ThemeSwitcher({ role, onRole }: { role: Role; onRole: (role: Role) => void }) {
  const { appearance, density, zoom, update } = useSettings()
  const handleTop = useHandleTop()

  return (
    <details
      data-fixture="theme-switcher"
      style={{ top: `${handleTop}px` }}
      className="group fixed right-5 z-[80] max-w-[calc(100vw-2.5rem)] border
        bg-[var(--ds-color-surface)] border-[var(--ds-color-line)] rounded-[var(--r-s)]
        text-[length:var(--fs-12)] text-[var(--ink)]"
    >
      <summary
        title="Fixture controls"
        aria-label="Fixture controls"
        className="cursor-pointer list-none select-none px-1.5 leading-[0.875rem] text-[var(--muted)]
          [&::-webkit-details-marker]:hidden group-open:border-b group-open:border-[var(--ds-color-line)] group-open:py-1"
      >
        Fx
      </summary>
      <div className="flex flex-wrap items-center gap-3 p-2">
        <span className="flex items-center gap-1.5">
          Appearance
          <select aria-label="Appearance" value={appearance} onChange={(e) => update({ appearance: e.target.value as typeof appearance })}>
            {APPEARANCE_KEYS.map((k) => <option key={k} value={k}>{APPEARANCE_LABELS[k]}</option>)}
          </select>
        </span>
        <span className="flex items-center gap-1.5">
          Density
          <select aria-label="Density" value={density} onChange={(e) => update({ density: e.target.value as typeof density })}>
            {DENSITY_KEYS.map((d) => <option key={d} value={d}>{DENSITY_LABELS[d]}</option>)}
          </select>
        </span>
        <span className="flex items-center gap-1.5">
          Zoom
          <select aria-label="Zoom" value={zoom} onChange={(e) => update({ zoom: Number(e.target.value) })}>
            {ZOOM_CHOICES.map((z) => <option key={z} value={z}>{z}%</option>)}
          </select>
        </span>
        {/* The level the fixture signs in as. Half this shell's rules are
            per-level -- the rail Lite sees, the groups Guides and Job Aids
            prints -- and a harness fixed at Master can only show one of them. */}
        <span className="flex items-center gap-1.5">
          Level
          <select aria-label="Level" value={role} onChange={(e) => onRole(e.target.value as Role)}>
            {ROLE_ORDER.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </span>
      </div>
    </details>
  )
}

/**
 * The route the fixture opens on, taken from the address bar's fragment:
 * `/ui-shell#/settings` lands on Settings.
 *
 * A viewport check has to reload after every resize -- the load-time device
 * gates only re-run on load, and a shell resized without one keeps the chrome
 * it mounted with. Without this, every reload landed back on Search and the
 * page under test had to be clicked through again. Defaults to `/`, which is
 * what ShellFixture.test.tsx renders.
 */

/**
 * Keeps the address bar's fragment on the fixture's current route, so a click
 * inside `/ui-shell` (a refusal's "Back to Guides", a row, a menu item) shows
 * in the URL the way the real app's BrowserRouter shows it, and a reload lands
 * where the click went. The MemoryRouter alone navigated but left the fragment
 * on the page it opened at, which read as a link that went nowhere.
 * A push inside the fixture (opening a map card, switching between map and
 * directory, following a link) adds a browser history entry, as the real app's
 * BrowserRouter does, and the browser's Back and Forward move the fixture's
 * route back to what the fragment holds; every other change replaces the
 * entry. `pushState` and `replaceState` fire no `hashchange`. Only on the
 * served `/ui-shell` page: a test that renders the fixture at `/` keeps its URL.
 */
function HashMirror() {
  const { pathname, search, hash } = useLocation()
  const how = useNavigationType()
  const navigate = useNavigate()
  const mounted = useRef(false)
  useEffect(() => {
    if (window.location.pathname !== '/ui-shell') return
    const first = !mounted.current
    mounted.current = true
    const fragment = `#${pathname}${search}${hash}`
    if (window.location.hash === fragment) return
    const url = `${window.location.pathname}${window.location.search}${fragment}`
    // A step back inside the fixture (a card's own close) is the browser's Back.
    if (how === 'POP' && !first) window.history.back()
    else if (how === 'PUSH') window.history.pushState(null, '', url)
    else window.history.replaceState(window.history.state, '', url)
  }, [pathname, search, hash, how])
  useEffect(() => {
    if (window.location.pathname !== '/ui-shell') return undefined
    const follow = () => navigate(initialRoute(), { replace: true })
    window.addEventListener('popstate', follow)
    return () => window.removeEventListener('popstate', follow)
  }, [navigate])
  return null
}

/** `?role=lite|staff|steward|owner` picks the level the fixture opens
 *  signed in as (Lite, Basic, Advanced, Master -- the internal values, not
 *  the display labels, since this reads the same `Role` union
 *  `fixtureProfile.role` already is). Falls back to `fixtureProfile.role`
 *  (Master) when absent or unrecognized. */
function initialRole(): Role {
  const raw = new URLSearchParams(window.location.search).get('role')
  return raw && (ROLE_ORDER as readonly string[]).includes(raw) ? (raw as Role) : fixtureProfile.role
}

/**
 * `?view=group` on the fixture URL opens Search already grouped by
 * practice, the way a real account that chose that view would (routes.json
 * needs `search-group` and `search-office` as two distinct URLs; the toggle
 * itself is `useSearchViewPref`'s own `ui_prefs.search_group_by`, read off
 * `fixtureProfile` -- see `lib/uiPrefs.ts`). Idempotent, called every
 * render like `setFixtureTicketRole` below.
 */
function applySearchViewFromQuery(): void {
  const view = new URLSearchParams(window.location.search).get('view')
  fixtureProfile.ui_prefs = { ...fixtureProfile.ui_prefs, search_group_by: view === 'group' ? 'practice' : 'none' }
}

/**
 * `?fixture=cr-sample|cr-big|clinic|clinic-paged`
 * on the fixture URL switches the directory fixture to that state (the
 * entries, every-office rows and records in `dev/compactResultsFixture.ts`). Absent or
 * unknown: the state is null and the fixture behaves as usual.
 * Idempotent, called every render like `applySearchViewFromQuery`.
 */
export function applyCrFixtureFromQuery(search: string = window.location.search): void {
  const raw = new URLSearchParams(search).get('fixture')
  setCompactFixtureState(
    (COMPACT_FIXTURE_STATES as readonly string[]).includes(raw ?? '') ? (raw as CompactFixtureState) : null,
  )
}

/**
 * `?layout=cards|list` on the fixture URL sets the account's
 * `ui_prefs.search_layout` the way a real account that chose that layout
 * would; absent (or anything else) removes the key so the app's default
 * applies. Idempotent, called every render. It writes through a cast local
 * to this fixture helper.
 */
export function applySearchLayoutFromQuery(search: string = window.location.search): void {
  const layout = new URLSearchParams(search).get('layout')
  const prefs = (fixtureProfile.ui_prefs ?? {}) as unknown as Record<string, unknown>
  if (layout === 'cards' || layout === 'list') {
    fixtureProfile.ui_prefs = { ...prefs, search_layout: layout } as unknown as UiPrefs
  } else if ('search_layout' in prefs) {
    const { search_layout: _dropped, ...rest } = prefs
    void _dropped
    fixtureProfile.ui_prefs = rest as unknown as UiPrefs
  }
}

/**
 * `?tour=1` opens the fixture as a new person would first see it: the
 * guided tour at its first step (routes.json `tour-lite`,
 * `tour-basic`, `tour-advanced`, `tour-master`). Clears the fixture
 * account's finished walkthrough and any saved tour progress -- once per
 * page load, so the tour's own progress writes (fixtureApi.updateMe) are
 * not wiped by the next render. `?tour=finish` opens it at the finish card,
 * with the install step one Back away.
 */
let tourQueryApplied = false
function applyTourFromQuery(): void {
  if (tourQueryApplied) return
  tourQueryApplied = true
  const tour = new URLSearchParams(window.location.search).get('tour')
  if (tour !== '1' && tour !== 'finish') return
  fixtureProfile.tutorial_dismissed_at = null
  const { tour: _dropped, ...rest } = fixtureProfile.ui_prefs ?? {}
  void _dropped
  fixtureProfile.ui_prefs = tour === 'finish' ? { ...rest, tour: { chapter: 'finish' } } : rest
}

/**
 * `?notice=release` shows the real "A new version is ready" notice
 * (ReleaseNotice) on its own, as it shows live, so it can be shot
 * without the fixture's bell notices queued in front of it
 * (dev builds only, like the rest of this file). It shows as a tab opened
 * before a release sees it: the check is answered at once by a page whose
 * entry script differs from this one's. Reload does nothing. Applied once per
 * page load.
 */
let noticeQuery: 'release' | null | undefined
function applyNoticeFromQuery(): 'release' | null {
  if (noticeQuery !== undefined) return noticeQuery
  noticeQuery = new URLSearchParams(window.location.search).get('notice') === 'release' ? 'release' : null
  if (noticeQuery === null) return null
  const now = new Date().toISOString()
  for (const n of fixtureTicketNotifications) n.dismissed_at ??= now
  return noticeQuery
}
const newerPage: typeof fetch = async () =>
  new Response('<script type="module" src="/assets/index-newer.js"></script>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  })
const noReload = () => {}

/**
 * `?open=history` opens an office record's History section once the record
 * has drawn (routes.json `office-history-from-list` shoots office 29's "Added from your list on
 * {day}" row at every size and theme). The section is collapsed and fetches
 * nothing until opened, so the fixture clicks its own toggle, as a person
 * would. The record draws its section more than once while it loads, so each
 * toggle the page draws in the first few seconds is clicked once (a toggle
 * someone then closes stays closed); after that the fixture lets go.
 */
function OpenHistoryFromQuery() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('open') !== 'history') return undefined
    const clicked = new WeakSet<HTMLButtonElement>()
    const openNew = () => {
      for (const b of document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"][aria-controls]')) {
        if (clicked.has(b) || !/^History(?![a-z])/.test(b.textContent?.trim() ?? '')) continue
        clicked.add(b)
        // (The toggle's text runs on, "HistoryVisible to reviewersShow".)
        // After the section's own mount effect, which closes it for a new
        // record: a click before that effect is undone by it.
        window.setTimeout(() => { if (b.isConnected && b.getAttribute('aria-expanded') === 'false') b.click() }, 250)
      }
    }
    openNew()
    const observer = new MutationObserver(openNew)
    observer.observe(document.body, { childList: true, subtree: true })
    const stop = window.setTimeout(() => observer.disconnect(), 4000)
    return () => { observer.disconnect(); window.clearTimeout(stop) }
  }, [])
  return null
}

export default function ShellFixture() {
  installFixtureApi()
  const [role, setRole] = useState<Role>(initialRole)
  // The fixture's tickets answer at the level being checked (the action bar
  // follows it), so a Basic run sees Send to Master triage, not Move. Set in
  // render, before any page below asks: a module value, idempotent.
  setFixtureTicketRole(role)
  // The person's own teams at that level (Settings > My teams), written into
  // the fixture's member lists too so every teams screen agrees.
  const teams = setFixtureTeamRole(role)
  applySearchViewFromQuery()
  applyCrFixtureFromQuery()
  applySearchLayoutFromQuery()
  applyTourFromQuery()
  applyChangeRequestFromQuery()
  useChangeRequestDriver()
  const notice = applyNoticeFromQuery()
  const profile = shellProfile({ ...fixtureProfile, role, teams })

  // `?release1=0` opens the held view — `shellProfile` drops the `release1`
  // key, so the Release 1 screens stay off, as for a held clinic.
  return (
    <AuthContext.Provider value={{ ...fixtureAuthState, profile }}>
      <NotificationsProvider>
        <MemoryRouter initialEntries={[initialRoute()]}>
          <HashMirror />
          <OpenHistoryFromQuery />
          {/* The tour, as App.tsx mounts it: inside the router, since each
              step opens the page it is about. */}
          <TutorialHost>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Search />} />
              {/* Gated as App.tsx gates them: Updates and
                  data from Basic, Directory history from Advanced, so a Lite
                  (or Basic) capture shows the refusal the real app shows. */}
              <Route path="/requests" element={<RequireRole min="staff"><ReviewQueue /></RequireRole>} />
              <Route path="/history" element={<RequireRole min="steward"><DirectoryHistory /></RequireRole>} />
              <Route path="/settings" element={<Settings />} />
              {/* Guides, as App.tsx routes it: the shelf
                  and the reader, so the role walk sees each level's shelf
                  and the reader's refusal above it. */}
              <Route path="/docs" element={<Docs />} />
              <Route path="/docs/:id" element={<DocsReader />} />
              <Route path="/offices/:id" element={<OfficeDetail />} />
              {/* Tickets: `/ui-shell#/tickets` opens the page
                  against the fixture's tickets -- the first-click test's
                  surfaces, with no backend and no sign-in. */}
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:id" element={<TicketsPage />} />
              {/* A group, place or person record, as App.tsx routes it --
                  `/ui-shell#/directory/group/10` opens the fixture's
                  organization with no backend. */}
              <Route path="/directory/:kind/:id" element={<DirectoryRecordPage loaders={directoryApiLoaders} />} />
              {/* The rest of what routes.json needs open:
                  Advanced settings' catalog tabs and the two Master-only
                  screens. The Master dashboard is gated as App.tsx gates it:
                  Master only, so the role walk shows Lite, Basic and
                  Advanced the real refusal
                  (ShellFixture.roleGates.test.tsx). routes.json opens it at
                  `?role=owner`. Master settings is gated Master only as
                  App.tsx gates it (so an Advanced walk never shows the whole
                  page, Add a user included);
                  routes.json opens it at `?role=owner` too. Catalog still
                  leaves the gate off so the Level switcher can preview it at
                  any level. */}
              <Route path="/catalog" element={<CatalogAdmin />} />
              <Route path="/master" element={<RequireRole min="owner"><MasterSettings /></RequireRole>} />
              <Route path="/master-dashboard" element={<RequireRole min="owner"><MasterDashboard /></RequireRole>} />
              {/* The real 404 (src/pages/NotFound.tsx), same as
                  App.tsx: both the explicit `/not-found` id routes.json
                  needs and the actual catch-all render it, so a screenshot
                  of either shows the page users would really see. */}
              <Route path="/not-found" element={<NotFound />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
          </TutorialHost>
        </MemoryRouter>
        <ThemeSwitcher role={role} onRole={setRole} />
        <UiPrefsMirror />
        {notice === 'release' && (
          <ReleaseNotice enabled own="/assets/index-fixture.js" fetchImpl={newerPage} reload={noReload} reloaded />
        )}
      </NotificationsProvider>
    </AuthContext.Provider>
  )
}

/**
 * The map page's opening: arriving with no search opens on the sample town.
 * Only on arrival: a search cleared here stays cleared, with the map where it
 * was and the cursor still in the box.
 */
export function DemoOpening() {
  const { search, hash } = useLocation()
  const empty = !search && !hash
  const [arriving, setArriving] = useState(true)
  if (arriving && !empty) setArriving(false)
  if (arriving && empty) return <Navigate to={SAMPLE_OPENING} replace />
  // Without WebGL the plain directory opens instead of the map; it says the same.
  return <><Search full />{!mapDrawable() && <DemoLine here />}</>
}

/** Over every page of the full app: the data is invented, the code is public, the map is one step back. */
function DemoLine({ here = false }: { here?: boolean }) {
  return (
    <p data-demo-line className="fixed bottom-3 left-1/2 z-[70] -translate-x-1/2 m-0 rounded-full border px-3 py-1.5
      bg-[var(--ds-color-surface)] border-[var(--ds-color-line)] text-[length:var(--fs-12)] text-[var(--muted)] shadow-sm whitespace-nowrap">
      Sample data: every office is invented ·{' '}
      <a className="underline text-[var(--ink)]" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Code on GitHub</a>
      {!here && <> · <Link className="underline text-[var(--ink)]" to="/">Back to the map</Link></>}
    </p>
  )
}

/**
 * The public demo (`npm run build:demo`): the sample app at real addresses.
 * `/` is the map page alone, filling the window; every other page opens in
 * the app's own frame, as a signed-in Master sees it. Nothing leaves the
 * browser: the sample answers every read and keeps every change in this tab.
 * No fixture controls.
 */
export function DemoApp() {
  installFixtureApi()
  // The demo has every state: the later cities' towns now, their offices after the first map draws.
  enableMoreSample()
  setFixtureTicketRole(fixtureProfile.role)
  const teams = setFixtureTeamRole(fixtureProfile.role)
  const profile = shellProfile({ ...fixtureProfile, teams })
  return (
    <AuthContext.Provider value={{ ...fixtureAuthState, profile }}>
      <NotificationsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<DemoOpening />} />
            <Route element={<><AppShell /><DemoLine /></>}>
              <Route path="/requests" element={<ReviewQueue />} />
              <Route path="/history" element={<DirectoryHistory />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/docs" element={<Docs />} />
              <Route path="/docs/:id" element={<DocsReader />} />
              <Route path="/offices/:id" element={<OfficeDetail />} />
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:id" element={<TicketsPage />} />
              <Route path="/directory/:kind/:id" element={<DirectoryRecordPage loaders={directoryApiLoaders} />} />
              <Route path="/catalog" element={<CatalogAdmin />} />
              <Route path="/master" element={<MasterSettings />} />
              <Route path="/master-dashboard" element={<MasterDashboard />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <UiPrefsMirror />
      </NotificationsProvider>
    </AuthContext.Provider>
  )
}
