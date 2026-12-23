import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Tutorial from './Tutorial'
import { tour, type TourChapter, type TourMode, type TourStep } from '../lib/tutorial'
import { tick, useFakeClock, useRealClock } from '../test/fakeTimers'

/**
 * The coach-mark engine: moving through steps and
 * chapters, the keyboard, a missing target skipping gracefully, hands-on
 * steps waiting for the person, real actions walked up to and blocked,
 * and the two modes' way out.
 */

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

const step = (key: string, extra: Partial<TourStep> = {}): TourStep => ({ key, title: `Title ${key}`, body: `Body ${key}.`, ...extra })

function renderTour(chapters: TourChapter[], mode: TourMode = 'required') {
  const handlers = { onChapter: vi.fn(), onPause: vi.fn(), onFinish: vi.fn() }
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes><Route path="*" element={<Where />} /></Routes>
      <Tutorial chapters={chapters} open startAt={null} mode={mode} {...handlers} />
    </MemoryRouter>,
  )
  return handlers
}

const note = () => screen.getByRole('dialog')

beforeEach(() => {
  // The engine's timers and frames run on a fake clock the test moves (src/test/fakeTimers.ts).
  useFakeClock()
  // jsdom lays nothing out; the engine only needs targets to count as shown.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})

afterEach(() => {
  cleanup()
  useRealClock()
  vi.restoreAllMocks()
  document.querySelectorAll('[data-test-target]').forEach((el) => el.remove())
})

function addTarget(name: string, attrs: Record<string, string> = {}) {
  const el = document.createElement('button')
  el.dataset.tour = name
  el.dataset.testTarget = ''
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

describe('the tour engine', () => {
  it('reads each step as "Tour · step n of m" within its chapter, and says it to a screen reader', () => {
    renderTour([{ id: 'a', title: 'Chapter A', guide: [], steps: [step('1'), step('2')] }])
    expect(note()).toHaveTextContent('Tour · step 1 of 2')
    expect(note()).toHaveTextContent('Chapter A')
    expect(screen.getByRole('heading', { name: 'Title 1' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Chapter A. Step 1 of 2: Title 1')
    expect(note()).toHaveFocus()
  })

  it('moves with Next and Back, and with the arrow keys, across chapters', () => {
    const h = renderTour([
      { id: 'a', title: 'A', guide: [], steps: [step('1')] },
      { id: 'b', title: 'B', guide: [], steps: [step('2'), step('3')] },
    ])
    // The first step has nowhere to go back to: Pause and Next only.
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
    expect(h.onChapter).toHaveBeenLastCalledWith('b')
    fireEvent.keyDown(note(), { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument()
    fireEvent.keyDown(note(), { key: 'ArrowLeft' })
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Title 1' })).toBeInTheDocument()
    expect(h.onChapter).toHaveBeenLastCalledWith('a')
  })

  it('pauses on Esc or Pause in the required mode, keeping the chapter', () => {
    const h = renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1')] }, { id: 'b', title: 'B', guide: [], steps: [step('2')] }])
    expect(screen.queryByRole('button', { name: 'Skip the tour' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.keyDown(note(), { key: 'Escape' })
    expect(h.onPause).toHaveBeenCalledWith('b')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(h.onPause).toHaveBeenCalledTimes(2)
    expect(h.onFinish).not.toHaveBeenCalled()
  })

  it('ends for good on Skip or Esc in the skippable mode', () => {
    const h = renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2')] }], 'skippable')
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    fireEvent.keyDown(note(), { key: 'Escape' })
    expect(h.onFinish).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: 'Skip the tour' }))
    expect(h.onFinish).toHaveBeenCalledTimes(2)
    expect(h.onPause).not.toHaveBeenCalled()
  })

  it('finishes on the last step', () => {
    const h = renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1')] }])
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(h.onFinish).toHaveBeenCalledWith(false)
  })

  it('skips a step whose target never turns up, without breaking', async () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { target: [tour('not-here')] }), step('3')] }])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument(), { timeout: 3000 })
  })

  it('waits for results the page is still loading, saying so, rather than skipping the step', async () => {
    // Search marks its results busy while a (slow, live) search is out.
    const main = document.createElement('main')
    main.dataset.testTarget = ''
    const results = document.createElement('div')
    results.setAttribute('aria-busy', 'true')
    main.appendChild(results)
    document.body.appendChild(main)
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { target: [tour('late')] }), step('3')] }])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(note()).toHaveTextContent('Loading results…'), { timeout: 2000 })
    await waitFor(() => expect(note().style.opacity).toBe('1'))
    // Well past the usual wait for a target: still this step, still calm.
    await tick(1500)
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
    expect(note()).not.toHaveTextContent('Body 2.')
    // The results land: the step says what it is about.
    results.removeAttribute('aria-busy')
    const late = document.createElement('button')
    late.dataset.tour = 'late'
    main.appendChild(late)
    await waitFor(() => expect(note()).toHaveTextContent('Body 2.'))
    expect(note()).not.toHaveTextContent('Loading results…')
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
  })

  it('keeps the last step as a centred note when its target is missing', async () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { target: [tour('not-here')] })] }])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await tick(1600)
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument()
  })

  it('waits for the person on a hands-on step, then moves on by itself', async () => {
    addTarget('thing')
    const showMe = vi.fn(async () => { addTarget('did-it') })
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1', { target: [tour('thing')], doIt: { label: 'Open the thing', done: tour('did-it'), showMe } }), step('2')],
    }])
    expect(note()).toHaveTextContent('Your turn: Open the thing.')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    // The cut-out lets the press through on a hands-on step.
    expect(document.querySelector('[data-tour-blocker]')).toHaveClass('pointer-events-none')
    // Let the step settle (a real person can't press within its first frame).
    await tick(100)
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }))
    expect(showMe).toHaveBeenCalled()
    await waitFor(() => expect(note()).toHaveTextContent('Done.'))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument(), { timeout: 2000 })
  })

  it('keeps focus on the note when Show me moves the tour on by itself', async () => {
    addTarget('thing')
    const showMe = vi.fn(async () => { addTarget('did-it') })
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('did-it'), showMe } }), step('2')],
    }])
    await tick(100)
    const button = screen.getByRole('button', { name: 'Show me' })
    button.focus()
    fireEvent.click(button)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument(), { timeout: 2000 })
    expect(note()).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(screen.getByRole('heading', { name: 'Title 1' })).toBeInTheDocument()
  })

  it('draws no focus ring on the note itself, and lets none of the page show through it', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1')] }])
    expect(note()).not.toHaveClass('focus-inset')
    expect(note()).toHaveClass('focus-visible:outline-none!')
    // The float's own opaque surface (overlays.css `.pop-surface`), with no
    // second ground laid over it.
    expect(note()).toHaveClass('pop-surface')
    expect(note().className).not.toMatch(/bg-\[/)
  })

  it('skips a hands-on step that is already done when it opens', async () => {
    addTarget('thing')
    addTarget('did-it')
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1'), step('2', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('did-it') } }), step('3')],
    }])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument())
  })

  it('walks up to a real action and blocks the press', () => {
    const send = addTarget('send')
    const sent = vi.fn()
    send.addEventListener('click', sent)
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('send')], stopsBefore: true })] }])
    expect(note()).toHaveTextContent('The tour stops here. Nothing is sent or saved.')
    const blocker = document.querySelector('[data-tour-blocker]')!
    expect(blocker).toHaveClass('pointer-events-auto')
    fireEvent.click(blocker)
    expect(sent).not.toHaveBeenCalled()
    expect(note()).toHaveFocus()
  })

  it('closes what an earlier chapter left open before a chapter that starts clean', () => {
    const drawer = document.createElement('div')
    drawer.setAttribute('role', 'dialog')
    drawer.dataset.testTarget = ''
    const closed = vi.fn()
    drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') closed() })
    document.body.appendChild(drawer)
    renderTour([
      { id: 'a', title: 'A', guide: [], steps: [step('1'), step('2')] },
      { id: 'b', title: 'B', guide: [], closeFirst: true, steps: [step('3')] },
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(closed).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('opens the page a step is about', async () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { route: '/settings?tab=appearance' })] }])
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/settings?tab=appearance'))
  })
})

