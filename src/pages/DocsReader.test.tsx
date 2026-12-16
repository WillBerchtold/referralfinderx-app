/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { DOCS_MEASURE_REM, type DocFigure } from '../lib/docs'
import { DOCS_BODIES, DOCS_MANIFEST, docTitleFor } from '../lib/docsSource'
import { breadcrumbFor } from '../components/navEntries'
import { DEFAULT_SETTINGS } from '../lib/settingsStorage'
import type { ThemeKey } from '../lib/themes'
import type { CurrentUser, Role } from '../lib/types'
import { SettingsContext } from '../lib/useSettings'
import { PageHeadingContext } from '../components/pageTitle'
import { FIXTURE_POINTER } from '../test/docsFixture'
import DocsReader from './DocsReader'

/**
 * The reader's rules:
 *
 *   1. A reader is never served material above their level -- a Master aid
 *      included -- and never redirected to Search for trying. The refusal is
 *      the app's own, and its way out goes back to /docs.
 *   2. An old chapter, a reference entry or an aid still being rewritten shows
 *      its title and the pointer sentence, never old prose.
 *   3. No printed page count.
 *   4. A motion clip has a PNG sibling, which is the whole answer under
 *      prefers-reduced-motion and in print.
 *   5. The measure is capped, so the prose reads as prose.
 *
 * And the one that is not a rule but a behaviour: a figure is shown in the
 * reader's resolved Appearance, swapped when it changes, including inside a
 * `data-theme-scope` preview.
 */

/* The reader is exercised on a small fixed bundle, not on the generated one:
   that bundle is rebuilt from the aid sources every stage of the guides
   refresh, and the reader's rules do not change with the words in it. The
   generated bundle is still held to its own rules by `validate-bundle.mjs` and
   the claim check, and the two real-bundle tests below read it directly. */
