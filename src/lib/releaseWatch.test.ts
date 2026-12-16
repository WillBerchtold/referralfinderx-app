import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHECK_EVERY_MS,
  MIN_GAP_MS,
  checkRelease,
  checkUrl,
  ENTRY_PREFIX,
  entryOf,
  ownEntry,
  pageWasReloaded,
  watchRelease,
} from './releaseWatch'

const OWN = '/assets/index-OLD111.js'
const NEXT = '/assets/index-NEW222.js'

function page(entry: string | null, extra = '') {
  return (
    '<!doctype html><html><head>' +
    '<script>document.documentElement.dataset.boot = "1"</script>' +
    extra +
    (entry ? `<script type="module" crossorigin src="${entry}"></script>` : '') +
    '<link rel="modulepreload" crossorigin href="/assets/vendor-AAA.js">' +
    '</head><body><div id="root"></div></body></html>'
  )
}

function answer(body: string, init: { status?: number; type?: string } = {}) {
  return new Response(body, {
    status: init.status ?? 200,
    headers: { 'content-type': init.type ?? 'text/html; charset=utf-8' },
  })
}

describe('entryOf', () => {
  it('reads the entry Vite writes', () => {
    expect(entryOf(page(NEXT))).toBe(NEXT)
  })

  it('does not care about attribute order or quotes', () => {
    expect(entryOf(`<script src='${NEXT}' crossorigin type='module'></script>`)).toBe(NEXT)
    expect(entryOf(`<SCRIPT crossorigin SRC=${NEXT} TYPE=module></SCRIPT>`)).toBe(NEXT)
    expect(entryOf(`<script\n  type = "module"\n  src = "${NEXT}"\n></script>`)).toBe(NEXT)
  })

  it('takes the first module script under /assets/ and skips the rest', () => {
    const html =
      '<script src="/assets/legacy-X.js"></script>' +
      '<script type="module" src="https://elsewhere.example/assets/a.js"></script>' +
      '<script type="module" src="/other/b.js"></script>' +
      `<script type="module" src="${NEXT}"></script>` +
      `<script type="module" src="${OWN}"></script>`
    expect(entryOf(html)).toBe(NEXT)
  })

  it('is null when there is no entry', () => {
    expect(entryOf(page(null))).toBeNull()
    expect(entryOf('')).toBeNull()
    expect(entryOf('<html><body>Not found</body></html>')).toBeNull()
  })
})

describe('ownEntry', () => {
  afterEach(() => {
    document.head.querySelectorAll('script[data-test]').forEach((s) => s.remove())
  })

  it('reads the running page', () => {
    const s = document.createElement('script')
    s.setAttribute('type', 'module')
    s.setAttribute('src', OWN)
    s.dataset.test = ''
    document.head.appendChild(s)
    expect(ownEntry(document)).toBe(OWN)
  })

  it('is null on a page with no built entry (dev server, tests)', () => {
    const s = document.createElement('script')
    s.setAttribute('type', 'module')
    s.setAttribute('src', '/src/main.tsx')
    s.dataset.test = ''
    document.head.appendChild(s)
    expect(ownEntry(document)).toBeNull()
  })
})

