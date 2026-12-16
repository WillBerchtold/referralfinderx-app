import { describe, expect, it } from 'vitest'
import { roomFor, roomImage } from './room'
import type { Marker } from './placement'

describe('room for the markers and their names', () => {
  it('gives the map engine a box for each marker, each name and the town\'s own name, so its names go around them', () => {
    const point = { lat: 43, lon: -87.9 }
    const marker = { key: 1, rows: [], point, kind: 'badge', letter: 'A', size: 24, active: false, hot: false,
      label: { dx: 60, dy: 0, lines: ['Office'], width: 88.4, height: 17, plate: false } } as unknown as Marker
    const { features } = roomFor([marker], { lat: 43.1, lon: -87.9 }, { dx: 0, dy: 30, width: 90, height: 24 })
    expect(features.map(f => [f.properties.box, f.properties.offset])).toEqual([
      ['room-28x28', [0, 0]], ['room-89x17', [60, 0]], ['room-90x24', [0, 30]],
    ])
    expect(features[0].geometry.coordinates).toEqual([-87.9, 43])
  })

  it('makes an empty image of the asked size, and nothing for other names', () => {
    const image = roomImage('room-89x17')!
    expect([image.width, image.height, image.data.length, image.data.some(Boolean)]).toEqual([89, 17, 89 * 17 * 4, false])
    expect(roomImage('marker')).toBeNull()
  })
})
