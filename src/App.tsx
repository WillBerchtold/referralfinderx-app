import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { SettingsProvider } from './lib/SettingsProvider'
import { NotificationsProvider } from './lib/NotificationsProvider'
import { CodePrefix, OrgCodeBranch } from './auth/OrgCode'
import Login from './auth/Login'
import SetPassword from './auth/SetPassword'
import MfaGate from './auth/MfaGate'
import AppShell from './components/AppShell'
import { IconSprite } from './ui/Icon'
import { ToastProvider } from './ui/Toast'
import BootScreen from './ui/BootScreen'
import FirstBootClaim from './ui/FirstBootClaim'
import RequireRole from './components/RequireRole'
import TutorialHost from './components/TutorialHost'
import IdleTimeout from './components/IdleTimeout'
import UiPrefsMirror from './components/UiPrefsMirror'
import ReleaseNotice from './components/ReleaseNotice'
import PasswordNotice from './auth/PasswordNotice'
import Search from './pages/Search'
import OfficeDetail from './pages/OfficeDetail'
import DirectoryRecordPage from './pages/directory/DirectoryRecordPage'
import { directoryApiLoaders } from './lib/api'
import ReviewQueue from './pages/ReviewQueue'
import CatalogAdmin from './pages/catalog/CatalogAdmin'
import DirectoryHistory from './pages/DirectoryHistory'
import Settings from './pages/Settings'
import Docs from './pages/Docs'
import DocsReader from './pages/DocsReader'
import TicketsPage from './pages/tickets/TicketsPage'
import { TICKET_CATEGORY_LABEL } from './lib/tickets'
import NotFound from './pages/NotFound'
import MasterSettings from './pages/master/MasterSettings'
import MasterDashboard from './pages/master/MasterDashboard'

/**
 * Dev-only surfaces (the component gallery and the three fixture screens),
 * loaded through a dynamic `import()` behind a literal `import.meta.env.DEV`
 * check rather than a static import at the top of this file. Vite inlines
 * that check to `false` in a production build, which lets Rollup tree-shake
 * the whole conditional -- the `import()` call included -- so none of
 * `pages/UiGallery` or `dev/*` (and the fixture data they pull in) reaches
 * `dist/`. A static import here would keep shipping it: fixture data has
 * top-level side effects (it seeds sample rows), which stops Rollup from
 * dropping an unused *static* import as dead code even when nothing ever
 * renders the component.
 */
const UiGallery = import.meta.env.DEV ? lazy(() => import('./pages/UiGallery')) : null
const ShellFixture = import.meta.env.DEV ? lazy(() => import('./dev/ShellFixture')) : null
const SignInFixture = import.meta.env.DEV ? lazy(() => import('./dev/SignInFixture')) : null
/**
 * The public demo (`npm run build:demo`, Vite's `demo` mode): the sample app
 * at real addresses, with no sign-in. The same literal check: in any other
 * build the mode is not `demo`, so the import and the sample data it pulls
 * in are left out (scripts/check-no-sample.mjs proves it on `dist/`).
 */
const DemoApp = import.meta.env.MODE === 'demo' ? lazy(() => import('./dev/ShellFixture').then((m) => ({ default: m.DemoApp }))) : null


/**
 * `/help` is retired: it
 * redirects to `/tickets?ask=1`, which opens the Ask or report drawer. A
 * category an old link carried travels with it when it is one of the
 * five; anything else is dropped, and no prose
 * ever rides in the address.
 */
function HelpRedirect() {
  const [params] = useSearchParams()
  const category = params.get('category')
  const keep = category && category in TICKET_CATEGORY_LABEL ? `&category=${category}` : ''
  return <Navigate to={`/tickets?ask=1${keep}`} replace />
}

