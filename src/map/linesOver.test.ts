import { afterEach, describe, expect, it } from 'vitest'
import { linesOver } from './placement'

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect

afterEach(() => { document.body.innerHTML = '' })

describe('linesOver', () => {
  it("gives the boxes of the lines and the notice laid over the map, in the map's own pixels", () => {
    document.body.innerHTML = `<main><div data-notice-holder><div role="status">Replied</div></div>
      <section><div class="canvas"></div><p class="mapx-outside">No streets</p><p class="mapx-unplaced"></p></section></main>`
    const canvas = document.querySelector<HTMLElement>('.canvas')!
    canvas.getBoundingClientRect = rect(700, 100, 600, 600)
    document.querySelector<HTMLElement>('.mapx-outside')!.getBoundingClientRect = rect(800, 600, 300, 40)
    document.querySelector<HTMLElement>('[role="status"]')!.getBoundingClientRect = rect(900, 640, 380, 50)
    expect(linesOver(canvas)).toEqual([
      { x: 250, y: 520, width: 310, height: 50 },
      { x: 390, y: 565, width: 390, height: 60 },
    ])
  })
})