/** Gives every element the same laid-out box, or one per element. */
function layOut(boxes: (el: Element) => { left: number; top: number; width: number; height: number } | null) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const b = boxes(this) ?? { left: 0, top: 0, width: 0, height: 0 }
    return { ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b } as DOMRect
  })
}

const ring = () => document.querySelector<HTMLElement>('[data-tour-overlay] > div:nth-of-type(5)')!
const blocker = () => document.querySelector<HTMLElement>('[data-tour-blocker]')!
const frames = (n: number) => tick(n * 20)

describe('the tour engine between steps', () => {
  it('never shows a new step beside the last step’s ring while it looks for its own target', async () => {
    addTarget('first')
    layOut((el) => (el instanceof HTMLElement && el.dataset.tour ? { left: 100, top: 120, width: 180, height: 40 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('first')] }), step('2', { target: [tour('later')] }), step('3')] }])
    await waitFor(() => expect(ring().style.opacity).toBe('1'))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await frames(2)
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
    // No ring, no blocker, the whole page dimmed with no cut-out.
    expect(ring().style.opacity).toBe('0')
    expect(blocker().style.opacity).toBe('0')
    const dim = document.querySelector<HTMLElement>('[data-tour-overlay] > div')!
    // At the corner: jsdom writes `translate(0px, 0px)` back as `translate(0px)`.
    expect(dim.style.transform).toBe(`translate(0px) scale(${window.innerWidth}, ${window.innerHeight})`)
    // The note is out of sight while the target is looked for...
    await frames(12)
    expect(note().style.opacity).toBe('0')
    expect(note().style.pointerEvents).toBe('none')
    // ...and comes back with the ring once the target turns up.
    addTarget('later')
    await waitFor(() => expect(ring().style.opacity).toBe('1'))
    expect(note().style.opacity).toBe('1')
    expect(note().style.pointerEvents).toBe('')
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
  })

  it('never shows the words of a step whose target doesn’t turn up', async () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { target: [tour('not-here')] }), step('3')] }])
    await waitFor(() => expect(note().style.opacity).toBe('1'))
    const seen: string[] = []
    const watch = window.setInterval(() => {
      if (note().style.opacity === '1') seen.push(screen.getByRole('heading', { level: 2 }).textContent ?? '')
    }, 10)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument(), { timeout: 3000 })
    await waitFor(() => expect(note().style.opacity).toBe('1'))
    await frames(2)
    window.clearInterval(watch)
    expect(seen).not.toContain('Title 2')
    expect(seen).toContain('Title 3')
  })

  it('keeps a note left of a target in a record drawer 8 px clear of the drawer', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(340)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200)
    const drawer = document.createElement('section')
    drawer.setAttribute('role', 'dialog')
    drawer.dataset.testTarget = ''
    document.body.appendChild(drawer)
    const target = addTarget('people')
    const W = window.innerWidth
    layOut((el) => (el === drawer ? { left: W - 560, top: 0, width: 560, height: window.innerHeight }
      : el === target ? { left: W - 545, top: 300, width: 500, height: 60 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('people')], side: 'left' }), step('2')] }])
    const tourNote = () => document.querySelector<HTMLElement>('[data-tour-note]')!
    await waitFor(() => expect(tourNote().style.opacity).toBe('1'))
    expect(tourNote().dataset.side).toBe('left')
    const x = Number(/translate\(([-\d.]+)px/.exec(tourNote().style.transform)?.[1])
    expect(x + 340).toBe(W - 560 - 8)
  })

  it('sits a step with no target clear of the line it would cut in two, not over it', async () => {
    const results = addTarget('results')
    layOut((el) => (el === results ? { left: 300, top: 200, width: 500, height: 150 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { clear: [tour('results')] })] }])
    // Below its padded box (200 - 8 + 150 + 16 = 358), 14 clear; centered on it; no arrow.
    await waitFor(() => expect(note().style.transform).toBe('translate(550px, 372px)'))
    expect(note().dataset.side).toBe('center')
    expect(ring().style.opacity).toBe('0')
  })

  it('takes the line below a card when the card leaves it no room, before going above the card', async () => {
    const view = { w: window.innerWidth, h: window.innerHeight }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(340)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(289)
    try {
      const card = addTarget('card')
      const line = addTarget('line')
      layOut((el) => (el === card ? { left: 400, top: 438, width: 800, height: 149 }
        : el === line ? { left: 620, top: 531, width: 360, height: 23 } : null))
      renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { clear: [tour('card'), tour('line')] })] }])
      // The card's foot + 14 + 289 runs past 900 - 16; under the line it fits: 531 - 8 + 23 + 16 + 14.
      await waitFor(() => expect(note().style.transform).toBe('translate(630px, 576px)'))
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: view.w })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: view.h })
    }
  })

  it('holds notices while it runs, and lets them back when it closes', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1')] }])
    expect(document.documentElement).toHaveAttribute('data-touring')
    cleanup()
    expect(document.documentElement).not.toHaveAttribute('data-touring')
  })

  it('leaves a record taller than its drawer at the top, where reading starts', async () => {
    const body = document.createElement('div')
    body.style.overflowY = 'auto'
    body.dataset.testTarget = ''
    const scrolled = vi.fn()
    body.scrollBy = scrolled as unknown as typeof body.scrollBy
    const record = document.createElement('section')
    record.dataset.tour = 'record'
    body.appendChild(record)
    document.body.appendChild(body)
    layOut((el) => (el === body ? { left: 600, top: 0, width: 420, height: 700 }
      : el === record ? { left: 600, top: 110, width: 420, height: 1500 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('record')] })] }])
    await waitFor(() => expect(ring().style.opacity).toBe('1'))
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('waits for a sliding target to hold still before scrolling by it', async () => {
    const body = document.createElement('div')
    body.style.overflowY = 'auto'
    body.dataset.testTarget = ''
    const scrolled = vi.fn()
    body.scrollBy = scrolled as unknown as typeof body.scrollBy
    const foot = document.createElement('p')
    foot.dataset.tour = 'foot'
    body.appendChild(foot)
    document.body.appendChild(body)
    // The drawer slides in from the right over a few frames, then stops.
    let reads = 0
    layOut((el) => {
      if (el === body) return { left: 600, top: 0, width: 420, height: 700 }
      if (el !== foot) return null
      reads++
      return { left: 600 + Math.max(0, 24 - reads * 6), top: 900, width: 300, height: 40 }
    })
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('foot')] })] }])
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1))
    expect(reads).toBeGreaterThanOrEqual(5)
    // Centred in the drawer's body: 900 + 20 - 350.
    expect(scrolled.mock.calls[0][0]).toMatchObject({ top: 570 })
  })

  it('takes focus back from a record that Show me opened and that focused its own title', async () => {
    addTarget('office')
    const showMe = vi.fn(async () => {
      // The record card opens and puts focus on its heading.
      const title = document.createElement('h2')
      title.tabIndex = -1
      title.dataset.testTarget = ''
      document.body.appendChild(title)
      addTarget('record')
      title.focus()
    })
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1', { target: [tour('office')], doIt: { label: 'Open any office', done: tour('record'), showMe } }), step('2'), step('3')],
    }])
    await frames(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument(), { timeout: 2000 })
    await waitFor(() => expect(note()).toHaveFocus())
    // So the arrows move the tour, and Esc pauses it.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument()
  })

  it('leaves the cursor in a picker that Show me opened', async () => {
    addTarget('specialty')
    const showMe = vi.fn(async () => {
      const box = document.createElement('input')
      box.dataset.testTarget = ''
      box.dataset.tour = 'picker'
      document.body.appendChild(box)
      box.focus()
    })
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1', { target: [tour('specialty')], doIt: { label: 'Open Specialty', done: tour('picker'), showMe } }), step('2')],
    }])
    await frames(5)
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument(), { timeout: 2000 })
    await frames(5)
    expect(document.querySelector('[data-tour="picker"]')).toHaveFocus()
  })
})

