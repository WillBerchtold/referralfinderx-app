/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CALLOUT_ZOOM_MAX,
  CALLOUT_ZOOM_MAX_NARROW,
  CALLOUT_ZOOM_MIN,
  calloutZoom,
  PHONE_MARKER_PLACES,
  phoneMarkerPlace,
  type DocFigure,
} from '../lib/docs'
import { DOCS_BODIES } from '../lib/docsSource'
import FigureCallouts from './FigureCallouts'

/**
 * The numbered callouts, checked against the four things that would make them
 * worthless if any one of them were wrong:
 *
 *   1. A marker is where its rect says it is. An overlay that is off by a
 *      constant offset looks entirely plausible and teaches the wrong control,
 *      which is why the geometry is asserted against the capture tool's own
 *      measured pixels rather than against itself.
 *   2. Pointing at a marker and pointing at its legend row do the same thing,
 *      by hover and by click: a reader points at either the number or its
 *      description, and the description is half of the callout.
 *   3. Every callout is reachable and operable from the keyboard, with the
 *      relationship between a number and its label exposed to assistive
 *      technology. This is a health-center application.
 *   4. There is always a way back. A reader stranded in a magnified figure is
 *      a worse outcome than a figure that never magnified.
 *
 * Plus: `prefers-reduced-motion` drops the animation and keeps the behavior.
 */

/* The two figures this test reads are in `src/test/docsFixture.ts`, with the
   numbers a real capture produced. The generated bundle changes whenever the
   guides are refreshed; the overlay's geometry does not. */
vi.mock('../lib/docsBundle/manifest.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_MANIFEST }))
vi.mock('../lib/docsBundle/bodies.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_BODIES }))

/* `PHONE_MARKER_PLACES` is empty while the guides carry no pictures, so the
   listed-disc branch (`data-phone` set) would go untested. A test may list a
   place for the fixture's figure through `listedPlace`; every other call is
   the real `phoneMarkerPlace`. */
const { listedPlace } = vi.hoisted(() => ({
  listedPlace: { current: null as null | ((figureKey: string, n: number) => string | null) },
}))
vi.mock('../lib/docs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/docs')>()
  return {
    ...actual,
    phoneMarkerPlace: (figureKey: string, n: number) =>
      listedPlace.current ? listedPlace.current(figureKey, n) : actual.phoneMarkerPlace(figureKey, n),
  }
})

/* The disc's size, from `index.css`. Repeated here because the position proof
   has to compute what the stylesheet computes. */
const DISC = 24

/**
 * The measurement `74-column-picker` was published from -- the guide's
 * screenshot manifest (light reader, dark theme, kept with the guide's
 * sources), the figure captured at `scale: 2` over the whole viewport.
 *
 * `box` is the capture tool's own integer image-pixel box for each callout,
 * copied here from that manifest by hand. The bundle carries the same numbers
 * as fractions of `image`, and the test below multiplies them back out: if the
 * two disagree by so much as a pixel, something between the capture and the
 * component has re-interpreted them.
 *
 * It was `10-detail-panel-only` while the reader read a fixture. The figures
 * are the same shape of thing and the proof is the same proof; this one is
 * used because it is a figure whose measurement the published bundle actually
 * carries.
 */
const MEASURED = {
  image: { w: 3200, h: 1900 },
  boxes: [
    { n: 1, label: 'Choose columns', box: { x: 2213, y: 914, w: 56, h: 56 } },
    { n: 2, label: 'Columns', box: { x: 1770, y: 992, w: 485, h: 30 } },
    { n: 3, label: 'Add columns', box: { x: 1770, y: 1411, w: 485, h: 30 } },
  ],
}

/** The annotated figure out of the published bundle, by the key it was captured under. */
function figureOf(id: string, key: string): DocFigure {
  const body = DOCS_BODIES[id]
  if (!body) throw new Error(`no body in the bundle for ${id}`)
  for (const block of body.blocks) {
    if (block.type === 'figure' && block.figure.key === key) return block.figure
  }
  throw new Error(`no figure ${key} in ${id}`)
}

const record = () => figureOf('ch-4', '74-column-picker')
const wizard = () => figureOf('ch-16', '40-bulk-edit')

interface Media {
  /** A fine pointer that can hover -- a mouse. False is a touch screen. */
  hover?: boolean
  /** At or above `sm`. False is the phone preset. */
  wide?: boolean
  reduce?: boolean
}

