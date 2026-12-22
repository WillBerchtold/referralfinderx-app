import { accessToken, signedInId } from '../auth/session'
import { pathSeg } from './apiPath'
import { noteSignedOutReason, signedOutSentence } from '../auth/signedOutReason'
import { noteRefusal } from '../auth/freshSignIn'
import type {
  AppNotification, ChangeRequest, CreatedUser, CurrentUser, CustomColumn,
  FilterCountRow, FilterCounts, FilterCountsQuery, InsurancePlan, LogsPage, PhiReviewPage,
  ChangeRequestPayload, HistoryFilters, HistoryPage, OfficeHistory,
  LocationMapping, Office, OfficeFilters, OfficeWriteBody, PlaceArea, PlaceAreaCreate, PlaceAreaUpdate, PlacesResponse, PersonalNote, PersonalNoteWithOffice, Provisioning, Role,
  SavedFilter, SavedFilterPayload, OfficeGroup, OfficeGroupPage, OfficePage, SimilarOffice,
  MapBox, NoMap, OfficePoint, OfficePointsPage,
  Snapshot, UiPrefs, UpdatedUser, ValueCount,
  QualityWorklists, WorklistSectionName, OfficeAgesPatch, TakeChoice,
  VocabularyMatch, VocabularySuggestKind, VocabularySuggestOut,
  TourStates,
} from './types'
import type {
  DirectoryEntry, DirectoryLoaders, GroupRecordData, LayerMatch, OfficeDirectoryData,
  PersonRecordData, PlaceRecordData, SameNamed, SearchTagOption,
} from './directory'
import { clearSearchReadCache } from './searchReadCache'
import { cachedCatalogRead, clearCatalogCache } from './catalogCache'
import type { AdditionRequest, InsurerLine, StandardNameMatch, StandardPlan } from './types'
import type { ListImportState, ListLoadBody, ListLoadResult, MapHome, MapPlaces, OfficePlace } from './types'

const API_URL = import.meta.env.VITE_API_URL as string

export class ApiError extends Error {
  status: number
  /**
   * Set only when the server refused a save because the text looked like
   * patient information (a 422 `detail[0].type === "phi_refused"`, from
   * the API's patient-information guard). `rules` are rule names only -- never the matched
   * text, which the server never sends back. `lib/phiGuard.refusalFromError`
   * reads this to render the refusal inline, in the same place a browser-side
   * refusal from `phiGuard.refuse` would have.
   */
  refusal?: { field: string; rules: string[] }
  /**
   * The server's refusal code, when it sent one beside its sentence, for code
   * to read; the message stays the sentence a screen shows.
   */
  code?: string
  /**
   * Set on a 400 `on_standard_list` from `POST /requests/addition` -- the sent names the
   * standard list already knows, as standard data (the name we use, its key and kind) and each one's place in the
   * request. The server never echoes the typed words.
   */
  onStandardList?: StandardNameMatch[]
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    if (code !== undefined) this.code = code
  }
}

function buildQuery(params: object): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      for (const v of value) q.append(key, String(v))
    } else {
      q.append(key, String(value))
    }
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

/**
 * Fired when the API refuses a call because the session has not cleared its
 * second factor. AuthProvider listens and re-reads the profile, which flips
 * Gate to the enrolment screen.
 *
 * This exists for one moment: an account that is already signed in when
 * MFA_ENFORCED is switched on. Its cached profile still says the second factor
 * is not required, so Gate has no reason to intervene, while every call it
 * makes now comes back 403 -- and the user watches pages fail with the word
 * "mfa_required" until their token happens to refresh, which at an hour's TTL
 * could be most of a shift. A window event rather than an import because this
 * module is deliberately not React-aware.
 */
export const MFA_REQUIRED_EVENT = 'rfx:mfa-required'

/**
 * The API refused a request for want of a usable session.
 *
 * Without a listener, a tab whose session has expired keeps asking:
 * /notifications every sixty seconds, each one refused, and the person is
 * never told to sign in again. Enough of those 401s trip the server's own
 * probe alarm, which reports them as an attack.
 *
 * A window event rather than an import, same as MFA_REQUIRED_EVENT above and
 * for the same reason: this module is deliberately not React-aware.
 */
export const SESSION_EXPIRED_EVENT = 'rfx:session-expired'

/**
 * A refusal code the server sends for a specific sentence rather than a raw
 * word, so a person reads a complete thought instead of a code.
 */
const REFUSAL_SENTENCES: Record<string, string> = {
  // A save naming a specialty that is not on the standard list.
  unknown_specialty: 'That specialty is not on the list. Pick one from the list, or ask for it to be added.',
  // A subspecialty off the list, and an insurer a steward hid for the clinic.
  unknown_subspecialty: 'That subspecialty is not on the list. Pick one from the list, or ask for it to be added.',
  hidden_plan: 'That insurer is hidden for your clinic. Show it again in Advanced settings to answer it.',
  // A requested name we already use (the picker reads the items, not this sentence).
  on_standard_list: 'We already use some of those names. Nothing was sent.',
  // Using a setup link with the clinic's own sign-in (OpenID Connect builds; the API's app/sign_in_links.py).
  link_not_valid: 'This setup link has been used, has expired or was replaced by a newer one. Ask a Master for a new link.',
  link_address_mismatch:
    "You signed in with a different account than the one this link was made for. Sign out of your organization's account and open the link again, or ask a Master.",
  identity_already_linked: "Your organization's account is already linked to another account here. Ask a Master.",
  account_not_available: 'This account is not available. Ask a Master.',
  no_passwords: "Passwords are not used here: you sign in with your organization's account.",
  recent_sign_in_required:
    'Changing your email address needs a recent sign-in. Select "Sign in again" under How you sign in, then change it within 10 minutes.',
  made_up_address:
    "This account's sign-in address is a made-up one, and nobody can sign in with it. Enter the person's work address with the new setup link.",
  auth_time_missing:
    "Your organization's sign-in did not say when you signed in, so it can't be used here. Ask the administrator of your organization's sign-in to add the auth_time claim to ReferralFinderX's access tokens (the setup guide's step 3).",
  // The API's refusals of a token from the clinic's own identity system (OpenID Connect builds).
  second_step_required: "Your organization's sign-in did not include its second step. Sign out, then sign in again and complete it. If you already completed it, ask the administrator of your organization's sign-in to check step 3 of the setup guide.",
  guest_account_refused: "Your organization's sign-in is a guest account, and guest accounts can't sign in here. Ask a Master.",
  sign_in_service_unreachable: 'The sign-in service could not be reached. Try again in a minute.',
}

