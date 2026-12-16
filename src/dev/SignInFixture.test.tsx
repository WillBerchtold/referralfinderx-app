import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { cleanup, render, waitFor } from '@testing-library/react'
import SignInFixture from './SignInFixture'

/**
 * The gallery's stand-in for Cloudflare's widget
 * goes in from an effect, never during render, and comes out when the screen
 * leaves -- so a client-side move to `screen=login` meets the real component,
 * and the stand-in is in before `Turnstile` looks for it (no Cloudflare
 * script is ever added by a gallery screen).
 */

vi.mock('../components/turnstileConfig', () => ({ CAPTCHA_ENABLED: true, default: 'site-key-test' }))
// The toast layer is a portal, which the server renderer used below cannot draw; it plays no part here.
vi.mock('../ui/Toast', () => ({ ToastProvider: ({ children }: { children: ReactNode }) => children, useToast: () => ({ toast: () => {} }) }))

beforeEach(() => {
  delete window.turnstile
  window.history.replaceState(null, '', '/ui-signin?screen=login')
})

afterEach(() => {
  cleanup()
  delete window.turnstile
  document.getElementById('cf-turnstile-script')?.remove()
  window.history.replaceState(null, '', '/')
})

describe('the gallery stand-in for the check', () => {
  it('is not installed by rendering alone (a server render runs no effects)', () => {
    renderToString(<SignInFixture />)
    expect(window.turnstile).toBeUndefined()
  })

  it('is installed once mounted, before the widget looks for it, and removed when the screen leaves', async () => {
    const view = render(<SignInFixture />)
    await waitFor(() => expect(window.turnstile).toBeDefined())
    expect(window.turnstile).toBeDefined()
    expect(document.getElementById('cf-turnstile-script')).toBeNull()
    view.unmount()
    expect(window.turnstile).toBeUndefined()
  })

  it('a screen with no offer installs nothing', () => {
    window.history.replaceState(null, '', '/ui-signin?screen=login-check-failed')
    render(<SignInFixture />)
    expect(window.turnstile).toBeUndefined()
  })

  // The live widget draws its compact size (150 by 140) when Turnstile.tsx asks for it (under 300 px
  // of room); the stand-in does the same, so a 360 shot shows what the live page does.
  it('draws the compact size when asked, the normal size otherwise', async () => {
    const view = render(<SignInFixture />)
    await waitFor(() => expect(window.turnstile).toBeDefined())
    const a = document.createElement('div')
    const b = document.createElement('div')
    window.turnstile!.render(a, { size: 'compact' })
    window.turnstile!.render(b, {})
    expect(a.firstElementChild?.className).toContain('w-[150px]')
    expect(a.firstElementChild?.className).toContain('h-[140px]')
    expect(b.firstElementChild?.className).toContain('w-[300px]')
    view.unmount()
  })
})