function stubMedia({ hover = true, wide = true, reduce = false }: Media = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reduce
      : query.includes('hover')
        ? hover
        : query.includes('min-width')
          ? wide
          : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

function renderFigure(figure: DocFigure = record()) {
  const still = figure.still.light
  return render(
    <FigureCallouts figure={figure} still={still} frameRatio={`${still.w} / ${still.h}`}>
      <img src={still.src} width={still.w} height={still.h} alt={figure.alt} />
    </FigureCallouts>,
  )
}

const markers = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.docs-callouts__marker'))

const legend = () => screen.getByRole('list', { name: 'Numbered items in this figure' })
const legendRows = () => within(legend()).getAllByRole('button')
const varOf = (element: HTMLElement, name: string) => Number(element.style.getPropertyValue(name))

beforeEach(() => {
  stubMedia()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/* ------------------------------------------------------------ the markers */

describe('the markers', () => {
  it('draws one per callout, carrying its own rect and nothing else', () => {
    const { container } = renderFigure()
    const found = markers(container)
    expect(found).toHaveLength(3)

    for (const [i, marker] of found.entries()) {
      const callout = record().callouts[i]
      expect(marker).toHaveTextContent(String(callout.n))
      expect(varOf(marker, '--co-mx')).toBe(callout.rect[0])
      expect(varOf(marker, '--co-my')).toBe(callout.rect[1])
    }
  })

  /**
   * The highest-rated risk in the plan, tested against real numbers.
   *
   * The fractions in the fixture are multiplied back out by the image's own
   * pixel size and compared with the box the capture tool measured from the
   * DOM. Then the stylesheet's own placement rule is evaluated at a real
   * rendered width, and each marker is required to sit with its right edge
   * exactly on its subject's left edge and its bottom edge exactly on its top
   * edge -- so a constant
   * offset in either axis, the failure that would look plausible on screen,
   * fails here by the size of the offset.
   */
  it('lands on its subject: every rect round-trips to the measured pixels', () => {
    for (const { n, label, box } of MEASURED.boxes) {
      const callout = record().callouts.find((c) => c.n === n)
      if (!callout) throw new Error(`no callout ${n}`)
      expect(callout.label).toBe(label)

      const [x, y, w, h] = callout.rect
      expect(Math.round(x * MEASURED.image.w)).toBe(box.x)
      expect(Math.round(y * MEASURED.image.h)).toBe(box.y)
      expect(Math.round(w * MEASURED.image.w)).toBe(box.w)
      expect(Math.round(h * MEASURED.image.h)).toBe(box.h)
    }
  })

  it.each([832, 600, 358])('places every disc on its corner and inside a %ipx frame', (frame) => {
    const scale = frame / MEASURED.image.w
    const height = MEASURED.image.h * scale

    for (const { n, box } of MEASURED.boxes) {
      const [x, y] = record().callouts.find((c) => c.n === n)!.rect

      /* `index.css`: left is max(0, min(x * 100% - disc, 100% - disc)); top
         is max(0, y * 100% - disc), both against the overlay layer, which is
         the picture's own box. */
      const left = Math.max(0, Math.min(x * frame - DISC, frame - DISC))
      const top = Math.max(0, y * height - DISC)

      /* Outside the subject, up and to the left: the disc's right edge on the
         subject's left edge and its bottom edge on the subject's top edge, so
         it touches the corner and covers none of the subject. (A subject at
         the very top or left of the picture has its disc pushed inside the
         frame; the stills carry a margin of blank picture for that.) */
      if (box.x * scale >= DISC) expect(left + DISC).toBeCloseTo(box.x * scale, 1)
      if (box.y * scale >= DISC) expect(top + DISC).toBeCloseTo(box.y * scale, 1)

      /* And wholly inside the picture, so nothing is half a disc. */
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + DISC).toBeLessThanOrEqual(frame + 0.001)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top + DISC).toBeLessThanOrEqual(height + 0.001)
    }
  })

  /* Under 30rem (the reader): the disc is 5% of the picture, never under
     18px or over 26px, and its two-tone ring is drawn inside it, so the
     whole disc -- ring included -- stays in the quarter outside its
     subject's corner. That is what keeps it off the words that start at the
     subject's left edge or sit on the subject's top line on a 358px frame. */
  it.each([358, 326])('on a %ipx phone frame, keeps the whole disc outside its subject\'s corner', (frame) => {
    const disc = Math.min(26, Math.max(18, 0.05 * frame))
    const scale = frame / MEASURED.image.w
    const height = MEASURED.image.h * scale
    for (const { n, box } of MEASURED.boxes) {
      const [x, y] = record().callouts.find((c) => c.n === n)!.rect
      const left = Math.max(0, Math.min(x * frame - disc, frame - disc))
      const top = Math.max(0, y * height - disc)
      /* No ring outside the box: the disc's own edge is its painted edge. */
      expect(left + disc).toBeLessThanOrEqual(box.x * scale + 0.001)
      expect(top + disc).toBeLessThanOrEqual(box.y * scale + 0.001)
    }
  })

  it('has the phone rule in the stylesheet: a fraction of the picture, ring inside', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')
    const layer = /\.docs-callouts__layer \{([\s\S]*?)\n\}/.exec(css)
    expect(layer).not.toBeNull()
    /* `cqw` resolves against the layer, which is the picture's own box. */
    expect(layer![1]).toContain('container-type: inline-size;')
    const phone = /@media \(max-width: 29\.999rem\) \{\n  \.docs-callouts \{([\s\S]*?)\n\}\n/.exec(css)
    expect(phone).not.toBeNull()
    expect(phone![1]).toContain('--co-disc: clamp(var(--co-disc-min), 5cqw, var(--co-disc-lg));')
    /* The tokens hold the values the literals had (18px floor, 26px ceiling), so the computed size is unchanged. */
    expect(/--co-disc-min:\s*18px;/.test(css)).toBe(true)
    expect(/--co-disc-lg:\s*26px;/.test(css)).toBe(true)
    /* Both states draw their two colors as inset rings, never outside the disc. */
    const shadows = Array.from(phone![1].matchAll(/box-shadow: ([^;]+);/g), (m) => m[1])
    expect(shadows).toHaveLength(2)
    for (const shadow of shadows) {
      for (const part of shadow.split(/,(?![^(]*\))/)) expect(part.trim().startsWith('inset ')).toBe(true)
    }
    /* `%` would be wrong here: top and height resolve it against the layer's height. */
    expect(phone![1]).not.toMatch(/--co-disc:[^;]*%/)
  })

  it('has the stylesheet say the same thing: outside the top-left corner, shrinking towards it', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')
    const rule = /\.docs-callouts__marker \{([\s\S]*?)\n\}/.exec(css)
    expect(rule).not.toBeNull()
    expect(rule![1]).toContain('left: max(0px, min(calc(var(--co-mx) * 100% - var(--co-disc)), calc(100% - var(--co-disc))));')
    expect(rule![1]).toContain('top: max(0px, calc(var(--co-my) * 100% - var(--co-disc)));')
    expect(rule![1]).toContain('transform-origin: 100% 100%;')
  })

  it('is a second rendering of the legend row, not a second tab stop', () => {
    const { container } = renderFigure()
    for (const marker of markers(container)) {
      expect(marker).toHaveAttribute('tabindex', '-1')
    }
    expect(container.querySelector('.docs-callouts__layer')).toHaveAttribute('aria-hidden', 'true')
  })

  /* As <button>s, the markers would make a target-size scan count each 18px
     disc on a phone as a control under 44px. They are not controls -- the
     legend row is -- so they are spans with no role, and the target-size
     check's selector for "an interactive element" finds none of them. */
  it('is not a control: a span with no role that the target-size selector does not find', () => {
    const { container } = renderFigure()
    const found = markers(container)
    expect(found.length).toBeGreaterThan(0)
    for (const marker of found) {
      expect(marker.tagName).toBe('SPAN')
      expect(marker).not.toHaveAttribute('role')
      expect(marker).not.toHaveAttribute('type')
    }
    const controls =
      'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],' +
      '[role=checkbox],[role=switch],[role=radio],[role=option],[tabindex]:not([tabindex="-1"])'
    expect(container.querySelector('.docs-callouts__layer')!.querySelectorAll(controls)).toHaveLength(0)
  })
})

