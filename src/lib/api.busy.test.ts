import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))

import { api, ApiError } from './api'

// The API answers 503 "The server is busy. Try again in a moment." when it is
// full. A read is tried once more after about a second (the server's
// Retry-After is 1, but the header is not exposed across origins, so it is not
// read); a write is never repeated.

const BUSY = { detail: 'The server is busy. Try again in a moment.' }
const reply = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300, status, headers: new Headers(), json: async () => body,
})

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a busy server (503)', () => {
  it('a GET that gets one 503 and then a 200 succeeds, after one retry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(503, BUSY))
      .mockResolvedValueOnce(reply(200, { id: 'u1' }))
    vi.stubGlobal('fetch', fetchMock)

    const result = api.me()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1) // waits before trying again
    await vi.advanceTimersByTimeAsync(900)
    expect(fetchMock).toHaveBeenCalledTimes(1) // not before a second has passed
    await vi.advanceTimersByTimeAsync(600)

    await expect(result).resolves.toEqual({ id: 'u1' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('two 503s in a row raise the busy message, after one retry only', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503, BUSY))
    vi.stubGlobal('fetch', fetchMock)

    const result = api.me()
    const settled = result.then(() => null, (e: unknown) => e)
    await vi.advanceTimersByTimeAsync(2000)

    const err = await settled
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 503, message: 'The server is busy. Try again in a moment.' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('a POST that gets a 503 is not retried', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503, BUSY))
    vi.stubGlobal('fetch', fetchMock)

    const result = api.addCustomColumn('Field A').then(() => null, (e: unknown) => e)
    await vi.advanceTimersByTimeAsync(3000)

    expect(await result).toMatchObject({ status: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('a GET refused for any other reason is not retried', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(500, { detail: 'boom' }))
    vi.stubGlobal('fetch', fetchMock)

    const result = api.me().then(() => null, (e: unknown) => e)
    await vi.advanceTimersByTimeAsync(3000)

    expect(await result).toMatchObject({ status: 500 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('the paged reads that carry headers (the office search) get the same one retry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(503, BUSY))
      .mockResolvedValueOnce(reply(200, { rows: [], total: 0 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = api.listOffices({})
    await vi.advanceTimersByTimeAsync(2000)

    await expect(result).resolves.toBeDefined()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