function Gate({ children }: { children: React.ReactNode }) {
  const { session, loading, unprovisioned, signinRefusal, profile, signOut, passwordRecovery, aal } = useAuth()

  if (loading) return <BootScreen />

  // A recovery link opens a password-only (aal1) session. An account that
  // already holds an authenticator proves it before choosing a new password:
  // a reset must never be a way around two-step sign-in, and Supabase refuses
  // a password change from aal1 on such an account anyway. An invite has no
  // factor yet (`next` is aal1), so it still sets its password first and
  // enrolls after, as below.
  if (passwordRecovery && session && aal?.next === 'aal2' && aal.current !== 'aal2') return <MfaGate />
  if (passwordRecovery) return <SetPassword />
  if (!session) return <Login />
  if (unprovisioned) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-[var(--bg)]">
        <div className="max-w-sm text-center">
          {/* A held or closed organization: the server's own sentence. */}
          <p role="alert" className="text-[length:var(--fs-14)] mb-3 text-[var(--ink)]">
            {signinRefusal || "You're signed in, but no account has been set up for you yet. Ask an administrator to add you."}
          </p>
          <button
            onClick={() => void signOut()}
            className="focus-inset rounded-[var(--r-xs)] text-[length:var(--fs-14)] underline text-[var(--accent)]"
          >
            Sign out
          </button>
        </div>
      </div>
    )
  }
  // Session resolved but the profile has not arrived — a signed-in user whose
  // api.me() is still in flight, or one that failed and left `profile` null.
  // This used to render nothing at all, which on a cold start meant a blank
  // screen for however long the API took to wake.
  if (!profile) return <BootScreen label="Signing you in" />
  // Placed after `profile`, not before, for two reasons: whether a second factor
  // is required is a server setting that arrives on the profile, and the
  // enrolment screen needs to know who it is enrolling. GET /me is deliberately
  // reachable at aal1 so this ordering works.
  //
  // Placed after `passwordRecovery` too, so an invited user sets their password
  // first and enrols second — the reverse would ask someone to set up an
  // authenticator for an account they have not finished creating.
  if (profile.mfa_required && aal?.current !== 'aal2') return <MfaGate />
  return <>{children}</>
}

/**
 * The clinic pages as route config, matched twice -- once against the
 * address bar for unprefixed links, once against the
 * code-stripped path under `/<code>/…` (see OrgCodeBranch). One definition
 * so the two can never drift apart; elements, so sharing them mounts
 * nothing twice.
 */
const pageRoutes = (
  <>
  <Route path="/" element={<Search />} />
  <Route path="/offices/:id" element={<OfficeDetail />} />
  {/* A group, place or person record, full page (one route for
      the three record kinds). Ungated, as
      /offices/:id is: every level reads the directory. The page
      checks :kind and :id itself, and the api refuses an id
      that is not a whole number before any request. */}
  <Route path="/directory/:kind/:id" element={<DirectoryRecordPage loaders={directoryApiLoaders} />} />
  {/* The change-request queue. Gated rather than merely unlinked:
      a Lite user who bookmarked it, or followed a colleague's
      link, would otherwise land on a page whose every API call
      403s and render it as a stack of errors. */}
  <Route
    path="/requests"
    element={<RequireRole min="staff"><ReviewQueue /></RequireRole>}
  />
  <Route path="/settings" element={<Settings />} />
  {/* Tickets. Ungated on
      purpose, unlike every other non-Search route here: the
      server gates filing at "signed in" and nothing more, and
      the account most likely to need help is the one with the
      fewest permissions. A ticket opens beside the list on a
      computer and on its own page on a phone. */}
  <Route path="/tickets" element={<TicketsPage />} />
  <Route path="/tickets/:id" element={<TicketsPage />} />
  {/* The old Get help page: now the Ask or report drawer. */}
  <Route path="/help" element={<HelpRedirect />} />
  {/* Guides: the shelf of claim-
      checked job aids, and the reader. Ungated as a route, like
      Tickets: every level has a shelf. The reader gates each
      object by its own level (RequireRole, back to /docs), so a
      Master aid answers anyone below Master with the refusal. */}
  <Route path="/docs" element={<Docs />} />
  <Route path="/docs/:id" element={<DocsReader />} />
  {/* Component gallery. Dev builds only -- the route simply
      doesn't exist in production, so it can't be linked to. */}
  {import.meta.env.DEV && (
    <Route
      path="/ui"
      element={<Suspense fallback={<BootScreen />}>{UiGallery && <UiGallery />}</Suspense>}
    />
  )}
  <Route
    path="/catalog"
    element={<RequireRole min="steward"><CatalogAdmin /></RequireRole>}
  />
  {/* The directory's change trail. Gated for the same reason the
      queue is: it names who proposed each change and who decided
      it, and the API refuses it below Advanced regardless -- so a
      bookmarked link should say why rather than fail row by row. */}
  <Route
    path="/history"
    element={<RequireRole min="steward"><DirectoryHistory /></RequireRole>}
  />
  <Route
    path="/master"
    element={<RequireRole min="owner"><MasterSettings /></RequireRole>}
  />
  {/* Owner-only, the same gate as Master Settings, so a bookmarked link
      says why rather than failing card by card. */}
  <Route
    path="/master-dashboard"
    element={<RequireRole min="owner"><MasterDashboard /></RequireRole>}
  />
  {/* A real 404 rather than a silent redirect: an unmatched
      path says so, rather than acting as if Search was where
      the address bar pointed all along. */}
  <Route path="*" element={<NotFound />} />
  </>
)

/** The app root: claims the page's first loading screen (see ui/bootClock.ts), then the routes. */
export default function App() {
  return (
    <>
      <FirstBootClaim />
      <AppRoutes />
    </>
  )
}