/* -------------------------------------------- a phone placement, per figure */

/**
 * Under 30rem a few discs sit on their subject's own row instead of outside
 * its corner (docs.ts PHONE_MARKER_PLACES), because the corner is on the row
 * above at a fifth of the shot size: searching-start disc 3 read as Town or
 * county, and master-dashboard-needs-you disc 2 touched "The oldest…".
 */
describe('the phone placement', () => {
  /* The real bundle, read from disk: this file mocks bodies.json with the
     fixture, and the table names figures of the real guide. */
  const real = JSON.parse(
    readFileSync(join(process.cwd(), 'src', 'lib', 'docsBundle', 'bodies.json'), 'utf8'),
  ) as Record<string, { blocks?: Array<{ type: string; figure: DocFigure }> }>
  function bundled(key: string): DocFigure | null {
    for (const body of Object.values(real)) {
      for (const block of body.blocks ?? []) {
        if (block.type === 'figure' && block.figure.key === key) return block.figure
      }
    }
    return null
  }

  it('names only real figures and callouts in the bundle, so a re-shoot cannot move a disc silently', () => {
    // The shipped bundle carries no guide pictures, so it has no figure and
    // the table is empty. A figure in a later bundle brings
    // its own entry, and each entry is held to a real figure and callout.
    const keys = Object.keys(PHONE_MARKER_PLACES)
    const anyFigure = Object.keys(real).some((id) => (real[id].blocks ?? []).some((block) => block.type === 'figure'))
    if (!anyFigure) expect(keys).toEqual([])
    for (const key of keys) {
      const figure = bundled(key)
      expect(figure, `${key} is a bundled figure`).not.toBeNull()
      for (const n of Object.keys(PHONE_MARKER_PLACES[key]).map(Number)) {
        expect(figure!.callouts.some((c) => c.n === n), `${key} has callout ${n}`).toBe(true)
      }
    }
  })

  it('marks the listed discs, and only those, and gives every disc its subject\'s size', () => {
    // No figure of the shipped guides has a listed disc, so the fixture's
    // figure stands for any: with nothing listed, every disc keeps the corner.
    const figure = record()
    const { container } = renderFigure(figure)
    expect(markers(container).length).toBeGreaterThan(0)
    for (const marker of markers(container)) {
      const n = Number(marker.textContent)
      const callout = figure.callouts.find((c) => c.n === n)!
      expect(marker.getAttribute('data-phone')).toBe(phoneMarkerPlace(figure.key, n))
      expect(varOf(marker, '--co-mw')).toBe(callout.rect[2])
      expect(varOf(marker, '--co-mh')).toBe(callout.rect[3])
    }
    expect(phoneMarkerPlace('searching-start', 3)).toBeNull()
    expect(phoneMarkerPlace(figure.key, 1)).toBeNull()
  })

  it('a listed disc carries its place in data-phone, and an unlisted one none', () => {
    // The table is empty while the guides carry no pictures, so the fixture's
    // figure is listed here (callout 1 at 'left') to reach the listed branch.
    const figure = record()
    listedPlace.current = (key, n) => (key === figure.key && n === 1 ? 'left' : null)
    try {
      const { container } = renderFigure(figure)
      const all = markers(container)
      expect(all.length).toBeGreaterThan(1)
      const first = all.find((m) => m.textContent === '1')!
      expect(first.getAttribute('data-phone')).toBe(phoneMarkerPlace(figure.key, 1))
      expect(first.getAttribute('data-phone')).toBe('left')
      for (const marker of all.filter((m) => m !== first)) expect(marker.hasAttribute('data-phone')).toBe(false)
    } finally {
      listedPlace.current = null
    }
  })

  it('has the rule in the phone block of the stylesheet, and nowhere a desk reads it', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')
    const phone = /@media \(max-width: 29\.999rem\) \{\n  \.docs-callouts \{([\s\S]*?)\n\}\n/.exec(css)
    expect(phone).not.toBeNull()
    expect(phone![1]).toContain(
      'top: max(0px, min(calc((var(--co-my) + var(--co-mh) / 2) * 100% - var(--co-disc) / 2), calc(100% - var(--co-disc))));',
    )
    expect(phone![1]).toContain(
      'left: max(0px, min(calc((var(--co-mx) + var(--co-mw)) * 100% + var(--ds-space-0h)), calc(100% - var(--co-disc))));',
    )
    expect(phone![1]).toContain(
      "[data-phone='left'] {\n    left: max(0px, min(calc(var(--co-mx) * 100% - var(--co-disc) - var(--ds-space-0h)), calc(100% - var(--co-disc))));",
    )
    expect(phone![1]).toContain(
      "[data-phone='above-end'] {\n    top: max(0px, calc(var(--co-my) * 100% - var(--co-disc)));\n" +
        '    left: max(0px, min(calc((var(--co-mx) + var(--co-mw)) * 100% - var(--co-disc)), calc(100% - var(--co-disc))));',
    )
    expect(phone![1]).toContain(
      "[data-phone='below-end'] {\n    top: max(0px, min(calc((var(--co-my) + var(--co-mh)) * 100%), calc(100% - var(--co-disc))));\n" +
        '    left: max(0px, min(calc((var(--co-mx) + var(--co-mw)) * 100% - var(--co-disc)), calc(100% - var(--co-disc))));',
    )
    expect(phone![1]).toContain(
      "[data-phone='below-start'] {\n    top: max(0px, min(calc((var(--co-my) + var(--co-mh)) * 100%), calc(100% - var(--co-disc))));\n" +
        '    left: max(0px, min(calc(var(--co-mx) * 100%), calc(100% - var(--co-disc))));',
    )
    expect(phone![1]).toContain("[data-phone='edge'] {\n    left: max(0px, calc(100% - var(--co-disc)));")
    expect(css.split('[data-phone').length - 1).toBe(phone![1].split('[data-phone').length - 1)
  })

  /* The stylesheet's arithmetic at a real phone frame (358px at 390, 326 at
     360): a listed disc is centered on its subject's row and touches the side
     it is listed for, wholly inside the picture. */
  it.each([358, 326])('on a %ipx phone frame, sits each listed disc on its own row', (frame) => {
    const disc = Math.min(26, Math.max(18, 0.05 * frame))
    for (const [key, places] of Object.entries(PHONE_MARKER_PLACES)) {
      const figure = bundled(key)!
      const height = (frame * figure.still.dark.h) / figure.still.dark.w
      for (const [n, place] of Object.entries(places)) {
        const [x, y, w, h] = figure.callouts.find((c) => c.n === Number(n))!.rect
        if (place === 'above-end') {
          /* On the subject's top edge, its right end under the disc's right
             edge (clamped inside the picture), covering none of it. */
          const top = Math.max(0, y * height - disc)
          const left = Math.max(0, Math.min((x + w) * frame - disc, frame - disc))
          /* Its bottom on the subject's top edge; a subject near the top of
             the picture (blank margin shorter than a disc) is held inside
             the frame instead (the disc then dips into it by the shortfall). */
          if (top > 0) expect(top + disc, `${key} ${n}`).toBeLessThanOrEqual(y * height + 0.001)
          else expect(top, `${key} ${n}`).toBe(0)
          expect(left + disc, `${key} ${n}`).toBeLessThanOrEqual((x + w) * frame + 0.001)
          expect(left).toBeGreaterThanOrEqual(0)
          expect(left + disc).toBeLessThanOrEqual(frame + 0.001)
          continue
        }
        if (place === 'edge') {
          /* Centred on the row, its right edge on the picture's. */
          const top = Math.max(0, Math.min((y + h / 2) * height - disc / 2, height - disc))
          expect(top + disc / 2, `${key} ${n}`).toBeCloseTo((y + h / 2) * height, 1)
          continue
        }
        if (place === 'below-end' || place === 'below-start') {
          /* Its top on the subject's bottom edge (held inside the picture),
             its right end under the disc's right edge or its left end on
             the subject's left. */
          const top = Math.max(0, Math.min((y + h) * height, height - disc))
          const left =
            place === 'below-end'
              ? Math.max(0, Math.min((x + w) * frame - disc, frame - disc))
              : Math.max(0, Math.min(x * frame, frame - disc))
          if (top < height - disc) expect(top, `${key} ${n}`).toBeCloseTo((y + h) * height, 1)
          expect(left).toBeGreaterThanOrEqual(0)
          expect(left + disc).toBeLessThanOrEqual(frame + 0.001)
          continue
        }
        const top = Math.max(0, Math.min((y + h / 2) * height - disc / 2, height - disc))
        const left =
          place === 'left'
            ? Math.max(0, Math.min(x * frame - disc - 4, frame - disc))
            : Math.max(0, Math.min((x + w) * frame + 4, frame - disc))
        /* Centred on the row: the disc's middle is on the subject's middle. */
        expect(top + disc / 2, `${key} ${n}`).toBeCloseTo((y + h / 2) * height, 1)
        /* Beside the subject on its listed side, covering none of it. */
        if (place === 'left') expect(left + disc).toBeLessThanOrEqual(x * frame + 0.001)
        else expect(left).toBeGreaterThanOrEqual((x + w) * frame - 0.001 - Math.max(0, (x + w) * frame + 4 + disc - frame))
        expect(left).toBeGreaterThanOrEqual(0)
        expect(left + disc).toBeLessThanOrEqual(frame + 0.001)
      }
    }
  })
})

