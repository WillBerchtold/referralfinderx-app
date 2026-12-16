import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SampleKind } from '../../lib/tutorial'
import SamplePanel from './SamplePanel'

/**
 * On a phone at a large text size the sample panel and the tour's note do
 * not both fit above the foot, so the sample's own button would go under the
 * note (390x844 at 125 %: 349 + 431 tall in 681). The panel measures the room above the note and,
 * when its full height does not fit, draws the short form: the title, one
 * line of what would be saved, the button, then the result. jsdom has no
 * layout, so the boxes are stated; the pixel proof needs a real browser.
 */

const KINDS: SampleKind[] = ['add', 'approve', 'undo']
const FULL_H = 349
const NOTE_TOP = 340
const PANEL_TOP = 90

let phone: boolean
let noteTop: number

beforeEach(() => {
  phone = true
  noteTop = NOTE_TOP
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: phone && /max-width:\s*47\.5rem/.test(q), media: q, addEventListener() {}, removeEventListener() {} }))
  const note = document.createElement('div')
  note.setAttribute('data-tour-note', '')
  document.body.appendChild(note)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    if (this.hasAttribute('data-tour-note')) return r(noteTop, 431)
    if (this.hasAttribute('data-tour-sample')) return r(PANEL_TOP, FULL_H)
    return r(0, 0)
  })
  // the full panel is FULL_H tall; the short form is not measured (it is only drawn while the room is short)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-tour-sample') ? FULL_H : 0
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const panel = (kind: SampleKind) => document.querySelector<HTMLElement>(`[data-tour-sample="${kind}"]`)!
const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))) })

describe('the sample panel when the note leaves it too little room', () => {
  it.each(KINDS)('%s: a phone with 242 px above the note (349 needed) draws the short form, button kept', async (kind) => {
    render(<SamplePanel kind={kind} />)
    await frame()
    expect(panel(kind)).toHaveAttribute('data-sample-tight')
    expect(panel(kind).querySelector('[data-sample-act]')).not.toBeNull()
    expect(panel(kind)).toHaveTextContent('Nothing here is saved')
    // the facts' list is not drawn in the short form
    expect(panel(kind).querySelector('dl')).toBeNull()
  })

  it.each(KINDS)('%s: with the room there (note at 520), the full panel stays', async (kind) => {
    noteTop = 520
    render(<SamplePanel kind={kind} />)
    await frame()
    expect(panel(kind)).not.toHaveAttribute('data-sample-tight')
  })

  it('a desk (no phone width) never draws the short form', async () => {
    phone = false
    render(<SamplePanel kind="add" />)
    await frame()
    expect(panel('add')).not.toHaveAttribute('data-sample-tight')
    expect(panel('add').querySelector('dl')).not.toBeNull()
  })

  it('opens out again when the note moves down and the room is there', async () => {
    render(<SamplePanel kind="approve" />)
    await frame()
    expect(panel('approve')).toHaveAttribute('data-sample-tight')
    noteTop = 520
    await frame()
    expect(panel('approve')).not.toHaveAttribute('data-sample-tight')
  })

  it('the short form still does the step: pressing the button shows the result, and the add result drops the line above it', async () => {
    render(<SamplePanel kind="add" />)
    await frame()
    expect(panel('add')).toHaveTextContent('Sample Dermatology, Dermatology, Caledonia')
    await act(async () => { panel('add').querySelector<HTMLButtonElement>('[data-sample-act]')!.click() })
    await frame()
    expect(panel('add')).toHaveTextContent('Submitted for review')
    expect(panel('add')).not.toHaveTextContent('Sample Dermatology, Dermatology, Caledonia')
    expect(panel('add').querySelector('[data-sample-result]')).not.toBeNull()
  })

  it('undo keeps its confirm and its restored row in the short form (the step waits for the row)', async () => {
    render(<SamplePanel kind="undo" />)
    await frame()
    await act(async () => { panel('undo').querySelector<HTMLButtonElement>('[data-sample-act]')!.click() })
    await frame()
    expect(panel('undo')).toHaveTextContent('Undo back to this point?')
    await act(async () => { panel('undo').querySelector<HTMLButtonElement>('[data-sample-act]')!.click() })
    await frame()
    expect(panel('undo').querySelector('[data-sample-row="restored"]')).not.toBeNull()
    expect(panel('undo')).toHaveTextContent('Restored')
  })
})
