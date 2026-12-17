import { afterEach, describe, expect, it, vi } from 'vitest'
import { OUTSIDE, loadOutlines, outlineIds, outlinesFor, resetOutlinesForTests, type OutlineFile } from './outlines'

const square = (w: number, s: number, e: number, n: number) => [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]] as [number, number][][][]
const file: OutlineFile = {
  counties: { 55079: { name: 'Milwaukee County', bbox: [-88.07, 42.84, -87.82, 43.19], shape: square(-88.07, 42.84, -87.82, 43.19) } },
  towns: { 5507953000: { name: 'Milwaukee city', bbox: [-88.07, 42.92, -87.86, 43.19], shape: square(-88.07, 42.92, -87.86, 43.19) } },
  places: { '0820000': { name: 'Denver city', bbox: [-105.1, 39.61, -104.6, 39.91], shape: square(-105.1, 39.61, -104.6, 39.91) } },
}

afterEach(() => resetOutlinesForTests())

describe('outlines', () => {
  it('keeps only the towns and counties of a search', () => {
    expect(outlineIds(['town:5507953000', 'place:4103907000:whiteaker', 'county:55079', 'area:2'])).toEqual(['town:5507953000', 'county:55079'])
    // Cities, the longer codes of New England towns, states and ZIP areas.
    const national = ['city:3916000', 'city:4400967460', 'state:44', 'zip:02903']
    expect(outlineIds(national)).toEqual(national)
  })

  it('finds a town by its full id, then by its place code, and a county by its code', () => {
    const { features, bounds } = outlinesFor(file, ['town:5507953000', 'town:0803120000', 'county:55079'])
    expect(features.features.map(f => f.properties.id)).toEqual(['town:5507953000', 'town:0803120000', 'county:55079'])
    expect(bounds).toEqual([[-105.1, 39.61], [-87.82, 43.19]])
  })

  it('adds the world outside one border, for the map to dim; several borders get no dim', () => {
    const one = outlinesFor(file, ['county:55079']).features.features
    expect(one.map(f => f.properties.id)).toEqual(['county:55079', OUTSIDE])
    const [polygon] = one[1].geometry.coordinates
    expect(one[1].geometry.coordinates).toHaveLength(1)
    expect(polygon[0]).toEqual([[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]])
    expect(polygon.slice(1)).toEqual(one[0].geometry.coordinates.map(p => p[0]))
    const several = outlinesFor(file, ['town:5507953000', 'county:55079']).features.features
    expect(several.map(f => f.properties.id)).toEqual(['town:5507953000', 'county:55079'])
  })

  it('draws nothing and frames nothing for a place the file does not have', () => {
    expect(outlinesFor(file, ['town:4103102690'])).toEqual({ features: { type: 'FeatureCollection', features: [] }, bounds: null })
    expect(outlinesFor(null, ['town:5507953000']).bounds).toBeNull()
  })

  it('fetches the file once, from this site, and reads a missing file as none', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(file)))
    expect(await loadOutlines(fetcher as never)).not.toBeNull()
    expect(await loadOutlines(fetcher as never)).not.toBeNull()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(fetcher).toHaveBeenCalledWith('/map/outlines.json', { credentials: 'omit' })
  })

  it('dims a hole inside the town like the land outside it', () => {
    const outer: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]
    const hole: [number, number][] = [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]
    const holed: OutlineFile = { counties: {}, places: {}, towns: { '0100100000': { name: 'Holed', bbox: [0, 0, 4, 4], shape: [[outer, hole]] } } }
    const [, dim] = outlinesFor(holed, ['town:0100100000']).features.features
    expect(dim.properties.id).toBe(OUTSIDE)
    expect(dim.geometry.coordinates).toHaveLength(2)
    expect(dim.geometry.coordinates[0][1]).toEqual(outer)
    expect(dim.geometry.coordinates[1]).toEqual([hole])
  })

  it('reads a missing file as none, and tries again the next time', async () => {
    const fetcher = vi.fn(async () => new Response('not found', { status: 404 }))
    expect(await loadOutlines(fetcher as never)).toBeNull()
    expect(await loadOutlines(fetcher as never)).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('reads a file of another shape as none', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ hello: 1 })))
    expect(await loadOutlines(fetcher as never)).toBeNull()
  })
})
