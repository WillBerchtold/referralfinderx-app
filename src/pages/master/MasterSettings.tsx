import { useSearchParams } from 'react-router-dom'
import HowDoI from '../../components/HowDoI'
import Tabs, { tabId, tabPanelId } from '../../ui/Tabs'
import UsersTab from './UsersTab'
import TeamsTab from './TeamsTab'
import LogsTab from './LogsTab'
import PhiReviewTab from './PhiReviewTab'
import SpreadsheetTab from './SpreadsheetTab'
import MapTab from './MapTab'
import { DEMO } from '../../lib/site'
import { USES_SETUP_LINKS } from '../../auth/signInKind'

/** The hosted sample (and the local sample build) never offer a spreadsheet load or the map's switch: their offices
 *  are invented, and no invented address is ever sent to the address service. */
const OFFERS_SPREADSHEET = !DEMO && import.meta.env.MODE !== 'sample'

const ALL_TABS = [
  { key: 'users', label: 'Users' },
  // The clinic's teams, their ceilings and people, where tickets go,
  // the setup prompts and the setup steps.
  { key: 'teams', label: 'Teams' },
  // No Tickets tab: tickets live on their own page, reached from the side
  // menu. An old
  // `?tab=tickets` link lands on Users.
  { key: 'logs', label: 'Logs' },
  { key: 'phi', label: 'Patient info check' },
  // The clinic's own spreadsheet of offices, loaded into its directory.
  { key: 'spreadsheet', label: 'Load a spreadsheet' },
  // The map's switch: offices placed from their street addresses, and the ones that could not be.
  { key: 'map', label: 'Map' },
] as const

type TabKey = (typeof ALL_TABS)[number]['key']

const TABS = ALL_TABS.filter((t) => (t.key !== 'spreadsheet' && t.key !== 'map') || OFFERS_SPREADSHEET)

/** The one "How do I…?" on each tab: Users -> master-people (and, where
 *  people sign in with their organization's account, clinic-sign-in),
 *  Teams -> master-teams, Logs and Patient info check ->
 *  master-records-and-checks, Load a spreadsheet -> loading-a-spreadsheet,
 *  Map -> loading-a-spreadsheet (its map section) and using-the-map.
 *  A Master aid is on the shelf only for a Master, which this page already is. */
const HOW_DO_I_IDS: Record<TabKey, string[]> = {
  users: USES_SETUP_LINKS ? ['master-people', 'clinic-sign-in'] : ['master-people'],
  teams: ['master-teams'],
  logs: ['master-records-and-checks'],
  phi: ['master-records-and-checks'],
  spreadsheet: ['loading-a-spreadsheet'],
  map: ['loading-a-spreadsheet', 'using-the-map'],
}

const ID_BASE = 'master'
const DEFAULT_TAB: TabKey = 'users'

/* The shared Tabs' filed tabs (not glass pills, not a one-off underline),
   pinned. Pinned, the bar docks flush under the top bar: the holder's 8 gap
   above it (the band a scrolled panel's edge showed beside) closes by
   sliding the bar up into it, its top corners squared and its top edge
   dropped against the top bar's own line. Transform only, so nothing below
   it moves. On one row the bar hugs its tabs (w-fit, as Settings rules it)
   rather than running an empty track to the column's edge; once the tabs
   wrap, fit-content is the whole column again. Only the bar hugs: the
   pinned holder keeps the column's full width in the page color (Tabs'
   own pinned fill), so rows scrolling under it never show beside the bar. */
/* Under 760 wide the six tabs wrap to two or three rows (150 tall at 360,
   230 at 390 with 125 % text): pinned, that block would hide a quarter of
   the screen and the team headings a jump lands on. There the bar stays in
   the page and scrolls away with it (Tabs' own holder rule, shared
   with Settings and Advanced settings), and the pinned look never applies. */
const TAB_HOLDER =
  '[&>[role=tablist]]:w-fit ' +
  'min-[47.5rem]:data-pinned:bg-[var(--bg)] ' +
  '[&>[role=tablist]]:transition-[translate,border-radius,border-color] [&>[role=tablist]]:duration-[var(--t-fast)] ' +
  'min-[47.5rem]:data-pinned:[&>[role=tablist]]:-translate-y-2 min-[47.5rem]:data-pinned:[&>[role=tablist]]:rounded-t-none ' +
  'min-[47.5rem]:data-pinned:[&>[role=tablist]]:border-t-transparent'

const isTabKey = (value: string | null): value is TabKey => TABS.some((t) => t.key === value)

export default function MasterSettings() {
  const [params, setParams] = useSearchParams()

  // Was component state, so a refresh or a Back always landed on Users and the
  // Logs tab couldn't be linked to.
  const raw = params.get('tab')
  const tab: TabKey = isTabKey(raw) ? raw : DEFAULT_TAB

  const selectTab = (key: string) => {
    const next = new URLSearchParams(params)
    next.set('tab', key)
    // Leaving Teams drops its setup flag, so coming back opens the cards.
    if (key !== 'teams') next.delete('setup')
    setParams(next)
  }

  return (
    // The top bar names this page, so there is no heading here: an intro
    // line, then the filed tabs (pinned while the panel scrolls), then the
    // tab's own panels.
    <div className="page">
      <div>
        <p className="min-w-0 text-[length:var(--fs-14)] text-pretty text-[var(--muted)]">
          {OFFERS_SPREADSHEET
            ? 'Who can sign in and at what level, the teams they work in, the activity log, the daily check for patient information, loading your clinic’s own spreadsheet of offices, and the map.'
            : 'Who can sign in and at what level, the teams they work in, the activity log, and the daily check for patient information.'}
        </p>
        {/* One placement on the page: its own line under the intro; 44 tall on a
            phone. */}
        <div className="mt-1.5"><HowDoI ids={HOW_DO_I_IDS[tab]} className="max-[30rem]:min-h-11" /></div>
      </div>
      <Tabs
        tabs={TABS}
        active={tab}
        onChange={selectTab}
        ariaLabel="Master settings sections"
        idBase={ID_BASE}
        chrome="pinned"
        className={TAB_HOLDER}
      />
      <div
        role="tabpanel"
        id={tabPanelId(ID_BASE, tab)}
        aria-labelledby={tabId(ID_BASE, tab)}
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5"
      >
        {tab === 'users' && <UsersTab />}
        {tab === 'teams' && <TeamsTab />}
        {tab === 'logs' && <LogsTab />}
        {tab === 'phi' && <PhiReviewTab />}
        {tab === 'spreadsheet' && OFFERS_SPREADSHEET && <SpreadsheetTab />}
        {tab === 'map' && OFFERS_SPREADSHEET && <MapTab />}
      </div>
    </div>
  )
}
