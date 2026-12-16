import { describe, expect, it } from 'vitest'
import {
  EDGE, HOLE_PAD, NOTE_GAP, clipBox, dimPanels, holeFor, needsScroll, noteShortfall, placeNote, placeOver, scrollDelta, scrollMargin, sheetEdge,
  sheetHole, sheetScroll, unionBox, within,
} from './geometry'
import { aheadHas, clampPos, doneAhead, isFirst, isLast, nextPos, routeMatches, shownSteps, startPos } from './walk'
import type { TourChapter } from '../../lib/tutorial'

const view = { w: 1440, h: 900 }
const note = { w: 340, h: 220 }

describe('tour geometry', () => {
  it('joins boxes and ignores ones with no size', () => {
    expect(unionBox([
      { left: 10, top: 20, width: 100, height: 40 },
      { left: 50, top: 50, width: 200, height: 100 },
      { left: 0, top: 0, width: 0, height: 0 },
      null,
    ])).toEqual({ x: 10, y: 20, w: 240, h: 130 })
    expect(unionBox([null])).toBeNull()
  })

  it('pads the cut-out in whole pixels and keeps it on screen', () => {
    expect(holeFor({ x: 4.5, y: 100.2, w: 50, h: 20 }, view)).toEqual({ x: 0, y: 92, w: 63, h: 37 })
    expect(HOLE_PAD).toBe(8)
  })

  it('dims everything around the cut-out and nothing inside it', () => {
    const hole = { x: 100, y: 200, w: 300, h: 50 }
    const [top, bottom, left, right] = dimPanels(hole, view)
    expect(top).toEqual({ x: 0, y: 0, w: 1440, h: 200 })
    expect(bottom).toEqual({ x: 0, y: 250, w: 1440, h: 650 })
    expect(left).toEqual({ x: 0, y: 200, w: 100, h: 50 })
    expect(right).toEqual({ x: 400, y: 200, w: 1040, h: 50 })
    const area = [top, bottom, left, right].reduce((a, b) => a + b.w * b.h, 0)
    expect(area + hole.w * hole.h).toBe(view.w * view.h)
  })

  it('dims the whole screen with no cut-out, and centres the note', () => {
    expect(dimPanels(null, view)[0]).toEqual({ x: 0, y: 0, w: 1440, h: 900 })
    expect(placeNote(null, note, view)).toEqual({ x: 550, y: 340, side: 'center', arrow: 0, fits: true })
  })

  it('sits on the preferred side when it fits, with the arrow at the target', () => {
    const hole = { x: 100, y: 300, w: 200, h: 60 }
    const p = placeNote(hole, note, view, 'right')
    expect(p.side).toBe('right')
    expect(p.x).toBe(300 + NOTE_GAP)
    expect(p.y + p.arrow).toBe(330)
  })

  it('moves to another side when the preferred one has no room', () => {
    const hole = { x: 1200, y: 300, w: 200, h: 60 }
    expect(placeNote(hole, note, view, 'right').side).not.toBe('right')
    const top = { x: 600, y: 10, w: 200, h: 40 }
    expect(placeNote(top, note, view, 'above').side).toBe('right')
    expect(placeNote(top, note, { w: 900, h: 900 }, 'above').side).toBe('below')
  })

  it('never runs past the screen edge', () => {
    const hole = { x: 0, y: 0, w: 1440, h: 860 }
    const p = placeNote(hole, note, view, 'below')
    expect(p.x).toBeGreaterThanOrEqual(EDGE)
    expect(p.y).toBeGreaterThanOrEqual(EDGE)
    expect(p.x + note.w).toBeLessThanOrEqual(view.w - EDGE)
    expect(p.y + note.h).toBeLessThanOrEqual(view.h - EDGE)
  })

  it('puts the phone sheet at the top when the bottom would cover the target', () => {
    const phone = { w: 390, h: 844 }
    expect(sheetEdge({ x: 0, y: 100, w: 390, h: 60 }, 260, phone)).toBe('bottom')
    expect(sheetEdge({ x: 0, y: 780, w: 390, h: 64 }, 260, phone)).toBe('top')
    expect(sheetEdge(null, 260, phone)).toBe('bottom')
  })

  it('keeps the phone sheet at the bottom over a cut-out taller than the room at either edge (a record filling the screen)', () => {
    const phone = { w: 390, h: 844 }
    // Starts near the top: a sheet at the top would cover where reading starts.
    expect(sheetEdge({ x: 0, y: 120, w: 390, h: 724 }, 260, phone)).toBe('bottom')
    // A shorter one that clears the top still goes there.
    expect(sheetEdge({ x: 0, y: 290, w: 390, h: 400 }, 260, phone)).toBe('top')
  })

  it('scrolls a target up out from under the sheet, never above the top bar', () => {
    const phone = { w: 390, h: 844 }
    expect(sheetScroll({ x: 0, y: 500, w: 390, h: 100 }, 260, phone, 80)).toBe(500 + 100 - (844 - 16 - 260 - 14))
    expect(sheetScroll({ x: 0, y: 100, w: 390, h: 60 }, 260, phone, 80)).toBe(0)
    expect(sheetScroll({ x: 0, y: 60, w: 390, h: 760 }, 260, phone, 80)).toBe(0)
  })

  describe('a tall target never runs on behind the phone sheet', () => {
    const phone = { w: 390, h: 844 }
    const sheetH = 219
    // The line the cut-out must end at: the sheet's top less the note's gap.
    const limit = phone.h - EDGE - sheetH - NOTE_GAP
    // The dashboard's to-do list at 390x844: three cards, the third crossing the sheet.
    const hole = { x: 25, y: 65, w: 325, h: 712 }
    const cards = [{ top: 75, bottom: 237 }, { top: 249, bottom: 430 }, { top: 442, bottom: 603 }]

    it('ends the cut-out under the last whole card above the sheet', () => {
      const lit = sheetHole(hole, sheetH, phone, 'bottom', cards)
      expect(lit.cut).toBe('clean')
      expect(lit.hole).toEqual({ ...hole, h: 430 + HOLE_PAD - hole.y })
      expect(lit.hole.y + lit.hole.h).toBeLessThanOrEqual(limit)
    })

    it('never ends inside a card that could have fitted', () => {
      // A ruled row inside the second card ends lower, but the card runs on past it.
      const rows = [...cards, { top: 300, bottom: 360 }]
      const lit = sheetHole(hole, sheetH, phone, 'bottom', rows)
      expect(lit.hole.y + lit.hole.h).toBe(430 + HOLE_PAD)
    })

    it('never ends inside a card taller than the room: it stays open instead (a tall place record)', () => {
      // An opened group at 390x844: the place card runs on far below the sheet;
      // its new-patients line ends inside it, low enough to light half the room.
      const group = { x: 23, y: 66, w: 329, h: 711 }
      const inside = [{ top: 320, bottom: 900 }, { top: 510, bottom: 546 }]
      const lit = sheetHole(group, sheetH, phone, 'bottom', inside)
      expect(lit.cut).toBe('open')
      expect(lit.hole.y + lit.hole.h).toBe(limit)
      // A line under a card that closes above the tall one is still clean.
      const closed = sheetHole(group, sheetH, phone, 'bottom', [{ top: 80, bottom: 400 }, { top: 420, bottom: 900 }])
      expect(closed).toEqual({ hole: { ...group, h: 400 + HOLE_PAD - group.y }, cut: 'clean' })
    })

    it('ends at the sheet gap, open, when no whole card lights half the room', () => {
      const lit = sheetHole(hole, sheetH, phone, 'bottom', [{ top: 75, bottom: 150 }, { top: 160, bottom: 900 }])
      expect(lit.cut).toBe('open')
      expect(lit.hole.y + lit.hole.h).toBe(limit)
      expect(sheetHole(hole, sheetH, phone, 'bottom').hole.y + sheetHole(hole, sheetH, phone, 'bottom').hole.h).toBe(limit)
    })

    it('leaves a cut-out that clears the sheet, or sits wholly under it, as it is', () => {
      const small = { x: 0, y: 100, w: 390, h: 60 }
      expect(sheetHole(small, sheetH, phone, 'bottom', cards)).toEqual({ hole: small, cut: 'none' })
      const under = { x: 0, y: limit + 10, w: 390, h: 60 }
      expect(sheetHole(under, sheetH, phone, 'bottom')).toEqual({ hole: under, cut: 'none' })
    })

    it('starts below a sheet at the top', () => {
      const lit = sheetHole({ x: 0, y: 200, w: 390, h: 300 }, sheetH, phone, 'top')
      expect(lit.hole.y).toBe(EDGE + sheetH + NOTE_GAP)
      expect(lit.hole.y + lit.hole.h).toBe(500)
    })
  })

  // main's visible box at 1024x768: under a 64 top bar.
  const main = { x: 0, y: 64, w: 1024, h: 704 }

  it('counts a target scrolled under the top bar as off screen', () => {
    // The Columns row scrolled up under the bar: on the window, not in main.
    const under = { x: 300, y: 20, w: 200, h: 36 }
    expect(within(under, { x: 0, y: 0, w: 1024, h: 768 })).toBe(true)
    expect(within(under, main)).toBe(false)
    expect(within({ x: 300, y: 200, w: 200, h: 36 }, main)).toBe(true)
  })

  it('scrolls main to centre a target, or to its top below the bar when it is tall', () => {
    const under = { x: 300, y: 20, w: 200, h: 36 }
    const dy = scrollDelta(under, main)
    expect(under.y - dy + under.h / 2).toBeCloseTo(main.y + main.h / 2, 0)
    const tall = { x: 0, y: -300, w: 700, h: 600 }
    expect(tall.y - scrollDelta(tall, main)).toBe(main.y + EDGE)
  })

  it('clips the cut-out to main, so it never lands on the top bar', () => {
    const hole = holeFor({ x: 300, y: 40, w: 200, h: 36 }, { w: 1024, h: 768 })
    expect(clipBox(hole, main)).toEqual({ x: hole.x, y: 64, w: hole.w, h: hole.y + hole.h - 64 })
    expect(clipBox({ x: 0, y: 0, w: 100, h: 48 }, main)).toBeNull()
  })
})

