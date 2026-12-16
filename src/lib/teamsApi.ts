import { supabase } from './supabase'
import { noteSignedOutReason, signedOutSentence } from '../auth/signedOutReason'
import { ADD_RESULT_HEADER, ApiError, MFA_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from './api'
import { spellCount } from './history'
import { ROLE_LABEL } from './roles'
import type { CurrentUser, Role, TeamCeiling, TicketCategory } from './types'

/**
 * The teams routes, as the API serves them (its team routes and their
 * request and response models), plus the labels and the display-only arithmetic
 * the teams screens share.
 *
 * --- Why this file makes its own requests -----------------------------------
 *
 * `lib/api.ts` does not export its `request`. This
 * module repeats the small part of it these routes need, in the same order
 * and with the same outcomes: the clinic client's bearer; the server's
 * `detail` read into the same
 * `ApiError` (a patient-information refusal keeps its `refusal`, so
 * `lib/phiGuard.refusalFromError` renders it inline); and the two window
 * events AuthProvider listens for. Exporting `request` from `api.ts` would
 * thin this to the method table; nothing here depends on the duplication.
 *
 * `teamsApi` is one object, like `api`, so the `/ui-shell` fixture
 * (`dev/fixtureApi.ts`) can put its methods behind the same seam.
 */

const API_URL = import.meta.env.VITE_API_URL as string

function readDetail(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail
  if (!Array.isArray(detail) || detail.length === 0) return undefined
  const parts = detail.map((item) => {
    if (typeof item === 'string') return item
    const e = item as { type?: unknown; msg?: unknown; loc?: unknown }
    const msg = typeof e.msg === 'string' ? e.msg : 'Invalid value'
    if (e.type === 'phi_refused') return msg
    const where = Array.isArray(e.loc) ? e.loc.slice(1).join('.') : ''
    return where ? `${where}: ${msg}` : msg
  })
  return [...new Set(parts)].join('; ')
}

async function raise(res: Response): Promise<never> {
  let detail = res.statusText || `Request failed (${res.status})`
  let refusal: ApiError['refusal']
  let raw: unknown
  try {
    const body = await res.json()
    raw = body.detail
    detail = readDetail(body.detail) ?? detail
    if (Array.isArray(body.detail)) {
      const phi = body.detail.find((d: unknown) => (d as { type?: unknown } | null)?.type === 'phi_refused') as
        | { loc?: unknown; rules?: unknown }
        | undefined
      if (phi) {
        const loc = Array.isArray(phi.loc) ? phi.loc : []
        refusal = {
          field: loc.length ? String(loc[loc.length - 1]) : '',
          rules: Array.isArray(phi.rules) ? phi.rules.map(String) : [],
        }
      }
    }
  } catch {
    /* non-JSON error body */
  }
  if (res.status === 403 && detail === 'mfa_required') window.dispatchEvent(new Event(MFA_REQUIRED_EVENT))
  // The sign-out reason, for the sign-in screen (auth/signedOutReason.ts).
  if (noteSignedOutReason(res.status, raw)) detail = signedOutSentence(res.status, raw) ?? detail
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
  const err = new ApiError(res.status, detail)
  if (refusal) err.refusal = refusal
  throw err
}

/** The answer itself, once it is a 2xx (anything else is raised). */
async function fetchOk(path: string, options: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (!res.ok) await raise(res)
  return res
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetchOk(path, options)
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

const send = <T,>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body !== undefined ? JSON.stringify(body) : undefined })

/** What the API said, word for word, when a new team's name was already an active team's. */
export const TEAM_NAME_TAKEN = 'A team with that name already exists.'

/**
 * `POST /teams`. The API answers an active team's name with 201, the stored
 * team and `X-Add-Result: existing` (a 409 there is flagged by ZAP rule
 * 10104). That answer is turned back into the 409
 * and sentence the screens already show, so nothing a Master sees changes and
 * the stored team is never taken for a new one. An older API's 409 comes
 * through `raise` unchanged.
 */