/* ------------------------------------------------------- pointing at one */

describe('pointing at a callout', () => {
  /* Hover lights the ring and the row, and nothing moves.
     Magnifying is a click, a tap or a key, never a pointer resting. */
  it('highlights on hover and never magnifies, from the legend row', () => {
    vi.useFakeTimers()
    const { container } = renderFigure()
    const row = legendRows()[2]

    fireEvent.pointerOver(row)
    expect(row).toHaveAttribute('data-on')
    expect(markers(container)[2]).toHaveAttribute('data-on')

    act(() => void vi.advanceTimersByTime(2000))
    expect(row).toHaveAttribute('aria-pressed', 'false')
    expect(varOf(container.querySelector<HTMLElement>('.docs-callouts')!, '--co-k')).toBe(1)
    expect(container.querySelector('.docs-callouts')).not.toHaveAttribute('data-focused')
  })

  it('does the same from the marker on the picture', () => {
    vi.useFakeTimers()
    const { container } = renderFigure()

    fireEvent.pointerOver(markers(container)[1])
    expect(legendRows()[1]).toHaveAttribute('data-on')

    act(() => void vi.advanceTimersByTime(2000))
    expect(legendRows()[1]).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps a clicked focus when the pointer leaves the figure', () => {
    const { container } = renderFigure()
    const row = legendRows()[0]

    fireEvent.click(row)
    fireEvent.pointerOut(container.querySelector('.docs-callouts')!, { relatedTarget: document.body })
    expect(legendRows()[0]).toHaveAttribute('aria-pressed', 'true')
  })

  it('starts nothing at all when the pointer cannot hover', () => {
    vi.useFakeTimers()
    stubMedia({ hover: false })
    const { container } = renderFigure()

    fireEvent.pointerOver(legendRows()[0])
    fireEvent.pointerOver(markers(container)[0])
    act(() => void vi.advanceTimersByTime(400))

    expect(legendRows()[0]).not.toHaveAttribute('data-on')
  })

  it('focuses on a click of the legend row', () => {
    renderFigure()
    fireEvent.click(legendRows()[2])
    expect(legendRows()[2]).toHaveAttribute('aria-pressed', 'true')
  })

  it('focuses on a click of the marker, and moves focus to the row it belongs to', () => {
    const { container } = renderFigure()
    fireEvent.click(markers(container)[2])
    expect(legendRows()[2]).toHaveAttribute('aria-pressed', 'true')
    /* Pointer and keyboard converge on one control rather than two. */
    expect(document.activeElement).toBe(legendRows()[2])
  })

  it('magnifies onto the callout, and only while one is focused', () => {
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!
    expect(varOf(root, '--co-k')).toBe(1)

    fireEvent.click(legendRows()[2])
    const rect = record().callouts[2].rect
    expect(varOf(root, '--co-k')).toBeCloseTo(calloutZoom(rect), 6)
    expect(varOf(root, '--co-k')).toBeGreaterThan(CALLOUT_ZOOM_MIN)
    /* Centred on the rect, which is what the stage's clamp then works from. */
    expect(varOf(root, '--co-cx')).toBeCloseTo(rect[0] + rect[2] / 2, 6)
    expect(varOf(root, '--co-cy')).toBeCloseTo(rect[1] + rect[3] / 2, 6)
  })

  it('magnifies further on a phone, where the frame is 358px of a screenshot', () => {
    const wide = calloutZoom(record().callouts[2].rect, CALLOUT_ZOOM_MAX)
    const phone = calloutZoom(record().callouts[2].rect, CALLOUT_ZOOM_MAX_NARROW)
    expect(wide).toBe(CALLOUT_ZOOM_MAX)
    expect(phone).toBeGreaterThan(wide)

    stubMedia({ hover: false, wide: false })
    const { container } = renderFigure()
    fireEvent.click(legendRows()[2])
    expect(varOf(container.querySelector<HTMLElement>('.docs-callouts')!, '--co-k')).toBeCloseTo(phone, 6)
  })

  /* Never past the capture's own pixels. The fixture capture is
     3200 px wide; the frame's width in device pixels sets the ceiling. */
  function withFrame(cssWidth: number, dpr: number, run: () => void) {
    const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    const ratio = window.devicePixelRatio
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => cssWidth })
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: dpr })
    try {
      run()
    } finally {
      if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: ratio })
    }
  }

  it('stops magnifying where the capture runs out of pixels', () => {
    withFrame(800, 1, () => {
      const { container } = renderFigure()
      fireEvent.click(legendRows()[2])
      /* 3200 / 800 = 4 capture pixels per screen pixel at fit: the full zoom. */
      expect(varOf(container.querySelector<HTMLElement>('.docs-callouts')!, '--co-k')).toBeCloseTo(CALLOUT_ZOOM_MAX, 6)
    })
    cleanup()
    withFrame(800, 2, () => {
      const { container } = renderFigure()
      fireEvent.click(legendRows()[2])
      /* On a 2x screen only 2 are left. */
      expect(varOf(container.querySelector<HTMLElement>('.docs-callouts')!, '--co-k')).toBeCloseTo(2, 6)
    })
  })

  /* A density query that the test can move: each `(resolution: N)` query
     answers only for its own N, as a browser's does. */
  function stubDensity() {
    const listeners = new Map<string, Set<() => void>>()
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('hover') || query.includes('min-width'),
      media: query,
      addEventListener: (_: string, fn: () => void) => {
        if (!listeners.has(query)) listeners.set(query, new Set())
        listeners.get(query)!.add(fn)
      },
      removeEventListener: (_: string, fn: () => void) => listeners.get(query)?.delete(fn),
    }))
    return (from: number, to: number) => {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: to })
      act(() => listeners.get(`(resolution: ${from}dppx)`)?.forEach((fn) => fn()))
    }
  }

  it('follows every browser-zoom step, not only the first', () => {
    const move = stubDensity()
    withFrame(800, 1, () => {
      const { container } = renderFigure()
      const root = container.querySelector<HTMLElement>('.docs-callouts')!
      fireEvent.click(legendRows()[2])
      expect(varOf(root, '--co-k')).toBeCloseTo(4, 6)
      move(1, 2)
      expect(varOf(root, '--co-k')).toBeCloseTo(2, 6)
      /* The second step is heard on the query for the new density. */
      move(2, 1.5)
      expect(varOf(root, '--co-k')).toBeCloseTo(3200 / (800 * 1.5), 6)
    })
  })

  it('hands focus to the active row when Fit goes away while it has focus', () => {
    const move = stubDensity()
    withFrame(800, 1, () => {
      renderFigure()
      fireEvent.click(legendRows()[2])
      const fit = screen.getByRole('button', { name: 'Fit the figure back in frame' })
      fit.focus()
      /* A 4x screen leaves this capture under one pixel per screen pixel: no zoom, no Fit. */
      move(1, 4)
      expect(screen.queryByRole('button', { name: 'Fit the figure back in frame' })).toBeNull()
      expect(document.activeElement).toBe(legendRows()[2])
    })
  })

  it('highlights in place, with no zoom and no Fit, where magnifying would show nothing new', () => {
    withFrame(1600, 2, () => {
      const { container } = renderFigure()
      fireEvent.click(legendRows()[2])
      const root = container.querySelector<HTMLElement>('.docs-callouts')!
      expect(legendRows()[2]).toHaveAttribute('aria-pressed', 'true')
      expect(varOf(root, '--co-k')).toBe(1)
      expect(root).toHaveAttribute('data-focused')
      expect(screen.queryByRole('button', { name: 'Fit the figure back in frame' })).toBeNull()
    })
  })
})

