import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { RefObject } from 'react'
import { useTableFit } from './useTableFit'
import { useElementRemWidth, useMediaQuery } from './useMediaQuery'

vi.mock('./useMediaQuery', () => ({
  useMediaQuery: vi.fn(),
  useElementRemWidth: vi.fn(),
}))

const mockUseMediaQuery = vi.mocked(useMediaQuery)
const mockUseElementRemWidth = vi.mocked(useElementRemWidth)

// useElementRemWidth is mocked, so the ref's own identity is never read.
const ref = {} as RefObject<HTMLElement | null>

describe('useTableFit', () => {
  it('below sm, the list pattern applies whatever the measured width would otherwise allow', () => {
    mockUseMediaQuery.mockReturnValue(false) // (min-width: 640px) does not match
    mockUseElementRemWidth.mockReturnValue(70) // room enough for a table and a 22rem column
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 22 }))
    expect(result.current.listPattern).toBe(true)
    expect(result.current.roomForColumn).toBe(false)
  })

  it('60rem fits the table but not a column, and omitting columnRem always reads as no column', () => {
    mockUseMediaQuery.mockReturnValue(true) // sm and up
    mockUseElementRemWidth.mockReturnValue(60)
    const { result } = renderHook(() => useTableFit(ref))
    expect(result.current.listPattern).toBe(false)
    expect(result.current.roomForColumn).toBe(false)
  })

  it('70rem with columnRem 22 fits the table and the docked column side by side', () => {
    mockUseMediaQuery.mockReturnValue(true)
    mockUseElementRemWidth.mockReturnValue(70)
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 22 }))
    expect(result.current.listPattern).toBe(false)
    expect(result.current.roomForColumn).toBe(true)
  })

  it('0rem (unmeasured) reads the column from viewportRoomy, the first-frame fallback', () => {
    mockUseMediaQuery.mockReturnValue(true)
    mockUseElementRemWidth.mockReturnValue(0)
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 22, viewportRoomy: true }))
    expect(result.current.listPattern).toBe(false) // 0 reads as room for the table
    expect(result.current.roomForColumn).toBe(true)
  })

  // ReviewQueue's contract: columnRem: 25 with no tableRem answers
  // exactly as today -- it docks against TABLE_FLOOR_REM (44), never the
  // name floor, because ReviewQueue never supplies a tableRem.
  it('columnRem: 25 with no tableRem docks against TABLE_FLOOR_REM, unchanged', () => {
    mockUseMediaQuery.mockReturnValue(true)
    mockUseElementRemWidth.mockReturnValue(71.75) // 44 + 2 + 0.75 + 25 = 71.75, the old threshold exactly
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 25 }))
    expect(result.current.listPattern).toBe(false)
    expect(result.current.roomForColumn).toBe(true)
  })

  it('below sm, the list pattern applies even with a tableRem that would otherwise fit', () => {
    mockUseMediaQuery.mockReturnValue(false)
    mockUseElementRemWidth.mockReturnValue(200)
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 22, tableRem: 51.75 }))
    expect(result.current.listPattern).toBe(true)
    expect(result.current.roomForColumn).toBe(false)
  })

  it('0rem (unmeasured) still reads as room for the table and none for a column, whatever tableRem is', () => {
    mockUseMediaQuery.mockReturnValue(true)
    mockUseElementRemWidth.mockReturnValue(0)
    const { result } = renderHook(() => useTableFit(ref, { columnRem: 22, tableRem: 51.75 }))
    expect(result.current.listPattern).toBe(false)
    expect(result.current.roomForColumn).toBe(false) // no viewportRoomy supplied, so it defaults to false
  })

  // Search's own case: the record's ask is 26rem plus
  // 1rem of slack against the six default columns' 51.75rem table
  // need. At a measured 79.5rem (1536x864 with a classic scrollbar) there is
  // not room for both, so it drawers; at 84rem there is, so it docks.
  it('79.5rem with tableRem 51.75 and columnRem 27 drawers; 84rem docks', () => {
    mockUseMediaQuery.mockReturnValue(true)
    mockUseElementRemWidth.mockReturnValue(79.5)
    const { result: drawer } = renderHook(() => useTableFit(ref, { columnRem: 27, tableRem: 51.75 }))
    expect(drawer.current.roomForColumn).toBe(false)
    expect(drawer.current.listPattern).toBe(false)

    mockUseElementRemWidth.mockReturnValue(84)
    const { result: docked } = renderHook(() => useTableFit(ref, { columnRem: 27, tableRem: 51.75 }))
    expect(docked.current.roomForColumn).toBe(true)
  })
})
