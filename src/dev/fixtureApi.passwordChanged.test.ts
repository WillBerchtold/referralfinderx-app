import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { fixtureApi } from './fixtureApi'

// The fixture's stand-in for POST /me/password-changed answers in the
// page and never calls a host; `?told=fail` answers as a dropped connection.

const fetchMock = vi.fn()
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

async function run<T>(p: Promise<T>): Promise<T> {
  const settled = p.then((v) => ({ v }), (e: unknown) => ({ e }))
  await vi.runAllTimersAsync()
  const r = await settled
  if ('e' in r) throw r.e
  return r.v
}

describe('the fixture: passwordChanged', () => {
  it('answers with nothing and sends nothing', async () => {
    await expect(run(fixtureApi.passwordChanged!())).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('?told=fail answers as a dropped connection, and still sends nothing', async () => {
    window.history.replaceState(null, '', '/ui-shell?told=fail')
    await expect(run(fixtureApi.passwordChanged!())).rejects.toBeInstanceOf(TypeError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
