import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast } from './Toast'
import type { ToastOptions } from './Toast'
import type { CSSProperties } from 'react'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function Sender({ notices }: { notices: ToastOptions[] }) {
  const { toast } = useToast()
  return (
    <button type="button" onClick={() => notices.forEach((n) => toast(n))}>
      Send
    </button>
  )
}

function renderWith(notices: ToastOptions[]) {
  render(
    <ToastProvider>
      <Sender notices={notices} />
    </ToastProvider>,
  )
  fireEvent.click(screen.getByText('Send'))
}

const region = () => screen.getByRole('region', { name: 'Notifications' })
/* The count appears twice in the markup (the desk's column and the phone's
   line, one hidden by CSS), so a test asks for the column by its mark. */
const countColumn = (root: HTMLElement = document.body) =>
  root.querySelector<HTMLElement>('[data-more-notices="column"]')

describe('Toast, one at a time', () => {
  it('shows one notice and says how many are waiting', () => {
    renderWith([
      { intent: 'positive', title: 'Phone number copied' },
      { intent: 'positive', title: 'Fax number copied' },
      { intent: 'info', title: 'Filters cleared' },
    ])
    expect(region().querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(1)
    expect(screen.getByText('Phone number copied')).toBeInTheDocument()
    expect(screen.queryByText('Fax number copied')).not.toBeInTheDocument()
    expect(countColumn()).toHaveTextContent(/^2 more notices$/)
  })

  it('shows the next one when the first has had its time, in order', () => {
    vi.useFakeTimers()
    renderWith([
      { intent: 'positive', title: 'Phone number copied' },
      { intent: 'positive', title: 'Fax number copied' },
    ])
    act(() => { vi.advanceTimersByTime(2600) })
    expect(screen.getByText('Fax number copied')).toBeInTheDocument()
    expect(screen.queryByText('Phone number copied')).not.toBeInTheDocument()
    expect(countColumn()).toBeNull()
    expect(document.querySelector('[data-more-notices]')).toBeNull()
  })

  it('gives a waiting notice its full time (the standard\'s 2.6 seconds) once it reaches the screen', () => {
    vi.useFakeTimers()
    renderWith([
      { intent: 'positive', title: 'Phone number copied' },
      { intent: 'positive', title: 'Fax number copied' },
    ])
    act(() => { vi.advanceTimersByTime(2600) })
    expect(screen.getByText('Fax number copied')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(2500) })
    expect(screen.getByText('Fax number copied')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(100) })
    expect(screen.queryByText('Fax number copied')).not.toBeInTheDocument()
  })

  it('holds a notice while the pointer is on it, and gives it its time again on leaving', () => {
    vi.useFakeTimers()
    renderWith([{ intent: 'positive', title: 'Saved', action: { label: 'Undo', onClick: () => {} } }])
    const notice = screen.getByRole('status')
    fireEvent.mouseEnter(notice)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(screen.getByText('Saved')).toBeInTheDocument()
    fireEvent.mouseLeave(notice)
    act(() => { vi.advanceTimersByTime(2500) })
    expect(screen.getByText('Saved')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(100) })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('is the words and its action, with no close mark, unless the notice stays', () => {
    renderWith([{ intent: 'positive', title: 'Sent for review. Thanks, Lena.', action: { label: 'Undo', onClick: () => {} } }])
    const plain = screen.getByRole('status')
    expect(within(plain).queryByRole('button', { name: 'Dismiss notification' })).toBeNull()
    expect(within(plain).getAllByRole('button').map((b) => b.textContent)).toEqual(['Undo'])
    cleanup()
    renderWith([{ intent: 'negative', title: 'Could not copy' }])
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Dismiss notification' })).toBeInTheDocument()
    cleanup()
    renderWith([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n9' }])
    expect(within(screen.getByRole('status')).getByRole('button', { name: 'Dismiss notification' })).toBeInTheDocument()
  })

  it('keeps a problem until it is dismissed', () => {
    vi.useFakeTimers()
    renderWith([{ intent: 'negative', title: 'Could not copy' }])
    act(() => { vi.advanceTimersByTime(60000) })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not copy')
  })

  it('caps only the waiting notices: the one on screen is never evicted', () => {
    vi.useFakeTimers()
    renderWith([
      { intent: 'positive', title: 'Phone number copied' },
      { intent: 'positive', title: 'Fax number copied' },
      { intent: 'info', title: 'Filters cleared' },
      { intent: 'positive', title: 'Address copied' },
      { intent: 'positive', title: 'Website copied' },
    ])
    // Four wait behind the first; the cap of three drops the oldest waiting one.
    expect(screen.getByText('Phone number copied')).toBeInTheDocument()
    expect(countColumn()).toHaveTextContent(/^3 more notices$/)
    act(() => { vi.advanceTimersByTime(2600) })
    expect(screen.getByText('Filters cleared')).toBeInTheDocument()
    expect(countColumn()).toHaveTextContent(/^2 more notices$/)
  })

  it('puts fresh feedback ahead of a standing notice, which comes back after', () => {
    vi.useFakeTimers()
    renderWith([
      { intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' },
      { intent: 'positive', title: 'Copied' },
    ])
    expect(screen.getByText('Copied')).toBeInTheDocument()
    expect(countColumn()).toHaveTextContent(/^1 more notice$/)
    act(() => { vi.advanceTimersByTime(2600) })
    expect(screen.getByText('A change you asked for was approved')).toBeInTheDocument()
  })

  it('fits its words, up to 640 or the screen less a gutter, and prints no clock', () => {
    renderWith([{ intent: 'positive', title: 'Copied' }])
    const notice = screen.getByRole('status')
    expect(notice.className).toContain('w-max')
    expect(notice.className).toContain('max-w-[min(40rem,calc(100vw-2rem))]')
    expect(notice.textContent).not.toMatch(/\d{1,2}:\d{2}/)
  })
})

describe('Toast, a standing notice: over an empty corner, room made only where the page is', () => {
  function renderInShell(notices: ToastOptions[]) {
    render(
      <ToastProvider>
        <header><button type="button">A top bar control</button></header>
        <main>
          <Sender notices={notices} />
          <button type="button">A control near the top</button>
        </main>
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Send'))
  }

  const box = (left: number, top: number, width: number, height: number) =>
    ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect

  it('sits over the top of main, taking no room, where nothing of the page is under it', () => {
    renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
    const main = document.querySelector('main') as HTMLElement
    const band = screen.getByRole('region', { name: 'Standing notice' })
    // Inside main (so never over the top bar), first in it, in a holder that
    // takes no room: no empty strip above a page's first line.
    const holder = main.firstElementChild as HTMLElement
    expect(holder.contains(band)).toBe(true)
    expect(holder.dataset.noticeRoom).toBe('over')
    expect(holder.style.height).toBe('')
    expect(band.className).toMatch(/\babsolute\b/)
    expect(band.className).not.toMatch(/\bfixed\b/)
    expect(document.querySelector('header')?.contains(band)).toBe(false)
    expect(band).toHaveTextContent('A change you asked for was approved')
    // Right-aligned under the bell, 8 under the bar; no negative margin.
    expect(band.className).toContain('justify-end')
    expect(band.className).toContain('pt-2')
    expect(band.className).not.toMatch(/-mb-/)
    // The floating region stays empty.
    expect(region().querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0)
  })

  it('insets by the page column\'s own px, so it lines up with the page at 125 % text', () => {
    renderInShell([{ intent: 'info', title: 'Fixed', persistent: true, dedupeKey: 'n1' }])
    const band = screen.getByRole('region', { name: 'Standing notice' })
    // `.page` is 28 in at a desk and 16 on a phone, in px: rem here would grow
    // with the text size and pull the notice off the column (20 vs 16 at 125 %).
    // The px live in the --page-x tokens (base.css), never in the component.
    expect(band.className).toContain('px-[var(--page-x)]')
    expect(band.className).toContain('max-[47.5rem]:px-[var(--page-x-phone)]')
    expect(band.className).not.toMatch(/\b(pl|pr|px)-(4|7)\b/)
    expect(band.className).not.toMatch(/[1-9]\d*px/)
  })

  it('is the page column itself: `.page`\'s width, centred, so the notice ends where the column ends at every width', () => {
    renderInShell([{ intent: 'info', title: 'Fixed', persistent: true, dedupeKey: 'n1' }])
    const band = screen.getByRole('region', { name: 'Standing notice' })
    // At 1920 a full-width holder would put the notice 258 right of the
    // column's edge, under the bell.
    // The current page's own column (measured into --notice-col-w, below);
    // the standard column only until a page is there.
    expect(band.className).toContain('w-[var(--notice-col-w,min(var(--page-w),100%))]')
    expect(band.className).toMatch(/\bmx-auto\b/)
    expect(band.className).toMatch(/\bjustify-end\b/)
    // Main's scrollbar moves the notice exactly as it moves the column, so no
    // separate scrollbar allowance any more.
    expect(band.className).not.toContain('--main-sb')
  })

  it('takes the current page\'s own column width, so it ends where a wide page (Search, Analytics) ends', () => {
    // At 1920 Search's column ends at 1877 and Analytics' at 1657, while the
    // standard column ends at 1617; the notice takes the width of the page
    // that is there.
    const real = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.classList.contains('page')) return box(240, 48, 1665, 900)
      return real.call(this)
    }
    try {
      render(
        <ToastProvider>
          <main>
            <Sender notices={[{ intent: 'info', title: 'Fixed', persistent: true, dedupeKey: 'n1' }]} />
            <div className="page">A wide page</div>
          </main>
        </ToastProvider>,
      )
      fireEvent.click(screen.getByText('Send'))
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.contains(screen.getByRole('region', { name: 'Standing notice' }))).toBe(true)
      expect(holder.style.getPropertyValue('--notice-col-w')).toBe('1665px')
    } finally {
      HTMLElement.prototype.getBoundingClientRect = real
    }
  })

  it('keeps the standard column where no page is there yet', () => {
    renderInShell([{ intent: 'info', title: 'Fixed', persistent: true, dedupeKey: 'n1' }])
    const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
    expect(holder.style.getPropertyValue('--notice-col-w')).toBe('')
  })

  it('keeps the insets\' px in tokens that match `.page`: 28 at a desk, 16 on a phone', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(process.cwd(), 'src/styles/base.css'), 'utf8')
    expect(css).toMatch(/--page-x:\s*28px;/)
    expect(css).toMatch(/--page-x-phone:\s*16px;/)
    expect(css).toMatch(/--page-w:\s*1160px;/)
    const shell = readFileSync(join(process.cwd(), 'src/styles/shell.css'), 'utf8')
    expect(shell).toMatch(/\.page \{ width: min\(1160px, 100%\); margin: 0 auto; padding: 24px 28px 80px;/)
    expect(shell).toMatch(/\.page \{ padding: 16px 16px 40px;/)
  })

  it('makes no room while the guided tour hides the notice, and makes it again once the tour ends', async () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.textContent === 'A control near the top') return box(1460, 88, 140, 40)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
    const root = document.documentElement
    try {
      renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('reserved')
      // The tour starts (components/Tutorial.tsx sets the flag): the notice
      // hides and its room goes with it, so no empty band sits under the bar.
      await act(async () => {
        root.dataset.touring = ''
        await new Promise((r) => setTimeout(r, 40))
      })
      expect(holder.dataset.noticeRoom).toBe('over')
      expect(holder.style.height).toBe('')
      // The tour ends: the room comes back.
      await act(async () => {
        delete root.dataset.touring
        await new Promise((r) => setTimeout(r, 40))
      })
      expect(holder.dataset.noticeRoom).toBe('reserved')
      expect(holder.style.height).toMatch(/px$/)
    } finally {
      delete root.dataset.touring
      spy.mockRestore()
    }
  })

  it('makes no room when the tour is already running as the notice arrives', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.textContent === 'A control near the top') return box(1460, 88, 140, 40)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
    const root = document.documentElement
    root.dataset.touring = ''
    try {
      renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('over')
      expect(holder.style.height).toBe('')
    } finally {
      delete root.dataset.touring
      spy.mockRestore()
    }
  })

  it('makes room, pushing the page down, where a control of the page would be under it', () => {
    const notice = box(1469, 72, 423, 46)
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.textContent === 'A control near the top') return box(1460, 88, 140, 40)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return notice
      return real.call(this)
    })
    try {
      renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('reserved')
      expect(holder.style.height).toMatch(/px$/)
    } finally {
      spy.mockRestore()
    }
  })

  /* Where the top corner is not empty, the room is made under the page's title row,
     never above it, so the title keeps its own top with or without a notice. */
  function renderWithTitleRow(headStyle: CSSProperties = {}) {
    render(
      <ToastProvider>
        <main>
          <Sender notices={[{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }]} />
          <div className="page-head" data-test-head="" style={headStyle}>
            <h1>Find an office</h1>
            <button type="button" data-test-recent="">Recent</button>
          </div>
          <div className="page" data-test-page=""><button type="button" data-test-filter="">A filter</button></div>
        </main>
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Send'))
  }
  function mockTitleRowPage(filterTop: number) {
    const real = HTMLElement.prototype.getBoundingClientRect
    return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testHead !== undefined) return box(253, 48, 1640, 64)
      if (this.dataset.testRecent !== undefined) return box(1460, 60, 140, 40)
      if (this.dataset.testPage !== undefined) return box(253, filterTop - 8, 1640, 300)
      if (this.dataset.testFilter !== undefined) return box(253, filterTop, 1640, 50)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
  }

  it('docks under the title row, making its room there, when a control ends the title row', () => {
    const spy = mockTitleRowPage(190)
    try {
      renderWithTitleRow()
      const holder = document.querySelector('main [data-notice-room]') as HTMLElement
      // After the title row, not first in main: the title is never pushed down.
      expect(holder.previousElementSibling).toBe(document.querySelector('[data-test-head]'))
      expect(holder.dataset.noticeAt).toBe('title')
      // Under the title row it would still sit over the page's first control.
      expect(holder.dataset.noticeRoom).toBe('reserved')
      expect(holder.style.height).toMatch(/px$/)
      // 12 from the title there.
      expect(screen.getByRole('region', { name: 'Standing notice' }).className).toContain('[[data-notice-at=title]>&]:pt-3')
    } finally {
      spy.mockRestore()
    }
  })

  it('sits over the page under the title row, taking no room, when nothing is under it there', () => {
    const spy = mockTitleRowPage(400)
    try {
      renderWithTitleRow()
      const holder = document.querySelector('main [data-notice-room]') as HTMLElement
      expect(holder.previousElementSibling).toBe(document.querySelector('[data-test-head]'))
      expect(holder.dataset.noticeAt).toBe('title')
      expect(holder.dataset.noticeRoom).toBe('over')
      expect(holder.style.height).toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('makes its room at the top when the title row is out of the flow (Search on a short desk screen)', () => {
    const spy = mockTitleRowPage(100)
    try {
      renderWithTitleRow({ position: 'absolute', top: 0, left: 0 })
      const main = document.querySelector('main') as HTMLElement
      const holder = main.querySelector('[data-notice-room]') as HTMLElement
      expect(main.firstElementChild).toBe(holder)
      expect(holder.dataset.noticeAt).toBe('top')
      expect(holder.dataset.noticeRoom).toBe('reserved')
    } finally {
      spy.mockRestore()
    }
  })

  it('stays over the page when the control sits clear of it, 12 or more to its left', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.textContent === 'A control near the top') return box(1300, 88, 150, 40)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
    try {
      renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('over')
      expect(holder.style.height).toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('makes no room for a panel whose top edge begins in the 12 under the notice (a record page)', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testPanel !== undefined) return box(1000, 124, 892, 300)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
    try {
      render(
        <ToastProvider>
          <main>
            <Sender notices={[{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }]} />
            <div data-test-panel="" style={{ border: '1px solid #888', background: '#fff' }}><span>The record</span></div>
          </main>
        </ToastProvider>,
      )
      fireEvent.click(screen.getByText('Send'))
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('over')
      expect(holder.style.height).toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('still makes room for a panel that begins under the notice itself', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testPanel !== undefined) return box(1000, 100, 892, 300)
      if (this.getAttribute('role') === 'status' && this.closest('[data-notice-dock]')) return box(1469, 72, 423, 46)
      return real.call(this)
    })
    try {
      render(
        <ToastProvider>
          <main>
            <Sender notices={[{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }]} />
            <div data-test-panel="" style={{ border: '1px solid #888', background: '#fff' }}><span>The record</span></div>
          </main>
        </ToastProvider>,
      )
      fireEvent.click(screen.getByText('Send'))
      const holder = (document.querySelector('main') as HTMLElement).firstElementChild as HTMLElement
      expect(holder.dataset.noticeRoom).toBe('reserved')
    } finally {
      spy.mockRestore()
    }
  })

  it('keeps the standing notice hidden while fresh feedback has the one visible slot, then shows it again', () => {
    vi.useFakeTimers()
    renderInShell([
      { intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' },
      { intent: 'positive', title: 'Copied' },
    ])
    const band = screen.getByRole('region', { name: 'Standing notice' })
    const standing = within(band).getByText('A change you asked for was approved').closest('[role="status"]') as HTMLElement
    // Hidden but still mounted, so it comes back in the same place.
    expect(standing).toHaveClass('invisible')
    expect(within(region()).getByText('Copied')).toBeInTheDocument()
    expect(countColumn(region())).toHaveTextContent(/^1 more notice$/)
    act(() => { vi.advanceTimersByTime(2600) })
    expect(standing).not.toHaveClass('invisible')
  })

  it('leaves main as it was once the standing notice is dismissed', () => {
    renderInShell([{ intent: 'info', title: 'A change you asked for was approved', persistent: true, dedupeKey: 'n1' }])
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByRole('region', { name: 'Standing notice' })).toBeNull()
    expect((document.querySelector('main') as HTMLElement).firstElementChild?.tagName).toBe('BUTTON')
  })
})

