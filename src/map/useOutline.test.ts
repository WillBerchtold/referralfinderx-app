import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { resetOutlinesForTests } from './outlines'
import { useOutline } from './useOutline'

const file = {
  counties: {},
  towns: { 5507953000: { name: 'Milwaukee city', bbox: [-88.07, 42.92, -87.86, 43.19], shape: [[[[-88.07, 42.92], [-87.86, 42.92], [-87.86, 43.19], [-88.07, 42.92]]]] } },
  places: {},
}

afterEach(() => { resetOutlinesForTests(); vi.unstubAllGlobals() })

function fakeMap() {
  const setData = vi.fn()
  return { map: { getSource: () => ({ setData }) } as never, setData }
}

describe('useOutline', () => {
  it('draws the searched town and frames it, and draws it again after a theme change', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(file))))
    const { map, setData } = fakeMap()
    const { result, rerender } = renderHook(({ v }) => useOutline(map, ['town:5507953000'], v), { initialProps: { v: 0 } })
    await waitFor(() => expect(result.current).toEqual([[-88.07, 42.92], [-87.86, 43.19]]))
    expect(setData.mock.lastCall![0].features.map((f: { properties: { id: string } }) => f.properties.id)).toEqual(['town:5507953000', 'outside'])
    const calls = setData.mock.calls.length
    rerender({ v: 1 })
    expect(setData.mock.calls.length).toBe(calls + 1)
    expect(setData.mock.lastCall![0].features).toHaveLength(2)
  })

  it('leaves out a border too small to see at the zoom step, with its dim', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(file))))
    const { map, setData } = fakeMap()
    // About 0.27 degrees across: 24 px at zoom 5.6. Country-wide at 4 it is a speck; at 6 it is drawn.
    const { result, rerender } = renderHook(({ step }) => useOutline(map, ['town:5507953000'], 0, step), { initialProps: { step: 4 } })
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(setData.mock.lastCall![0].features).toEqual([])
    rerender({ step: 6 })
    expect(setData.mock.lastCall![0].features).toHaveLength(2)
  })

  it('clears the border when the search no longer has a town', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(file))))
    const { map, setData } = fakeMap()
    const { result, rerender } = renderHook(({ ids }) => useOutline(map, ids, 0), { initialProps: { ids: ['town:5507953000'] } })
    await waitFor(() => expect(result.current).not.toBeNull())
    rerender({ ids: [] })
    expect(result.current).toBeNull()
    expect(setData.mock.lastCall![0].features).toEqual([])
  })
})
