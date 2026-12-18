import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useAuth, hasRole } from '../auth/AuthProvider'
import { USES_SETUP_LINKS } from '../auth/signInKind'
import type { Role } from '../lib/types'
import type { IconName } from '../ui/Icon'
import Tabs, { tabId, tabPanelId } from '../ui/Tabs'
import AppearanceTab from './settings/AppearanceTab'
import AccountTab from './settings/AccountTab'
import NotesTab from './settings/NotesTab'
import SavedFiltersTab from './settings/SavedFiltersTab'
import MyTeamsTab from './settings/MyTeamsTab'
import HowDoI from '../components/HowDoI'

/**
 * Settings holds four unrelated things now -- how the app looks, who you are,
 * what you've written, and what you've saved. As one scrolling column that
 * reads as a pile; the appearance controls a user touches once would sit above
 * the notes list they come back to weekly.
 *
 * Four tabs rather than more: each one carries enough to be worth opening.
 * Password sits with Profile because both are "this account", and neither is
 * substantial enough to be a tab of its own.
 */
const TABS = [
  { key: 'appearance', label: 'Appearance', icon: 'settings' },
  { key: 'account', label: 'Account', icon: 'user' },
  // Personal notes are staff+, so a Lite account gets three tabs rather than a
  // fourth that only explains what it can't do.
  { key: 'notes', label: 'My notes', icon: 'file-text', min: 'staff' },
  { key: 'filters', label: 'Saved searches', icon: 'clipboard-list' },
  // Each of your teams, its ceiling and the level you act at there. For
  // everyone -- a Lite person is on teams too -- and it is where a
  // `team_access_changed` note opens.
  { key: 'teams', label: 'My teams', icon: 'users' },
] as const satisfies readonly { key: string; label: string; icon: IconName; min?: Role }[]

type TabKey = (typeof TABS)[number]['key']

/* A balanced wrap. The five tabs need about 44rem for one row; below that
   the bar becomes a grid -- 3 + 2, then 2 + 2 + 1 on a phone -- each track at
   least its widest label, so nothing is clipped or runs sideways. A Lite
   account's four tabs go 2 + 2. The two-column grid holds while its two
   widest labels fit side by side, so 390 with 125 % text keeps the grid and
   "Saved searches" its one line. Narrower still (360 with 125 % text, 140 %
   and up) the grid gives way to content-width tabs that wrap two to a row,
   each label on one line, never one full-width tab per row (five rows would
   hide the tab's content).
   Container queries on the bar's own holder, in rem, the icons and padding
   included (6.25rem and 6rem), so the breakpoints follow the Appearance zoom along
   with the labels. Tailwind cannot order a calc() query among the rem ones
   (it writes it first), so its `flex` is marked important to beat the
   wider queries' `grid`. On one row
   the bar hugs its tabs (w-fit) rather than running an empty track to the
   column's edge; as a grid it spans the column again. */
const TAB_WRAP: Record<number, string> = {
  5:
    '@container [&_[role=tab]]:justify-center [&>[role=tablist]]:w-fit ' +
    '@max-[45rem]:[&>[role=tablist]]:grid @max-[45rem]:[&>[role=tablist]]:w-full @max-[45rem]:[&>[role=tablist]]:grid-cols-[repeat(3,minmax(max-content,1fr))] ' +
    '@max-[29.5rem]:[&>[role=tablist]]:grid-cols-[repeat(2,minmax(max-content,1fr))] ' +
    '@max-[calc(11.75rem+6.25rem)]:[&>[role=tablist]]:flex! @max-[calc(11.75rem+6.25rem)]:[&_[role=tab]]:whitespace-nowrap @max-[calc(11.75rem+6.25rem)]:[&_[role=tab]]:min-w-max @max-[calc(11.75rem+6.25rem)]:[&_[role=tab]]:basis-auto',
  4:
    '@container [&_[role=tab]]:justify-center [&>[role=tablist]]:w-fit ' +
    '@max-[36.5rem]:[&>[role=tablist]]:grid @max-[36.5rem]:[&>[role=tablist]]:w-full @max-[36.5rem]:[&>[role=tablist]]:grid-cols-[repeat(2,minmax(max-content,1fr))] ' +
    '@max-[calc(11rem+6rem)]:[&>[role=tablist]]:flex! @max-[calc(11rem+6rem)]:[&_[role=tab]]:whitespace-nowrap @max-[calc(11rem+6rem)]:[&_[role=tab]]:min-w-max @max-[calc(11rem+6rem)]:[&_[role=tab]]:basis-auto',
}