/** The signed-in person's bearer, for every call that carries a session. */
async function authHeaders(): Promise<Record<string, string>> {
  const token = await accessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * The server's `detail` as something a person can read.
 *
 * Most refusals send a string. A 422 sends a *list* of Pydantic validation
 * errors instead. Put into an Error message unchecked, that shape reaches the
 * user as the words "[object Object]", which names neither the field nor the
 * problem. It happens, for example, when a client calls a route the deployed
 * server does not have yet: the path falls through to /offices/{office_id},
 * the id fails to parse, and the banner says nothing at all.
 */
function readDetail(detail: unknown): string | undefined {
  if (typeof detail === 'string') return REFUSAL_SENTENCES[detail] ?? detail
  // A refusal that names the field it is about: { code, field }, never the typed words.
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const { code, message } = detail as { code?: unknown; message?: unknown }
    // A refusal that carries its own sentence beside its code (the spreadsheet load's) shows that sentence.
    const own = typeof message === 'string' ? message : undefined
    return typeof code === 'string' ? (REFUSAL_SENTENCES[code] ?? own) : own
  }
  if (!Array.isArray(detail) || detail.length === 0) return undefined
  const parts = detail.map((item) => {
    if (typeof item === 'string') return item
    const e = item as { type?: unknown; msg?: unknown; loc?: unknown }
    const msg = typeof e.msg === 'string' ? e.msg : 'Invalid value'
    // A patient-information refusal is already a complete sentence ("Not
    // saved. This looks like ...") naming the field is redundant, and
    // prefixing "notes: " would read oddly in front of a full sentence.
    if (e.type === 'phi_refused') return msg
    // The same for a markup refusal (the API's markup_guard): its message is a whole sentence ("Names, web addresses
    // and phone numbers can't contain < or >."), never "body.website: ...".
    if (e.type === 'markup_refused') return msg
    // loc is ["query", "limit"] or ["path", "office_id"] -- the leading segment
    // says where it came from, and the rest names the field.
    const where = Array.isArray(e.loc) ? e.loc.slice(1).join('.') : ''
    return where ? `${where}: ${msg}` : msg
  })
  return [...new Set(parts)].join('; ')
}

/** The items of a 400 `on_standard_list`, kept only when each is well formed. */
export function standardNameMatches(detail: unknown): StandardNameMatch[] {
  const items = detail && typeof detail === 'object' ? (detail as { items?: unknown }).items : undefined
  if (!Array.isArray(items)) return []
  return items.flatMap((it) => {
    const i = it as Partial<StandardNameMatch> | null
    return i && typeof i.index === 'number' && typeof i.name === 'string' && i.name
      ? [{ index: i.index, name: i.name, key: String(i.key ?? ''), kind: String(i.kind ?? '') }]
      : []
  })
}

/** Turn a failed response into an ApiError, announcing the one status the app
 *  has to react to globally rather than locally. */
async function raise(res: Response): Promise<never> {
  // statusText is always the empty string over HTTP/2, which is what the API is
  // served over -- so without the status code the banner would be blank whenever
  // the body is not JSON (a proxy timeout, a gateway page). The code is not
  // friendly, but it is something to report and to search the logs for.
  let detail = res.statusText || `Request failed (${res.status})`
  let refusal: ApiError['refusal']
  let code: string | undefined
  let raw: unknown
  try {
    const body = await res.json()
    raw = body.detail
    detail = readDetail(body.detail) ?? detail
    const c = body.detail && !Array.isArray(body.detail) ? (body.detail as { code?: unknown }).code : undefined
    if (typeof c === 'string' && typeof body.detail === 'object') code = c
    if (Array.isArray(body.detail)) {
      const phi = body.detail.find(
        (d: unknown) => (d as { type?: unknown } | null)?.type === 'phi_refused',
      ) as { loc?: unknown; rules?: unknown } | undefined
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
  if (res.status === 403 && detail === 'mfa_required') {
    window.dispatchEvent(new Event(MFA_REQUIRED_EVENT))
  }
  // A newer sign-in on another device of the same kind ended this session; the reason is
  // kept for the sign-in screen before the event signs this tab out.
  if (noteSignedOutReason(res.status, raw)) detail = signedOutSentence(res.status, raw) ?? detail
  // An ended session (or a change that needs a recent sign-in): the next sign-in asks for a fresh one.
  noteRefusal(res.status, raw)
  if (res.status === 401) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
  }
  const err = new ApiError(res.status, detail, code)
  if (refusal) err.refusal = refusal
  if (code === 'on_standard_list') err.onStandardList = standardNameMatches(raw)
  throw err
}

/** Writes that change nothing Search reads: the account's own settings (the
 *  tour's place, appearance). */
const KEEPS_SEARCH_READS = /^\/me(\?|$)/

/** How long a read waits before its one retry when the server says it is busy:
 *  the server's Retry-After is always 1 second, but that header is not exposed
 *  across origins, so it is not read -- a second, plus a little random spread
 *  so a crowd of tabs does not come back in the same instant. */
const BUSY_RETRY_MS = 1_000
const BUSY_RETRY_SPREAD_MS = 250

/**
 * `fetch`, except that a read (GET) answered 503 -- the server is busy -- is
 * tried once more after about a second. A write is never repeated, and a
 * second 503 is the caller's to raise.
 */
async function fetchRetryingBusy(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init)
  if (res.status !== 503 || (init.method ?? 'GET') !== 'GET') return res
  await new Promise((r) => setTimeout(r, BUSY_RETRY_MS + Math.random() * BUSY_RETRY_SPREAD_MS))
  return fetch(url, init)
}

/** The send half of `request`: the write gate, the auth headers, the fetch,
 *  and the refusal path. Hands back the response for the caller to read. */
async function send(path: string, options: RequestInit = {}): Promise<Response> {
  const method = options.method ?? 'GET'
  // Any other write may change what a cached side read says (an office's
  // ages, a plan answer): drop them all, so none reads stale.
  if (method !== 'GET' && !KEEPS_SEARCH_READS.test(path)) {
    clearSearchReadCache()
    // A catalog edit, but also anything that can add a value or move a count
    // (an office saved with a new specialty, a bulk edit, an undo).
    clearCatalogCache()
  }
  const headers: Record<string, string> = {
    ...(await authHeaders()),
    ...(options.headers as Record<string, string> | undefined),
  }
  if (options.body) headers['Content-Type'] = 'application/json'

  const res = await fetchRetryingBusy(`${API_URL}${path}`, { ...options, headers })
  if (!res.ok) await raise(res)
  return res
}