describe('scrolling a target into view', () => {
  const area = { x: 0, y: 64, w: 1440, h: 800 }
  it('scrolls a tall box up when its top shows but sits low (an opened group whose offices are off screen)', () => {
    expect(needsScroll({ x: 10, y: 500, w: 400, h: 1600 }, area)).toBe(true)
    expect(needsScroll({ x: 10, y: 64 + 800 / 4 + 1, w: 400, h: 1600 }, area)).toBe(true)
  })
  it('leaves room above a big box for the note only when the note has no room beside it', () => {
    const at1024 = { w: 1024, h: 768 }
    const main1024 = { x: 0, y: 64, w: 1024, h: 704 }
    const wide = { x: 272, y: 450, w: 709, h: 900 }
    // 16 edge + note + 14 gap + 8 pad, measured from the window's top, less main's top.
    expect(scrollMargin(wide, note, at1024, main1024)).toBe(EDGE + note.h + NOTE_GAP + HOLE_PAD - 64)
    const after = wide.y - scrollDelta(wide, main1024, scrollMargin(wide, note, at1024, main1024))
    const p = placeNote(holeFor({ ...wide, y: after }, at1024), note, at1024, 'right')
    expect(p).toMatchObject({ side: 'above', fits: true })
    // A narrow box with the note's room beside it goes to the plain edge.
    expect(scrollMargin({ x: 700, y: 450, w: 300, h: 900 }, note, view, area)).toBe(EDGE)
  })
  it('leaves a box that shows whole where it is', () => {
    expect(needsScroll({ x: 10, y: 100, w: 200, h: 300 }, area)).toBe(false)
  })
  it('leaves a box taller than the area alone when its top already shows (a record under a sticky header)', () => {
    expect(needsScroll({ x: 10, y: 164, w: 400, h: 1600 }, area)).toBe(false)
    expect(needsScroll({ x: 10, y: 64, w: 400, h: 1600 }, area)).toBe(false)
  })
  it('scrolls by the shortfall when the note has no room below its cut-out, keeping the cut-out on screen', () => {
    const at1024 = { w: 1024, h: 768 }
    const main1024 = { x: 0, y: 64, w: 1024, h: 704 }
    // The dashboard's to-do list at 1024x768: 29 short below.
    const hole = { x: 287, y: 173, w: 679, h: 375 }
    const p = placeNote(hole, note, at1024, 'below')
    expect(p).toMatchObject({ side: 'below', fits: false })
    const dy = noteShortfall(hole, p, note, at1024, main1024)
    expect(dy).toBe(hole.y + hole.h + NOTE_GAP + note.h + EDGE - 768)
    const moved = { ...hole, y: hole.y - dy }
    const q = placeNote(moved, note, at1024, 'below')
    expect(q).toMatchObject({ side: 'below', fits: true })
    expect(q.y).toBe(moved.y + moved.h + NOTE_GAP)
    // Never past main's top; nothing to do for a note that fits.
    expect(noteShortfall({ x: 287, y: 70, w: 679, h: 600 }, placeNote({ x: 287, y: 70, w: 679, h: 600 }, note, at1024, 'below'), note, at1024, main1024)).toBeLessThanOrEqual(6)
    expect(noteShortfall(moved, q, note, at1024, main1024)).toBe(0)
  })
  it('scrolls a tall box whose top is out of view, and a short one cut off at either end', () => {
    expect(needsScroll({ x: 10, y: 20, w: 400, h: 1600 }, area)).toBe(true)
    expect(needsScroll({ x: 10, y: 900, w: 400, h: 1600 }, area)).toBe(true)
    expect(needsScroll({ x: 10, y: 800, w: 400, h: 200 }, area)).toBe(true)
    expect(needsScroll({ x: 10, y: 30, w: 400, h: 200 }, area)).toBe(true)
  })
})