/* ----------------------------------------------------------- the keyboard */

describe('the keyboard', () => {
  it('reaches every callout, with the number and the label in one name', () => {
    renderFigure(wizard())
    const rows = legendRows()
    expect(rows).toHaveLength(3)

    for (const [i, row] of rows.entries()) {
      const callout = wizard().callouts[i]
      /* A native button, in the natural tab order: no tabindex to go stale,
         and Enter and Space are the platform's, not ours. */
      expect(row.tagName).toBe('BUTTON')
      expect(row).toHaveAttribute('type', 'button')
      expect(row).not.toHaveAttribute('tabindex')
      expect(row).toHaveAccessibleName(`${callout.n}. ${callout.label}`)
      /* And the visible words are inside that name, so a voice-control user
         can say what they can see (SC 2.5.3). */
      expect(row).toHaveTextContent(callout.label)
      expect(row).toHaveAttribute('aria-pressed', 'false')
    }
  })

  it('never swallows Enter or Space, so the platform can activate the row', () => {
    renderFigure()
    const row = legendRows()[0]
    row.focus()
    for (const key of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      row.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
  })

  it('moves through the legend with the arrows, and Home and End', () => {
    renderFigure(wizard())
    const rows = legendRows()
    rows[0].focus()

    fireEvent.keyDown(rows[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1])
    fireEvent.keyDown(rows[1], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(rows[0])
    const last = rows[rows.length - 1]
    fireEvent.keyDown(rows[0], { key: 'End' })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(last, { key: 'Home' })
    expect(document.activeElement).toBe(rows[0])
  })

  it('re-targets the magnification when one is already focused', () => {
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!
    const rows = legendRows()

    fireEvent.click(rows[0])
    rows[0].focus()
    expect(varOf(root, '--co-k')).toBeGreaterThan(1)

    fireEvent.keyDown(rows[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1])
    expect(rows[1]).toHaveAttribute('aria-pressed', 'true')
    expect(rows[0]).toHaveAttribute('aria-pressed', 'false')
    /* One continuous transform: the magnification never returns to fit on the
       way, and it lands centered on the callout it moved to rather than
       anywhere between the two. */
    expect(varOf(root, '--co-k')).toBeGreaterThan(1)
    const [x, y, w, h] = record().callouts[1].rect
    expect(varOf(root, '--co-cx')).toBeCloseTo(x + w / 2, 6)
    expect(varOf(root, '--co-cy')).toBeCloseTo(y + h / 2, 6)
  })

  it('operates every callout in turn without the pointer', () => {
    renderFigure(wizard())
    for (const row of legendRows()) {
      row.focus()
      fireEvent.click(row)
      expect(row).toHaveAttribute('aria-pressed', 'true')
    }
  })
})

/* ---------------------------------------------------------- the way back */

describe('the way back', () => {
  it('returns to fit on Escape, and leaves the reader where they were', () => {
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!
    const row = legendRows()[1]

    fireEvent.click(row)
    row.focus()
    expect(varOf(root, '--co-k')).toBeGreaterThan(1)

    fireEvent.keyDown(row, { key: 'Escape' })
    expect(varOf(root, '--co-k')).toBe(1)
    expect(legendRows()[1]).toHaveAttribute('aria-pressed', 'false')
    /* Escape undoes the zoom, not the reader's place in the document. */
    expect(document.activeElement).toBe(legendRows()[1])
  })

  it('offers a Fit control while focused, and hands focus back when it is used', () => {
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!
    expect(screen.queryByRole('button', { name: /^Fit/ })).toBeNull()

    fireEvent.click(legendRows()[2])
    const fit = screen.getByRole('button', { name: /^Fit/ })
    /* Label in name (SC 2.5.3): the accessible name opens with the word on it. */
    expect(fit).toHaveTextContent('Fit')

    fireEvent.click(fit)
    expect(varOf(root, '--co-k')).toBe(1)
    expect(screen.queryByRole('button', { name: /^Fit/ })).toBeNull()
    /* The control it came from, so pressing the way out never drops the
       reader onto the document body. */
    expect(document.activeElement).toBe(legendRows()[2])
  })

  it('lets the active row itself put the figure back', () => {
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!

    fireEvent.click(legendRows()[0])
    expect(varOf(root, '--co-k')).toBeGreaterThan(1)
    fireEvent.click(legendRows()[0])
    expect(varOf(root, '--co-k')).toBe(1)
    expect(legendRows()[0]).toHaveAttribute('aria-pressed', 'false')
  })

  it('brings the figure into view when a focus is off the fold, and never on a hover', () => {
    vi.useFakeTimers()
    /* jsdom reports every box as zero, which reads as "above the fold" -- the
       branch worth testing, because a portrait capture in the reader's column
       is taller than a 1024x768 window and a zoom the reader cannot see is
       not a zoom. */
    const scrollIntoView = vi.fn()
    /* jsdom does not implement it at all, which is also why the component
       calls it optionally. */
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })

    renderFigure()
    fireEvent.pointerOver(legendRows()[1])
    act(() => void vi.advanceTimersByTime(2000))
    expect(scrollIntoView).not.toHaveBeenCalled()

    fireEvent.click(legendRows()[1])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollIntoView
  })

  it('a hover before the click changes nothing: the click focuses', () => {
    renderFigure()
    const row = legendRows()[0]

    fireEvent.pointerOver(row)
    fireEvent.click(row)
    expect(row).toHaveAttribute('aria-pressed', 'true')
  })
})

