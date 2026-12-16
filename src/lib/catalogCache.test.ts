import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// The catalog lists (specialties, subspecialties, insurance plans, towns and
// counties) are read on every office open, every Search open, the wizard and
// the bulk-edit drawer. They are kept per signed-in account for five minutes,
// shared between callers asking at the same moment, and dropped on a catalog
// edit, a sign-out and a clinic switch.

const auth = vi.hoisted(() => ({ userId: 'u1' as string | null }))
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: auth.userId ? { access_token: `tok-${auth.userId}`, user: { id: auth.userId } } : null },
      })),
    },
  },
}))

import { api } from './api'

const BODIES: Record<string, unknown> = {
  '/specialties': [{ value: 'Cardiology', count: 4 }],
  '/subspecialties': [{ value: 'Electrophysiology', count: 1 }],
  '/catalog/insurance-plans': [{ id: 1, name: 'Ashcombe Health', sort_order: 1 }],
  '/catalog/locations': [{ id: 1, town: 'Brookfield', region: 'Waukesha' }],
}
const LISTS = Object.keys(BODIES)

// The client sends `${VITE_API_URL}${path}` (lib/api.ts). Read the path off
// that prefix, not with `new URL()`: with no .env (a fresh checkout) the base is
// unset, the request is "undefined/specialties", and `new URL()` throws.
const API_URL = String(import.meta.env.VITE_API_URL)
const pathOf = (url: string) => url.slice(API_URL.length).split('?')[0]

let calls: { method: string; path: string }[]
/** Held answers: a path in here waits until `release()`. */
let gate: { path: string; release: () => void } | null

/** How many times a list was fetched. */
const fetched = (path: string) => calls.filter((c) => c.method === 'GET' && c.path === path).length
const fetchedAll = () => Object.fromEntries(LISTS.map((p) => [p, fetched(p)]))
const ONCE = Object.fromEntries(LISTS.map((p) => [p, 1]))

beforeEach(() => {
  calls = []
  gate = null
  auth.userId = 'u1'
  window.sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = pathOf(url)
    calls.push({ method: init?.method ?? 'GET', path })
    if (gate && gate.path === path && (init?.method ?? 'GET') === 'GET') await new Promise<void>((r) => { gate!.release = r })
    const body = (init?.method ?? 'GET') === 'GET' ? BODIES[path] ?? {} : { affected: 0, value: 'x', count: 0 }
    return { ok: true, status: 200, headers: new Headers(), json: async () => structuredClone(body) }
  }))
})