describe('the tour engine: step counts and note placement', () => {
  const dots = () => note().querySelectorAll('[data-tour-dot]').length

  it('leaves a step that skipped itself out of the count: a chapter opening on a done step starts at step 1', async () => {
    addTarget('thing')
    addTarget('did-it')
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('did-it') } }), step('2'), step('3')],
    }])
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument())
    expect(note()).toHaveTextContent('Tour · step 1 of 2')
    expect(screen.getByRole('status')).toHaveTextContent('A. Step 1 of 2: Title 2')
    expect(dots()).toBe(2)
  })

  it('leaves out a later step that is done already before it is reached, so the count never jumps', async () => {
    addTarget('thing')
    addTarget('did-it')
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1'), step('2', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('did-it') } }), step('3')],
    }])
    await waitFor(() => expect(note()).toHaveTextContent('Tour · step 1 of 2'))
    expect(dots()).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 3' })).toBeInTheDocument())
    expect(note()).toHaveTextContent('Tour · step 2 of 2')
    expect(dots()).toBe(2)
  })

  it('counts a later hands-on step that is not done yet', async () => {
    addTarget('thing')
    renderTour([{
      id: 'a', title: 'A', guide: [],
      steps: [step('1'), step('2', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('not-yet') } }), step('3')],
    }])
    await frames(3)
    expect(note()).toHaveTextContent('Tour · step 1 of 3')
    expect(dots()).toBe(3)
  })

  it('sits a welcome with no room below the empty search over it, below the filters and the view switch, never above it', async () => {
    const view = { w: window.innerWidth, h: window.innerHeight }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(480)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(247)
    try {
      const card = addTarget('results')
      const line = addTarget('line')
      const finder = addTarget('finder')
      const views = addTarget('results-view')
      layOut((el) => (el === card ? { left: 272, top: 503, width: 709, height: 149 }
        : el === line ? { left: 447, top: 596, width: 359, height: 23 }
          : el === finder ? { left: 272, top: 142, width: 709, height: 279 }
            : el === views ? { left: 687, top: 441, width: 290, height: 42 } : null))
      renderTour([{
        id: 'a', title: 'A', guide: [],
        steps: [step('1', { clear: [tour('results'), tour('line')], avoid: [tour('finder'), tour('results-view')] })],
      }])
      // Centred across the card's cut-out (264 + 725 / 2 - 240); 14 below the switch (441 + 42 + 14).
      // That covers the empty search's line (447 to 806) whole, never half of it.
      await waitFor(() => expect(note().style.transform).toBe('translate(387px, 497px)'))
      expect(note().dataset.side).toBe('center')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: view.w })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: view.h })
    }
  })

  it('keeps a press on Show me from closing what the step has open (the Specialty list)', async () => {
    addTarget('thing')
    const outside = vi.fn()
    document.addEventListener('mousedown', outside)
    try {
      renderTour([{
        id: 'a', title: 'A', guide: [],
        steps: [step('1', { target: [tour('thing')], doIt: { label: 'Do it', done: tour('did-it'), showMe: async () => {} } })],
      }])
      fireEvent.mouseDown(screen.getByRole('button', { name: 'Show me' }))
      expect(outside).not.toHaveBeenCalled()
      // Any other press on the note still reaches the page as before.
      fireEvent.mouseDown(screen.getByRole('button', { name: 'Pause' }))
      expect(outside).toHaveBeenCalledTimes(1)
    } finally {
      document.removeEventListener('mousedown', outside)
    }
  })

  it('shows a step that opened another page only once that page’s panels have loaded in', async () => {
    const main = document.createElement('main')
    main.dataset.testTarget = ''
    const bar = document.createElement('div')
    bar.dataset.skeleton = ''
    main.appendChild(bar)
    document.body.appendChild(main)
    addTarget('panel')
    layOut((el) => (el instanceof HTMLElement && el.dataset.tour ? { left: 100, top: 120, width: 180, height: 40 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { route: '/elsewhere', target: [tour('panel')] })] }])
    await waitFor(() => expect(note().style.opacity).toBe('1'))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // The target is there, but the page is still loading: nothing of step 2 shows.
    await frames(6)
    expect(note().style.opacity).toBe('0')
    expect(ring().style.opacity).toBe('0')
    bar.remove()
    await waitFor(() => expect(ring().style.opacity).toBe('1'))
    expect(note().style.opacity).toBe('1')
    expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument()
  })

  it('is wider with nothing to point at, so it can cover a line whole', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2', { target: [tour('x')] })] }])
    expect(note()).toHaveClass('w-[30rem]')
  })
})

