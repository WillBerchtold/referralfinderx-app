import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIXTURE_READ_FAILURE, isFixtureRead, wrapFixtureReads } from './fixtureReads'

/**
 * The stress pass's slow and failing reads (scripts/screens/clickthrough.mjs):
 * a no-op without the `reads` query, reads only, switchable at run time.
 */

function fakeApi() {
  return {
    listOffices: vi.fn(async () => ['office']),
    getOffice: vi.fn(async (id: number) => ({ id })),
    submitChangeRequest: vi.fn(async () => ({ ok: true })),
  }
}

function at(query: string) {
  window.history.replaceState(null, '', `/ui-shell${query}`)
  delete window.__fixtureReads
}

afterEach(() => {
  vi.useRealTimers()
  at('')
})

describe('wrapFixtureReads', () => {
  it('leaves the fixture untouched without a reads query', async () => {
    at('')
    const api = fakeApi()
    const original = api.listOffices
    wrapFixtureReads(api, Object.keys(api))
    expect(api.listOffices).toBe(original)
    expect(window.__fixtureReads).toBeUndefined()
  })

  it('tells reads from writes by name', () => {
    expect(isFixtureRead('listOffices')).toBe(true)
    expect(isFixtureRead('getDirectoryGroup')).toBe(true)
    expect(isFixtureRead('submitChangeRequest')).toBe(false)
    expect(isFixtureRead('approveChangeRequest')).toBe(false)
    expect(isFixtureRead('phiReview')).toBe(false)
  })

  it('fails every read with reads=fail, passes writes through, and counts', async () => {
    at('?reads=fail')
    const api = fakeApi()
    wrapFixtureReads(api, Object.keys(api))
    await expect(api.listOffices()).rejects.toThrow(FIXTURE_READ_FAILURE)
    await expect(api.submitChangeRequest()).resolves.toEqual({ ok: true })
    expect(window.__fixtureReads).toMatchObject({ mode: 'fail', calls: 1, failed: 1, pending: 0 })
  })

  it('holds reads with reads=slow and reports them as pending', async () => {
    vi.useFakeTimers()
    at('?reads=slow&readsMs=1000')
    const api = fakeApi()
    wrapFixtureReads(api, Object.keys(api))
    const read = api.getOffice(7)
    expect(window.__fixtureReads).toMatchObject({ pending: 1, pendingNames: ['getOffice'] })
    await vi.advanceTimersByTimeAsync(1000)
    await expect(read).resolves.toEqual({ id: 7 })
    expect(window.__fixtureReads?.pending).toBe(0)
  })

  it('switches at run time, so a retry after a failure goes through', async () => {
    at('?reads=fail')
    const api = fakeApi()
    wrapFixtureReads(api, Object.keys(api))
    await expect(api.listOffices()).rejects.toThrow()
    window.__fixtureReads!.mode = 'ok'
    await expect(api.listOffices()).resolves.toEqual(['office'])
  })

  it('wraps a method only once', () => {
    at('?reads=ok')
    const api = fakeApi()
    wrapFixtureReads(api, Object.keys(api))
    const once = api.listOffices
    wrapFixtureReads(api, Object.keys(api))
    expect(api.listOffices).toBe(once)
  })
})