describe('checkRelease', () => {
  it("is 'same' when / names the running entry", async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    await expect(checkRelease({ own: OWN, fetchImpl })).resolves.toBe('same')
  })

  it("is 'new' when / names another entry, asking / with no cache and a query no edge copy holds", async () => {
    const fetchImpl = vi.fn(async (..._args: Parameters<typeof fetch>) => answer(page(NEXT)))
    await expect(checkRelease({ own: OWN, fetchImpl, now: () => 1_760_000_000_123 })).resolves.toBe('new')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('/?release-check=1760000000123')
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'same-origin' })
    expect(init).not.toHaveProperty('headers')
  })

  it('asks a new same-origin URL on every check, so an edge copy of / never answers', async () => {
    let t = 1_000
    const fetchImpl = vi.fn(async (..._args: Parameters<typeof fetch>) => answer(page(OWN)))
    await checkRelease({ own: OWN, fetchImpl, now: () => t })
    t += 60_000
    await checkRelease({ own: OWN, fetchImpl, now: () => t })
    const urls = fetchImpl.mock.calls.map((c) => String(c[0]))
    expect(urls).toEqual([checkUrl(1_000), checkUrl(61_000)])
    for (const u of urls) expect(u).toMatch(/^\/\?release-check=\d+$/)
    expect(new Set(urls).size).toBe(2)
  })

  it("is 'unknown' on a 404, even one naming another entry", async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT), { status: 404 }))
    await expect(checkRelease({ own: OWN, fetchImpl })).resolves.toBe('unknown')
  })

  it("is 'unknown' on a non-HTML answer", async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT), { type: 'application/json' }))
    await expect(checkRelease({ own: OWN, fetchImpl })).resolves.toBe('unknown')
  })

  it("is 'unknown' on a network error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(checkRelease({ own: OWN, fetchImpl })).resolves.toBe('unknown')
  })

  it("is 'unknown' when the answer names no entry", async () => {
    const fetchImpl = vi.fn(async () => answer(page(null)))
    await expect(checkRelease({ own: OWN, fetchImpl })).resolves.toBe('unknown')
  })

  it("is 'unknown' without an own entry, and does not ask", async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT)))
    await expect(checkRelease({ own: null, fetchImpl })).resolves.toBe('unknown')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("gives up after 10 seconds as 'unknown'", async () => {
    vi.useFakeTimers()
    try {
      const fetchImpl = vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
          }),
      )
      const result = checkRelease({ own: OWN, fetchImpl })
      await vi.advanceTimersByTimeAsync(9_999)
      let settled = false
      void result.then(() => (settled = true))
      await Promise.resolve()
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      await expect(result).resolves.toBe('unknown')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('watchRelease', () => {
  let clock = 0
  let visibility: DocumentVisibilityState = 'visible'

  beforeEach(() => {
    vi.useFakeTimers()
    clock = 1_000_000
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const now = () => clock
  const advance = async (ms: number) => {
    clock += ms
    await vi.advanceTimersByTimeAsync(ms)
  }
  const flush = () => vi.advanceTimersByTimeAsync(0)

  it('does not check on start, then checks on focus, online and visible again', async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    const stop = watchRelease({ own: OWN, onNew: vi.fn(), fetchImpl, now })
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(0)

    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    await advance(MIN_GAP_MS)
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    await advance(MIN_GAP_MS)
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    stop()
  })

  it('never checks more than once a minute', async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    const stop = watchRelease({ own: OWN, onNew: vi.fn(), fetchImpl, now })
    window.dispatchEvent(new Event('focus'))
    await flush()
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('online'))
    await advance(MIN_GAP_MS - 1)
    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await advance(1)
    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    stop()
  })

  it('checks every ten minutes while visible, and not while hidden', async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    const stop = watchRelease({ own: OWN, onNew: vi.fn(), fetchImpl, now })
    await advance(CHECK_EVERY_MS)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await advance(CHECK_EVERY_MS)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await advance(CHECK_EVERY_MS)
    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    stop()
  })

  it("calls onNew once and stops after 'new'", async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT)))
    const onNew = vi.fn()
    watchRelease({ own: OWN, onNew, fetchImpl, now })
    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(onNew).toHaveBeenCalledTimes(1)
    await advance(CHECK_EVERY_MS * 3)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(onNew).toHaveBeenCalledTimes(1)
  })

  it("keeps watching after 'unknown' and never calls onNew for it", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(answer('nope', { status: 503 }))
      .mockResolvedValueOnce(answer(page(NEXT)))
    const onNew = vi.fn()
    const stop = watchRelease({ own: OWN, onNew, fetchImpl, now })
    for (let i = 0; i < 2; i++) {
      window.dispatchEvent(new Event('online'))
      await flush()
      await advance(MIN_GAP_MS)
    }
    expect(onNew).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(onNew).toHaveBeenCalledTimes(1)
    stop()
  })

  it('checks once at the start when asked (after a reload), and the old entry brings the notice back', async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT)))
    const onNew = vi.fn()
    watchRelease({ own: OWN, onNew, fetchImpl, now, checkNow: true })
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(onNew).toHaveBeenCalledTimes(1)
  })

  it('a start check that finds the same entry keeps the once-a-minute gap', async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    const stop = watchRelease({ own: OWN, onNew: vi.fn(), fetchImpl, now, checkNow: true })
    await flush()
    window.dispatchEvent(new Event('focus'))
    await flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    stop()
  })

  it('is inert without an own entry', async () => {
    const fetchImpl = vi.fn(async () => answer(page(NEXT)))
    const onNew = vi.fn()
    const stop = watchRelease({ own: null, onNew, fetchImpl, now, checkNow: true })
    window.dispatchEvent(new Event('focus'))
    await advance(CHECK_EVERY_MS * 2)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(onNew).not.toHaveBeenCalled()
    stop()
  })

  it('stop removes every trigger', async () => {
    const fetchImpl = vi.fn(async () => answer(page(OWN)))
    const stop = watchRelease({ own: OWN, onNew: vi.fn(), fetchImpl, now })
    stop()
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await advance(CHECK_EVERY_MS * 2)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('pageWasReloaded', () => {
  const winWith = (entries: unknown[] | null) =>
    ({ performance: entries === null ? undefined : { getEntriesByType: () => entries } }) as unknown as Window

  it('is true only for a reload navigation', () => {
    expect(pageWasReloaded(winWith([{ type: 'reload' }]))).toBe(true)
    expect(pageWasReloaded(winWith([{ type: 'navigate' }]))).toBe(false)
    expect(pageWasReloaded(winWith([{ type: 'back_forward' }]))).toBe(false)
  })

  it('is false when the browser gives no navigation entry', () => {
    expect(pageWasReloaded(winWith([]))).toBe(false)
    expect(pageWasReloaded(winWith(null))).toBe(false)
    expect(pageWasReloaded(window)).toBe(false)
  })
})

describe('the request', () => {
  afterEach(() => {
    document.head.innerHTML = ''
  })

  it('reads only a module entry under /assets/', () => {
    const other = '/other-assets/index-OLD111.js'
    expect(ENTRY_PREFIX).toBe('/assets/')
    expect(checkUrl(1_760_000_000_123.9)).toBe('/?release-check=1760000000123')
    expect(entryOf(page(other))).toBeNull()
    expect(entryOf(page(OWN))).toBe(OWN)
    document.head.innerHTML = `<script type="module" crossorigin src="${other}"></script>`
    expect(ownEntry(document)).toBeNull()
  })

  it('asks /, with same-origin credentials, redirects followed', async () => {
    const fetchImpl = vi.fn(async (..._args: Parameters<typeof fetch>) => answer(page(OWN)))
    await checkRelease({ own: OWN, fetchImpl, now: () => 5 })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('/?release-check=5')
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'same-origin', redirect: 'follow' })
  })
})