describe('the note’s count and words', () => {
  it('keeps the count and the dot in an ordinary one-step chapter', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1')] }])
    expect(note()).toHaveTextContent('Tour · step 1 of 1')
    expect(note().querySelectorAll('[data-tour-dot]').length).toBe(1)
  })

  it('lets the note’s body and tip wrap so no word sits alone on the last line', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { tip: 'A tip.' }), step('2')] }])
    expect(note().querySelector('h2 ~ p')).toHaveClass('[text-wrap:pretty]')
    expect(screen.getByText('A tip.').parentElement).toHaveClass('[text-wrap:pretty]')
  })

  it('keeps the last two words of the body and the tip on one line, with the words unchanged', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { body: 'The results load as soon as you pick.', tip: 'Stops at your next sign-in.' }), step('2')] }])
    const body = note().querySelector('h2 ~ p')!
    expect(body.textContent).toBe('The results load as soon as you pick.')
    expect(body.querySelector('.whitespace-nowrap')).toHaveTextContent(/^you pick\.$/)
    const tail = screen.getByText('next sign-in.')
    expect(tail).toHaveClass('whitespace-nowrap')
    expect(tail.parentElement!.textContent).toBe('Stops at your next sign-in.')
  })
})

describe('a phone’s sheet', () => {
  const realMatchMedia = window.matchMedia
  afterEach(() => { window.matchMedia = realMatchMedia })

  it('is as wide as the screen less the same 16 px on each side, in px whatever the text size', () => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 47.5rem)',
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2')] }])
    // 100vw less 32px, in the order jsdom writes a sum back.
    expect(note().style.width).toBe('calc(-32px + 100vw)')
    expect(note().className).not.toMatch(/rem\)/)
  })
})

