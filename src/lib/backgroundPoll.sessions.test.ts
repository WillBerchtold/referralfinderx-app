import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The notifications poll runs
 * once a minute in every open tab. Its reads carry `X-RFX-Background: 1`, which
 * the API checks like any request but does not count as activity, so the
 * server's 60-minute idle sign-out still ends a tab nobody touches. A read a
 * person asked for carries no such header.
 */

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
}))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }))

import { api, BACKGROUND_HEADERS } from './api'
import { ticketsApi } from './ticketsApi'

const fetchSpy = vi.fn()

function sentHeaders(call: unknown[]): Record<string, string> {
  return ((call[1] as RequestInit | undefined)?.headers ?? {}) as Record<string, string>
}

beforeEach(() => {
  fetchSpy.mockReset()
  fetchSpy.mockImplementation(async () => new Response('[]', {
    status: 200, headers: { 'Content-Type': 'application/json' },
  }))
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => vi.unstubAllGlobals())

describe('the background poll header', () => {
  it('is the one the API reads', () => {
    expect(BACKGROUND_HEADERS).toEqual({ 'X-RFX-Background': '1' })
  })

  it('rides on the background /notifications read, with the bearer', async () => {
    await api.listNotifications({ background: true })
    const headers = sentHeaders(fetchSpy.mock.calls[0])
    expect(String(fetchSpy.mock.calls[0][0])).toMatch(/\/notifications$/)
    expect(headers['X-RFX-Background']).toBe('1')
    expect(headers.Authorization).toBe('Bearer tok')
  })

  it('is absent from a /notifications read a person asked for', async () => {
    await api.listNotifications()
    expect(sentHeaders(fetchSpy.mock.calls[0])['X-RFX-Background']).toBeUndefined()
  })

  it('rides on the background /tickets/summary read and not on an asked-for one', async () => {
    fetchSpy.mockImplementation(async () => new Response('{"for_me":0}', {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }))
    await ticketsApi.summary({ background: true })
    await ticketsApi.summary()
    expect(sentHeaders(fetchSpy.mock.calls[0])['X-RFX-Background']).toBe('1')
    expect(sentHeaders(fetchSpy.mock.calls[0]).Authorization).toBe('Bearer tok')
    expect(sentHeaders(fetchSpy.mock.calls[1])['X-RFX-Background']).toBeUndefined()
  })
})