afterEach(async () => {
  // Leave nothing kept for the next test: a write empties the cache.
  await api.addStandardNames(['reset']).catch(() => {})
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What the office panel reads on open (OfficeDetailPanel.tsx, `load`). */
const openOfficePanelReads = () =>
  Promise.allSettled([api.listInsurancePlans(), api.listSpecialties(), api.listSubspecialties()])

/** What Search reads on open (Search.tsx, `loadOptions`). */
const openSearchReads = () =>
  Promise.all([api.listSpecialties(), api.listInsurancePlans(), api.listLocations(), api.listSubspecialties()])

describe('catalog lists kept per session', () => {
  it('opening an office twice fetches each of its three lists once', async () => {
    await openOfficePanelReads()
    await openOfficePanelReads()
    expect(fetched('/catalog/insurance-plans')).toBe(1)
    expect(fetched('/specialties')).toBe(1)
    expect(fetched('/subspecialties')).toBe(1)
  })

  it('opening Search twice fetches each of its four lists once', async () => {
    await openSearchReads()
    await openSearchReads()
    expect(fetchedAll()).toEqual(ONCE)
  })

  it('Search and an office open share the fetch', async () => {
    await openSearchReads()
    await openOfficePanelReads()
    await openOfficePanelReads()
    expect(fetchedAll()).toEqual(ONCE)
  })

  it('requests made at the same moment share one fetch', async () => {
    await Promise.all([openSearchReads(), openOfficePanelReads(), openSearchReads()])
    expect(fetchedAll()).toEqual(ONCE)
  })

  it('every caller gets the answer, and its own copy of it', async () => {
    const [a, b] = await Promise.all([api.listSpecialties(), api.listSpecialties()])
    expect(a).toEqual([{ value: 'Cardiology', count: 4 }])
    a.push({ value: 'Scribbled', count: 0 })
    a[0].value = 'Changed'
    expect(b).toEqual([{ value: 'Cardiology', count: 4 }])
    expect(await api.listSpecialties()).toEqual([{ value: 'Cardiology', count: 4 }])
  })

  it('a blank name never reaches a caller, from either value list', async () => {
    const was = { sub: BODIES['/subspecialties'], spec: BODIES['/specialties'] }
    BODIES['/subspecialties'] = [{ value: '', count: 1 }, { value: '  ', count: 2 }, { value: 'Electrophysiology', count: 1 }]
    BODIES['/specialties'] = [{ value: '', count: 1 }, { value: 'Cardiology', count: 4 }]
    try {
      expect(await api.listSubspecialties({ fresh: true })).toEqual([{ value: 'Electrophysiology', count: 1 }])
      expect(await api.listSpecialties({ fresh: true })).toEqual([{ value: 'Cardiology', count: 4 }])
    } finally {
      BODIES['/subspecialties'] = was.sub
      BODIES['/specialties'] = was.spec
    }
  })

  it('a kept answer goes stale after five minutes', async () => {
    let now = 1_000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    await api.listSpecialties()
    now += 4 * 60_000 + 59_000
    await api.listSpecialties()
    expect(fetched('/specialties')).toBe(1)
    now += 2_000
    await api.listSpecialties()
    expect(fetched('/specialties')).toBe(2)
  })

  it('a failed read is not kept: the next ask tries again', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push({ method: 'GET', path: pathOf(url) })
      if (calls.length === 1) return { ok: false, status: 500, headers: new Headers(), json: async () => ({ detail: 'down' }) }
      return { ok: true, status: 200, headers: new Headers(), json: async () => BODIES['/specialties'] }
    }))
    await expect(api.listSpecialties()).rejects.toThrow()
    expect(await api.listSpecialties()).toEqual([{ value: 'Cardiology', count: 4 }])
    await api.listSpecialties()
    expect(fetched('/specialties')).toBe(2)
  })

  it('the catalog screens ask for fresh lists, which skip the kept copy and refresh it', async () => {
    await api.listSpecialties()
    await api.listSpecialties({ fresh: true })
    expect(fetched('/specialties')).toBe(2)
    await api.listSpecialties()
    expect(fetched('/specialties')).toBe(2)
  })

  it('with nobody signed in nothing is kept', async () => {
    auth.userId = null
    await api.listSpecialties()
    await api.listSpecialties()
    expect(fetched('/specialties')).toBe(2)
  })
})

describe('an edit drops the kept lists', () => {
  it('an edit made while a list is still being read drops that read too', async () => {
    gate = { path: '/specialties', release: () => {} }
    const slow = api.listSpecialties()
    await vi.waitFor(() => expect(fetched('/specialties')).toBe(1))
    const alsoSlow = api.listSpecialties() // asked while it is in flight: shares it
    await new Promise((r) => setTimeout(r, 0))
    expect(fetched('/specialties')).toBe(1)
    await api.addStandardNames(['nephrology'])
    gate.release()
    await Promise.all([slow, alsoSlow])
    gate = null
    await api.listSpecialties()
    // The read that began before the edit is not what the next screen sees.
    expect(fetched('/specialties')).toBe(2)
  })
})

describe('never across users', () => {
  it('two users never share the kept lists', async () => {
    await openSearchReads()
    expect(fetchedAll()).toEqual(ONCE)
    auth.userId = 'u2'
    await openSearchReads()
    expect(Object.values(fetchedAll())).toEqual([2, 2, 2, 2])
    // Each keeps their own: going back to the first user costs nothing more.
    auth.userId = 'u1'
    await openSearchReads()
    expect(Object.values(fetchedAll())).toEqual([2, 2, 2, 2])
  })
})