/* ---------------------------------------------------- prefers-reduced-motion */

describe('under prefers-reduced-motion', () => {
  it('keeps every behaviour', () => {
    stubMedia({ reduce: true })
    const { container } = renderFigure()
    const root = container.querySelector<HTMLElement>('.docs-callouts')!

    fireEvent.click(legendRows()[1])
    /* The figure still focuses: the zoom is the function, not the flourish. */
    expect(varOf(root, '--co-k')).toBeGreaterThan(1)
    expect(root).toHaveAttribute('data-lit')
    expect(root).toHaveAttribute('data-focused')
    expect(container.querySelector('.docs-callouts__ring')).not.toBeNull()
    expect(screen.getByRole('button', { name: /^Fit/ })).toBeInTheDocument()

    fireEvent.keyDown(legendRows()[1], { key: 'Escape' })
    expect(varOf(root, '--co-k')).toBe(1)
  })

  it('drops the animation under the one reduced-motion rule', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')

    /* The focus transform runs on the calm 320ms step ... */
    const block = /\.docs-callouts \{([\s\S]*?)\n\}/.exec(css)
    expect(block).not.toBeNull()
    expect(block![1]).toContain('--co-k var(--ds-motion-slow) var(--ds-ease-in-out)')
    expect(block![1]).toContain('--co-cx var(--ds-motion-slow) var(--ds-ease-in-out)')
    expect(block![1]).toContain('--co-cy var(--ds-motion-slow) var(--ds-ease-in-out)')

    /* ... and under reduced motion the one rule for the whole app
       (base.css) turns every transition and animation off, rather than a
       second rule invented for this figure: the figure still focuses, it
       simply arrives. */
    const baseCss = readFileSync(join(process.cwd(), 'src', 'styles', 'base.css'), 'utf8').split(String.fromCharCode(13)).join('')
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(baseCss)
    expect(reduced).not.toBeNull()
    expect(reduced![1]).toContain('transition: none !important')
    expect(reduced![1]).toContain('animation: none !important')
  })
})

