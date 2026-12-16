import { supabase } from './supabase'
import { noteSignedOutReason, signedOutSentence } from '../auth/signedOutReason'
import { ApiError, MFA_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from './api'
import { contextRouteFor } from './ticketContextRoutes'
import type { AppNotification, TicketCategory } from './types'
import type { TechDetails } from './techDetails'

/**
 * The ticket routes, as the API serves them: its ticket routes and their
 * models, and the bell's reads of the notification routes.
 * Every shape below mirrors a response model of the API by name; nothing is
 * guessed.
 *
 * --- Why this file makes its own requests -----------------------------------
 *
 * `lib/api.ts` does not export its `request`; `lib/teamsApi.ts` repeats it
 * for the same reason. It sends the
 * clinic client's bearer, the server's `detail` read into the same `ApiError` (a
 * patient-information refusal keeps its `refusal`, so
 * `lib/phiGuard.refusalFromError` renders it inline), and the two window
 * events AuthProvider listens for.
 *
 * `ticketsApi` is one object, like `api` and `teamsApi`, so the `/ui-shell`
 * fixture (`dev/fixtureApi.ts`) can put its methods behind the same seam.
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

async function request<T>(path: string, options: RequestInit = {}): Promise<{ data: T; headers: Headers }> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) }
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (!res.ok) await raise(res)
  if (res.status === 204) return { data: undefined as T, headers: res.headers }
  return { data: (await res.json()) as T, headers: res.headers }
}

/** The background poll's header, as api.ts's BACKGROUND_HEADERS (kept here so a
 *  test that mocks ./api needs nothing new): not activity for the API's idle limit. */
const BACKGROUND_HEADERS: Readonly<Record<string, string>> = { 'X-RFX-Background': '1' }

const get = async <T,>(path: string) => (await request<T>(path)).data
const post = async <T,>(path: string, body?: unknown) =>
  (await request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined })).data

/** A ticket, team or user id as the server issues them. Anything else is
 *  refused here, before a path is built from it. */
const ID_RE = /^[A-Za-z0-9-]{1,64}$/
function id(value: string): string {
  if (!ID_RE.test(value)) throw new ApiError(404, 'Ticket not found')
  return value
}

// --- The number box -----------------------------------------------------------

/** What the number box accepts, trimmed: "#42" or "42", at most seven digits.
 *  The server's `q` carries the same pattern and answers 422 otherwise. */
export const TICKET_NUMBER_RE = /^#?\d{1,7}$/

/** The line under the number box for anything else; nothing is sent. */
export const NUMBER_BOX_HINT = 'Search takes a ticket number'