describe('tour walking', () => {
  const ch = (id: string, n: number): TourChapter => ({
    id, title: id, guide: [], steps: Array.from({ length: n }, (_, i) => ({ key: `${id}${i}`, title: '', body: '' })),
  })
  const chapters = [ch('a', 2), ch('b', 1), ch('c', 2)]

  it('crosses chapter edges both ways and stops at the ends', () => {
    expect(nextPos(chapters, { c: 0, s: 1 }, 1)).toEqual({ c: 1, s: 0 })
    expect(nextPos(chapters, { c: 1, s: 0 }, -1)).toEqual({ c: 0, s: 1 })
    expect(nextPos(chapters, { c: 2, s: 1 }, 1)).toBeNull()
    expect(nextPos(chapters, { c: 0, s: 0 }, -1)).toBeNull()
    expect(isLast(chapters, { c: 2, s: 1 })).toBe(true)
    expect(isFirst(chapters, { c: 0, s: 0 })).toBe(true)
  })

  it('keeps a place in range when a chapter loses a step (the screen changed size)', () => {
    const p = { c: 0, s: 1 }
    expect(clampPos(chapters, p)).toBe(p)
    expect(clampPos(chapters, { c: 1, s: 3 })).toEqual({ c: 1, s: 0 })
    expect(clampPos(chapters, { c: 9, s: 0 })).toEqual({ c: 2, s: 0 })
  })

  it('starts at a chapter by id, or at the top', () => {
    expect(startPos(chapters, 'c')).toEqual({ c: 2, s: 0 })
    expect(startPos(chapters, 'nope')).toEqual({ c: 0, s: 0 })
    expect(startPos(chapters, null)).toEqual({ c: 0, s: 0 })
  })

  it('knows when the app is already on a step’s page', () => {
    expect(routeMatches({ pathname: '/', search: '?specialty=Cardiology' }, '/')).toBe(true)
    expect(routeMatches({ pathname: '/settings', search: '' }, '/settings?tab=appearance')).toBe(false)
    expect(routeMatches({ pathname: '/settings', search: '?tab=appearance&x=1' }, '/settings?tab=appearance')).toBe(true)
    expect(routeMatches({ pathname: '/tickets/fx-ticket-42', search: '' }, '/tickets')).toBe(true)
    expect(routeMatches({ pathname: '/tickets', search: '' }, '/')).toBe(false)
  })
})

