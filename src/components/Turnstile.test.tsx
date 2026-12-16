import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'

// Behavior under the card framing: the same
// script origin, the same render options, a fresh token after every submit,
// and "no captcha" rather than "no login" when the widget fails.

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

afterEach(() => {
  cleanup()
  document.getElementById('cf-turnstile-script')?.remove()
  delete window.turnstile
  vi.resetModules()
  vi.doUnmock('./turnstileConfig')
})

describe('Turnstile with no site key', () => {
  it('renders nothing and loads no script', async () => {
    vi.doMock('./turnstileConfig', () => ({ default: undefined, CAPTCHA_ENABLED: false }))
    const { default: Turnstile } = await import('./Turnstile')
    const { container } = render(<Turnstile onToken={() => {}} resetSignal={0} stillCan="You can still sign in." />)
    expect(container).toBeEmptyDOMElement()
    expect(document.getElementById('cf-turnstile-script')).toBeNull()
  })
})

describe('Turnstile with a site key', () => {
  let opts: Record<string, unknown> | undefined
  const api = {
    render: vi.fn((_el: HTMLElement, o: Record<string, unknown>) => {
      opts = o
      return 'w1'
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  }

  beforeEach(() => {
    opts = undefined
    vi.clearAllMocks()
    vi.doMock('./turnstileConfig', () => ({ default: 'site-key-test', CAPTCHA_ENABLED: true }))
  })

  it('loads the same script, renders with the same options, and passes tokens up', async () => {
    const { default: Turnstile } = await import('./Turnstile')
    const onToken = vi.fn()
    render(<Turnstile onToken={onToken} resetSignal={0} stillCan="You can still sign in." />)
    const script = document.getElementById('cf-turnstile-script') as HTMLScriptElement
    expect(script.src).toBe(SCRIPT_URL)
    window.turnstile = api
    await act(async () => {
      script.onload?.(new Event('load'))
    })
    expect(api.render).toHaveBeenCalledTimes(1)
    expect(opts).toMatchObject({ sitekey: 'site-key-test', theme: 'auto' })
    act(() => (opts!.callback as (t: string) => void)('tok-1'))
    expect(onToken).toHaveBeenLastCalledWith('tok-1')
    act(() => (opts!['expired-callback'] as () => void)())
    expect(onToken).toHaveBeenLastCalledWith(null)
  })

  it('resets for a fresh token when the parent bumps resetSignal', async () => {
    window.turnstile = api
    const { default: Turnstile } = await import('./Turnstile')
    const onToken = vi.fn()
    const { rerender } = render(<Turnstile onToken={onToken} resetSignal={0} stillCan="You can still sign in." />)
    await act(async () => {})
    expect(api.render).toHaveBeenCalledTimes(1)
    rerender(<Turnstile onToken={onToken} resetSignal={1} stillCan="You can still sign in." />)
    expect(api.reset).toHaveBeenCalledWith('w1')
    expect(onToken).toHaveBeenLastCalledWith(null)
  })

  it('a failed widget reports no token and says sign-in still works', async () => {
    window.turnstile = api
    const { default: Turnstile } = await import('./Turnstile')
    const onToken = vi.fn()
    render(<Turnstile onToken={onToken} resetSignal={0} stillCan="You can still sign in." />)
    await act(async () => {})
    act(() => (opts!['error-callback'] as () => void)())
    expect(onToken).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('status')).toHaveTextContent("The security check didn't load. You can still sign in.")
  })

  // The caller says what can still be done, and the failure is
  // said once -- Cloudflare's own failed widget is hidden while our line
  // shows, and comes back if a retry gets through.
  it('says the caller\'s next step, hides the failed widget, and shows it again when a retry gets a token', async () => {
    window.turnstile = api
    const { default: Turnstile } = await import('./Turnstile')
    const onToken = vi.fn()
    render(<Turnstile onToken={onToken} resetSignal={0} stillCan="You can still change your password." />)
    await act(async () => {})
    const widget = api.render.mock.calls[0][0] as HTMLElement
    expect(widget).not.toHaveAttribute('hidden')
    act(() => (opts!['error-callback'] as () => void)())
    const line = screen.getByRole('status')
    expect(line).toHaveTextContent("The security check didn't load. You can still change your password.")
    expect(line).not.toHaveTextContent('sign in')
    // Centered (the sign-in card's default), the line is balanced, so no short
    // last line sits alone under a full-width button.
    expect(line.className).toContain('text-center')
    expect(line.className).toContain('[text-wrap:balance]')
    expect(widget).toHaveAttribute('hidden')
    act(() => (opts!.callback as (t: string) => void)('tok-2'))
    expect(onToken).toHaveBeenLastCalledWith('tok-2')
    expect(widget).not.toHaveAttribute('hidden')
    expect(screen.queryByRole('status')).toBeNull()
  })
  // On a left-aligned form (Settings > Account) the line starts at the
  // form's edge and wraps pretty, not balanced.
  it('left-aligns the fallback line with pretty wrapping when align is start', async () => {
    window.turnstile = api
    const { default: Turnstile } = await import('./Turnstile')
    render(<Turnstile onToken={vi.fn()} resetSignal={0} stillCan="You can still change your password." align="start" />)
    await act(async () => {})
    act(() => (opts!['error-callback'] as () => void)())
    const line = screen.getByRole('status')
    expect(line.className).toContain('text-start')
    expect(line.className).toContain('[text-wrap:pretty]')
    expect(line.className).not.toContain('[text-wrap:balance]')
  })
  // The normal widget is a fixed 300 px. With less room than that the compact
  // one is asked for; with room, no size option is sent at all.
  it('asks for the compact widget when its box has less than 300 px of room', async () => {
    window.turnstile = api
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(279)
    try {
      const { default: Turnstile } = await import('./Turnstile')
      render(<Turnstile onToken={() => {}} resetSignal={0} stillCan="You can still sign in." />)
      await act(async () => {})
      expect(api.render).toHaveBeenCalledTimes(1)
      expect(opts).toMatchObject({ sitekey: 'site-key-test', theme: 'auto', size: 'compact' })
    } finally {
      width.mockRestore()
    }
  })

  it('keeps the normal widget, with unchanged options, at 300 px of room or more', async () => {
    window.turnstile = api
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
    try {
      const { default: Turnstile } = await import('./Turnstile')
      render(<Turnstile onToken={() => {}} resetSignal={0} stillCan="You can still sign in." />)
      await act(async () => {})
      expect(opts).toMatchObject({ sitekey: 'site-key-test', theme: 'auto' })
      expect(opts).not.toHaveProperty('size')
    } finally {
      width.mockRestore()
    }
  })

  it('its box takes the column\'s width on one shrinkable track, never the widget\'s', async () => {
    window.turnstile = api
    const { default: Turnstile } = await import('./Turnstile')
    const { container } = render(<Turnstile onToken={() => {}} resetSignal={0} stillCan="You can still sign in." />)
    const box = container.firstElementChild as HTMLElement
    expect(box.className.split(/\s+/)).toEqual(expect.arrayContaining(['grid', 'w-full', 'min-w-0', 'grid-cols-[minmax(0,1fr)]']))
  })
})
