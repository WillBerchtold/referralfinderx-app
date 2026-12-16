import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The WebGL check asks for a context once and gives it back at once, so
 * the probe never holds one of the browser's few WebGL contexts beside the map's own.
 */

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

describe('webglSupported', () => {
  it('answers yes when a context is given, and releases the probe’s context', async () => {
    const loseContext = vi.fn()
    const ctx = { getExtension: vi.fn((name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null)) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => (kind === 'webgl2' ? ctx : null)) as unknown as HTMLCanvasElement['getContext'])
    const { webglSupported } = await import('./webgl')
    expect(webglSupported()).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
    // Asked once: a second question reuses the answer and makes no second context.
    expect(webglSupported()).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
  })

  it('answers no when no context is given, and when asking throws', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => null) as unknown as HTMLCanvasElement['getContext'])
    expect((await import('./webgl')).webglSupported()).toBe(false)
    vi.resetModules()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => { throw new Error('blocked') }) as unknown as HTMLCanvasElement['getContext'])
    expect((await import('./webgl')).webglSupported()).toBe(false)
  })
})