/** What a background poll carries: not a person's activity for the API's idle
 *  limit. */
export const BACKGROUND_HEADERS: Readonly<Record<string, string>> = { 'X-RFX-Background': '1' }

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await send(path, options)
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

/**
 * What a catalog add answers: the row, plus whether it was just made, so the
 * screens can say "Already in your list" instead of "added". The API answers
 * a duplicate with 201 and the EXISTING row, like a new add (ZAP rule 10104
 * compares each replay's status with the first), and says which in the
 * `X-Add-Result` header (`created` or `existing`); an older API answers a
 * duplicate with 200. Both are read here.
 */
export interface Added<T> {
  item: T
  /** True for a new row; false when it was already there (201 + `existing`, or 200). */
  created: boolean
}

/** The response header an add answers with: `created` or `existing`. */
export const ADD_RESULT_HEADER = 'X-Add-Result'

/** A POST that keeps the status and the add header: `request()` drops both, and the adds need them. */
async function postWithStatus<T>(path: string, body?: unknown): Promise<Added<T>> {
  const res = await send(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined })
  const existing = res.headers?.get(ADD_RESULT_HEADER) === 'existing'
  return { item: (await res.json()) as T, created: res.status === 201 && !existing }
}

/**
 * Same contract as `request`, but hands back the headers too. Only endpoints
 * that report metadata out-of-band need it. Every caller sends GET, so the
 * calls-never-sent gate always evaluates as a read.
 */
async function requestWithHeaders<T>(path: string, signal?: AbortSignal): Promise<{ data: T; headers: Headers }> {
  const headers = await authHeaders()

  // `signal`: a search the person has moved on from is canceled rather
  // than left to hold a connection.
  const res = await fetchRetryingBusy(`${API_URL}${path}`, {
    headers, ...(signal ? { signal } : {}),
  })
  if (!res.ok) await raise(res)
  return { data: (await res.json()) as T, headers: res.headers }
}

/** A read the caller may cancel (an `AbortController`'s signal). */
export interface ReadOptions {
  signal?: AbortSignal
}

/** `api.listOfficePoints`'s answer while the organization's map switch is off (the route's 404). */
export const NO_MAP: NoMap = Object.freeze({ noMap: true as const })

/** Whether a pins answer is `NO_MAP`. */
export function isNoMap(answer: OfficePointsPage | NoMap): answer is NoMap {
  return (answer as NoMap).noMap === true
}

/** The office points read: cancelable, and optionally narrowed to a box. */
export interface PointsReadOptions extends ReadOptions {
  bbox?: MapBox
}

const get = <T,>(path: string) => request<T>(path)

/** Who the catalog lists are kept for: the signed-in user. Empty when nobody
 *  is signed in (then nothing is kept). Reads the local session only -- no
 *  network call. */
async function catalogScope(): Promise<string> {
  const id = await signedInId()
  return id ? `clinic|${id}` : ''
}

/** Options for a catalog list read. `fresh` skips the kept copy (and keeps the
 *  new answer): for the screens that exist to show the catalog itself. */
export interface CatalogReadOptions {
  fresh?: boolean
}

/**
 * `GET /specialties` row as the Advanced settings catalog reads it with
 * `include_reserved=true`: the same row, plus `reserved`. A reserved
 * name is one the switch file keeps out of search; the default read never
 * returns one, and the extra read is for Advanced and up only.
 */
export type CatalogValueCount = ValueCount & { reserved?: boolean }

/** The kinds of name the standard list holds, in its order. */
export const STANDARD_LIST_KINDS = ['specialty', 'subspecialty', 'service', 'condition', 'procedure', 'test'] as const
export type StandardListKind = (typeof STANDARD_LIST_KINDS)[number]

/** One `GET /vocabulary/library` row: a standard name, never a reserved one. `on_list` is true when the
 *  clinic already has it. `abbreviation` is the short form people type ("CHF"), `""` when it has none. */
export interface StandardListEntry {
  key: string
  name: string
  kind: StandardListKind
  abbreviation: string
  on_list: boolean
  /** The entry's other spellings and what its short form stands for (Gastroenterology: "GI", "Gastro"),
   *  standard data only; search matches them too. Absent from an older API. */
  also?: string[]
}

/** The `POST /vocabulary/library/add` answer: standard names only, and the Undo history entry it saved. */
export interface StandardAddResult {
  added: string[]
  already: string[]
  change_id: string | null
}

/** The library read as a list, whether the server answers a bare list or wraps it (`entries` or `items`). */
const libraryRows = (out: unknown): StandardListEntry[] => {
  const rows = Array.isArray(out)
    ? out
    : (out && typeof out === 'object'
      ? ((out as { entries?: unknown }).entries ?? (out as { items?: unknown }).items)
      : undefined)
  return Array.isArray(rows)
    ? (rows as StandardListEntry[]).map((r) => ({ ...r, abbreviation: r.abbreviation ?? '', on_list: r.on_list === true }))
    : []
}

/** `listSpecialties` options: `includeReserved` is the catalog upkeep screen's alone. */
export interface SpecialtyReadOptions extends CatalogReadOptions {
  includeReserved?: boolean
}

/** A catalog list, kept per account for five minutes (lib/catalogCache.ts). */
const getCatalog = <T,>(name: string, path: string, opts?: CatalogReadOptions) =>
  catalogScope().then((scope) => cachedCatalogRead(scope, name, () => get<T>(path), opts?.fresh))

/** A places answer with both parts always present (an older or partial
 *  answer never breaks the picker). */
const normalizePlaces = (r: Partial<PlacesResponse> | null | undefined): PlacesResponse => ({
  options: Array.isArray(r?.options) ? r.options : [],
  legacy: r?.legacy && typeof r.legacy === 'object' ? r.legacy : {},
})

/** A value list without blank names: an office whose cell is empty is not a
 *  value, and a nameless row would read as a bare count. */
const namedValues = <T extends ValueCount>(rows: T[]): T[] => rows.filter((r) => (r.value ?? '').trim() !== '')
const post = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined })
const patch = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined })
const put = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined })
const del = <T,>(path: string) => request<T>(path, { method: 'DELETE' })

/** The log filters as the API names them on the wire. The filter key stays
 *  `user_id`; the query parameter is `person` (a parameter named for a user
 *  or a session reads to a scanner as a credential to fuzz). */
