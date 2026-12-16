import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// The Advanced settings catalog asks
// `GET /specialties?include_reserved=true` so a reserved name the clinic still
// holds can be found and removed. Every other screen keeps reading the plain
// list, and the two answers never share a kept copy.

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok-u1', user: { id: 'u1' } } } })),
    },
  },
}))

import { api } from './api'

const API_URL = String(import.meta.env.VITE_API_URL)
const pathOf = (url: string) => url.slice(API_URL.length)

const PLAIN = [{ value: 'Cardiology', count: 4, id: 1 }]
const WITH_RESERVED = [
  { value: 'Cardiology', count: 4, id: 1, reserved: false },
  { value: 'Primary Care', count: 0, id: 9, reserved: true },
]

let paths: string[]

beforeEach(() => {
  paths = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = pathOf(url)
    if ((init?.method ?? 'GET') === 'GET') paths.push(path)
    const body = path === '/specialties?include_reserved=true' ? WITH_RESERVED : path === '/specialties' ? PLAIN : path.startsWith('/subspecialties') ? [] : {}
    return { ok: true, status: 200, headers: new Headers(), json: async () => structuredClone(body) }
  }))
})

afterEach(async () => {
  await api.addStandardNames(['reset']).catch(() => {}) // a write empties the kept lists
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('listSpecialties, the reserved names', () => {
  it('sends no include_reserved by default', async () => {
    const rows = await api.listSpecialties()
    expect(paths).toEqual(['/specialties'])
    expect(rows).toEqual(PLAIN)
  })

  it('sends include_reserved=true when the catalog asks, and hands back the reserved flag', async () => {
    const rows = await api.listSpecialties({ fresh: true, includeReserved: true })
    expect(paths).toEqual(['/specialties?include_reserved=true'])
    expect(rows.find((r) => r.value === 'Primary Care')?.reserved).toBe(true)
    expect(rows.find((r) => r.value === 'Cardiology')?.reserved).toBe(false)
  })

  it('keeps the two answers apart: a plain read after the catalog never holds a reserved row', async () => {
    await api.listSpecialties({ fresh: true, includeReserved: true })
    const plain = await api.listSpecialties()
    expect(plain.some((r) => r.reserved)).toBe(false)
    expect(plain.map((r) => r.value)).toEqual(['Cardiology'])
  })

  it('never sends the parameter for the subspecialties', async () => {
    await api.listSubspecialties({ fresh: true })
    expect(paths.every((p) => !p.includes('include_reserved'))).toBe(true)
  })
})