describe('note placement over a card, and step counting', () => {
  const at1024 = { w: 1024, h: 768 }
  const card = { x: 264, y: 495, w: 725, h: 165 }
  const filters = { x: 272, y: 142, w: 709, h: 279 }
  const viewSwitch = { x: 687, y: 441, w: 290, h: 42 }

  it('puts a note over a card, centred across it, below what it must not cover', () => {
    expect(placeOver(card, [filters, viewSwitch], { w: 480, h: 247 }, at1024))
      .toEqual({ x: 387, y: 497, side: 'center', arrow: 0, fits: true })
  })

  it('centres it on the card when nothing above is in the way, and ignores boxes it does not overlap across', () => {
    const tall = { w: 1440, h: 1200 }
    expect(placeOver(card, [filters], { w: 480, h: 247 }, tall).y).toBe(454)
    expect(placeOver(card, [{ x: 0, y: 600, w: 100, h: 40 }], { w: 480, h: 247 }, tall).y).toBe(454)
  })

  it('says when there is no room below what it must not cover, and stays on screen', () => {
    const p = placeOver(card, [filters, viewSwitch], { w: 480, h: 289 }, at1024)
    expect(p.fits).toBe(false)
    expect(p.y).toBe(at1024.h - EDGE - 289)
  })

  it('counts only the steps a person sees, always the one they are on', () => {
    expect(shownSteps(4, 1, (i) => i === 0 || i === 3)).toEqual([1, 2])
    expect(shownSteps(3, 0, () => true)).toEqual([0])
  })

  it('finds the later steps done already, up to one that opens another page', () => {
    const chapter: TourChapter = {
      id: 'help', title: 'Help', guide: [],
      steps: [
        { key: 'a', title: 'A', body: 'A.' },
        { key: 'b', title: 'B', body: 'B.', doIt: { label: 'Do', done: '#open' } },
        { key: 'c', title: 'C', body: 'C.', doIt: { label: 'Do', done: '#shut' } },
        { key: 'd', title: 'D', body: 'D.', route: '/tickets' },
        { key: 'e', title: 'E', body: 'E.', doIt: { label: 'Do', done: '#open' } },
      ],
    }
    const has = (sel: string) => sel === '#open'
    const here = { pathname: '/', search: '' }
    expect(doneAhead(chapter, { c: 2, s: 0 }, here, has)).toBe('2:1')
    expect(doneAhead(chapter, { c: 2, s: 3 }, here, has)).toBe('2:4')
    expect(doneAhead(chapter, { c: 2, s: 1 }, here, () => false)).toBe('')
    expect(aheadHas('2:1,4', 2, 4)).toBe(true)
    expect(aheadHas('2:1,4', 1, 4)).toBe(false)
    expect(aheadHas('', 2, 1)).toBe(false)
  })
})
