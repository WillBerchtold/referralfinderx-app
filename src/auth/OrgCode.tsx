import type { ReactNode } from 'react'
import {
  Navigate, createRoutesFromChildren, matchRoutes, renderMatches, useLocation, useParams,
} from 'react-router-dom'
import { useAuth } from './AuthProvider'
import NotFound from '../pages/NotFound'
import BootScreen from '../ui/BootScreen'

/**
 * An organization's code in the address: after sign-in the app lives under
 * `/<code>/…`. This module decides which first path segments can be a code,
 * moves an old unprefixed link onto the account's own code, and renders the
 * pages under it.
 */

/**
 * Words that can never be an organization code, compared case-insensitively,
 * so a code in the path can never shadow a real route. The API must reserve
 * at least these. An app test walks the production route set and proves
 * every top-level route is on this list.
 */
const RESERVED_CODES = new Set([
  'assets', 'login', 'setup', 'help', 'docs',
  'offices', 'directory', 'requests', 'settings', 'tickets',
  'catalog', 'history', 'master', 'master-dashboard', 'ui',
])

/**
 * The dev-only `ui-*` early returns in `App.tsx` (`/ui-check`, `/ui-shell`,
 * `/ui-signin`, `/ui-boot`). Reserved as paths that exist; a `ui-` prefix
 * alone reserves nothing, so an unknown `ui-` word stays a (wrong) code.
 */
const UI_PATHS = new Set(['ui-check', 'ui-shell', 'ui-signin', 'ui-boot'])

/** True when this path segment can never be an organization code. */
export function isReservedCode(segment: string): boolean {
  const lower = segment.toLowerCase()
  return RESERVED_CODES.has(lower) || UI_PATHS.has(lower)
}

/**
 * Sends a signed-in person whose account has a code onto their own code.
 * Wraps the unprefixed routes, so an old link (`/requests`, `/offices/12`,
 * `/`) lands under `/<code>/…` with its path kept. A `/me` without an
 * `org` object renders the old routes as today.
 *
 * Only the root and a reserved first segment (a known route name) redirect
 * here. Anything else in first position is a code attempt and falls through
 * to OrgCodeBranch, which renders it, redirects a wrong one (dropping the
 * wrong code, keeping the rest), or 404s a reserved word -- so `/requests`
 * keeps its path while `/WRONG/requests` does not.
 *
 * While a redirect lands, the interstitial renders the account's code and
 * nothing else -- never `org.name`.
 */
export function CodePrefix({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const location = useLocation()
  const own = profile?.org?.code ?? null
  if (!own) return <>{children}</>
  const first = location.pathname.split('/')[1] ?? ''
  // Compared case-sensitively: `/ABC` and `/abc` are different, and only
  // the exact code counts as already prefixed.
  if (first === own) return <>{children}</>
  if (first !== '' && !isReservedCode(first)) return <>{children}</>
  return (
    <>
      <Navigate to={`/${own}${location.pathname}${location.search}${location.hash}`} replace />
      <BootScreen label={own} />
    </>
  )
}

/**
 * The `/<code>/…` branch: the same pages, matched against the path with
 * the account's own code prefix stripped. A reserved word (including bare
 * `ui`, either case) is not a code and renders the 404, as it did before
 * this branch existed. A wrong code redirects to the account's own,
 * rendering the code and never `org.name`.
 *
 * The match is explicit (`matchRoutes`/`renderMatches`, the same pair
 * `<Routes>` runs on) rather than a nested `<Routes location>`: a
 * descendant Routes refuses a location outside its parent's matched base,
 * and the stripped path is outside it by design.
 */
export function OrgCodeBranch({ routes }: { routes: ReactNode }) {
  const { profile } = useAuth()
  const params = useParams()
  const location = useLocation()
  const own = profile?.org?.code ?? null
  const seg = params.orgCode ?? ''
  if (isReservedCode(seg) || !own) return <NotFound />
  if (seg !== own) {
    const rest = params['*'] ?? ''
    return (
      <>
        <Navigate to={`/${own}/${rest}${location.search}${location.hash}`} replace />
        <BootScreen label={own} />
      </>
    )
  }
  const stripped = location.pathname.slice(seg.length + 1) || '/'
  // The catch-all below always matches, so this is total; the fallback is
  // for the type, not for a path that can reach it.
  const matches = matchRoutes(createRoutesFromChildren(routes), stripped)
  return matches ? renderMatches(matches) : <NotFound />
}
