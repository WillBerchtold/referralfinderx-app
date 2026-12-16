import { describe, expect, it } from 'vitest'
import { viewCovered } from './cover'

function fakeMap(zoom: number, drawn: (x: number, y: number) => boolean) {
  return {
    getZoom: () => zoom,
    getContainer: () => ({ clientWidth: 800, clientHeight: 600 }) as HTMLElement,
    queryRenderedFeatures: ((point: [number, number]) => (drawn(point[0], point[1]) ? [{}] : [])) as never,
  }
}

describe('viewCovered', () => {
  it('is yes when land or water is drawn across the view', () => {
    expect(viewCovered(fakeMap(13, () => true))).toBe(true)
  })

  it('is no when the view is plain paper', () => {
    expect(viewCovered(fakeMap(13, () => false))).toBe(false)
  })

  it('is no when two spots of the view have nothing drawn (the edge of the file)', () => {
    expect(viewCovered(fakeMap(13, (x) => x < 400))).toBe(false)
  })

  it('is yes when only one spot is bare', () => {
    expect(viewCovered(fakeMap(13, (x, y) => !(x > 400 && y > 400)))).toBe(true)
  })

  it('is yes zoomed out, where every cut holds the whole country', () => {
    expect(viewCovered(fakeMap(4, () => false))).toBe(true)
  })
})
