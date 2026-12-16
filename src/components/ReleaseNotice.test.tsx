import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../ui/Toast'
import ReleaseNotice from './ReleaseNotice'

const OWN = '/assets/index-OLD111.js'
const NEXT = '/assets/index-NEW222.js'

const html = (entry: string) =>
  `<!doctype html><html><head><script type="module" crossorigin src="${entry}"></script></head><body></body></html>`
const answer = (entry: string) =>
  new Response(html(entry), { status: 200, headers: { 'content-type': 'text/html' } })

let setItem: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  setItem = vi.spyOn(Storage.prototype, 'setItem')
})
afterEach(() => {
  expect(setItem).not.toHaveBeenCalled()
  cleanup()
  vi.restoreAllMocks()
})

async function focusTab() {
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    await new Promise((r) => setTimeout(r, 0))
  })
}

describe('ReleaseNotice', () => {
  it('shows one notice when the live page names a new entry, and Reload reloads', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    const reload = vi.fn()
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} reload={reload} />
      </ToastProvider>,
    )
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
    await focusTab()
    expect(screen.getAllByText('A new version is ready')).toHaveLength(1)
    // One line: the words and the Reload button, no
    // sentence under them repeating the word.
    const notice = screen.getByRole('status')
    expect(notice).toHaveTextContent(/^A new version is readyReload$/)
    expect(screen.queryByText('Reload to use it.')).not.toBeInTheDocument()
    // The standard's toast is one shape (no pill, no card corner): the float, one row.
    expect(notice).toHaveClass('toast', 'pop-surface')
    expect(document.body.textContent).not.toMatch(/RFX/)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads the page by default', async () => {
    const reloadSpy = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload: reloadSpy } })
    try {
      render(
        <ToastProvider>
          <ReleaseNotice enabled own={OWN} fetchImpl={vi.fn(async () => answer(NEXT))} />
        </ToastProvider>,
      )
      await focusTab()
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reloadSpy).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })

  it('shows nothing while the live page names the same entry', async () => {
    const fetchImpl = vi.fn(async () => answer(OWN))
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    await focusTab()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
  })

  it('once closed, stays closed in this tab', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    await focusTab()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
    await focusTab()
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('after a reload it checks at once: an old edge copy of the page brings the notice straight back', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} reloaded />
      </ToastProvider>,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('A new version is ready')).toHaveLength(1)
  })

  it('after a reload that got the new page, it shows nothing', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={NEXT} fetchImpl={fetchImpl} reloaded />
      </ToastProvider>,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
  })

  it('an ordinary load does not check until the tab is used', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a new version found during the tour is added (and so read out) when the tour ends', async () => {
    const root = document.documentElement
    root.dataset.touring = ''
    try {
      const fetchImpl = vi.fn(async () => answer(NEXT))
      render(
        <ToastProvider>
          <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
        </ToastProvider>,
      )
      await focusTab()
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
      // another attribute change while the tour runs adds nothing
      await act(async () => {
        root.setAttribute('data-tour-step', '2')
        await new Promise((r) => setTimeout(r, 0))
      })
      expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
      await act(async () => {
        delete root.dataset.touring
        await new Promise((r) => setTimeout(r, 0))
      })
      expect(screen.getAllByText('A new version is ready')).toHaveLength(1)
      const live = screen.getByText('A new version is ready').closest('[aria-live],[role="status"],[role="alert"]')
      expect(live).not.toBeNull()
      // a second tour later does not add a second notice
      await act(async () => {
        root.dataset.touring = ''
        await new Promise((r) => setTimeout(r, 0))
        delete root.dataset.touring
        await new Promise((r) => setTimeout(r, 0))
      })
      expect(screen.getAllByText('A new version is ready')).toHaveLength(1)
    } finally {
      delete root.dataset.touring
      root.removeAttribute('data-tour-step')
    }
  })

  it('a notice still waiting for the tour to end is dropped cleanly on unmount', async () => {
    const root = document.documentElement
    root.dataset.touring = ''
    try {
      const fetchImpl = vi.fn(async () => answer(NEXT))
      const { unmount } = render(
        <ToastProvider>
          <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
        </ToastProvider>,
      )
      await focusTab()
      unmount()
      await act(async () => {
        delete root.dataset.touring
        await new Promise((r) => setTimeout(r, 0))
      })
      expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
    } finally {
      delete root.dataset.touring
    }
  })

  it('is inert when not enabled (dev server, fixtures, tests)', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice own={OWN} fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    await focusTab()
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(screen.queryByText('A new version is ready')).not.toBeInTheDocument()
  })

  it('is inert with no built entry on the page', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    render(
      <ToastProvider>
        <ReleaseNotice enabled fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    await focusTab()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('stops watching when unmounted', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    const { unmount } = render(
      <ToastProvider>
        <ReleaseNotice enabled own={OWN} fetchImpl={fetchImpl} />
      </ToastProvider>,
    )
    unmount()
    await focusTab()
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('ReleaseNotice, the entry it reads', () => {
  afterEach(() => {
    document.head.querySelectorAll('script[data-test-entry]').forEach((s) => s.remove())
  })

  it('ignores a module script outside /assets/', async () => {
    const fetchImpl = vi.fn(async () => answer(NEXT))
    const entry = document.createElement('script')
    entry.type = 'module'
    entry.src = '/other-assets/index-OLD111.js'
    entry.setAttribute('data-test-entry', '')
    document.head.appendChild(entry)
    render(
      <ToastProvider>
        <ReleaseNotice enabled fetchImpl={fetchImpl} reloaded={false} />
      </ToastProvider>,
    )
    await focusTab()
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