function logQuery<F extends { user_id?: string }>(filters: F): Omit<F, 'user_id'> & { person?: string } {
  const { user_id, ...rest } = filters
  return { ...rest, person: user_id }
}

export const api = {
  /** Tell the API the person just changed their own password (no body; their token is the proof). */
  passwordChanged: (): Promise<unknown> => post<unknown>('/me/password-changed'),

  /**
   * Tell the API this sign-in is over, so it ends on the server and not only in this
   * browser. No body; the token is the proof. `signal` lets Sign out stop waiting for an API that does not answer.
   */
  signOutHere: (signal?: AbortSignal): Promise<unknown> => request<unknown>('/me/sign-out', { method: 'POST', signal }),

  /**
   * End every session of this account on the server, this one included (POST
   * /me/sign-out-everywhere). No body; the token is the proof. A refusal throws, so the app never reports a sign-out
   * that did not happen.
   */
  signOutEverywhere: (): Promise<unknown> => post<unknown>('/me/sign-out-everywhere'),

  /**
   * Use a setup link's single-use code (POST /auth/oidc/link, OpenID Connect builds only): links the identity just
   * signed in at the clinic's own identity system to the account the link was made for. A refusal throws with the
   * API's reason.
   */
  redeemSignInLink: (code: string) => post<{ username: string }>('/auth/oidc/link', { code }),

  /** The signed-in account. */
  me: () => get<CurrentUser>('/me'),

  // Offices
  /**
   * Returns the page plus the unpaginated total, so the UI can distinguish
   * "25 shown" from "25 of 318" and tell the user when a filter is too broad.
   * The total travels in a header rather than an envelope, which keeps the
   * response body a plain list for any other consumer.
   */
  listOffices: async (filters: OfficeFilters = {}, opts: ReadOptions = {}): Promise<OfficePage> => {
    const { data, headers } = await requestWithHeaders<Office[]>(`/offices${buildQuery(filters)}`, opts.signal)
    const header = headers.get('X-Total-Count')
    return { rows: data, total: header === null ? data.length : Number(header) }
  },
  /**
   * The same offices as listOffices, folded to one row per provider name.
   *
   * A separate route rather than a flag, because the shape of a row, the set of
   * sortable columns, and the unit of limit/offset/total all change together.
   * Each row carries its own offices, so opening one costs no further request.
   */
  listOfficeGroups: async (filters: OfficeFilters = {}): Promise<OfficeGroupPage> => {
    const { data, headers } = await requestWithHeaders<OfficeGroup[]>(`/offices/groups${buildQuery(filters)}`)
    const groups = headers.get('X-Total-Count')
    const sites = headers.get('X-Total-Site-Count')
    return {
      rows: data,
      total: groups === null ? data.length : Number(groups),
      // Falls back to the page's own sum rather than 0, so a missing header
      // (it has to be named in the API's expose_headers) understates the count
      // instead of claiming the directory is empty.
      siteTotal: sites === null
        ? data.reduce((n, g) => n + g.site_count, 0)
        : Number(sites),
    }
  },
  /**
   * The pins for the same search as `listOffices`: `GET /offices/points` with
   * the list's own query string (`buildQuery`), so the map can never show or
   * count an office the list would not. Pass the list's filters less its page
   * and order (`src/map/useMapPins.ts`): a map takes the whole filtered set, up
   * to the route's own ceiling of 1,000 pins. The body is `[{id, lat, lon}]`;
   * `X-Total-Count` is the list's total for the same filters and
   * `X-Unplaced-Count` how many of those have no point. `bbox` narrows the pins
   * to a box and leaves both counts alone. A 404 is the route's answer while
   * the organization's map switch is off: `NO_MAP`, never an error.
   */
  listOfficePoints: async (filters: OfficeFilters = {}, opts: PointsReadOptions = {}): Promise<OfficePointsPage | NoMap> => {
    const query = buildQuery(filters)
    const box = opts.bbox ? `bbox=${opts.bbox.join(',')}` : ''
    const path = `/offices/points${query}${box ? `${query ? '&' : '?'}${box}` : ''}`
    try {
      const { data, headers } = await requestWithHeaders<OfficePoint[]>(path, opts.signal)
      const total = headers.get('X-Total-Count')
      const unplaced = headers.get('X-Unplaced-Count')
      return {
        points: data,
        total: total === null ? data.length : Number(total),
        unplaced: unplaced === null ? 0 : Number(unplaced),
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return NO_MAP
      throw e
    }
  },
  getOffice: (id: number) => get<Office>(`/offices/${pathSeg(id)}`),
  /** Stamps "a human checked this today". Open to every role -- see the router. */
  verifyOffice: (id: number) => post<Office>(`/offices/${pathSeg(id)}/verify`),
  /**
   * Possible duplicates for a name being typed. Advisory -- never blocks.
   * The street goes along only when non-blank.
   */
  similarOffices: (name: string, addressLine = '') => {
    const street = addressLine.trim()
    return get<SimilarOffice[]>(
      `/offices/similar${buildQuery(street ? { name, address_line: street } : { name })}`,
    )
  },
  updateOffice: (id: number, patchBody: OfficeWriteBody) => patch<Office>(`/offices/${pathSeg(id)}`, patchBody),
  /**
   * The direct ages write: the same PATCH as `updateOffice`, typed for the
   * request shape of `age_ranges` (`AgeRangeIn`), which `Partial<Office>`
   * cannot carry -- the record's own `age_ranges` is the response shape.
   * Advanced and Master only (the route is steward+): the worklist's
   * one-tap presets.
   */
  updateOfficeAges: (id: number, body: OfficeAgesPatch) => patch<Office>(`/offices/${pathSeg(id)}`, body),

  // Change requests
  /** Every closed office with the detail of why and when. Steward+. */
  listClosedOffices: () => get<Office[]>('/offices/closed'),

  /**
   * Propose closing an office. Staff+ — it does not close anything, it queues a
   * request for a steward, exactly like a field correction.
   */
  proposeClosure: (officeId: number, body: { reason: string; closed_on?: string; notes?: string }) =>
    post<ChangeRequest>('/change-requests', {
      change_type: 'close_office',
      office_id: officeId,
      payload: { reason: body.reason, ...(body.closed_on ? { closed_on: body.closed_on } : {}),
                 ...(body.notes ? { notes: body.notes } : {}) },
      changes_summary: `Close office: ${body.reason}`,
    }),

  /** A steward cancels an approved closing still ahead
   *  (204; 404 when none). Nothing on the office changes: it stays open. */
  cancelScheduledClosure: (officeId: number) =>
    del<void>(`/offices/${pathSeg(officeId)}/scheduled-closure`),

  /** Submit a reopen request. Reviewed the same way, so a closure made in error is
   *  undone through the same trail that created it. */
  proposeReopen: (officeId: number, reason: string) =>
    post<ChangeRequest>('/change-requests', {
      change_type: 'reopen_office',
      office_id: officeId,
      payload: { reason },
      changes_summary: `Reopen office: ${reason}`,
    }),

  submitChangeRequest: (body: {
    change_type: 'update' | 'add_office' | 'add_offices' | 'bulk_update'
    office_id?: number
    office_ids?: number[]
    /**
     * `add_offices` carries its per-site list under `locations`; every other
     * value is a plain field, which is why this is not just Record<string,string>.
     */
    payload: ChangeRequestPayload
    changes_summary?: string
  }) => post<ChangeRequest>('/change-requests', body),
  listChangeRequests: (status = 'Pending') =>
    get<ChangeRequest[]>(`/change-requests${buildQuery({ status })}`),
  myChangeRequests: () => get<ChangeRequest[]>('/change-requests/mine'),
  /**
   * `remap` corrects payload values in place, so one typo doesn't bounce the
   * whole request: a reviewer's corrections of new values (the new-name review) --
   * never a checked value. `take`: per checked field,
   * `verified` (write the stored checked value) or `typed` (keep the
   * request's own); the server copies the value itself, so none is ever
   * sent. Each key travels only when it carries something.
   */
  approveChangeRequest: (
    id: string,
    remap: Record<string, string> = {},
    take: Record<string, TakeChoice> = {},
  ) =>
    post<ChangeRequest>(`/change-requests/${pathSeg(id)}/approve`, {
      ...(Object.keys(remap).length > 0 ? { remap } : {}),
      ...(Object.keys(take).length > 0 ? { take } : {}),
    }),
  /**
   * `reason` is optional and travels to the submitter's notification and the
   * audit record of the decision. Sent only when non-empty, so a bare reject
   * behaves exactly as it did before the field existed.
   */
  rejectChangeRequest: (id: string, reason = '') =>
    post<ChangeRequest>(`/change-requests/${pathSeg(id)}/reject`, reason.trim() ? { reason: reason.trim() } : undefined),

  // Directory history — the decided change trail. Steward+, read-only, and
  // deliberately not the activity log: /logs stays owner-only and carries staff
  // email addresses and a record of who viewed which provider.
  /** One office's trail, plus the verification and closure state it produced. */
  officeHistory: (officeId: number, params: { limit?: number; offset?: number } = {}) =>
    get<OfficeHistory>(`/offices/${pathSeg(officeId)}/history${buildQuery(params)}`),
  /** The org-wide changelog. `limit` is capped at 200 server-side. */
  directoryHistory: (filters: HistoryFilters = {}) =>
    get<HistoryPage>(`/history${buildQuery(filters)}`),

  // Catalog
  listInsurancePlans: (opts?: CatalogReadOptions) => getCatalog<InsurancePlan[]>('insurance-plans', '/catalog/insurance-plans', opts),
  // Insurers from the standard list. The
  // steward's read with hidden plans is the Insurance tab's own, never kept.
  listInsurancePlansAll: () => get<StandardPlan[]>('/catalog/insurance-plans?all=1'),
  listInsurers: () => get<InsurerLine[]>('/catalog/insurers'),
  addInsurerLine: (ref_id: string) => postWithStatus<StandardPlan>('/catalog/insurance-plans', { ref_id }),
  setInsurancePlanHidden: (id: number, hidden: boolean) =>
    patch<StandardPlan>(`/catalog/insurance-plans/${pathSeg(id)}`, { hidden }),
  /** A ticket for the clinic's Masters, with its kind; steward and above. */
  requestAddition: (body: AdditionRequest) => post<unknown>('/requests/addition', body),

  listCustomColumns: () => get<CustomColumn[]>('/catalog/custom-columns'),
  addCustomColumn: (name: string) => postWithStatus<CustomColumn>('/catalog/custom-columns', { name }),
  removeCustomColumn: (id: number) => del(`/catalog/custom-columns/${pathSeg(id)}`),

  listLocations: (opts?: CatalogReadOptions) => getCatalog<LocationMapping[]>('locations', '/catalog/locations', opts),
  /**
   * The "Town or county" picker's options as typed ids, with counts. With
   * `legacy`, also how each old text value maps to ids
   * (`?legacy=a&legacy=b`) -- that read is never cached.
   * `scope: 'reference'` is the office forms' list instead --
   * the official towns and their other names in the clinic's states, so a
   * new office can be filed anywhere in them (cached under its own name).
   */
  listPlaces: (opts?: CatalogReadOptions & { legacy?: string[]; scope?: 'reference' }) => {
    if (opts?.scope === 'reference') {
      return getCatalog<PlacesResponse>('places-reference', '/catalog/places?scope=reference', opts).then(normalizePlaces)
    }
    const legacy = (opts?.legacy ?? []).filter((t) => t.trim() !== '')
    if (legacy.length) return get<PlacesResponse>(`/catalog/places${buildQuery({ legacy })}`).then(normalizePlaces)
    return getCatalog<PlacesResponse>('places', '/catalog/places', opts).then(normalizePlaces)
  },
  /**
   * The clinic's own areas (`/catalog/areas`, steward and above): each with
   * its towns. A write names towns by typed id; `towns` on an update replaces
   * the list. 409 when another area has the name, 422 for a blank or
   * over-long one.
   */
  listAreas: (opts?: CatalogReadOptions) => getCatalog<PlaceArea[]>('areas', '/catalog/areas', opts),
  createArea: (body: PlaceAreaCreate) => post<PlaceArea>('/catalog/areas', body),
  updateArea: (areaId: number, body: PlaceAreaUpdate) => patch<PlaceArea>(`/catalog/areas/${pathSeg(areaId)}`, body),
  deleteArea: (areaId: number) => del<void>(`/catalog/areas/${pathSeg(areaId)}`),

  // Specialties / subspecialties
  listSpecialties: (opts?: SpecialtyReadOptions): Promise<CatalogValueCount[]> =>
    // The catalog screen asks for the reserved names too (Advanced and
    // up; the API answers 403 to anyone below). Its own cache name, so the
    // list every other screen keeps never gains a reserved row.
    (opts?.includeReserved
      ? getCatalog<CatalogValueCount[]>('specialties-reserved', '/specialties?include_reserved=true', opts)
      : getCatalog<CatalogValueCount[]>('specialties', '/specialties', opts)
    ).then(namedValues),
  /** `same_named`: what else carries the name. */
  specialtyAffected: (value: string) =>
    get<SpecialtyAffectedOut>(`/specialties/${encodeURIComponent(value)}/affected`),

  listSubspecialties: (opts?: CatalogReadOptions) =>
    getCatalog<ValueCount[]>('subspecialties', '/subspecialties', opts).then(namedValues),
  /**
   * The Tags options for search: one fetch,
   * narrowed locally by type. Its own catalog cache key (`search-tags`),
   * beside `subspecialties`.
   */
  listSearchTags: (opts?: CatalogReadOptions) =>
    getCatalog<SearchTagOption[]>('search-tags', '/subspecialties?scope=search', opts),
  /**
   * "The name we use" suggestions: the exact
   * entry the typed text names (if any) comes first, inside the limit.
   */
  suggestVocabulary: (kind: VocabularySuggestKind, q: string, limit = 8): Promise<VocabularyMatch[]> =>
    get<VocabularySuggestOut>(`/vocabulary/suggest${buildQuery({ kind, q, limit })}`).then(
      (out) => out.matches,
    ),
  /**
   * The whole standard list (Advanced and up), each name marked as on the clinic's list
   * or not. Not kept: `on_list` changes with every add. A held clinic is answered 409 `standard_list_unavailable`.
   */
  listStandardList: (kind?: StandardListKind): Promise<StandardListEntry[]> =>
    get<unknown>(`/vocabulary/library${buildQuery({ kind })}`).then(libraryRows),
  /**
   * Adds 1 to 50 standard names to the clinic's list at once, all or nothing, as one Undo
   * history entry. A batch naming anything off the standard list is refused whole (400 `not_on_standard_list`).
   */
  addStandardNames: (keys: string[]) => post<StandardAddResult>('/vocabulary/library/add', { keys }),
  subspecialtyAffected: (value: string) =>
    get<{ count: number; offices: { id: number; provider_name: string }[] }>(
      `/subspecialties/${encodeURIComponent(value)}/affected`,
    ),

  qualityReport: () =>
    get<{
      near_duplicate_specialties: [string, string, number][]
      near_duplicate_subspecialties: [string, string, number][]
      /** Open offices with no town filed. */
      offices_without_town: { office_id: number; provider_name: string; location: string }[]
    }>('/quality-report'),

  /** The stewardship worklists: offices with no town, offices
   *  whose town text didn't match the vocabulary, and open offices with no
   *  insurance recorded. `section` pages one list; the other two still report
   *  their `total` so the summary cards can show a count without fetching rows. */
  qualityWorklists: (section?: WorklistSectionName, limit = 25, offset = 0) =>
    get<QualityWorklists>(`/quality/worklists${buildQuery({ section, limit, offset })}`),

  // A Master's own spreadsheet of offices: what the clinic has, what a load would do, and the load.
  listImportState: () => get<ListImportState>('/list-import'),
  previewList: (body: ListLoadBody) => post<ListLoadResult>('/list-import/preview', body),
  applyList: (body: ListLoadBody) => post<ListLoadResult>('/list-import/apply', body),
  /** The clinic's whole list as a CSV file the load above reads again. A POST: the server records each download. */
  exportList: async () => {
    const headers = await authHeaders()
    const res = await fetch(`${API_URL}/list-export`, { method: 'POST', headers })
    // A server from before this download has no such page.
    if (res.status === 404) throw new ApiError(404, 'Your clinic’s ReferralFinderX server needs an update before it can send the list.')
    if (!res.ok) throw new ApiError(res.status, 'Could not download the list. Try again in a minute.')
    return res.blob()
  },

  // The map's switch in Master settings: how many offices are on the map, and turning it on or off.
  mapPlaces: () => get<MapPlaces>('/map/places'),
  mapSwitch: (on: boolean) => put<MapPlaces>('/map/switch', { on }),
  /**
   * Where the search map opens before any search: the box around the
   * clinic's own placed offices (`GET /offices/home`), or null when none is
   * placed, the map is off (404) or the read fails: the map then opens on
   * the whole country, as it did before.
   */
  officeHome: async (opts: ReadOptions = {}): Promise<MapHome['bounds']> => {
    try {
      const { data } = await requestWithHeaders<MapHome>('/offices/home', opts.signal)
      return data.bounds ?? null
    } catch {
      return null
    }
  },
  officePlace: (id: number) => get<OfficePlace>(`/offices/${id}/place`),
  placeOffice: (id: number, body: { lat: number; lon: number } | { use_suggestion: true }) =>
    put<OfficePlace>(`/offices/${id}/place`, body),
  removeOfficePlace: (id: number) => del<OfficePlace>(`/offices/${id}/place`),
  undoOfficePlace: (id: number) => post<OfficePlace>(`/offices/${id}/place/undo`),
  keepOfficePlace: (id: number) => post<OfficePlace>(`/offices/${id}/place/keep`),

  // Snapshots
  listSnapshots: () => get<Snapshot[]>('/snapshots'),
  restoreSnapshot: (id: string) =>
    post<{ restored_from: string; safety_snapshot_id: string }>(`/snapshots/${pathSeg(id)}/restore`),

  // Notes
  getNotes: (officeId: number) => get<PersonalNote[]>(`/notes/${pathSeg(officeId)}`),
  addNote: (officeId: number, text: string) => post<PersonalNote>(`/notes/${pathSeg(officeId)}`, { text }),
  /** Every note the signed-in user has written, with the office it belongs to. */
  listMyNotes: () => get<PersonalNoteWithOffice[]>('/notes'),
  /**
   * Note-level operations live under `/item/` because `/notes/{office_id}` was
   * already an integer path parameter — without the segment, the same position
   * would mean an office under GET and a note under PATCH.
   */
  updateNote: (noteId: number, text: string) => patch<PersonalNote>(`/notes/item/${pathSeg(noteId)}`, { text }),
  deleteNote: (noteId: number) => del(`/notes/item/${pathSeg(noteId)}`),

  // Master Settings: users
  listUsers: () => get<CurrentUser[]>('/users'),
  createUser: (body: { username: string; email?: string; display_name?: string; role: Role; provisioning?: Provisioning }) =>
    post<CreatedUser>('/users', body),
  /** `username` renames the account. For anyone signing in by username that
   * also moves their sign-in name — the response says which, so ask before
   * sending it. */
  updateUser: (id: string, body: { username?: string; display_name?: string; role?: Role; disabled?: boolean }) =>
    patch<UpdatedUser>(`/users/${pathSeg(id)}`, body),
  deleteUser: (id: string) => del(`/users/${pathSeg(id)}`),
  /** Ends every session this account has open. The access token is a stateless
   * JWT with an hour's life, so signing out client-side leaves the token already
   * in the browser working until it expires; this refuses it on the next call. */
  signOutUserEverywhere: (id: string) => post<CurrentUser>(`/users/${pathSeg(id)}/sign-out-everywhere`, {}),
  /** Break-glass for a lost or replaced phone. Supabase TOTP issues no recovery
   * codes, so without this the person is locked out permanently. Also revokes
   * their sessions — removing the factor lowers what it takes to hold the
   * account, so sessions established under the stronger requirement must not
   * outlive it. */
  resetUserMfa: (id: string) => post<CurrentUser>(`/users/${pathSeg(id)}/mfa/reset`, {}),
  /** `email` (setup links only): the person's work address, replacing the account's sign-in address. */
  resetUserPassword: (id: string, provisioning: Provisioning = 'password', email?: string) =>
    post<{ temporary_password: string | null; setup_link: string | null; email_sent: boolean | null }>(
      `/users/${pathSeg(id)}/reset-password`, email ? { provisioning, email } : { provisioning }),

  // Training.
  /** Layer 1: every person of the clinic with their tour state (self-reported). */
  trainingTours: () => get<TourStates>('/training/tours'),

  // Sign-in support (pre-auth)
  /** The address to hand Supabase for what the person typed. Unauthenticated
   * by design -- it serves the sign-in form -- and its answers are uniform,
   * so nothing about account existence can be read from it. Only worth a
   * round trip for identifiers with an "@": usernames resolve locally. */
  /** One fixed shape: the account's stored sign-in address for a known contact
   * email, else null (never any of the input). Login.tsx uses the typed
   * address on null. */
  signInAddress: (identifier: string) => post<{ sign_in: string | null }>('/sign-in-address', { identifier }),

  /**
   * Self-service password reset (POST /auth/forgot-password). Public, and
   * its answer never says whether the account exists: every accepted
   * request gets 202 and the same sentence. The server mails a one-time
   * recovery link only to an eligible account's own contact email.
   */
  forgotPassword: (identifier: string, captchaToken: string) =>
    post<{ message: string }>('/auth/forgot-password', { identifier, captcha_token: captchaToken }),

  // Self-service account
  updateMe: (body: {
    display_name?: string; email?: string; tutorial_dismissed?: boolean
    /** null explicitly clears saved preferences; omitted leaves them alone. */
    ui_prefs?: UiPrefs | null
  }, opts: { signal?: AbortSignal } = {}) =>
    // `signal`: the reminder cancels its own save when the person
    // signs out while it is on its way.
    opts.signal
      ? request<CurrentUser>('/me', { method: 'PATCH', body: JSON.stringify(body), signal: opts.signal })
      : patch<CurrentUser>('/me', body),

  // Master Settings: logs
  listLogs: (filters: { event_type?: string; user_id?: string; days?: number; limit?: number; offset?: number } = {}) =>
    get<LogsPage>(`/logs${buildQuery(logQuery(filters))}`),
  listEventTypes: () => get<string[]>('/logs/event-types'),
  /**
   * The log as CSV. A POST: the export writes its own audit row, so it is
   * not a read. The filters travel as the query string.
   */
  exportLogsUrl: async (filters: { event_type?: string; user_id?: string; days?: number } = {}) => {
    const path = `/logs/export${buildQuery(logQuery(filters))}`
    const headers = await authHeaders()
    const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers })
    if (!res.ok) throw new ApiError(res.status, 'Could not export the log. Try again.')
    return res.blob()
  },

  // Master Settings: PHI review. The scan runs when this is called -- there is
  // no stored flag and no background job, so a reload is a fresh check.
  phiReview: (filters: { kind?: string; limit?: number; offset?: number } = {}) =>
    get<PhiReviewPage>(`/phi-review${buildQuery(filters)}`),

  // Search: saved filter combinations
  listSavedFilters: () => get<SavedFilter[]>('/saved-filters'),
  saveFilter: (name: string, filters: SavedFilterPayload) =>
    post<SavedFilter>('/saved-filters', { name, filters }),
  /**
   * Rename, redefine, or both — the two are independent. Renaming by POSTing
   * the same name back would overwrite what the filter matches as a side
   * effect, so a typo in a name would be uncorrectable.
   */
  updateSavedFilter: (id: number, body: { name?: string; filters?: SavedFilterPayload }) =>
    patch<SavedFilter>(`/saved-filters/${pathSeg(id)}`, body),
  deleteSavedFilter: (id: number) => del(`/saved-filters/${pathSeg(id)}`),

  // Completion notifications
  /**
   * Undismissed only, newest first. NotificationsProvider polls this; the
   * server caps the count, so there is no paging to do here.
   */
  /** `background`: the provider's once-a-minute poll. It carries
   *  `X-RFX-Background: 1`, which the API checks like any request but does
   *  not count as activity, so the server's 60-minute idle sign-out still
   *  ends a tab nobody touches (the API's session limits). */
  listNotifications: (opts: { background?: boolean } = {}) =>
    request<AppNotification[]>('/notifications', opts.background ? { headers: BACKGROUND_HEADERS } : {}),
  /**
   * Idempotent server-side, which is what makes an optimistic dismiss safe: a
   * repeated click or a retry after a dropped connection is a no-op rather than
   * an error, and the original timestamp is kept.
   */
  dismissNotification: (id: number) => post<AppNotification>(`/notifications/${pathSeg(id)}/dismiss`),

  // ─── The directory reads ───────────────────────────────────────────────────
  // Six GETs, every one behind `require_verified_user`. Named as
  // `dev/directoryFixture.ts` names its stand-ins, so `/ui-shell` swaps each
  // onto the same key.
  /**
   * `GET /directory/search`: the Organizations view's tree for one page.
   * `total` counts entries (`X-Total-Count`); `siteTotal` counts matched
   * offices (`X-Total-Site-Count`), the same number `/offices` reports. The
   * route takes the office query plus `limit` (1-200) and `offset`, and no
   * sort: entries order by match tier, then name.
   */
  directorySearch: async (filters: OfficeFilters = {}, opts: ReadOptions = {}): Promise<DirectoryPage> => {
    const { data, headers } = await requestWithHeaders<DirectoryEntry[]>(
      `/directory/search${buildQuery(withoutKeys(filters, ['sort', 'direction']))}`,
      opts.signal,
    )
    const entries = headers.get('X-Total-Count')
    const sites = headers.get('X-Total-Site-Count')
    return {
      rows: data,
      total: entries === null ? data.length : Number(entries),
      siteTotal: sites === null
        ? data.reduce((n, e) => n + e.office_matches, 0)
        : Number(sites),
    }
  },
  /**
   * `GET /directory/layer-matches`: the places, practices
   * and organizations whose own label stands for the specialty. Always page
   * 1 at the route's ceiling of 50 -- the block sits above page 1 of the
   * office rows and stays the same on every later page, so the
   * office page's own `limit` and `offset` never reach it.
   */
  directoryLayerMatches: async (filters: OfficeFilters = {}, opts: ReadOptions = {}): Promise<LayerMatchPage> => {
    const query = withoutKeys(filters, ['sort', 'direction', 'limit', 'offset'])
    const { data, headers } = await requestWithHeaders<LayerMatch[]>(
      `/directory/layer-matches${buildQuery({ ...query, limit: LAYER_MATCH_LIMIT })}`,
      opts.signal,
    )
    const total = headers.get('X-Total-Count')
    return { rows: data, total: total === null ? data.length : Number(total) }
  },
  /**
   * `GET /directory/filter-counts`: what the empty
   * directory holds, for Search's start page only. Counts, never rows. Sent
   * with the page's standing toggles (Taking, "or not recorded", Include
   * closed; never a criterion), so each count is the one-criterion search
   * its option opens. The answer is read loosely (`filterCountsOf`):
   * a missing list reads as no counts for that picker, never as zero.
   */
  directoryFilterCounts: async (query: FilterCountsQuery = {}, opts: ReadOptions = {}): Promise<FilterCounts> => {
    const { data } = await requestWithHeaders<unknown>(
      `/directory/filter-counts${buildQuery({
        new_patients: query.new_patients ? true : undefined,
        show_unknown: query.show_unknown === undefined ? undefined : query.show_unknown,
        include_closed: query.include_closed ? true : undefined,
      })}`,
      opts.signal,
    )
    return filterCountsOf(data)
  },
  getDirectoryGroup: (id: number) => directoryRecord<GroupRecordData>('groups', id),
  getDirectoryPlace: (id: number) => directoryRecord<PlaceRecordData>('places', id),
  getDirectoryPerson: (id: number) => directoryRecord<PersonRecordData>('people', id),
  /** The links, people, contact lines and inherited tags of one office, for
   *  the office record's section. */
  getDirectoryOffice: (id: number) => directoryRecord<OfficeDirectoryData>('offices', id),
}