/* ------------------------------------------------------------ the tokens */

describe('the stylesheet', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')
  /* The layer's declarations with its prose taken out: a comment saying
     there is no backdrop-filter here would otherwise satisfy a check for
     one. */
  const layer = css
    .slice(css.indexOf('@property --co-k'), css.indexOf(' print --'))
    .replace(/\/\*[\s\S]*?\*\//g, '')

  it('exists, and reaches nothing outside the token set', () => {
    expect(layer).not.toBe('')
    /* No raw hex, anywhere. Every color is a token. */
    expect(layer).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    /* No new radius: only the token set's own (--r-xs, -s, -m, -l, -pill), and no
       px value masquerading as one. */
    const radii = new Set(Array.from(layer.matchAll(/--r-([\w-]+)/g), (m) => m[1]))
    expect(radii.size).toBeGreaterThan(0)
    for (const name of radii) expect(['xs', 's', 'm', 'l', 'pill']).toContain(name)
  })

  it('keeps the way out reachable on a figure taller than the window', () => {
    /* The pairing is subtle and silently reversible: `overflow: hidden` on the
       frame would make it a scroll container, and the sticky control inside
       would stick to a box that never scrolls -- so on a 1300px-tall record
       panel the reader would be magnified into a picture with no visible way
       back. jsdom lays nothing out, so the rule itself is the assertion. */
    const frame = /\.docs-callouts__frame \{([\s\S]*?)\n\}/.exec(layer)
    expect(frame).not.toBeNull()
    expect(frame![1]).toContain('overflow: clip')
    expect(frame![1]).not.toContain('overflow: hidden')

    const fit = /\.docs-callouts__fit \{([\s\S]*?)\n\}/.exec(layer)
    expect(fit).not.toBeNull()
    expect(fit![1]).toContain('position: sticky')
    /* 44px on both axes, which is the floor for a control a thumb has to find
       on a phone (SC 2.5.5). The size is the --hit-touch token, which the
       measurement block of index.css holds at 44px. */
    expect(fit![1]).toContain('min-width: var(--hit-touch)')
    expect(fit![1]).toContain('min-height: var(--hit-touch)')
    expect(css).toMatch(/--hit-touch:\s*44px;/)
  })

  it('lights the active legend row off the figure panel, and prints the figure without the panel', () => {
    const lit = /\.docs-callouts__row\[data-on\] \{([\s\S]*?)\n\}/.exec(css)
    expect(lit![1]).toContain('background: var(--surface);')
    expect(css).toMatch(/@media print \{[\s\S]*\.docs-figure \{ padding: 0; background: none; \}/)
  })

  it('lets a crop shorten a frame that clips with overflow: clip', () => {
    /* `overflow: clip` keeps the aspect ratio's automatic minimum, so without
       an explicit zero the picture stretches the frame past its crop. */
    const frame = /\.docs-figure__frame,\n\.docs-figure__missing \{([\s\S]*?)\n\}/.exec(css)
    expect(frame).not.toBeNull()
    expect(frame![1]).toMatch(/\n  min-height: 0;/)
  })

  it('has no backdrop-filter and nothing frosted', () => {
    expect(layer).not.toContain('backdrop-filter')
    expect(layer).not.toContain('blur(')
  })

  it('animates only transform and opacity', () => {
    for (const [, properties] of layer.matchAll(/\n\s*transition:\s*([^;]+);/g)) {
      const animated = properties
        .split(',')
        .map((part) => part.trim().split(/\s+/)[0])
        .filter(Boolean)
      for (const property of animated) {
        /* The three drivers are registered numbers; what they move is the
           stage's transform and nothing else. */
        expect(['transform', 'opacity', 'background-color', '--co-k', '--co-cx', '--co-cy']).toContain(property)
      }
    }
  })
})
