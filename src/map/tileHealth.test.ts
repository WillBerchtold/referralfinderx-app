import { describe, expect, it } from 'vitest'
import { FAIL_AFTER, FAIL_SPAN_MS, createTileHealth, isTileEvent, tileOf } from './tileHealth'

const T = (x: number) => ({ x, y: 7, z: 15 })

describe('tile health', () => {
  it('asks for a failed tile again once, then waits', () => {
    const h = createTileHealth()
    expect(h.failed(T(1), 0)).toEqual({ kind: 'retry', tile: T(1) })
    expect(h.failed(T(1), 10)).toEqual({ kind: 'wait' })
    expect(h.failed(T(2), 20)).toEqual({ kind: 'retry', tile: T(2) })
  })

  it('gives up only after enough failures in a row, spread over time', () => {
    const h = createTileHealth()
    for (let i = 0; i < FAIL_AFTER * 3; i++) expect(h.failed(T(i), i)).not.toEqual({ kind: 'fail' })
    expect(h.failed(T(999), FAIL_SPAN_MS)).toEqual({ kind: 'fail' })
  })

  it('starts counting again after any tile loads', () => {
    const h = createTileHealth()
    for (let i = 0; i < FAIL_AFTER; i++) h.failed(T(i), 0)
    h.loaded()
    expect(h.failed(T(50), FAIL_SPAN_MS * 2)).not.toEqual({ kind: 'fail' })
    for (let i = 0; i < FAIL_AFTER - 2; i++) expect(h.failed(T(60 + i), FAIL_SPAN_MS * 3)).not.toEqual({ kind: 'fail' })
  })

  it('reads the tile address from a maplibre event', () => {
    expect(tileOf({ tile: { tileID: { canonical: { x: 1, y: 2, z: 3 } } } })).toEqual({ x: 1, y: 2, z: 3 })
    expect(tileOf({ error: new Error('style') })).toBeUndefined()
    expect(isTileEvent({ tile: {} })).toBe(true)
    expect(isTileEvent({ sourceId: 'basemap' })).toBe(false)
  })
})
