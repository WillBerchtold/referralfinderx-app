import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { OfficeDirectoryData, PersonRecordData, PlaceRecordData } from '../../../lib/directory'
import { useOpenState, useRecordCache, type RecordLoaders } from './listState'

// The page's record cache and open state:
// a record is read once per page, a failure is kept and never re-read by
// itself, and a new page starts empty. Every name is invented.

afterEach(cleanup)

const place = (id: number): PlaceRecordData => ({
  id, name: 'Sample Tower', kind: 'building', address_line: '1 Sample Way', town: 'Northtown', state: 'WI',
  postal_code: '53100', website: '', verified_at: null, group: { id: 1, name: 'Sample Health' }, offices: [], tags: [],
})
const office = (id: number): OfficeDirectoryData => ({
  office_id: id, group: null, practice: null, place: null, people: [], people_count: 0, contact_lines: [], tags: [],
})

function loaders() {
  return {
    loadPlace: vi.fn((id: number) => Promise.resolve(place(id))),
    loadOffice: vi.fn((id: number) => Promise.resolve(office(id))),
    loadPerson: vi.fn((id: number) => Promise.resolve({ id } as PersonRecordData)),
  } satisfies RecordLoaders
}

const settle = () => act(async () => { await Promise.resolve() })

describe('listState: the record cache and the open state', () => {
  it('ensure reads once; a second ensure for the same id issues no request', async () => {
    const l = loaders()
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    act(() => result.current.ensure('office', 7))
    expect(result.current.office(7)).toEqual({ state: 'loading' })
    act(() => result.current.ensure('office', 7))
    await settle()
    expect(result.current.office(7)).toEqual({ state: 'ready', data: office(7) })
    act(() => result.current.ensure('office', 7))
    expect(l.loadOffice).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).not.toHaveBeenCalled()
  })

  it('two offices in one building share one place read', async () => {
    const l = loaders()
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    // Two offices of place 9 open, one while the first read is still out.
    act(() => result.current.ensure('place', 9))
    act(() => result.current.ensure('place', 9))
    await settle()
    act(() => result.current.ensure('place', 9))
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    expect(l.loadPlace).toHaveBeenCalledWith(9)
    expect(result.current.place(9)?.state).toBe('ready')
  })

  it('a failed read is kept as an error and is not read again by ensure; retry reads again', async () => {
    const l = loaders()
    l.loadPlace.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    act(() => result.current.ensure('place', 9))
    await settle()
    expect(result.current.place(9)).toEqual({ state: 'error' })
    act(() => result.current.ensure('place', 9))
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
    // retry only reads what failed: a ready or never-asked record is left alone.
    act(() => result.current.retry('office', 3))
    expect(l.loadOffice).not.toHaveBeenCalled()
    act(() => result.current.retry('place', 9))
    expect(l.loadPlace).toHaveBeenCalledTimes(2)
    await settle()
    expect(result.current.place(9)?.state).toBe('ready')
    act(() => result.current.retry('place', 9))
    expect(l.loadPlace).toHaveBeenCalledTimes(2)
  })

  it('a new page (pageKey) empties the cache and the open state', async () => {
    const l = loaders()
    const { result, rerender } = renderHook(
      ({ page }) => ({ cache: useRecordCache(l, page), open: useOpenState(page) }),
      { initialProps: { page: 'page-1' as unknown } },
    )
    act(() => result.current.cache.ensure('office', 7))
    act(() => result.current.open.toggle(7))
    act(() => result.current.open.toggleFold('g3'))
    act(() => result.current.open.toggleOthers(7))
    await settle()
    const first = result.current.cache
    // The same page re-rendered keeps the same cache.
    rerender({ page: 'page-1' })
    expect(result.current.cache).toBe(first)
    expect(result.current.open.open.has(7)).toBe(true)

    rerender({ page: 'page-2' })
    expect(result.current.cache).not.toBe(first)
    expect(result.current.cache.office(7)).toBeUndefined()
    expect(result.current.open.open.size).toBe(0)
    expect(result.current.open.built.size).toBe(0)
    expect(result.current.open.folded.size).toBe(0)
    expect(result.current.open.othersOpen.size).toBe(0)
    act(() => result.current.cache.ensure('office', 7))
    expect(l.loadOffice).toHaveBeenCalledTimes(2)
  })

  it('toggle and toggleFold are stable', () => {
    const { result, rerender } = renderHook(({ page }) => useOpenState(page), { initialProps: { page: 'p' as unknown } })
    const { toggle, toggleFold, toggleOthers } = result.current
    act(() => toggle(4))
    expect(result.current.open.has(4)).toBe(true)
    expect(result.current.built.has(4)).toBe(true)
    act(() => toggle(4))
    // Closed, but still built: the details stay mounted.
    expect(result.current.open.has(4)).toBe(false)
    expect(result.current.built.has(4)).toBe(true)
    act(() => toggleFold('g1'))
    expect(result.current.folded.has('g1')).toBe(true)
    act(() => toggleFold('g1'))
    expect(result.current.folded.has('g1')).toBe(false)
    act(() => toggleOthers(4))
    expect(result.current.othersOpen.has(4)).toBe(true)
    act(() => toggleOthers(4))
    expect(result.current.othersOpen.has(4)).toBe(false)
    rerender({ page: 'p2' })
    expect(result.current.toggle).toBe(toggle)
    expect(result.current.toggleFold).toBe(toggleFold)
    expect(result.current.toggleOthers).toBe(toggleOthers)
  })

  it('load shares the read already out, then hands back the held copy without a request', async () => {
    const l = loaders()
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    act(() => result.current.ensure('place', 9))
    let a: Promise<PlaceRecordData> | undefined
    let b: Promise<PlaceRecordData> | undefined
    act(() => { a = result.current.load('place', 9); b = result.current.load('place', 9) })
    await settle()
    expect(await a).toEqual(place(9))
    expect(await b).toEqual(place(9))
    expect(await result.current.load('place', 9)).toEqual(place(9))
    expect(l.loadPlace).toHaveBeenCalledTimes(1)
  })

  it('load after a failure reads again (a person asked); a never-asked record is read once', async () => {
    const l = loaders()
    l.loadPlace.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    await act(async () => { await expect(result.current.load('place', 9)).rejects.toThrow('offline') })
    expect(result.current.place(9)).toEqual({ state: 'error' })
    await act(async () => { await expect(result.current.load('place', 9)).resolves.toEqual(place(9)) })
    expect(l.loadPlace).toHaveBeenCalledTimes(2)
    expect(result.current.place(9)?.state).toBe('ready')
  })

  it('a person is kept by id for the page; reading one moves no version', async () => {
    const l = loaders()
    const { result } = renderHook(() => useRecordCache(l, 'page-1'))
    const before = result.current.getVersion()
    let first: Promise<PersonRecordData> | undefined
    act(() => { first = result.current.load('person', 5) })
    await act(async () => { await first })
    expect(result.current.person(5)).toEqual({ state: 'ready', data: { id: 5 } })
    expect(await result.current.load('person', 5)).toEqual({ id: 5 })
    expect(l.loadPerson).toHaveBeenCalledTimes(1)
    expect(result.current.getVersion()).toBe(before)
  })
})
