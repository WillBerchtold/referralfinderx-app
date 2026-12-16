import { useEffect, useRef, useState } from 'react'

/**
 * One dashboard read. `loading` keeps the last answer in `data` while a new
 * period loads, so a card never blanks between periods.
 */
export interface Read<T> {
  status: 'loading' | 'ok' | 'error'
  data: T | null
}

/** Starts after the first paint: two frames, so the page's shell and its
 *  quick cards draw before a heavy read's answer has to be laid out. */
function afterPaint(run: () => void): () => void {
  const raf = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame.bind(window)
    : null
  if (!raf) {
    const t = setTimeout(run, 0)
    return () => clearTimeout(t)
  }
  let t: ReturnType<typeof setTimeout> | undefined
  const id = raf(() => { t = setTimeout(run, 0) })
  return () => { window.cancelAnimationFrame?.(id); if (t) clearTimeout(t) }
}

/**
 * Runs `load` whenever `key` changes (the period, a retry). Each read settles
 * on its own: one failing never holds up, or blanks, another.
 */
export function useRead<T>(key: string, load: () => Promise<T>, opts: { defer?: boolean } = {}): Read<T> {
  const [read, setRead] = useState<Read<T>>({ status: 'loading', data: null })
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load })
  const defer = opts.defer === true

  useEffect(() => {
    const fn = loadRef.current
    let live = true
    // oxlint-disable-next-line react/set-state-in-effect -- a new key marks its read as loading at once, keeping the last answer
    setRead((prev) => ({ status: 'loading', data: prev.data }))
    const run = () => {
      fn().then(
        (data) => { if (live) setRead({ status: 'ok', data }) },
        () => { if (live) setRead({ status: 'error', data: null }) },
      )
    }
    const cancel = defer ? afterPaint(run) : (run(), () => {})
    return () => { live = false; cancel() }
  }, [key, defer])

  return read
}
