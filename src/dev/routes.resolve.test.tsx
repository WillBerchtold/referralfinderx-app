import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import ShellFixture from './ShellFixture'
import SignInFixture from './SignInFixture'

/**
 * Every `scripts/screens/routes.json` entry
 * has to resolve to a real screen, not the fixture's catch-all or the real
 * 404 (`src/pages/NotFound.tsx`, "We can't find that page."). Read with
 * `node:fs` rather than a static `import … from '../../scripts/screens/
 * routes.json'` -- that file sits outside `src/`, which `tsc -b`'s
 * `rootDir` does not cover, and a static import would fail the build the
 * moment this test is added rather than only when a route breaks.
 *
 * `/ui-shell` routes (the great majority) are checked by setting
 * `window.location.hash` to the entry's hash path before mounting
 * `ShellFixture` -- the same thing `ShellFixture.directory.test.tsx`
 * already does -- and reading whether the 404's text shows up.
 * Query-string-only differences (`?role=`, `?view=`, `?signin=`) change
 * *content*, not *which screen mounts*, so they are not exercised here;
 * the browser-run `layout-check.mjs`/`shots.mjs` are where those
 * actually get looked at.
 */

interface RouteEntry {
  id: string
  url: string
  label: string
  role: string | null
  mock: string | null
  session: boolean
}

function loadRoutes(): RouteEntry[] {
  // `process.cwd()` rather than `import.meta.url` -- under vitest,
  // `import.meta.url` for a project file is not always a `file:` URL
  // `fileURLToPath` accepts, and vitest always runs from the worktree root
  // (`vitest run` / `vitest related`), so this is the more reliable path.
  const path = resolve(process.cwd(), 'scripts/screens/routes.json')
  return JSON.parse(readFileSync(path, 'utf-8')) as RouteEntry[]
}

const routes = loadRoutes()
const NOT_FOUND_TEXT = "We can't find that page."

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

function renderShell() {
  return render(
    <SettingsProvider>
      <IconSprite />
      <ToastProvider>
        <ShellFixture />
      </ToastProvider>
    </SettingsProvider>,
  )
}

describe('routes.json ids are unique and kebab-case', () => {
  it('has no duplicate id and no id outside kebab-case', () => {
    const ids = routes.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('carries every id the screen scripts and QA journeys open', () => {
    const required = [
      'ui-check', 'boot', 'search-group', 'search-office', 'review-queue', 'tickets', 'ticket',
      'dashboard', 'settings', 'signin', 'signin-code', 'signin-enrol', 'not-found',
    ]
    const ids = new Set(routes.map((r) => r.id))
    for (const id of required) expect(ids.has(id)).toBe(true)
  })
})

describe('routes.json: /ui-shell entries resolve to a real screen', () => {
  const shellRoutes = routes.filter((r) => r.session && r.url.startsWith('/ui-shell'))

  it('covers at least one /ui-shell route (the suite below would silently pass on none)', () => {
    expect(shellRoutes.length).toBeGreaterThan(0)
  })

  for (const r of shellRoutes) {
    it(`${r.id} (${r.url}) opens a real screen`, async () => {
      const hashAt = r.url.indexOf('#')
      window.location.hash = hashAt === -1 ? '' : r.url.slice(hashAt)
      renderShell()
      if (r.id === 'not-found') {
        expect(await screen.findByText(NOT_FOUND_TEXT)).toBeInTheDocument()
        return
      }
      // Give the fixture's own (120ms) latency a moment to settle, then the
      // catch-all/`not-found` text must be nowhere on the page.
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(screen.queryByText(NOT_FOUND_TEXT)).not.toBeInTheDocument()
    })
  }
})

describe('routes.json: dev-only entry points outside /ui-shell mount', () => {
  afterEach(() => cleanup())

  for (const screenName of ['login', 'code', 'enrol', 'set-password'] as const) {
    it(`signin (?screen=${screenName}): SignInFixture mounts without throwing`, () => {
      const original = window.location.search
      try {
        Object.defineProperty(window, 'location', {
          value: { ...window.location, search: `?screen=${screenName}` },
          writable: true,
        })
        expect(() => render(<SignInFixture />)).not.toThrow()
      } finally {
        Object.defineProperty(window, 'location', { value: { ...window.location, search: original }, writable: true })
      }
    })
  }
})
