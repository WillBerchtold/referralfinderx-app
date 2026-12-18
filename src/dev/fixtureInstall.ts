/**
 * The fixture's answers, put in place of the real api for the two screens
 * that run on sample data: the development shell (ShellFixture.tsx) and the
 * public demo (DemoApp.tsx). Kept apart from both so the demo loads none of
 * the shell's harness, and the shell none of the demo's frame.
 */
import type { Session } from '@supabase/supabase-js'
import type { AuthState } from '../auth/authContext'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { ticketsApi } from '../lib/ticketsApi'
import { teamsApi } from '../lib/teamsApi'
import type { OfficeFilters } from '../lib/types'
import { fixtureApi, teamsFixtureApi, ticketsFixtureApi } from './fixtureApi'
import { fixtureProfile } from './fixtureData'
import { directoryFixtureApi } from './directoryFixture'
import { insuranceListFixtureApi, insuranceListPlansRead } from './insuranceListFixture'
import { compactActiveState, compactGetOffice, compactListOffices } from './compactResultsFixture'
import { wrapFixtureReads } from './fixtureReads'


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
 * (or the public demo, DemoApp.tsx) should.
 */
let installed = false
export function installFixtureApi() {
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
export const fixtureAuthState: AuthState = {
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
