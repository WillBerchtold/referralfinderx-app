import { vi } from 'vitest'

/** A ResizeObserver that reports `width` at once, as the browser does after
 *  layout (jsdom has none). Undo with `vi.unstubAllGlobals()`. */
export function stubResizeObserver(width: number, height = 300): void {
  vi.stubGlobal('ResizeObserver', class {
    private cb: ResizeObserverCallback
    constructor(cb: ResizeObserverCallback) { this.cb = cb }
    observe(target: Element) {
      this.cb([{ target, contentRect: { width, height } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    unobserve() {}
    disconnect() {}
  })
}
