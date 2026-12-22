import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { directoryApiLoaders } from '../lib/api'
import AppShell from '../components/AppShell'
import TutorialHost, { useTutorial } from '../components/TutorialHost'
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

/** Tells the demo when the tour is on screen: its search steps need the app's own page at `/`, not the map alone. */
function TourWatch({ onTour }: { onTour: (on: boolean) => void }) {
  const { running = false } = useTutorial()
  useEffect(() => { onTour(running) }, [running, onTour])
  return null
}

/**
 * The public demo's pages other than the map, in the app's own frame, as a
 * signed-in Master sees them. Loaded on its own (DemoApp.tsx), so the map
 * page's first load carries none of them. The tour runs here too, from
 * Settings or the account menu.
 */
export default function DemoPages({ onTour }: { onTour: (on: boolean) => void }) {
  return (
    <TutorialHost>
    <TourWatch onTour={onTour} />
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Search />} />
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
    </TutorialHost>
  )
}