function AppRoutes() {
  if (import.meta.env.MODE === 'demo' && DemoApp) {
    return (
      <SettingsProvider>
        <IconSprite />
        <ToastProvider>
          <Suspense fallback={<BootScreen />}><DemoApp /></Suspense>
        </ToastProvider>
      </SettingsProvider>
    )
  }
  // The component gallery, dev builds only. Served outside the sign-in gate
  // and the shell so a browser with no session -- scripts/ui-check.mjs, or a
  // fresh profile -- can reach it: it is a test surface, and the primitives
  // it shows need only the theme and the toast stack. The gated /ui route
  // below still serves it inside the shell for a signed-in developer.
  if (import.meta.env.DEV && window.location.pathname === '/ui-check') {
    return (
      <SettingsProvider>
        <IconSprite />
        <ToastProvider>
          <Suspense fallback={<BootScreen />}>{UiGallery && <UiGallery />}</Suspense>
        </ToastProvider>
      </SettingsProvider>
    )
  }
  // The full shell against fixture data instead of a signed-in session and a
  // live backend -- dev builds only, same reasoning as /ui-check above, one
  // level deeper: real pages (Search, ReviewQueue, DirectoryHistory,
  // Settings) inside the real AppShell, so the shell and the filter bar can be
  // clicked through without a backend. See src/dev/ShellFixture.tsx.
  if (import.meta.env.DEV && window.location.pathname === '/ui-shell') {
    return (
      <SettingsProvider>
        <IconSprite />
        <ToastProvider>
          <Suspense fallback={<BootScreen />}>{ShellFixture && <ShellFixture />}</Suspense>
          {/* The standing password toast, as the real tree mounts it (below). */}
          <PasswordNotice />
        </ToastProvider>
      </SettingsProvider>
    )
  }
  // The sign-in screens, rendered against `SignInFixture.tsx`
  // instead of a live Supabase project -- dev builds only, same reasoning
  // and the same early-return shape as `/ui-check` and `/ui-shell` above.
  // A distinct path from the clinic sign-in screens (rendered by `Gate`
  // inside the router further down), so neither this block nor the routes
  // it fixtures ever run in production.
  if (import.meta.env.DEV && window.location.pathname === '/ui-signin') {
    return <Suspense fallback={<BootScreen />}>{SignInFixture && <SignInFixture />}</Suspense>
  }
  // routes.json's `boot` id: holds the boot screen on screen (no timers to
  // race, no session to resolve) so it can be checked and shot like any
  // other screen. The real boot screen only
  // ever shows for the seconds `Gate` below is between `loading` and a
  // resolved profile -- too fast to reliably screenshot on demand.
  if (import.meta.env.DEV && window.location.pathname === '/ui-boot') {
    return <BootScreen />
  }
  return (
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
      {/* Outside AuthProvider and Gate, so a tab opened before a release
          hears about the new one on sign-in, card and app screens alike. */}
      <ReleaseNotice />
      {/* The own-password-change message that outlives the Set-password card. */}
      <PasswordNotice />
      <AuthProvider>
        <BrowserRouter>
          <Gate>
            {/* Inside Gate, so it only polls for a signed-in session -- and so
                it never asks on the login screen, where every request would
                401. Outside TutorialHost because an outcome from last week
                should not interrupt a first-run walkthrough's first step, and
                the toast stack sits in a corner the tour never occupies. */}
            <NotificationsProvider>
            {/* Inside Gate so it can read the profile that decides whether the
                walkthrough has been dismissed, and inside the router because
                each step navigates to the page it describes. */}
            <TutorialHost>
            {/* Inside Gate, so it only runs for a signed-in session. */}
            <IdleTimeout />
            {/* Inside Gate for the same reason: it reads the profile's
                appearance and navigation into the browser's settings mirror. */}
            <UiPrefsMirror />
            <CodePrefix>
              <Routes>
                <Route element={<AppShell />}>
                  {pageRoutes}
                  {/*
                    After sign-in the app lives under
                    `/<code>/…`. Ranked below every static route above, so an
                    old link still matches there first and CodePrefix moves it
                    onto the account's code; a first segment that reaches this
                    branch is a code attempt, and OrgCodeBranch renders it,
                    redirects a wrong one, or 404s a reserved word.
                  */}
                  <Route path="/:orgCode/*" element={<OrgCodeBranch routes={pageRoutes} />} />
                </Route>
              </Routes>
            </CodePrefix>
            </TutorialHost>
            </NotificationsProvider>
          </Gate>
        </BrowserRouter>
      </AuthProvider>
      </ToastProvider>
    </SettingsProvider>
  )
}