async function createTeam(body: { name: string; description?: string; ceiling: TeamCeiling }): Promise<Team> {
  const res = await fetchOk('/teams', { method: 'POST', body: JSON.stringify(body) })
  if (res.headers?.get(ADD_RESULT_HEADER) === 'existing') throw new ApiError(409, TEAM_NAME_TAKEN)
  return res.json() as Promise<Team>
}

const seg = encodeURIComponent

// --- Shapes (the API's team models) -----------------------------------------

export type TeamKind = 'team' | 'all_staff' | 'master_triage'

/** `MemberOut`: names only, never a mark. `granted_role`
 *  and `team_role` are labels ("Basic"), as `teams_access.label` writes them. */
export interface TeamMember {
  user_id: string
  name: string
  granted_role: string
  team_role: string | null
  is_lead: boolean
  can_work: boolean
  disabled: boolean
}

/** `TeamOut`. Everyone gets the first four fields; a Master gets the rest. */
export interface Team {
  id: string
  name: string
  kind: TeamKind
  takes_tickets: boolean
  ceiling?: TeamCeiling | null
  description?: string | null
  archived?: boolean | null
  members?: TeamMember[] | null
  /** People counted by what they act as, keyed by label ("Advanced"). */
  acting_counts?: Record<string, number> | null
  open_tickets?: number | null
  /** Ticket categories that land here (Master triage: its locked ones). */
  receives?: string[] | null
  has_lead?: boolean | null
  updated_at?: string | null
}

export interface PreviewPerson {
  user_id: string
  name: string
  team_role_before: string | null
  team_role_after: string | null
  acting_before: string
  acting_after: string
  /** Plain words, from the server's one fixed map. */
  loses: string[]
  gains: string[]
}

export interface PreviewTicket {
  ticket_id: string
  number: number | null
  holder_name: string
}

/** `CeilingPreviewOut`: computed, never written. */
export interface CeilingPreview {
  team_id: string
  team_name: string
  from_ceiling: TeamCeiling | null
  to_ceiling: TeamCeiling
  people: PreviewPerson[]
  leads_lost: PreviewPerson[]
  held_tickets: PreviewTicket[]
  open_tickets: number
  routes: string[]
  needs_destination: boolean
  preview_token: string
}

/** `RouteOut`: where each kind of ticket goes right now. */
export interface TicketRouteRow {
  category: string
  team_id: string | null
  team_name: string
  locked: boolean
  to_masters: boolean
}

/** `TicketSummaryOut`, the part the Master Dashboard's tickets card reads. */
export interface TicketSummary {
  for_me: number
  queues: { team_id: string; name: string; new: number }[]
  triage_new: number | null
  overdue: number | null
}

export interface TeamUpdate {
  name?: string
  description?: string
  ceiling?: TeamCeiling
  preview_token?: string
  destination_team_id?: string
}

// --- The routes ----------------------------------------------------------------

export const teamsApi = {
  listTeams: () => request<Team[]>('/teams'),
  teamMembers: (teamId: string) => request<TeamMember[]>(`/teams/${seg(teamId)}/members`),
  createTeam,
  updateTeam: (teamId: string, body: TeamUpdate) => send<Team>('PATCH', `/teams/${seg(teamId)}`, body),
  ceilingPreview: (teamId: string, ceiling: TeamCeiling) =>
    request<CeilingPreview>(`/teams/${seg(teamId)}/ceiling-preview?ceiling=${seg(ceiling)}`),
  archiveTeam: (teamId: string, destinationTeamId?: string) =>
    send<Team>('POST', `/teams/${seg(teamId)}/archive`, destinationTeamId ? { destination_team_id: destinationTeamId } : {}),
  putMember: (teamId: string, userId: string, isLead: boolean) =>
    send<TeamMember>('PUT', `/teams/${seg(teamId)}/members/${seg(userId)}`, { is_lead: isLead }),
  removeMember: (teamId: string, userId: string) =>
    send<void>('DELETE', `/teams/${seg(teamId)}/members/${seg(userId)}`),
  listRoutes: () => request<TicketRouteRow[]>('/ticket-routes'),
  putRoutes: (routes: Partial<Record<TicketCategory, string>>) => send<TicketRouteRow[]>('PUT', '/ticket-routes', routes),
  ticketSummary: () => request<TicketSummary>('/tickets/summary'),
}

