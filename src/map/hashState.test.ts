import { describe, expect, it } from 'vitest'
import { formatMapHash, parseMapHash } from './hashState'

describe('the map page fragment', () => {
  it('reads and writes the view, the ring and the open card', () => {
    const state = { list: false, within: 2, card: [12, 13], taking: false }
    expect(formatMapHash(state)).toBe('#within=2&card=12,13')
    expect(parseMapHash('#within=2&card=12,13')).toEqual(state)
    expect(formatMapHash({ list: false, within: null, card: [], taking: false })).toBe('')
  })

  it('the directory carries no ring and no card', () => {
    expect(formatMapHash({ list: true, within: 2, card: [5], taking: true })).toBe('#view=list')
    expect(parseMapHash('#view=list')).toEqual({ list: true, within: null, card: [], taking: false })
  })

  it('drops anything it does not know: rings not offered, ids that are not ids', () => {
    expect(parseMapHash('#within=101&card=abc,-1,1.5,9,9')).toEqual({ list: false, within: null, card: [9], taking: false })
    for (const bad of ['0', '-2', 'near']) expect(parseMapHash('#within=' + bad).within).toBeNull()
    // A distance someone typed need not be one the page offers.
    expect(parseMapHash('#within=15').within).toBe(15)
    expect(parseMapHash('#access_token=x')).toEqual({ list: false, within: null, card: [], taking: false })
  })

  it('keeps the taking-new-patients switch', () => {
    expect(formatMapHash({ list: false, within: null, card: [], taking: true })).toBe('#taking=1')
    expect(parseMapHash('#taking=1').taking).toBe(true)
  })

  it('never holds a position: no starting point, no coordinates', () => {
    const text = formatMapHash({ list: false, within: 0.5, card: [1], taking: false })
    expect(text).not.toMatch(/lat|lon|from|-?\d+\.\d{3,}/)
  })
})