describe('Toast, the standard\'s one line', () => {
  it('is one shape: the float surface with the toast rule, no pill and no card corner', () => {
    renderWith([{ intent: 'positive', title: 'Copied' }])
    const notice = screen.getByRole('status')
    expect(notice).toHaveClass('pop-surface', 'toast')
    expect(notice.className).not.toMatch(/rounded-\[var\(--r-(pill|l)\)\]/)
    expect(notice.dataset.shape).toBeUndefined()
  })

  it('says its intent on the rule, with the glyph and the word as well', () => {
    renderWith([{ intent: 'negative', title: 'Could not copy' }])
    const notice = screen.getByRole('alert')
    expect(notice.dataset.intent).toBe('negative')
    expect(notice).toHaveTextContent('Problem: Could not copy')
    expect(notice.querySelector('svg')).not.toBeNull()
  })

  it('puts a second sentence on the same line as the title, in the muted ink', () => {
    renderWith([{ intent: 'positive', title: 'Fax copied.', body: 'Paste it into your cover sheet.' }])
    const notice = screen.getByRole('status')
    const title = within(notice).getByText('Fax copied.')
    const body = within(notice).getByText('Paste it into your cover sheet.')
    expect(body.parentElement).toBe(title)
    expect(body.className).toContain('text-[var(--ds-color-muted)]')
  })

  it('keeps the words, the action, the count and the close button on one row, in reading order', () => {
    renderWith([
      { intent: 'info', title: 'A new version is ready', persistent: true, dedupeKey: 'release', action: { label: 'Reload', onClick: () => {} } },
      { intent: 'info', title: 'Second', persistent: true, dedupeKey: 'n2' },
    ])
    const notice = screen.getByRole('status')
    const title = within(notice).getByText('A new version is ready')
    const reload = within(notice).getByRole('button', { name: 'Reload' })
    const close = within(notice).getByRole('button', { name: 'Dismiss notification' })
    expect(reload.parentElement).toBe(notice)
    expect(close.parentElement).toBe(notice)
    expect(notice.className).not.toContain('flex-wrap')
    expect(title.compareDocumentPosition(reload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(reload.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(notice).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent))
      .toEqual(['Reload', 'Dismiss notification'])
    // Styled as the action always was: the green text button, its focus ring.
    expect(reload.className).toContain('text-[var(--ds-color-accent)]')
    expect(reload.className).toContain('focus-inset')
    expect(reload.className).toMatch(/\bwhitespace-nowrap\b/)
  })

  it('runs the action from the button beside the words', () => {
    const onClick = vi.fn()
    renderWith([{ intent: 'info', title: 'A new version is ready', persistent: true, dedupeKey: 'release', action: { label: 'Reload', onClick } }])
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Reload' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('wraps the title balanced, with the ticket number held to "please check", so "#47" never sits alone on a line', () => {
    renderWith([{ intent: 'info', title: 'ReferralFinderX: Fixed, please check #47', persistent: true, dedupeKey: 'n1' }])
    const title = screen.getByText('ReferralFinderX: Fixed, please check #47')
    expect(title.className).toContain('[text-wrap:balance]')
    expect(title.className).not.toContain('[text-wrap:pretty]')
    // The two spaces before the number are no-break spaces; the others are not.
    expect(title.textContent).toBe('ReferralFinderX: Fixed, please\u00a0check\u00a0#47')
  })

  it('holds only a trailing ticket number: a title without one keeps its spaces', () => {
    renderWith([{ intent: 'info', title: 'A new version is ready', persistent: true, dedupeKey: 'release' }])
    expect(screen.getByText('A new version is ready').textContent).toBe('A new version is ready')
  })

  it('shows the count of those waiting in a column, and on a phone at the end of the message', () => {
    renderWith([
      { intent: 'info', title: 'ReferralFinderX: Fixed, please check #47', persistent: true, dedupeKey: 'n1' },
      { intent: 'info', title: 'Second', persistent: true, dedupeKey: 'n2' },
    ])
    const notice = screen.getByRole('status')
    // No wrapping row in the notice itself: on a phone the count is the
    // message's own last line, inside the words' column, never a row under
    // the glyph.
    expect(notice.className).not.toContain('flex-wrap')
    const column = countColumn(notice) as HTMLElement
    expect(column).toHaveTextContent(/^1 more notice$/)
    expect(column.className).toContain('max-[47.5rem]:hidden')
    expect(column.className).not.toMatch(/order-last|basis-full/)
    // The phone's count sits inside the message, at its end, on a line of its own.
    const title = within(notice).getByText((_, el) => el?.tagName === 'P' && /please\scheck\s#47/.test(el.textContent ?? ''))
    const inline = title.querySelector('span') as HTMLElement
    expect(inline).toHaveTextContent(/^1 more notice$/)
    expect(inline.textContent).not.toContain('·')
    expect(inline.className).toMatch(/\bhidden\b/)
    expect(inline.className).toContain('max-[47.5rem]:block')
    expect(inline.className).not.toContain('max-[47.5rem]:inline')
    expect(inline.className).toMatch(/\bwhitespace-nowrap\b/)
    expect(title.lastElementChild).toBe(inline)
    // The close button stays in its own place, after the column.
    const close = within(notice).getByRole('button', { name: 'Dismiss notification' })
    expect(column.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(notice.className).not.toMatch(/\bgap-2\.5\b/)
  })

  it('reads no count when nothing waits', () => {
    renderWith([{ intent: 'info', title: 'ReferralFinderX: Fixed, please check #47', persistent: true, dedupeKey: 'n1' }])
    expect(screen.getByRole('status').textContent).not.toMatch(/more/)
  })

  it('keeps the floating region clear of a notch on a phone held on its side (viewport-fit=cover)', () => {
    renderWith([{ intent: 'positive', title: 'Copied' }])
    const cls = region().className
    expect(cls).toContain('pl-[max(0.75rem,env(safe-area-inset-left,0px))]')
    expect(cls).toContain('pr-[max(0.75rem,env(safe-area-inset-right,0px))]')
  })

  it('takes the whole width on a phone, and its words up to 640 at a desk', () => {
    renderWith([{ intent: 'positive', title: 'Copied' }])
    const notice = screen.getByRole('status')
    expect(notice.className).toContain('max-[47.5rem]:w-full')
    expect(notice.className).toContain('max-w-[min(40rem,calc(100vw-2rem))]')
  })
})

describe('Toast, where it comes down from', () => {
  const box = (bottom: number) => ({ left: 0, top: 0, right: 1536, bottom, width: 1536, height: bottom, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect

  it('starts under the app shell\'s bar: the region\'s top is the bar\'s measured bottom', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-shell-bar')) return box(58)
      return real.call(this)
    })
    try {
      render(
        <ToastProvider>
          <header className="topbar" data-shell-bar="">A bar</header>
          <Sender notices={[{ intent: 'positive', title: 'Copied' }]} />
        </ToastProvider>,
      )
      fireEvent.click(screen.getByText('Send'))
      expect(region().style.top).toBe('58px')
      expect(region().className).toContain('fixed')
      // Below every drawer (z-50) and pop-over (z-60), which a notice must not hide behind.
      expect(region().className).toContain('z-[65]')
    } finally {
      spy.mockRestore()
    }
  })

  it('never hangs from a bar or fax line that is only a sample (the gallery)', () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('topbar') || this.classList.contains('faxline') || this.hasAttribute('data-faxline')) return box(400)
      return real.call(this)
    })
    try {
      render(
        <ToastProvider>
          <header className="topbar" data-gallery="faxbar"><p className="faxline" data-faxline="">Wed 14 Oct 2026</p></header>
          <Sender notices={[{ intent: 'positive', title: 'Copied' }]} />
        </ToastProvider>,
      )
      fireEvent.click(screen.getByText('Send'))
      expect(region().style.top).toBe('0px')
    } finally {
      spy.mockRestore()
    }
  })

  it('sits at the top of the screen where there is no bar (sign-in)', () => {
    renderWith([{ intent: 'positive', title: 'Copied' }])
    expect(region().style.top).toBe('0px')
  })
})