vi.mock('../lib/docsBundle/manifest.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_MANIFEST }))
vi.mock('../lib/docsBundle/bodies.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_BODIES }))

const profile: CurrentUser = {
  id: 'docs-reader-test',
  username: 'lena',
  email: null,
  display_name: 'Lena Hartlowe',
  role: 'owner',
  tutorial_dismissed_at: '2026-01-15T12:00:00Z',
  disabled_at: null,
  ui_prefs: {},
  created_at: '2025-06-01T09:00:00Z',
}

const authState: AuthState = {
  session: {} as Session,
  profile,
  loading: false,
  unprovisioned: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  setupLinkError: null,
  aal: { current: 'aal2', next: 'aal2' },
  refreshAal: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
}

interface Options {
  role?: Role
  theme?: ThemeKey
  /** Wraps the route in a `data-theme-scope` subtree, as the Appearance preview does. */
  scope?: ThemeKey
}

function renderReader(id: string, { role = 'owner', theme = 'dark', scope }: Options = {}) {
  const page = (
    <MemoryRouter initialEntries={[`/docs/${id}`]}>
      <Routes>
        <Route path="/docs/:id" element={<DocsReader />} />
        {/* Present so a redirect to Search would render something nameable --
            the point of the refusal test is that this never appears. */}
        <Route path="/" element={<p>Search &amp; Browse</p>} />
      </Routes>
    </MemoryRouter>
  )

  return render(
    <SettingsContext.Provider value={{ ...DEFAULT_SETTINGS, theme, update: () => {} }}>
      <AuthContext.Provider value={{ ...authState, profile: { ...profile, role } }}>
        {scope ? <div data-theme-scope={scope}>{page}</div> : page}
      </AuthContext.Provider>
    </SettingsContext.Provider>,
  )
}

/** Every figure in the manifest's bodies, flattened. */
const figures: DocFigure[] = Object.values(DOCS_BODIES).flatMap((body) =>
  body.blocks.flatMap((block) => (block.type === 'figure' ? [block.figure] : [])),
)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the bodies the reader is given', () => {
  it('carries real material: figures, a motion clip, and prose in both kinds', () => {
    expect(Object.keys(DOCS_BODIES).length).toBeGreaterThanOrEqual(4)
    expect(figures.length).toBeGreaterThanOrEqual(4)
    // Each figure is captured twice (the fixture serves them from its own folder; the shipped guides carry none).
    for (const figure of figures) {
      expect(figure.still.dark.src, figure.key).toMatch(/^\/fixture-figures\//)
      expect(figure.still.light.src, figure.key).toMatch(/^\/fixture-figures\//)
      expect(figure.alt.length, figure.key).toBeGreaterThan(0)
      expect(figure.caption.length, figure.key).toBeGreaterThan(0)
    }
    expect(figures.some((f) => f.clip !== null)).toBe(true)
  })

  /**
   * Two captures, two files -- and a shared file never claims a theme.
   *
   * A figure whose two themes share one file is showing half its readers a
   * plate painted for the other theme, so the builder publishes such a pair
   * under one name that carries no theme (`<key>--<role>.png`), and only where
   * the two captures are the same bytes. This reads the GENERATED bundle, not
   * the fixture: any figure it carries must obey, and it carries none until
   * the figures stage has run.
   */
  it('never publishes one file under a name that claims a theme (the generated bundle)', async () => {
    const real = (await vi.importActual<{ default: Record<string, { blocks: { type: string; figure?: DocFigure }[] }> }>('../lib/docsBundle/bodies.json')).default
    const shown = Object.values(real).flatMap((body) => body.blocks.flatMap((b) => (b.type === 'figure' && b.figure ? [b.figure] : [])))
    for (const f of shown) {
      if (f.still.dark.src !== f.still.light.src) continue
      expect(f.still.dark.src, f.key).not.toMatch(/--(dark|light)\.png$/)
    }
  })

  it('gives every body an entry that points at it, and every pointer a body', () => {
    for (const id of Object.keys(DOCS_BODIES)) {
      const entry = DOCS_MANIFEST.entries.find((e) => e.id === id)
      expect(entry, id).toBeDefined()
      expect(entry?.to, id).toBe(`/docs/${id}`)
    }
    // And the reverse: a row that offers to open must have something to open.
    for (const entry of DOCS_MANIFEST.entries.filter((e) => e.to)) {
      expect(DOCS_BODIES[entry.id], entry.id).toBeDefined()
    }
  })
})

describe('a reader is never served material above their level', () => {
  it('refuses a Lite account a Basic chapter, and says which level it needs', () => {
    renderReader('ch-13', { role: 'lite' })

    const refusal = screen.getByRole('alert')
    expect(within(refusal).getByText(/needs Basic access/)).toBeTruthy()
    expect(within(refusal).getByText('Lite')).toBeTruthy()
  })

  it('lands on the refusal, never on Search', () => {
    renderReader('ch-13', { role: 'lite' })
    expect(screen.queryByText('Search & Browse')).toBeNull()
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('sends the refused reader back to their own shelf, not to the top of the app', () => {
    renderReader('ch-13', { role: 'lite' })
    const back = within(screen.getByRole('alert')).getByRole('link')
    expect(back).toHaveAttribute('href', '/docs')
    expect(back.textContent).toBe('Back to Guides')
  })

  it('names nothing of what it refused -- not the title, not the words', () => {
    const { container } = renderReader('ch-13', { role: 'lite' })
    const text = container.textContent ?? ''
    expect(text).not.toContain('Marking a record verified')
    expect(text).not.toContain(FIXTURE_POINTER)
  })

  /* A Master aid is for Master only. Below Master the reader is
     refused, named the level it needs, and sent back to /docs; the aid's
     title and words never reach the page. */
  it('refuses a Master aid to Advanced, Basic and Lite, back to /docs, naming only the level', () => {
    for (const role of ['steward', 'staff', 'lite'] as Role[]) {
      const { container } = renderReader('master-teams', { role })
      const refusal = screen.getByRole('alert')
      expect(within(refusal).getByText(/needs Master access/), role).toBeTruthy()
      expect(within(refusal).getByRole('link')).toHaveAttribute('href', '/docs')
      const text = container.textContent ?? ''
      expect(text, role).not.toContain('Setting up your teams')
      expect(text, role).not.toContain('A team shares one queue')
      cleanup()
    }
    renderReader('master-teams', { role: 'owner' })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Setting up your teams' })).toBeTruthy()
    expect(screen.getByText('A team shares one queue of tickets.')).toBeTruthy()
  })

  it('opens the same chapter address for the level that has it -- as the pointer', () => {
    renderReader('ch-13', { role: 'staff' })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Marking a record verified' })).toBeTruthy()
    expect(screen.getByText(FIXTURE_POINTER)).toBeTruthy()
  })

  it('gives a Lite account its own job aid without a refusal', () => {
    renderReader('saved-filters', { role: 'lite' })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Saving the searches you repeat' })).toBeTruthy()
  })

  it('answers an id this edition does not carry, rather than redirecting', () => {
    renderReader('ch-999')
    expect(screen.queryByText('Search & Browse')).toBeNull()
    expect(screen.getByText('This guide is not in this edition')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to Guides' })).toHaveAttribute('href', '/docs')
  })
})

describe('an old link shows the pointer, never old prose', () => {
  /* ch-7's body in the fixture still holds its old prose (`savedBlocks`),
     the same blocks as the saved-filters aid: the reader must show the
     pointer whatever the body says. */
  it('shows a chapter’s title and the pointer sentence, and none of its body', () => {
    const { container } = renderReader('ch-7')
    expect(screen.getByRole('heading', { name: 'Saved filters' })).toBeTruthy()
    expect(screen.getByText(FIXTURE_POINTER)).toBeTruthy()
    expect(container.querySelector('.docs-reader__body')).toBeNull()
    expect(container.querySelector('figure')).toBeNull()
    expect(container.textContent ?? '').not.toContain('A saved search follows your account')
  })

  it('does the same for a reference entry and for an aid still being rewritten', () => {
    for (const [id, title] of [['ap-a', 'Words the directory uses'], ['being-rewritten', 'An aid still being rewritten']]) {
      const { container } = renderReader(id, { role: 'lite' })
      expect(screen.getByRole('heading', { name: title })).toBeTruthy()
      expect(screen.getByText(FIXTURE_POINTER)).toBeTruthy()
      expect(container.querySelector('.docs-reader__body')).toBeNull()
      cleanup()
    }
  })

  it('wears no kind or level chip on the pointer; a job aid wears both', () => {
    const pointer = renderReader('ch-7')
    expect(pointer.container.querySelector('.docs-reader__marks')).toBeNull()
    cleanup()
    const aid = renderReader('saved-filters')
    const marks = aid.container.querySelector('.docs-reader__marks') as HTMLElement
    expect(within(marks).getByText('Job aid')).toBeTruthy()
    expect(within(marks).getByText('Lite')).toBeTruthy()
  })

  it('gives a job aid no in-page navigation of its own: one way back, to Guides', () => {
    const { container } = renderReader('saved-filters')
    expect(container.querySelectorAll('nav')).toHaveLength(0)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/docs')
    expect(links[0].textContent).toBe('Guides')
  })

  /* The back link is a 44px target on a phone
     (jsdom lays nothing out, so this pins the classes; the fixture walk
     measures the box). */
  it('makes the back link a 44px touch target on a phone', () => {
    renderReader('saved-filters')
    const back = screen.getByRole('link', { name: 'Guides' })
    expect(back.className).toContain('max-sm:min-h-[var(--hit-touch)]!')
    expect(back.className).toContain('max-sm:min-w-[var(--hit-touch)]!')
  })

  /* There are no PDFs: no header carries a page
     count, and no empty `.meta` mark stands in for one. */
  it('prints no page count on a job aid or on the pointer', () => {
    for (const id of ['saved-filters', 'searching', 'ch-7']) {
      const { container } = renderReader(id)
      expect(container.querySelector('.docs-reader__marks .meta')).toBeNull()
      expect(container.textContent ?? '').not.toMatch(/\d+ pages?\b/)
      cleanup()
    }
  })

  it('draws no table: the guide’s two-column table is a <dl>', () => {
    const aid = renderReader('searching', { role: 'lite' })
    expect(aid.container.querySelector('table')).toBeNull()
    expect(aid.container.querySelector('dl')).not.toBeNull()
    // Every row of the guide's toggle table is a term and its definition.
    const terms = Array.from(aid.container.querySelectorAll('dt')).map((dt) => dt.textContent)
    expect(terms).toEqual(['Spanish', 'Adults', 'New patients', 'Include closed', 'Telehealth', 'Walk-ins'])
    expect(aid.container.querySelectorAll('dd')).toHaveLength(terms.length)
  })
})

describe('the figure wears the reader’s resolved Appearance', () => {
  const src = (fig: HTMLElement) => fig.querySelector('img')?.getAttribute('src') ?? ''

  it('paints the dark capture in dark, with no wrong-theme first frame', () => {
    const { container } = renderReader('saved-filters', { theme: 'dark' })
    const figure = container.querySelector('[data-figure="13-saved-filters"]') as HTMLElement
    expect(src(figure)).toBe('/fixture-figures/13-saved-filters--lite--dark.png')
  })

  it('swaps to the light capture when Appearance changes', () => {
    renderReader('saved-filters', { theme: 'dark' })
    cleanup()
    const { container } = renderReader('saved-filters', { theme: 'light' })
    const figure = container.querySelector('[data-figure="13-saved-filters"]') as HTMLElement
    expect(src(figure)).toBe('/fixture-figures/13-saved-filters--lite--light.png')
  })

  it('follows a data-theme-scope preview rather than the page around it', () => {
    const { container } = renderReader('saved-filters', { theme: 'dark', scope: 'light' })
    const figure = container.querySelector('[data-figure="13-saved-filters"]') as HTMLElement
    expect(figure.querySelector('img')).toHaveAttribute('data-theme-variant', 'light')
    expect(src(figure)).toBe('/fixture-figures/13-saved-filters--lite--light.png')
  })

  it('reserves the picture’s own box before it loads', () => {
    const { container } = renderReader('saved-filters')
    const frame = container.querySelector('.docs-figure__frame') as HTMLElement
    expect(frame.style.aspectRatio).toBe('3200 / 1900')
  })
})

describe('a still shows at its true size, whatever scale it was shot at', () => {
  const width = (container: HTMLElement) =>
    (container.querySelector('[data-figure="13-saved-filters"]') as HTMLElement).style.getPropertyValue('--fig-w')

  it('halves a still that names no scale: the 2x captures', () => {
    const { container } = renderReader('saved-filters')
    expect(width(container)).toBe('1600px')
  })

  it('divides a 3x still by three, so the sharper capture is not shown bigger', () => {
    const figure = figures.find((f) => f.key === '13-saved-filters') as DocFigure
    const before = { dark: figure.still.dark, light: figure.still.light }
    figure.still.dark = { ...before.dark, scale: 3 }
    figure.still.light = { ...before.light, scale: 3 }
    try {
      const { container } = renderReader('saved-filters')
      expect(Number.parseFloat(width(container))).toBeCloseTo(3200 / 3, 3)
    } finally {
      figure.still.dark = before.dark
      figure.still.light = before.light
    }
  })
})

describe('a motion clip and its PNG sibling', () => {
  function stubMotionPreference(reduce: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduce : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  }

  it('plays as a muted <video> with no controls, the still as its poster and its print copy', () => {
    stubMotionPreference(false)
    const { container, getByRole } = renderReader('searching', { role: 'lite' })
    const figure = container.querySelector('[data-figure="07-results"]') as HTMLElement

    const video = figure.querySelector('video') as HTMLVideoElement
    expect(video).not.toBeNull()
    expect(video.getAttribute('src')).toBe('/fixture-clips/M1-filters-apply-dark.gif')
    expect(video.getAttribute('poster')).toBe('/fixture-figures/07-results--lite--dark.png')
    expect(video).toHaveAttribute('data-moving', 'true')
    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    // Nothing is drawn over the picture: no native controls, and the pause
    // button sits below the frame, outside it.
    expect(video.hasAttribute('controls')).toBe(false)
    expect(figure.querySelector('.docs-figure__frame button')).toBeNull()
    expect(getByRole('button', { name: 'Pause the clip' })).toBeInTheDocument()
    // The video carries the figure's words for a screen reader.
    expect(video.getAttribute('aria-label')?.length).toBeGreaterThan(0)

    // The PNG sibling prints, so a printed page gets the still rather than
    // one frame of a video or nothing at all.
    const printCopy = figure.querySelector('img.print\\:block') as HTMLImageElement
    expect(printCopy.getAttribute('src')).toBe('/fixture-figures/07-results--lite--dark.png')
  })

  it('is replaced by its PNG under prefers-reduced-motion, and never plays', () => {
    stubMotionPreference(true)
    const { container, queryByRole } = renderReader('searching', { role: 'lite' })
    const figure = container.querySelector('[data-figure="07-results"]') as HTMLElement

    const img = figure.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('/fixture-figures/07-results--lite--dark.png')
    expect(img).toHaveAttribute('data-moving', 'false')
    // No video and no clip file anywhere in the figure.
    expect(figure.querySelector('video')).toBeNull()
    expect(figure.innerHTML).not.toContain('/fixture-clips/')
    expect(queryByRole('button', { name: /the clip/ })).toBeNull()
    // And the information is still there: same alt, same caption.
    expect(img.getAttribute('alt')?.length).toBeGreaterThan(0)
    expect(figure.querySelector('figcaption')?.textContent?.length).toBeGreaterThan(0)
  })

  it('leaves a still figure alone: no video and no print copy where there is no clip', () => {
    stubMotionPreference(false)
    const { container } = renderReader('saved-filters')
    const figure = container.querySelector('[data-figure="13-saved-filters"]') as HTMLElement
    expect(figure.querySelector('video')).toBeNull()
    expect(figure.querySelector('source')).toBeNull()
    expect(figure.querySelectorAll('img')).toHaveLength(1)
    expect(figure.querySelector('img')).toHaveAttribute('data-moving', 'false')
  })
})

describe('a figure that carries callouts', () => {
  it('draws its markers and its legend inside the figure', () => {
    /* `74-column-picker`, three callouts, in the Lite job aid that teaches
       the control. Its geometry is in the published bundle, measured from the
       DOM by `capture.mjs` -- so this is the real set, not a stand-in. */
    const { container } = renderReader('column-picker', { role: 'lite' })
    const figure = container.querySelector('[data-figure="74-column-picker"]') as HTMLElement

    expect(figure.querySelectorAll('.docs-callouts__marker')).toHaveLength(3)
    const legend = within(figure).getByRole('list', { name: 'Numbered items in this figure' })
    expect(within(legend).getAllByRole('button')).toHaveLength(3)
    /* The caption keeps its place below the legend, unchanged. */
    expect(figure.querySelector('figcaption')?.textContent?.length).toBeGreaterThan(0)
  })

  it('changes nothing about a figure that carries none', () => {
    /* Scoped to `06-combobox-open`, not the page: `searching` also carries
       `07-results`, which carries 3 real callouts of its
       own (locked content, not a stand-in) -- so an unscoped query for
       `.docs-callouts` anywhere on this page would now find that figure's
       legend and prove nothing about the one this test is about. */
    const { container } = renderReader('searching', { role: 'lite' })
    const figure = container.querySelector('[data-figure="06-combobox-open"]') as HTMLElement
    expect(figure).not.toBeNull()
    expect(figure.querySelector('.docs-callouts')).toBeNull()
    expect(figure.querySelector('.docs-callouts__legend')).toBeNull()
    /* No empty affordance: the frame is the one it always was. */
    expect(figure.querySelector('.docs-figure__frame')).not.toBeNull()
  })
})

describe('the measure', () => {
  /* jsdom applies no stylesheet of ours, so the cap is asserted on both sides
     of the seam: every prose block asks for it in the markup, and index.css
     sets it to the number `lib/docs.ts` states. A deletion on either side
     fails here. */
  const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').split(String.fromCharCode(13)).join('')

  it('is set in index.css to the number the contract states', () => {
    expect(css).toContain(`--docs-measure: ${DOCS_MEASURE_REM}rem;`)
    // Never `ch`: it is the font's own zero, so the column would change width
    // when the webfont lands.
    expect(css).not.toMatch(/--docs-measure:\s*\d+ch/)
    expect(css).toMatch(/\.docs-measure\s*\{\s*max-width:\s*var\(--docs-measure\);\s*\}/)
    // The column the figures fill is wider than the sentences', on purpose.
    expect(css).toContain('--docs-column:')
  })

  it('caps every prose block, and does not cap the figures', () => {
    const { container } = renderReader('searching', { role: 'lite' })

    const prose = container.querySelectorAll('.docs-p, .docs-note, .docs-steps, .docs-list, .docs-call, .docs-reader__standfirst')
    expect(prose.length).toBeGreaterThan(8)
    for (const el of prose) expect(el.classList.contains('docs-measure')).toBe(true)

    /* Running prose is capped; the blocks whose own rules have to line up with
       the section rule above them are not -- a figure, a definition list and
       the do/do-not grid fill the column. */
    for (const sel of ['.docs-figure', '.docs-terms']) {
      const el = container.querySelector(sel) as HTMLElement
      expect(el, sel).not.toBeNull()
      expect(el.classList.contains('docs-measure'), sel).toBe(false)
    }
    cleanup()

    // The do/do-not grid lives in sending-for-review, and follows the same rule.
    const aid = renderReader('sending-for-review')
    const guidance = aid.container.querySelector('.docs-guidance') as HTMLElement
    expect(guidance).not.toBeNull()
    expect(guidance.classList.contains('docs-measure')).toBe(false)
  })

  it('reads the standard’s type roles rather than sizes of its own', () => {
    const { container } = renderReader('searching', { role: 'lite' })
    expect(container.querySelector('.docs-reader__title')?.className).toContain('t-heading-04')
    expect(container.querySelector('.docs-h2')?.className).toContain('t-heading-03')
    expect(container.querySelector('.docs-h3')?.className).toContain('t-heading-02')
    expect(container.querySelector('.docs-p')?.className).toContain('t-body-02')
    // No font-size declared on the reader's own blocks: the roles carry it.
    expect(css).not.toMatch(/\.docs-p\s*\{[^}]*font-size/)
  })
})

describe('the page', () => {
  it('carries the overlay enter once, and no other motion', () => {
    for (const id of ['saved-filters', 'ch-7']) {
      const { container } = renderReader(id)
      expect(container.querySelectorAll('.enter-overlay'), id).toHaveLength(1)
      cleanup()
    }
  })

  it('sits in the page column every page uses', () => {
    const { container } = renderReader('saved-filters')
    expect(container.querySelector('.page > article.docs-reader')).not.toBeNull()
  })

  /* The page-title contract (pageTitle.ts): the shell draws no title over a
     guide (it is a record opened from Guides), so the guide's name is the
     page's one h1 there; under a title the shell drew, or outside the shell,
     it is an h2. */
  it('takes the h1 when the shell drew no title, and an h2 otherwise', () => {
    const outside = renderReader('saved-filters')
    expect(outside.container.querySelector('h1')).toBeNull()
    expect(outside.container.querySelector('h2#docs-reader-title')?.textContent).toBe('Saving the searches you repeat')
    cleanup()
    const { container } = render(
      <SettingsContext.Provider value={{ ...DEFAULT_SETTINGS, theme: 'dark', update: () => {} }}>
        <AuthContext.Provider value={authState}>
          <PageHeadingContext.Provider value={1}>
            <MemoryRouter initialEntries={['/docs/ch-7']}>
              <Routes><Route path="/docs/:id" element={<DocsReader />} /></Routes>
            </MemoryRouter>
          </PageHeadingContext.Provider>
        </AuthContext.Provider>
      </SettingsContext.Provider>,
    )
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    expect(container.querySelector('h1')?.textContent).toBe('Saved filters')
  })

  it('opens no scroll container of its own', () => {
    const { container } = renderReader('searching', { role: 'lite' })
    expect(container.querySelector('[class*="overflow-y-auto"], [class*="overflow-auto"]')).toBeNull()
  })
})

describe('what the shell says about the route', () => {
  const crumb = (path: string, role: Role) => breadcrumbFor(path, (id) => docTitleFor(id, role))

  it('reads `Guides / <title>` for an object this reader may open', () => {
    expect(crumb('/docs/ch-7', 'owner')).toEqual({ section: 'Guides', title: 'Saved filters' })
    expect(crumb('/docs/saved-filters', 'lite')).toEqual({
      section: 'Guides', title: 'Saving the searches you repeat',
    })
  })

  /* Found in the browser, not here: the refusal rendered correctly and the bar
     above it still read `Guides / Marking a record verified`, naming to a Lite
     account the chapter it had just been told it could not read. The bar is
     part of the route. */
  it('never names an object above the reader, even while refusing it', () => {
    expect(crumb('/docs/ch-13', 'lite')).toEqual({ title: 'Guides' })
    expect(crumb('/docs/ch-13', 'staff').title).toBe('Marking a record verified')
  })

  it('says the same plain word for an id it has never heard of', () => {
    expect(crumb('/docs/ch-999', 'owner')).toEqual({ title: 'Guides' })
  })
})


describe('the default export is the reader (the coming-soon notice is gone)', () => {
  it('opens the aid, not a notice', () => {
    renderReader('saved-filters')
    expect(screen.queryByText('Guides are being updated for the new design')).toBeNull()
    expect(screen.getByText('Press', { exact: false })).toBeTruthy()
  })
})