/** One page of the Organizations view (`api.directorySearch`). */
export interface DirectoryPage {
  rows: DirectoryEntry[]
  total: number
  siteTotal: number
}

/** The layer block's results (`api.directoryLayerMatches`). */
export interface LayerMatchPage {
  rows: LayerMatch[]
  total: number
}

/** A count the answer may carry, or null when it carries none. */
function countOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
}

/** One picker's rows: `{value|name, count, id?}`, anything else dropped. */
function countRowsOf(value: unknown): FilterCountRow[] {
  if (!Array.isArray(value)) return []
  const rows: FilterCountRow[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const name = typeof r.value === 'string' ? r.value : typeof r.name === 'string' ? r.name : ''
    const count = countOf(r.count)
    if (!name || count === null) continue
    rows.push({ value: name, count, id: typeof r.id === 'number' ? r.id : null })
  }
  return rows
}

/**
 * The filter-counts answer as the page reads it. A list or a chip count the
 * answer leaves out reads as `[]` or -1 (no count drawn), never as zero, so
 * an older API (or a partial answer) never prints "· 0 offices".
 */
export function filterCountsOf(data: unknown): FilterCounts {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  return {
    insurances: countRowsOf(d.insurances ?? d.insurance ?? d.insurance_plans),
    towns: countRowsOf(d.towns),
    counties: countRowsOf(d.counties ?? d.regions),
    specialties: countRowsOf(d.specialties),
    new_patients: countOf(d.new_patients) ?? -1,
    new_patients_taking: countOf(d.new_patients_taking) ?? -1,
    spanish: countOf(d.spanish) ?? -1,
    include_closed: countOf(d.include_closed ?? d.closed) ?? -1,
  }
}

