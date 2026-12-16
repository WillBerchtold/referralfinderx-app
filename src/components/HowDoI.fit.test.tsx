import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HowDoILinks, type HowDoIAid } from './HowDoI'

/*
 * In the search drawer (the office opened from the results) a "How do I…?"
 * list drawn at its full height whatever the room would, on a short laptop
 * window, run off the top of the screen or under the drawer's sticky title
 * band, and its first titles could not be read or picked. The list keeps to
 * the room on the side it opens and scrolls inside itself.
 *
 * jsdom lays nothing out: the link's place, the list's drawn height and the
 * drawer's scroll box are given.
 */

const AIDS: HowDoIAid[] = [
  { id: 'a', title: 'Reading an office record', to: '/docs/a' },
  { id: 'b', title: 'Checking whether a record is current', to: '/docs/b' },
  { id: 'c', title: 'Closing an office', to: '/docs/c' },
]

function rect(top: number, height: number, left = 0, width = 100): DOMRect {
  return { top, bottom: top + height, left, right: left + width, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

/** The drawer's shape: one scroll box holding a sticky title band and the record. */
function renderInDrawer(bandHeight: number | null) {
  return render(
    <MemoryRouter>
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        {bandHeight !== null && <header data-testid="band" style={{ position: 'sticky', top: 0 }}>Title</header>}
        <div>
          <HowDoILinks aids={AIDS} align="end" />
        </div>
      </div>
    </MemoryRouter>,
  )
}

function open(linkTop: number, listHeight: number) {
  const button = screen.getByRole('button', { name: 'How do I…?' })
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(rect(linkTop, 24))
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(listHeight)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(listHeight)
  fireEvent.click(button)
  const panel = screen.getByRole('dialog', { name: 'How do I…?' })
  const list = panel.querySelector('ul') as HTMLElement
  return { panel, list }
}

/** The list's height cap in px, wherever the fix puts it (the list or its card); null when uncapped. */
function cap(panel: HTMLElement, list: HTMLElement): number | null {
  for (const el of [list, panel]) {
    const v = el.style.maxHeight
    if (v) return parseFloat(v)
  }
  return null
}

function scrolls(panel: HTMLElement, list: HTMLElement): boolean {
  return [list, panel].some((el) => el.style.overflowY === 'auto' || el.style.overflowY === 'scroll' ||
    /\boverflow-y-auto\b/.test(el.className))
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('HowDoI: the list keeps to the room it has', () => {
  it('a list taller than the room on either side opens to the larger side, capped to that room, and scrolls', () => {
    renderInDrawer(null)
    const scroller = screen.getByTestId('scroller')
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(rect(0, window.innerHeight, 0, 560))
    // A short window: the link 500 px down, 244 px left below it; a 600 px list fits neither side.
    const { panel, list } = open(500, 600)
    expect(panel.className).toContain('bottom-full')
    const c = cap(panel, list)
    expect(c).not.toBeNull()
    // Never more than the room above the link (500 px less the 8 px gap), and still a usable list.
    expect(c as number).toBeLessThanOrEqual(492)
    expect(c as number).toBeGreaterThanOrEqual(120)
    expect(scrolls(panel, list)).toBe(true)
  })

  it('in the drawer the room above stops under the sticky title band, so the first titles never sit beneath it', () => {
    renderInDrawer(128)
    const scroller = screen.getByTestId('scroller')
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(rect(0, window.innerHeight, 0, 560))
    vi.spyOn(screen.getByTestId('band'), 'getBoundingClientRect').mockReturnValue(rect(0, 128, 0, 560))
    const { panel, list } = open(500, 600)
    expect(panel.className).toContain('bottom-full')
    const c = cap(panel, list)
    expect(c).not.toBeNull()
    // 500 px to the top of the screen, but the band covers the top 128: at most 500 - 128 - 8.
    expect(c as number).toBeLessThanOrEqual(364)
    expect(scrolls(panel, list)).toBe(true)
  })

  it('a list that fits is left exactly as before: no cap', () => {
    renderInDrawer(128)
    const scroller = screen.getByTestId('scroller')
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(rect(0, window.innerHeight, 0, 560))
    vi.spyOn(screen.getByTestId('band'), 'getBoundingClientRect').mockReturnValue(rect(0, 128, 0, 560))
    // 236 px below the link is too little for 300; the 364 px under the band above is enough.
    const { panel, list } = open(500, 300)
    expect(panel.className).toContain('bottom-full')
    expect(cap(panel, list)).toBeNull()
  })
})