describe('Toast beside an open record', () => {
  it('ends the region at the open panel\'s edge, so the notice centres left of it, and gives the room back when it closes', async () => {
    const { notePanelWidth } = await import('./drawerRoom')
    const panel = Symbol('record')
    act(() => notePanelWidth(panel, 560))
    try {
      renderWith([{ intent: 'positive', title: 'Fax 920-555-0133 copied.', body: 'Paste it into your fax cover sheet.' }])
      expect(region().style.right).toBe('560px')
      act(() => notePanelWidth(panel, null))
      expect(region().style.right).toBe('')
    } finally {
      notePanelWidth(panel, null)
    }
  })
})

describe('Toast beside an open record, with the side menu', () => {
  const rect = (left: number, right: number, top = 0, bottom = 0) =>
    ({ left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect

  function renderBeside(noticeWidth: number) {
    const real = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.matches('aside.rail')) return rect(0, 225, 0, 768)
      if (this.classList.contains('drawer-head')) return rect(806, 1366, 0, 128)
      return real.call(this)
    })
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('toast') ? noticeWidth : 0
    })
    render(
      <ToastProvider>
        <aside className="rail">Menu</aside>
        <div role="dialog"><header className="drawer-head">Record</header></div>
        <Sender notices={[{ intent: 'positive', title: 'Fax 920-555-0133 copied.', body: 'Paste it into your fax cover sheet.' }]} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Send'))
    return () => { spy.mockRestore(); width.mockRestore() }
  }

  it('centres the notice between the side menu and the panel when it fits there on one line', async () => {
    const { notePanelWidth } = await import('./drawerRoom')
    const panel = Symbol('record')
    const inner = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1366 })
    act(() => notePanelWidth(panel, 560))
    const restore = renderBeside(538)
    try {
      expect(region().style.left).toBe('225px')
      expect(region().style.right).toBe('560px')
    } finally {
      restore()
      act(() => notePanelWidth(panel, null))
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: inner })
    }
  })

  it('comes down inside the panel, under its head, where the gap beside it is too narrow', async () => {
    const { notePanelWidth } = await import('./drawerRoom')
    const panel = Symbol('record')
    const inner = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    act(() => notePanelWidth(panel, 560))
    const restore = renderBeside(538)
    try {
      expect(region().style.left).toBe('464px')
      expect(region().style.right).toBe('')
      expect(region().style.top).toBe('128px')
      expect(region().className).toContain('px-2')
    } finally {
      restore()
      act(() => notePanelWidth(panel, null))
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: inner })
    }
  })
})
