import { lazy, Suspense, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { settleDemoClinic, settleOffices } from './demoClinic'
import { SAMPLE_OPENING } from './sampleOpening'
import { DemoStrip, EmbedOnlyMap, EmbedTheme, ROUTER_BASE } from './DemoFrame'
import { AuthContext } from '../auth/authContext'
import { NotificationsProvider } from '../lib/NotificationsProvider'
import UiPrefsMirror from '../components/UiPrefsMirror'
import BootScreen from '../ui/BootScreen'
import Search from '../pages/Search'
import { setFixtureTicketRole, shellProfile } from './fixtureApi'
import { enableMoreSample, fixtureProfile, setFixtureTeamRole } from './fixtureData'
import { fixtureAuthState, installFixtureApi } from './fixtureInstall'

const RELOADED_KEY = 'rfx-demo-pages-reloaded'

/**
 * The demo's other pages (DemoPages.tsx) load when one is first opened, so
 * the map page's first load carries none of them. A tab left open across a new
 * release asks for a file that is no longer there: the page reloads once
 * to pick up the new release rather than showing an error.
 */
const DemoPages = lazy(() => import('./DemoPages').then((m) => {
  try { sessionStorage.removeItem(RELOADED_KEY) } catch { /* storage off */ }
  return m
}, (err: unknown) => {
  let reloaded = false
  try {
    reloaded = sessionStorage.getItem(RELOADED_KEY) === '1'
    if (!reloaded) sessionStorage.setItem(RELOADED_KEY, '1')
  } catch { reloaded = true }
  if (reloaded) throw err
  window.location.reload()
  return new Promise<never>(() => {})
}))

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
  // Without WebGL the plain directory opens instead of the map, under the same strip.
  return <Search full />
}

let opened = false
/** Once, before the first read: the sample answers the API, settled into the demo's clinic (demoClinic.ts). */
function openDemoClinic(): void {
  if (opened) return
  opened = true
  installFixtureApi()
  // The demo has every state: the later cities' towns now, their offices after the first map draws.
  enableMoreSample(settleOffices)
  settleDemoClinic()
}

/**
 * The public demo (`npm run build:demo`): the sample app at real addresses.
 * `/` is the map page alone, filling the window; every other page opens in
 * the app's own frame, as a signed-in Master sees it. Nothing leaves the
 * browser: the sample answers every read and keeps every change in this tab.
 * No fixture controls.
 */
export function DemoApp() {
  openDemoClinic()
  setFixtureTicketRole(fixtureProfile.role)
  const teams = setFixtureTeamRole(fixtureProfile.role)
  const profile = shellProfile({ ...fixtureProfile, teams })
  const [touring, setTouring] = useState(false)
  return (
    <AuthContext.Provider value={{ ...fixtureAuthState, profile }}>
      <NotificationsProvider>
        <BrowserRouter basename={ROUTER_BASE}>
          <DemoStrip />
          <EmbedOnlyMap />
          <EmbedTheme />
          <Routes>
            {!touring && <Route path="/" element={<DemoOpening />} />}
            <Route path="*" element={<Suspense fallback={<BootScreen />}><DemoPages onTour={setTouring} /></Suspense>} />
          </Routes>
        </BrowserRouter>
        <UiPrefsMirror />
      </NotificationsProvider>
    </AuthContext.Provider>
  )
}