// --- Labels --------------------------------------------------------------------

/**
 * A team's name for any screen: a cleared name prints as "Unnamed team
 * (name removed)". `lib/tickets.ts` re-exports this `teamLabel` rather than
 * keeping a second copy.
 */
export function teamLabel(name: string | null | undefined): string {
  return name && name.trim() ? name : 'Unnamed team (name removed)'
}

export const CEILINGS: readonly TeamCeiling[] = ['lite', 'staff', 'steward']

/** The ceiling pill: "Up to Basic". */
export const CEILING_LABEL: Record<TeamCeiling, string> = {
  lite: 'Up to Lite',
  staff: 'Up to Basic',
  steward: 'Up to Advanced',
}

/** One line per choice. */
export const CEILING_CHOICE: Record<TeamCeiling, string> = {
  lite: 'Lite: looks things up and raises tickets',
  staff: 'Basic: also answers tickets and suggests updates',
  steward: 'Advanced: also edits the directory and approves updates',
}

export const ROUTED_CATEGORIES = ['data_problem', 'question'] as const
export const LOCKED_CATEGORIES = ['access', 'bug', 'feature_request'] as const

/** What a team receives, in the raiser's words, short where a
 *  card lists several ("Receives: Wrong or missing directory info, Questions"). */
export const RECEIVES_LABEL: Record<string, string> = {
  data_problem: 'Wrong or missing directory info',
  question: 'Questions',
  access: "Can't get in or needs different access",
  bug: 'Something in the app is broken',
  feature_request: 'Ideas for the app',
}

/** The route pickers' names: "Questions go to". */
export const ROUTE_NOUN: Record<string, string> = {
  data_problem: 'Directory problems',
  question: 'Questions',
}

export function receivesText(categories: readonly string[] | null | undefined): string {
  return (categories ?? []).map((c) => RECEIVES_LABEL[c] ?? c).join(', ')
}

/** "2 Advanced · 5 Basic · 3 Lite", highest first, from `acting_counts`. */
export function actingCountsText(counts: Record<string, number> | null | undefined): string {
  const order = ['Master', 'Advanced', 'Basic', 'Lite']
  return order.filter((k) => (counts?.[k] ?? 0) > 0).map((k) => `${counts![k]} ${k}`).join(' · ')
}

/** "3 open tickets", "1 open ticket", "No open tickets". */
export function openTicketsText(n: number | null | undefined): string {
  const count = n ?? 0
  if (count === 0) return 'No open tickets'
  return `${count} open ticket${count === 1 ? '' : 's'}`
}

/** "one person", "four people"; capitalised at the start of a sentence. */
export function peopleCount(n: number, start = false): string {
  const text = `${spellCount(n)} ${n === 1 ? 'person' : 'people'}`
  return start ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/** A link into Master Settings > Teams, at a team's card, the people view or
 *  the routes. Only ids, never a name. */
export function teamsPageLink(section?: 'team' | 'people' | 'routes', teamId?: string): string {
  const base = '/master?tab=teams'
  if (section === 'team' && teamId) return `${base}#team-${teamId}`
  if (section === 'people') return `${base}#teams-people`
  if (section === 'routes') return `${base}#teams-routes`
  return base
}

export const TEAMS_SETUP_LINK = '/master?tab=teams&setup=1'

/** Where Master triage's tickets are, on the Tickets page. */
export const MASTER_TRIAGE_LINK = '/tickets?view=triage'

// --- What people act as, for display -------------------------------------------

const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }
const LABEL_TO_ROLE: Record<string, Role> = { Lite: 'lite', Basic: 'staff', Advanced: 'steward', Master: 'owner' }