describe('a phone’s tall target', () => {
  const realMatchMedia = window.matchMedia
  const view = { w: window.innerWidth, h: window.innerHeight }
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 47.5rem)',
      media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    // The sheet 400 tall: everything else lays out as nothing.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-tour-note') ? 400 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(358)
  })
  afterEach(() => {
    window.matchMedia = realMatchMedia
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: view.w })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: view.h })
  })

  it('runs the ring on to the sheet\'s own gap', async () => {
    const list = addTarget('list')
    layOut((el) => (el === list ? { left: 16, top: 60, width: 358, height: 500 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('list')] }), step('2')] }])
    // Sheet top 844 - 16 - 400 = 428; the ring ends 14 above it. A phone's
    // ring keeps 4 round its target (60 - 4 = 56).
    await waitFor(() => expect(ring().style.transform).toBe('translate(12px, 56px)'))
    await waitFor(() => expect(ring().style.height).toBe(`${428 - 14 - 56}px`))
  })
})

describe('the cut-out round a bar fixed to the screen edge', () => {
  it('ends the ring at the phone tab bar’s own top edge: no strip of the page shows bright above it', async () => {
    const view = { w: window.innerWidth, h: window.innerHeight }
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    try {
      const bar = addTarget('tab-bar')
      const page = addTarget('page-card')
      layOut((el) => (el === bar ? { left: 0, top: 788, width: 390, height: 56 }
        : el === page ? { left: 16, top: 400, width: 358, height: 56 } : null))
      renderTour([{ id: 'a', title: 'A', guide: [], steps: [
        step('1', { target: [tour('tab-bar')] }),
        step('2', { target: [tour('page-card')] }),
      ] }])
      // Held at the foot (nothing scrolls it): the ring's top is the bar's top (788), not 8 above it.
      await waitFor(() => expect(ring().style.transform).toBe('translate(0px, 788px)'))
      expect(ring().style.height).toBe('56px')
      expect(ring().style.width).toBe('390px')
      // A box clear of the screen's edges keeps its outset all round (400 - 8, 56 + 16).
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await waitFor(() => expect(ring().style.transform).toBe('translate(8px, 392px)'))
      expect(ring().style.height).toBe('72px')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: view.w })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: view.h })
    }
  })
})

