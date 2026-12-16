import { describe, it, expect, vi, beforeEach } from 'vitest'

// The shared from-list set and its cached read are emptied with the catalog cache
// (sign-out, clinic switch, any write).

const { list } = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('./api', () => ({ api: { listInsurancePlans: list } }))

import { act, renderHook } from '@testing-library/react'
import { rememberPlans, readInsurancePlans, resetFromListPlansForTests, useFromListPlans } from './fromListPlans'
import { clearCatalogCache } from './catalogCache'

beforeEach(() => { resetFromListPlansForTests(); list.mockReset() })

describe('the from-list plan set follows the catalog cache', () => {
  it('clearCatalogCache makes the next read go to the server again', async () => {
    list.mockResolvedValue([{ name: 'A', from_list: true }])
    await readInsurancePlans()
    expect(list).toHaveBeenCalledTimes(1)
    clearCatalogCache()
    list.mockResolvedValue([{ name: 'B', from_list: true }])
    await readInsurancePlans()
    expect(list).toHaveBeenCalledTimes(2)
  })
  it('with nothing on screen, clearCatalogCache empties the set at once', async () => {
    list.mockResolvedValue([{ name: 'A', from_list: true }])
    await readInsurancePlans()
    clearCatalogCache()
    list.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useFromListPlans())
    expect(result.current.has('A')).toBe(false)
  })
  // A write empties the cache; the cells on screen must not flash "Not sure" until the re-read lands.
  it('cells on screen keep the set until the re-read answers, then take the new one', async () => {
    list.mockReturnValue(new Promise(() => {}))
    rememberPlans([{ name: 'A', from_list: true }])
    const { result } = renderHook(() => useFromListPlans())
    let answer!: (rows: unknown[]) => void
    list.mockReturnValue(new Promise((r) => { answer = r }))
    act(() => clearCatalogCache())
    expect(result.current.has('A')).toBe(true)
    await act(async () => { answer([{ name: 'B', from_list: true }]) })
    expect(result.current.has('A')).toBe(false)
    expect(result.current.has('B')).toBe(true)
  })
  // A clear while a re-read runs and the screen has gone must not leave the read flag stuck.
  it('a clear after the screen unmounts lets the next screen read again', async () => {
    list.mockReturnValue(new Promise(() => {}))
    rememberPlans([{ name: 'A', from_list: true }])
    const first = renderHook(() => useFromListPlans())
    act(() => clearCatalogCache())          // re-read starts and never answers
    first.unmount()
    act(() => clearCatalogCache())          // nothing on screen: the set empties
    list.mockReset()
    list.mockResolvedValue([{ name: 'B', from_list: true }])
    const { result } = renderHook(() => useFromListPlans())
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(1)
    expect(result.current.has('B')).toBe(true)
  })
  it('a failed re-read empties the set (never another account\'s list kept)', async () => {
    list.mockReturnValue(new Promise(() => {}))
    rememberPlans([{ name: 'A', from_list: true }])
    const { result } = renderHook(() => useFromListPlans())
    let fail!: (e: Error) => void
    list.mockReturnValue(new Promise((_r, j) => { fail = j }))
    act(() => clearCatalogCache())
    await act(async () => { fail(new Error('down')) })
    expect(result.current.has('A')).toBe(false)
  })
  it('an answer from a read started before a second clear is dropped', async () => {
    list.mockReturnValue(new Promise(() => {}))
    rememberPlans([{ name: 'A', from_list: true }])
    const { result } = renderHook(() => useFromListPlans())
    let first!: (rows: unknown[]) => void
    let second!: (rows: unknown[]) => void
    list.mockReturnValueOnce(new Promise((r) => { first = r }))
    list.mockReturnValueOnce(new Promise((r) => { second = r }))
    act(() => clearCatalogCache())
    act(() => clearCatalogCache())
    await act(async () => { first([{ name: 'OLD', from_list: true }]) })
    expect(result.current.has('OLD')).toBe(false)
    await act(async () => { second([{ name: 'NEW', from_list: true }]) })
    expect(result.current.has('NEW')).toBe(true)
  })
})