/** The office query less the keys a directory route does not take. */
function withoutKeys(filters: OfficeFilters, keys: (keyof OfficeFilters)[]): OfficeFilters {
  const query: OfficeFilters = { ...filters }
  for (const key of keys) delete query[key]
  return query
}

/** The route's own ceiling (the API's directory route allows at most 50). */
const LAYER_MATCH_LIMIT = 50

/**
 * A record read by id. A path id that is not a positive whole number never
 * leaves the browser (as in `OfficeDetail.tsx`): the route would answer 422, and a hand-edited address must not
 * reach the server as `/directory/people/1.5` or `/directory/groups/NaN`.
 */
function directoryRecord<T>(segment: 'groups' | 'places' | 'people' | 'offices', id: number): Promise<T> {
  if (!Number.isSafeInteger(id) || id <= 0) {
    return Promise.reject(new ApiError(400, 'That link is not a record id.'))
  }
  return get<T>(`/directory/${pathSeg(segment)}/${pathSeg(id)}`)
}

/**
 * `DirectoryLoaders` (`lib/directory.ts`) over `api`, for
 * `DirectoryRecordPage` and `DirectoryRecordPanel`. Each call reads `api` at
 * call time rather than capturing the method, so `/ui-shell`'s fixture swap
 * (`Object.assign(api, ...)`) reaches it, and the object itself never
 * changes identity -- the panel's load effect depends on it.
 */
export const directoryApiLoaders: DirectoryLoaders = {
  loadGroup: (id) => api.getDirectoryGroup(id),
  loadPlace: (id) => api.getDirectoryPlace(id),
  loadPerson: (id) => api.getDirectoryPerson(id),
}

/** `GET /specialties/{value}/affected`: today's count and
 *  offices, plus `same_named` -- the labels, the same-named subspecialty, the
 *  reviewed-list names and the scoped subspecialties that carry the name.
 *  `same_named` is absent on the Subspecialties tab's own preview. */
export interface SpecialtyAffectedOut {
  count: number
  offices: { id: number; provider_name: string }[]
  same_named?: SameNamed
}