/**
 * The page's one "How do I…?":
 * settings and my-teams on every tab; on Account, the security overview too
 * (who to ask, and keeping the account safe), beside the two-step sign-in it
 * explains; on Saved searches, the aid about exactly that tab first
 * (saved-filters, "Saving the searches you repeat"). The link leaves out
 * what is above the reader's level or not yet claim-checked.
 */
const HOW_DO_I_BASE = ['settings', 'my-teams']
const howDoIFor = (tab: string): string[] =>
  tab === 'account'
    ? (USES_SETUP_LINKS ? ['settings', 'clinic-sign-in', 'security-overview', 'my-teams'] : ['settings', 'security-overview', 'my-teams'])
    : tab === 'filters' ? ['saved-filters', ...HOW_DO_I_BASE]
      : HOW_DO_I_BASE

const ID_BASE = 'settings'
const DEFAULT_TAB: TabKey = 'appearance'

export default function Settings() {
  const [params, setParams] = useSearchParams()
  const { profile } = useAuth()

  const tabs = TABS.filter((t) => !('min' in t) || hasRole(profile, t.min))
  const isTabKey = (value: string | null): value is TabKey => tabs.some((t) => t.key === value)

  // In the URL rather than in state, matching Master Settings: a refresh or a
  // Back should land where you were, and "your notes are under Settings ->
  // My notes" should be a link rather than an instruction.
  //
  // Validated against the *visible* tabs, so a Lite user following
  // /settings?tab=notes lands on Appearance instead of a panel that 403s.
  // `hasRole` reads the acting role, so a person
  // a Lite team holds at Lite loses My notes the same way.
  const raw = params.get('tab')
  const tab: TabKey = isTabKey(raw) ? raw : DEFAULT_TAB

  const selectTab = (key: string) => {
    const next = new URLSearchParams(params)
    next.set('tab', key)
    setParams(next)
  }

  /* The link rides on the shell's title row: right after the title on its
     baseline at a desk, and on a phone on its own line under the title, at the start,
     as Search and the Advanced screens place theirs. Never at the row's end:
     that corner is where a standing notice docks, under the bell, and a link
     there makes the notice reserve its own height above the title, an empty
     band over the page (Toast.tsx `noticeWouldCover`); next to the title, as
     Updates and data places its link beside its intro, the corner is empty
     and the notice sits over it. No row of its own between the title and
     the tabs. The title row is found once the page is in the document, as
     Search finds it; where the shell draws none (a test, a page on its own)
     the link keeps a line over the tabs. Nothing draws when the links are
     off. */
  const pageRef = useRef<HTMLDivElement>(null)
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the shell's title row is found once the page is in the document
    setHeadSlot(pageRef.current?.closest('main')?.querySelector<HTMLElement>(':scope > .page-head') ?? null)
  }, [])
  // Its list opens from the link's own side, the start: the link follows the
  // title at a desk and starts its line on a phone.
  const howDoI = <HowDoI ids={howDoIFor(tab)} align="start" />

  return (
    <div className="page" ref={pageRef}>
      {headSlot ? (
        createPortal(
          // me-auto: the row's free room goes after the link, so it stays
          // beside the title and the row's end (the notice's corner) is empty.
          <span data-head-aside="" className="me-auto empty:hidden max-[47.5rem]:basis-full">{howDoI}</span>,
          headSlot,
        )
      ) : (
        <div className="-mb-1 flex justify-start empty:hidden">{howDoI}</div>
      )}
      <Tabs
        tabs={tabs}
        active={tab}
        onChange={selectTab}
        ariaLabel="Settings sections"
        idBase={ID_BASE}
        chrome="pinned"
        className={TAB_WRAP[tabs.length] ?? ''}
      />
      <div role="tabpanel" id={tabPanelId(ID_BASE, tab)} aria-labelledby={tabId(ID_BASE, tab)}>
        {tab === 'appearance' && <AppearanceTab />}
        {tab === 'account' && <AccountTab />}
        {tab === 'notes' && <NotesTab />}
        {tab === 'filters' && <SavedFiltersTab />}
        {tab === 'teams' && <MyTeamsTab />}
      </div>
    </div>
  )
}