/** The digits of a ticket number, or null when the text is not one. */
export function ticketNumberOf(text: string): number | null {
  const t = text.trim()
  return TICKET_NUMBER_RE.test(t) ? Number(t.replace(/^#/, '')) : null
}

// --- Shapes (the API's ticket models) -------------------------------------------

/** `TicketState`: `waiting` is new ("Needs your reply"). */
export type TicketState = 'open' | 'in_progress' | 'waiting' | 'resolved'

export type TriageReason = 'belongs_to_other_team' | 'needs_master_decision' | 'might_be_app_problem'

export type TicketView = 'for_me' | 'raised' | 'team' | 'triage' | 'overdue' | 'all'

/** `AboutOut`: resolved for each viewer when read. `id` and the link are
 *  absent when the viewer may not open the item (`can_open` false). */
export interface TicketAbout {
  kind: 'office' | 'change_request' | string
  id: string | null
  label: string
  can_open: boolean
}

/** `TicketOut`: one list row. */
export interface TicketRow {
  id: string
  number: number | null
  category: TicketCategory
  category_label: string
  subject: string
  status: TicketState
  team_id: string | null
  team_name: string
  team_kind: 'team' | 'all_staff' | 'master_triage' | null
  team_archived: boolean
  user_id: string | null
  submitted_by: string
  raised_by_app: boolean
  holder_id: string | null
  holder_name: string
  escalated_at: string | null
  escalated_by: string
  message_count: number
  created_at: string | null
  updated_at: string | null
  resolved_at: string | null
  about: TicketAbout | null
  context_route: string
  /** `new_in_team`, `new_in_triage`, `no_progress`, `no_reply`, `moved_often`
   *  or `escalated_before_upgrade`, computed when read. */
  overdue_reason: string | null
}

/** `TicketMessageOut`. A note (`kind: 'note'`) reaches only those who work
 *  the ticket's queue; a cleared body is `''` with `removed` set. */
export interface TicketMessageRow {
  id: number
  kind: 'reply' | 'note'
  author_id: string | null
  author_name: string
  from_submitter: boolean
  body: string
  removed: boolean
  created_at: string | null
}

/** `TicketEventOut`: ids and allow-listed values; names resolved when read. */
export interface TicketEventRow {
  id: number
  type: string
  actor_kind: 'person' | 'system' | string
  actor_id: string | null
  actor_name: string
  from_team_id: string | null
  from_team_name: string | null
  to_team_id: string | null
  to_team_name: string | null
  subject_user_id: string | null
  subject_user_name: string
  from_value: string | null
  to_value: string | null
  created_at: string | null
}

/** The actions `TicketDetailOut.actions` may name. */
export type TicketAction =
  | 'reply' | 'note' | 'ask_raiser' | 'take' | 'resolve' | 'release' | 'assign' | 'move'
  | 'send_to_triage' | 'withdraw' | 'change_category'

/** `TicketDetailOut`: a ticket with its timeline and the caller's actions. */
export interface TicketFull extends TicketRow {
  messages: TicketMessageRow[]
  events: TicketEventRow[]
  actions: TicketAction[]
  notice: string
  /** The technical details note sent with the ticket; for its sender and the Masters only. */
  tech_details?: TechDetails | null
}

/** `TicketMovedOut`: a move or a send-up, which may take the ticket out of sight. */
export interface TicketMoved {
  id: string
  number: number | null
  team_id: string | null
  team_name: string
  status: TicketState
  can_still_read: boolean
  notice: string
}

/** `TicketSummaryOut`: the counts behind the menu badge and the views. */
export interface TicketSummary {
  for_me: number
  queues: { team_id: string; name: string; new: number }[]
  triage_new: number | null
  overdue: number | null
}

export interface TicketPageOut {
  rows: TicketRow[]
  total: number
}

export interface TicketListQuery {
  view: TicketView
  teamId?: string
  status?: TicketState
  category?: TicketCategory
  /** What the number box holds. Sent as `q` only when it is a ticket number;
   *  anything else throws `NUMBER_BOX_HINT` and nothing is sent. */
  number?: string
  page?: number
  limit?: number
}

export interface FileTicketInput {
  category: TicketCategory
  subject?: string
  body: string
  teamId?: string
  about?: { kind: 'office' | 'change_request'; id: string; version?: number }
  /** `location.pathname`; only its pattern is sent. */
  contextPath?: string
  /** The technical details note the form showed (lib/techDetails.ts). */
  techDetails?: TechDetails
}

// --- The bell -------------------------------------------------------------------

/** The bell reads the last 30 days, 100 rows a page (`MAX_LIMIT`). */
export const BELL_DAYS = 30
export const BELL_PAGE = 100

// --- The methods ---------------------------------------------------------------------

function listQuery(q: TicketListQuery): string {
  const params = new URLSearchParams()
  params.set('view', q.view)
  if (q.teamId) params.set('team_id', id(q.teamId))
  if (q.status) params.set('status', q.status)
  if (q.category) params.set('category', q.category)
  if (q.number !== undefined && q.number.trim() !== '') {
    const typed = q.number.trim()
    if (!TICKET_NUMBER_RE.test(typed)) throw new Error(NUMBER_BOX_HINT)
    params.set('q', typed)
  }
  if (q.page && q.page > 1) params.set('page', String(q.page))
  if (q.limit) params.set('limit', String(q.limit))
  return params.toString()
}

export const ticketsApi = {
  /** `background`: read by the notifications poll, so it carries the
   *  background header (not activity for the API's idle limit). */
  summary: (opts: { background?: boolean } = {}) =>
    opts.background
      ? request<TicketSummary>('/tickets/summary', { headers: BACKGROUND_HEADERS }).then((r) => r.data)
      : get<TicketSummary>('/tickets/summary'),

  list: async (q: TicketListQuery): Promise<TicketPageOut> => {
    const query = listQuery(q)
    const { data, headers } = await request<TicketRow[]>(`/tickets?${query}`)
    const total = headers.get('X-Total-Count')
    return { rows: data, total: total === null ? data.length : Number(total) }
  },

  get: async (ticketId: string) => get<TicketFull>(`/tickets/${id(ticketId)}`),

  file: (input: FileTicketInput) => {
    const body: Record<string, unknown> = {
      category: input.category,
      subject: input.subject ?? '',
      body: input.body,
    }
    if (input.teamId) body.team_id = input.teamId
    if (input.about) body.about = input.about
    body.context_route = input.contextPath ? contextRouteFor(input.contextPath) : ''
    if (input.techDetails) body.tech_details = input.techDetails
    return post<TicketFull>('/tickets', body)
  },

  message: async (ticketId: string, m: { body: string; kind?: 'reply' | 'note'; askRaiser?: boolean }) =>
    post<TicketFull>(`/tickets/${id(ticketId)}/messages`, {
      body: m.body, kind: m.kind ?? 'reply', ask_raiser: m.askRaiser ?? false,
    }),
  take: async (ticketId: string) => post<TicketFull>(`/tickets/${id(ticketId)}/take`),
  release: async (ticketId: string) => post<TicketFull>(`/tickets/${id(ticketId)}/release`),
  assign: async (ticketId: string, userId: string) =>
    post<TicketFull>(`/tickets/${id(ticketId)}/assign`, { user_id: userId }),
  move: async (ticketId: string, teamId: string, note = '') =>
    post<TicketMoved>(`/tickets/${id(ticketId)}/move`, { team_id: teamId, note }),
  sendToTriage: async (ticketId: string, s: { reason: TriageReason; suggestedTeamId?: string | null; note?: string }) =>
    post<TicketMoved>(`/tickets/${id(ticketId)}/send-to-triage`, {
      reason: s.reason, suggested_team_id: s.suggestedTeamId ?? null, note: s.note ?? '',
    }),
  resolve: async (ticketId: string, reply: string) => post<TicketFull>(`/tickets/${id(ticketId)}/resolve`, { reply }),
  withdraw: async (ticketId: string) => post<TicketFull>(`/tickets/${id(ticketId)}/withdraw`),
  setCategory: async (ticketId: string, category: TicketCategory) =>
    post<TicketFull>(`/tickets/${id(ticketId)}/category`, { category }),
  seen: async (ticketId: string) => post<void>(`/tickets/${id(ticketId)}/seen`),

  /** One page of the bell: read and unread, newest first, the last 30 days;
   *  `beforeId` pages on. */
  bell: (beforeId?: number) => {
    const params = new URLSearchParams({
      include_dismissed: 'true', since_days: String(BELL_DAYS), limit: String(BELL_PAGE),
    })
    if (beforeId !== undefined) params.set('before_id', String(beforeId))
    return get<AppNotification[]>(`/notifications?${params.toString()}`)
  },
  /** Mark several of the caller's own rows read (a folded toast, Mark all
   *  read); at most 100 at a time, as the route allows. */
  dismissMany: (ids: number[]) => post<AppNotification[]>('/notifications/dismiss-many', { ids: ids.slice(0, 100) }),
}