export function roleFromLabel(label: string | null | undefined): Role | null {
  return label ? LABEL_TO_ROLE[label] ?? null : null
}

export function lowerRole(a: Role, b: Role): Role {
  return RANK[a] <= RANK[b] ? a : b
}

export function roleAtLeast(role: Role | null | undefined, floor: Role): boolean {
  return role != null && RANK[role] >= RANK[floor]
}

/** An active team people act through: kind team or all_staff, not archived. */
export function isWorkingTeam(t: Team): boolean {
  return (t.kind === 'team' || t.kind === 'all_staff') && !t.archived
}

/** Whether the clinic is on teams: any team or All staff row, archived or not
 *  (`teams_access.clinic_uses_teams`). A clinic that is not keeps granted roles. */
export function clinicUsesTeams(teams: readonly Team[]): boolean {
  return teams.some((t) => t.kind === 'team' || t.kind === 'all_staff')
}

export interface PersonOnTeams {
  /** Active working teams the person is on, in the page's order. */
  teams: Team[]
  acting: Role
  /** Why they act below their granted level ("Site A front desk goes up to
   *  Basic", "their teams go up to Basic", "on no team"); null when they don't. */
  reason: string | null
  /** A non-Master on no active team, in a clinic on teams: acts as Lite. */
  noTeam: boolean
  /** Their acting level would drop without All staff. */
  onlyViaAllStaff: boolean
}

function actingFrom(role: Role, ceilings: TeamCeiling[]): Role {
  if (ceilings.length === 0) return 'lite'
  const best = ceilings.reduce<Role>((acc, c) => (RANK[c] > RANK[acc] ? c : acc), 'lite')
  return lowerRole(role, best)
}

/**
 * What each person acts as, and why, from a Master's `GET /teams` (the same
 * rule the server derives). Display only: the server is the
 * control, and `/me` carries the signed-in person's own value.
 */
export function peopleOnTeams(users: readonly CurrentUser[], teams: readonly Team[]): Map<string, PersonOnTeams> {
  const usesTeams = clinicUsesTeams(teams)
  const working = teams.filter(isWorkingTeam)
  const out = new Map<string, PersonOnTeams>()
  for (const u of users) {
    const mine = working.filter((t) => (t.members ?? []).some((m) => m.user_id === u.id))
    if (u.role === 'owner' || !usesTeams) {
      out.set(u.id, { teams: mine, acting: u.role, reason: null, noTeam: false, onlyViaAllStaff: false })
      continue
    }
    const ceilings = mine.map((t) => t.ceiling).filter((c): c is TeamCeiling => Boolean(c))
    const acting = actingFrom(u.role, ceilings)
    const withoutAllStaff = actingFrom(
      u.role,
      mine.filter((t) => t.kind !== 'all_staff').map((t) => t.ceiling).filter((c): c is TeamCeiling => Boolean(c)),
    )
    let reason: string | null = null
    if (RANK[acting] < RANK[u.role]) {
      if (mine.length === 0) reason = 'on no team'
      else {
        const capping = mine.filter((t) => t.ceiling === acting)
        reason = mine.length === 1 && capping.length === 1
          ? `${teamLabel(capping[0].name)} goes up to ${ROLE_LABEL[acting]}`
          : `their teams go up to ${ROLE_LABEL[acting]}`
      }
    }
    out.set(u.id, {
      teams: mine,
      acting,
      reason,
      noTeam: mine.length === 0,
      onlyViaAllStaff: RANK[withoutAllStaff] < RANK[acting],
    })
  }
  return out
}

/** Teams a ticket may be sent to: Master triage, or an active team whose
 *  queue someone can work (the server refuses anything else, 409). */
export function destinationsFor(teams: readonly Team[], except?: string): Team[] {
  const triage = teams.filter((t) => t.kind === 'master_triage')
  const others = teams.filter((t) => t.kind !== 'master_triage' && t.id !== except && !t.archived && t.takes_tickets)
  return [...triage, ...others]
}
