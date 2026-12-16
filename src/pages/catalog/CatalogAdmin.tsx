import type { CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import Tabs, { tabId, tabPanelId } from '../../ui/Tabs'
import Panel from '../../ui/Panel'
import type { IconName } from '../../ui/Icon'
import InsurancePlansTab from './InsurancePlansTab'
import StandardListTab from './StandardListTab'
import CustomColumnsTab from './CustomColumnsTab'
import AreasTab from './AreasTab'
import QualityTab from './QualityTab'
import HistoryUndoTab from './HistoryUndoTab'
import ClosedOfficesTab from './ClosedOfficesTab'
import HowDoI from '../../components/HowDoI'
import { useAuth, hasRole } from '../../auth/AuthProvider'

/* Each tab's content sits in its own Panel, as Settings' tabs do: the
   panel carries the tab's name and icon, and the tab's intro line is the
   first line of its body. Data quality holds two panels of its own (the
   worklists, and the report with its Check again), so it has none here --
   a card never sits in a card. */
const TABS = [
  { key: 'insurance', label: 'Insurance', title: 'Insurance plans', panelIcon: 'shield' },
  { key: 'standard', label: 'Specialties & Tags', title: 'Specialties & Tags', panelIcon: 'clipboard-list' },
  { key: 'custom', label: 'Custom fields', title: 'Custom fields', panelIcon: 'file-text' },
  { key: 'areas', label: 'Your areas', title: 'Your areas', panelIcon: 'map-pin' },
  { key: 'quality', label: 'Data quality', title: null, panelIcon: null },
  { key: 'closed', label: 'Closed offices', title: 'Closed offices', panelIcon: 'building' },
  { key: 'history', label: 'Undo history', title: 'Undo history', panelIcon: 'history' },
] as const satisfies readonly { key: string; label: string; title: string | null; panelIcon: IconName | null }[]

/* There are no Specialties and Subspecialties tabs: the standard lists are fixed, and a missing name is asked for from
   the picker ("Ask us to add it"). A bookmarked `?tab=specialties` or
   `?tab=subspecialties` is no longer a tab key, so it lands on DEFAULT_TAB
   (Insurance) like any other unrecognized value. */

type TabKey = (typeof TABS)[number]['key']

/* The Specialties & Tags tab (key `standard`) is for Advanced and
   Master on a Release 1 clinic only. For anyone else it is not a tab at all,
   so a `?tab=standard` link falls back to DEFAULT_TAB like any unknown value. */
function tabsFor(standardList: boolean) {
  return standardList ? TABS : TABS.filter((t) => t.key !== 'standard')
}

const ID_BASE = 'catalog'
const DEFAULT_TAB: TabKey = 'insurance'

/**
 * The job aids "How do I…?" offers on each tab: the screen is
 * one page of tabs, so it carries one link and the link follows the tab. The
 * stewardship aid, the overview of the whole screen, is on the landing tab
 * only. An id the bundle does not carry, or one above the viewer's level,
 * is left out by the link itself.
 */
const HOW_DO_I_IDS: Record<TabKey, string[]> = {
  insurance: ['insurance-and-columns', 'stewardship'],
  // The standard list's own aid: specialties come from one standard list, and how to ask for a missing name.
  standard: ['specialty-catalog'],
  custom: ['insurance-and-columns'],
  areas: ['locations-and-quality'],
  quality: ['locations-and-quality'],
  closed: ['reviewing-closures'],
  history: ['history-and-undo'],
}

const isTabKey = (tabs: readonly { key: string }[], value: string | null): value is TabKey =>
  tabs.some((t) => t.key === value)

/* Bookmarked or pasted links to retired tabs: Towns and counties (`?tab=locations`) lands on Your areas, which
   replaced it; Specialties and Subspecialties land on Insurance. */
const OLD_TAB_KEYS: Readonly<Record<string, TabKey>> = {
  locations: 'areas',
  specialties: 'insurance',
  subspecialties: 'insurance',
}

/* A balanced wrap, never an orphan, whatever the number of tabs. On one row
   the bar hugs its tabs (w-fit; the row needs about 58rem for eight at the
   standard's natural width). Narrower, the bar becomes a grid of two even
   rows -- `--tabs-cols`, set below to half the tabs rounded up -- each track
   at least its widest label, so nothing is clipped or runs sideways and a
   plain wrap never leaves one tab alone on a second row. On a phone, two
   columns. Narrower still (360, or 390 with 125 % text) the grid gives way
   to content-width tabs that wrap two or three to a row, as Master settings
   does, never one full-width tab per row. Container
   queries on the bar's own holder, in rem, so the breakpoints follow the
   Appearance zoom along with the labels. The rule reads no tab count: a tab
   added or removed (Specialties gone) changes only the
   variable. */
const TAB_WRAP =
  '@container [&_[role=tab]]:justify-center [&>[role=tablist]]:w-fit ' +
  '@max-[59rem]:[&>[role=tablist]]:grid @max-[59rem]:[&>[role=tablist]]:w-full @max-[59rem]:[&>[role=tablist]]:grid-cols-[repeat(var(--tabs-cols),minmax(max-content,1fr))] ' +
  '@max-[38.5rem]:[&>[role=tablist]]:grid-cols-[repeat(2,minmax(max-content,1fr))] ' +
  '@max-[21rem]:[&>[role=tablist]]:flex'

export default function CatalogAdmin() {
  const [params, setParams] = useSearchParams()
  const { profile } = useAuth()
  const tabs = tabsFor(profile?.release1 === true && hasRole(profile, 'steward'))

  /* The active tab used to be component state, so a refresh, a Back, or a link
     pasted to a colleague always landed on Insurance -- no way to point someone
     at the History tab. An unknown value falls back rather than blanking. */
  const raw = params.get('tab')
  const tab: TabKey = isTabKey(tabs, raw) ? raw : (raw !== null ? OLD_TAB_KEYS[raw] : undefined) ?? DEFAULT_TAB

  const current = tabs.find((t) => t.key === tab) ?? tabs[0]
  const content = <TabContent tab={tab} />

  const selectTab = (key: string) => {
    const next = new URLSearchParams(params)
    next.set('tab', key)
    // Pushed, not replaced, so Back steps through the tabs you visited.
    setParams(next)
  }

  return (
    <div className="page" style={{ '--tabs-cols': Math.ceil(tabs.length / 2) } as CSSProperties}>
      {/* Untitled: the shell header already names this view. Intro and Tabs
          sit outside any panel, as Settings does -- Tabs then reads the
          page's own width rather than a panel's padded-down one, so the 8
          tabs fit on one row at 1440 and up and wrap into even rows below
          (TAB_WRAP). The chosen tab's content sits in its own Panel. */}
      {/* The intro at the body 15, as Directory history's intro and the
          Updates and data count line are. The page is a grid with a 20 gap, so
          the intro's 4 makes 24 to the tabs and the tabs add none: 20 from the
          tabs to the panel, as Settings has. */}
      <div className="mb-1 flex flex-wrap items-baseline gap-x-5 gap-y-1">
        {/* One line at 1920. The two sentences need 1005 px at the 15
            size (67em), so 56em keeps them on two lines; 68em is the
            smallest round measure that holds them on one (1920, 1536 and
            1366: the page column is 1104 and 1085 wide). The link then
            takes the line under, at its start. Narrower screens wrap the
            intro balanced: `pretty` leaves the two-word widow "field
            cannot." on its own line at 1280. */}
        <p className="max-w-[68em] text-[var(--ds-color-muted)] [text-wrap:balance]">
          {/* Two sentences, so the
              first screen of a phone at 125 % still reaches the tabs' content. */}
          Manage the lists everyone picks from. A rename, merge, removal or addition from the standard list can be
          undone in <span className="whitespace-nowrap">Undo history</span> for 7 days; adding one entry or removing
          a custom field cannot.
        </p>
        {/* Baseline-aligned with the intro's first line, as the
            other screens place it. Where it drops below the text, its bottom
            margin is pulled in by 8 (desk and phone), so the words sit nearer
            the tabs than the 20 the grid leaves. The tab row sits 8 closer
            itself (ui/Tabs), so the phone's 12 came down to 8 with it:
            at 125 % text the 44 touch box would otherwise reach 4 into the
            tabs. The link's own box still clears the tabs' box. */}
        <HowDoI ids={HOW_DO_I_IDS[tab]} className="-mb-2 max-[30rem]:min-h-[var(--ds-size-touch)]" />
      </div>

      <Tabs
        tabs={tabs}
        active={tab}
        onChange={selectTab}
        ariaLabel="Advanced settings sections"
        idBase={ID_BASE}
        chrome="pinned"
        className={TAB_WRAP}
      />

      <div role="tabpanel" id={tabPanelId(ID_BASE, tab)} aria-labelledby={tabId(ID_BASE, tab)}>
        {current.title === null ? content : (
          <Panel title={current.title} icon={current.panelIcon ?? undefined}>{content}</Panel>
        )}
      </div>
    </div>
  )
}

function TabContent({ tab }: { tab: TabKey }) {
  return (
    <>
      {tab === 'insurance' && <InsurancePlansTab />}
      {tab === 'standard' && <StandardListTab />}
      {tab === 'custom' && <CustomColumnsTab />}
      {tab === 'areas' && <AreasTab />}
      {tab === 'quality' && <QualityTab />}
      {tab === 'closed' && <ClosedOfficesTab />}
      {tab === 'history' && <HistoryUndoTab />}
    </>
  )
}