describe('a phone’s sheet over the phone bar', () => {
  const realMatchMedia = window.matchMedia
  const view = { w: window.innerWidth, h: window.innerHeight }
  let bar: HTMLElement | null = null
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 47.5rem)',
      media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-tour-note') ? 300 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(358)
    // The shell's phone bar, held at the foot, Search current (the first of three tabs).
    bar = document.createElement('nav')
    bar.className = 'tabbar'
    bar.dataset.tour = 'tab-bar'
    const tab = document.createElement('a')
    tab.setAttribute('aria-current', 'page')
    bar.appendChild(tab)
    document.body.appendChild(bar)
  })
  afterEach(() => {
    window.matchMedia = realMatchMedia
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: view.w })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: view.h })
    bar?.remove()
    bar = null
  })

  it('sits 8 above the bar, never on it; a step about the bar points down at the tab you are on, 14 above', async () => {
    const card = addTarget('card')
    // Too tall for the note to fit under it (504 + 14 + 300 > 771): the sheet at the foot.
    layOut((el) => (el === bar ? { left: 0, top: 779, width: 390, height: 65 }
      : el === bar?.firstElementChild ? { left: 0, top: 779, width: 130, height: 65 }
        : el === card ? { left: 16, top: 200, width: 358, height: 300 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [
      step('1', { target: [tour('card')] }),
      step('2', { target: [tour('tab-bar')] }),
    ] }])
    // 779 - 8 - 300: the bar's top, the gap, the sheet.
    await waitFor(() => expect(note().style.transform).toBe('translate(16px, 471px)'))
    expect(note().dataset.side).toBe('center')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // 779 - 14 - 300, the arrow under it at the Search tab's middle (65 - 16).
    await waitFor(() => expect(note().style.transform).toBe('translate(16px, 465px)'))
    expect(note().dataset.side).toBe('above')
    const arrow = note().querySelector<HTMLElement>('span[aria-hidden="true"]')!
    expect(arrow.style.transform).toBe('translate(43px, 294px) rotate(45deg)')
  })

  it('under its target where it fits above the bar, the arrow pointing up at it', async () => {
    const card = addTarget('card')
    layOut((el) => (el === bar ? { left: 0, top: 779, width: 390, height: 65 }
      : el === bar?.firstElementChild ? { left: 0, top: 779, width: 130, height: 65 }
        : el === card ? { left: 16, top: 200, width: 358, height: 100 } : null))
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1', { target: [tour('card')] }), step('2')] }])
    // The ring 196-304 (4 round the card), the note 14 under it: 318, ending at 618, clear of the bar's 771.
    await waitFor(() => expect(note().style.transform).toBe('translate(16px, 318px)'))
    expect(note().dataset.side).toBe('below')
    expect(ring().style.height).toBe('108px')
    // The arrow 46 in from the ring's left (12 + 46 - 16 = 42, less its half).
    const arrow = note().querySelector<HTMLElement>('span[aria-hidden="true"]')!
    expect(arrow.style.transform).toBe('translate(36px, -6px) rotate(45deg)')
  })

  it('a step inside a bottom sheet: the note whole above it, 8 over its top, the sheet drawn shorter from the foot to make room', async () => {
    const field = addTarget('spec')
    const sheet = document.createElement('section')
    sheet.setAttribute('role', 'dialog')
    const input = document.createElement('input')
    input.id = 'sheet-search'
    sheet.appendChild(input)
    document.body.appendChild(sheet)
    try {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.hasAttribute('data-tour-note') ? 300 : this === sheet ? parseFloat(sheet.style.height) || 523 : 0
      })
      // The sheet 62 % of the screen (top 321) unless the tour sets its height; its search box 75 under its top.
      const top = () => 844 - (parseFloat(sheet.style.height) || 523)
      layOut((el) => (el === bar ? { left: 0, top: 779, width: 390, height: 65 }
        : el === field ? { left: 16, top: 233, width: 358, height: 53 }
          : el === sheet ? { left: 0, top: top(), width: 390, height: 844 - top() }
            : el === input ? { left: 53, top: top() + 75, width: 310, height: 46 } : null))
      renderTour([{ id: 'a', title: 'A', guide: [], steps: [
        step('1', { target: [tour('spec')], also: ['#sheet-search'] }),
        step('2'),
      ] }])
      // Nothing over the top here, so the note starts 16 down: 16 + 300 + 8 = 324 for the sheet's top.
      await waitFor(() => expect(sheet.style.height).toBe('520px'))
      const tourNote = () => document.querySelector<HTMLElement>('[data-tour-note]')!
      await waitFor(() => expect(tourNote().style.transform).toBe('translate(16px, 16px)'))
      // The ring round what it lights inside the sheet alone: its search box, 4 round it.
      await waitFor(() => expect(ring().style.transform).toBe('translate(49px, 395px)'))
      expect(ring().style.height).toBe('54px')
      // The next step gives the sheet its own height back.
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await waitFor(() => expect(sheet.style.height).toBe(''))
    } finally {
      sheet.remove()
    }
  })

  it('wears the phone sizes: 16 in, the title at 19, the body at 15, Pause 44 tall and the main buttons 48', () => {
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2')] }])
    expect(note()).toHaveClass('p-4')
    expect(screen.getByRole('heading', { name: 'Title 1' }).className).toContain('text-[length:var(--fs-19)]')
    expect(note().querySelector('h2 + p')!.className).toContain('text-[length:var(--fs-15)]')
    expect(screen.getByRole('button', { name: 'Pause' }).className).toContain('min-h-[var(--ds-size-touch)]')
    expect(screen.getByRole('button', { name: 'Next' }).className).toContain('min-h-[var(--ds-size-phoneTap)]')
  })

  it('keeps the action row on one line where it fits; else Pause goes up beside the dots (data-tight)', async () => {
    let button = 60
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'BUTTON' ? button : 358
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-tour-note') ? 358 : 0
    })
    renderTour([{ id: 'a', title: 'A', guide: [], steps: [step('1'), step('2'), step('3')] }])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Pause, Back and Next at 60: 180 of 358.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Title 2' })).toBeInTheDocument())
    await waitFor(() => expect(note().dataset.tight).toBeUndefined())
    // At 130 each (125 % text): 390 of 358, so Pause moves up.
    button = 130
    fireEvent(window, new Event('resize'))
    await waitFor(() => expect(note().dataset.tight).toBe(''))
    expect(note().querySelector('[data-tour-pause]')!.className).toContain('[grid-area:pause]')
  })
})
