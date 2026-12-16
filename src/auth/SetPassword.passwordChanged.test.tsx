/**
 * "Own password change tells the API". After a successful change of the person's own password the app calls
 * `POST /me/password-changed` (the API ends the person's other sessions and keeps this one); a failure of that
 * call is shown plainly. SESSION_PATH is that exact path. A failure of the call lets the person in, with the
 * plain message: the password did change, and blocking them on the card would strand them.
 *
 * Fictional values only.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import SetPassword from './SetPassword'
import { AuthContext, type AuthState } from './authContext'
import { takePasswordNotice } from './passwordChangeMessage'

const updateUser = vi.fn()
const getSession = vi.fn()
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      updateUser: (...args: unknown[]) => updateUser(...args),
      getSession: () => getSession(),
    },
  },
}))

const clearPasswordRecovery = vi.fn()
const STATE: AuthState = {
  session: { user: { id: 'u1' } } as AuthState['session'],
  profile: null,
  loading: false,
  unprovisioned: false,
  passwordRecovery: true,
  clearPasswordRecovery,
  setupLinkError: null,
  aal: { current: 'aal1', next: 'aal1' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

const API = 'http://api.test'
/** The password-changed route, exactly. */
const SESSION_PATH = /^\/me\/password-changed$/
const TOKEN = 'fictional-access-token'
const GOOD = 'long enough pass'

let fetchMock: ReturnType<typeof vi.fn>
let order: string[]

beforeEach(() => {
  takePasswordNotice()
  order = []
  getSession.mockResolvedValue({ data: { session: { access_token: TOKEN } } })
  updateUser.mockImplementation(async () => {
    order.push('updateUser')
    return { error: null }
  })
  clearPasswordRecovery.mockImplementation(() => {
    order.push('clearPasswordRecovery')
  })
  fetchMock = vi.fn(async (url: string) => {
    order.push(`fetch ${String(url)}`)
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function renderWith(state: Partial<AuthState> = {}) {
  return render(
    <AuthContext.Provider value={{ ...STATE, ...state }}>
      <SetPassword />
    </AuthContext.Provider>,
  )
}

function fill(a: string, b: string) {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: a } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: b } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
}

/** Every call the page sent to the API host that is a write to the password-changed route. */
function sessionCalls() {
  return fetchMock.mock.calls.filter(([url, init]) => {
    const u = String(url)
    const method = ((init as RequestInit | undefined)?.method ?? 'GET').toUpperCase()
    return u.startsWith(API) && method !== 'GET' && SESSION_PATH.test(u.slice(API.length))
  })
}

describe('a successful own password change tells the API', () => {
  it('calls the API once, as a write, after the sign-in service accepted the new password', async () => {
    renderWith()
    fill(GOOD, GOOD)
    await vi.waitFor(() => expect(sessionCalls()).toHaveLength(1))
    const [url, init] = sessionCalls()[0]
    expect(String(url).startsWith(API)).toBe(true)
    expect(((init as RequestInit).method ?? '').toUpperCase()).toMatch(/^(POST|PUT|PATCH|DELETE)$/)
    const updateAt = order.indexOf('updateUser')
    const callAt = order.findIndex((s) => s.startsWith('fetch '))
    expect(updateAt).toBeGreaterThanOrEqual(0)
    expect(callAt).toBeGreaterThan(updateAt)
  })

  it('carries the calling session\'s own token, so the API can keep that session', async () => {
    renderWith()
    fill(GOOD, GOOD)
    await vi.waitFor(() => expect(sessionCalls()).toHaveLength(1))
    const init = sessionCalls()[0][1] as RequestInit
    const headers = new Headers(init.headers as HeadersInit)
    expect(headers.get('Authorization')).toBe(`Bearer ${TOKEN}`)
  })

  it('never sends the new password (or the confirmation) to the API', async () => {
    renderWith()
    fill(GOOD, GOOD)
    await vi.waitFor(() => expect(sessionCalls()).toHaveLength(1))
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(url)).not.toContain(GOOD)
      expect(String((init as RequestInit | undefined)?.body ?? '')).not.toContain(GOOD)
    }
  })

  it('lets the app in only after the API answered', async () => {
    renderWith()
    fill(GOOD, GOOD)
    await vi.waitFor(() => expect(clearPasswordRecovery).toHaveBeenCalledTimes(1))
    const callAt = order.findIndex((s) => s.startsWith('fetch '))
    expect(callAt).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('clearPasswordRecovery')).toBeGreaterThan(callAt)
  })
})

describe('the API call is not made when nothing changed', () => {
  it('a mismatch sends nothing at all', async () => {
    renderWith()
    fill(GOOD, 'different pass!!')
    await screen.findByRole('alert')
    expect(updateUser).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a refusal by the sign-in service sends nothing to the API', async () => {
    updateUser.mockImplementationOnce(async () => ({ error: Object.assign(new Error('raw detail'), { code: 'weak_password' }) }))
    renderWith()
    fill(GOOD, GOOD)
    expect(await screen.findByRole('alert')).toHaveTextContent('Too short')
    expect(sessionCalls()).toHaveLength(0)
    expect(clearPasswordRecovery).not.toHaveBeenCalled()
  })
})

describe('a failure of the API call is shown plainly', () => {
  // The password did change, so the card shows no red error line for this
  // case. The standing toast (PasswordNotice, posted here) carries the one sentence to the next screen.
  it.each([
    ['a refusal', async () => new Response(JSON.stringify({ detail: 'internal raw detail 7731' }), { status: 500, headers: { 'Content-Type': 'application/json' } })],
    ['a network failure', async () => { throw new TypeError('Failed to fetch') }],
  ])('%s: no error line, the plain sentence is posted for the toast, no raw detail, and the person is let in', async (_name, answer) => {
    fetchMock.mockImplementation(answer as never)
    renderWith()
    fill(GOOD, GOOD)
    // The password did change, so the person is let in, and only once.
    await vi.waitFor(() => expect(clearPasswordRecovery).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelector('.error-line')).toBeNull()
    const notice = takePasswordNotice() ?? ''
    expect(notice.trim().length).toBeGreaterThan(20)
    expect(notice).not.toContain('raw detail')
    expect(notice).not.toContain('Failed to fetch')
    expect(notice).not.toContain('500')
  })

  it('the message says what is still true: the other devices may stay signed in', async () => {
    fetchMock.mockImplementation((async () => new Response('{}', { status: 500 })) as never)
    renderWith()
    fill(GOOD, GOOD)
    await vi.waitFor(() => expect(clearPasswordRecovery).toHaveBeenCalledTimes(1))
    expect(takePasswordNotice()).toMatch(/other (devices|sessions)|signed in elsewhere|other places/i)
  })
})
