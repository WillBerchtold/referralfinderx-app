import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The ticket routes, as the API serves them (its ticket
 * and notification routes and their models): exact
 * paths, methods and bodies; `q` only ever a ticket number (the first line
 * of defense); and the server's
 * refusal kept on the error so it renders inline.
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }))

import { ApiError } from './api'
import { NUMBER_BOX_HINT, ticketsApi } from './ticketsApi'

const fetchSpy = vi.fn()

function answer(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', ...headers },
  }))
}

beforeEach(() => {
  fetchSpy.mockReset()
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => vi.unstubAllGlobals())

function lastCall(): { path: string; method: string; body: unknown; auth: string | undefined } {
  const [url, init] = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1] as [string, RequestInit]
  const headers = (init.headers ?? {}) as Record<string, string>
  return {
    path: url.replace(/^.*?(\/(?:tickets|notifications)\b)/, '$1'),
    method: init.method ?? 'GET',
    body: init.body ? JSON.parse(String(init.body)) : undefined,
    auth: headers.Authorization,
  }
}

const T = '3f9c2a10-0000-4000-8000-000000000001'

describe('ticketsApi: reads', () => {
  it('lists a view with its filters, reading X-Total-Count', async () => {
    fetchSpy.mockReturnValueOnce(answer(200, [], { 'X-Total-Count': '7' }))
    const page = await ticketsApi.list({ view: 'team', teamId: 'team-9', status: 'open', category: 'data_problem', page: 2 })
    expect(page).toEqual({ rows: [], total: 7 })
    expect(lastCall()).toMatchObject({
      path: '/tickets?view=team&team_id=team-9&status=open&category=data_problem&page=2', method: 'GET', auth: 'Bearer tok',
    })
  })

  it('sends a ticket number as q, encoded (#42 is q=%2342)', async () => {
    fetchSpy.mockReturnValueOnce(answer(200, [], { 'X-Total-Count': '0' }))
    await ticketsApi.list({ view: 'for_me', number: '#42' })
    expect(lastCall().path).toBe('/tickets?view=for_me&q=%2342')
  })

  it('never sends words as q: anything but a ticket number throws before any request', async () => {
    for (const typed of ['Smith', 'Smith 42', '#42a', '12345678']) {
      await expect(ticketsApi.list({ view: 'for_me', number: typed })).rejects.toThrow(NUMBER_BOX_HINT)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('reads the summary, one ticket and the bell page', async () => {
    fetchSpy.mockImplementation(() => answer(200, { for_me: 0, queues: [] }))
    await ticketsApi.summary()
    expect(lastCall().path).toBe('/tickets/summary')
    await ticketsApi.get(T)
    expect(lastCall().path).toBe(`/tickets/${T}`)
    fetchSpy.mockImplementation(() => answer(200, []))
    await ticketsApi.bell()
    expect(lastCall().path).toBe('/notifications?include_dismissed=true&since_days=30&limit=100')
    await ticketsApi.bell(512)
    expect(lastCall().path).toBe('/notifications?include_dismissed=true&since_days=30&limit=100&before_id=512')
  })

  it('refuses a ticket id that is not an id, sending nothing', async () => {
    await expect(ticketsApi.get('../users')).rejects.toBeInstanceOf(ApiError)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('ticketsApi: writes, one POST per action', () => {
  beforeEach(() => fetchSpy.mockImplementation(() => answer(200, {})))

  it('files a ticket with the pattern it was raised from, never the address', async () => {
    await ticketsApi.file({
      category: 'data_problem', subject: 'Wrong phone or fax: Sample Clinic', body: 'The fax bounces.',
      about: { kind: 'office', id: '12' }, contextPath: '/offices/12',
    })
    expect(lastCall()).toMatchObject({
      path: '/tickets', method: 'POST',
      body: {
        category: 'data_problem', subject: 'Wrong phone or fax: Sample Clinic', body: 'The fax bounces.',
        about: { kind: 'office', id: '12' }, context_route: '/offices/:id',
      },
    })
    await ticketsApi.file({ category: 'bug', body: 'x', teamId: 'team-9', contextPath: '/offices/12?name=Smith' })
    expect(lastCall().body).toEqual({ category: 'bug', subject: '', body: 'x', team_id: 'team-9', context_route: '' })
  })

  it('maps every action onto its route', async () => {
    await ticketsApi.message(T, { body: 'hi', kind: 'note', askRaiser: false })
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/messages`, body: { body: 'hi', kind: 'note', ask_raiser: false } })
    await ticketsApi.take(T)
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/take`, method: 'POST', body: undefined })
    await ticketsApi.release(T)
    expect(lastCall().path).toBe(`/tickets/${T}/release`)
    await ticketsApi.assign(T, 'user-2')
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/assign`, body: { user_id: 'user-2' } })
    await ticketsApi.move(T, 'team-9', 'n')
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/move`, body: { team_id: 'team-9', note: 'n' } })
    await ticketsApi.sendToTriage(T, { reason: 'belongs_to_other_team', suggestedTeamId: 'team-9', note: '' })
    expect(lastCall()).toMatchObject({
      path: `/tickets/${T}/send-to-triage`,
      body: { reason: 'belongs_to_other_team', suggested_team_id: 'team-9', note: '' },
    })
    await ticketsApi.resolve(T, 'Fixed the fax.')
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/resolve`, body: { reply: 'Fixed the fax.' } })
    await ticketsApi.withdraw(T)
    expect(lastCall().path).toBe(`/tickets/${T}/withdraw`)
    await ticketsApi.setCategory(T, 'bug')
    expect(lastCall()).toMatchObject({ path: `/tickets/${T}/category`, body: { category: 'bug' } })
    fetchSpy.mockImplementationOnce(() => answer(204, null))
    await ticketsApi.seen(T)
    expect(lastCall().path).toBe(`/tickets/${T}/seen`)
    await ticketsApi.dismissMany([3, 1, 2])
    expect(lastCall()).toMatchObject({ path: '/notifications/dismiss-many', body: { ids: [3, 1, 2] } })
  })
})

describe('ticketsApi: refusals', () => {
  it('keeps the server sentence, and a patient-information refusal for inline display', async () => {
    fetchSpy.mockReturnValueOnce(answer(403, { detail: 'Needs Advanced on Referrals. You\'re Basic there.' }))
    await expect(ticketsApi.move(T, 'team-9')).rejects.toMatchObject({
      status: 403, message: 'Needs Advanced on Referrals. You\'re Basic there.',
    })
    fetchSpy.mockReturnValueOnce(answer(422, {
      detail: [{ type: 'phi_refused', loc: ['body', 'body'], msg: 'Not saved. This looks like a date of birth.', rules: ['dob'] }],
    }))
    const err = await ticketsApi.message(T, { body: 'x' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).refusal).toEqual({ field: 'body', rules: ['dob'] })
  })
})
