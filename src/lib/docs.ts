import type { ThemeKey } from './themes'
import type { Role } from './types'

/**
 * Guides: the shape of the guide files, and what the Guides page and the
 * "How do I…?" lists ask of them: what may this reader open.
 *
 * The guides are two files in `lib/docsBundle`, written by hand: `manifest.json`
 * lists them, and `bodies.json` holds their words. `lib/docsSource.ts` is where
 * the app reads them, and `scripts/validate-bundle.mjs` checks both on every
 * build.
 *
 * The filter here is a *presentation* filter, not an access control. The
 * guides ship with the app, so anyone who can fetch the site can read them,
 * and nothing secret may be in them. The rule this file enforces is the
 * reading one: show a reader their own shelf, and never the shape of somebody
 * else's.
 */

/**
 * The access levels as the reader knows them -- the words in `ROLE_LABEL`, not
 * the role names underneath.
 */
export type DocLevel = 'lite' | 'basic' | 'advanced' | 'master'

/**
 * The level order, low to high: Lite, Basic, Advanced, Master.
 * Comparison order only, never stored. Mirrors `ROLE_RANK` in
 * `auth/authAccess.ts`.
 */
export const DOC_LEVEL_RANK: Record<DocLevel, number> = { lite: 0, basic: 1, advanced: 2, master: 3 }

/** What the chip prints. The same four words `ROLE_LABEL` prints, by design. */
export const DOC_LEVEL_LABEL: Record<DocLevel, string> = {
  lite: 'Lite',
  basic: 'Basic',
  advanced: 'Advanced',
  master: 'Master',
}

/**
 * The role a level is, so a refusal can be spoken in the app's own words.
 *
 * The reader refuses an out-of-level object through `RequireRole`, the same
 * component every gated route uses -- so a Lite account that follows a
 * colleague's link to a Basic guide meets the panel it already knows, with the level it needs
 * named, rather than a second refusal invented for this one page.
 */
export const DOC_LEVEL_ROLE: Record<DocLevel, Role> = {
  lite: 'lite',
  basic: 'staff',
  advanced: 'steward',
  master: 'owner',
}

/**
 * The reader's level, from the profile's role.
 *
 * An unknown or missing role reads as `lite`, deliberately: the page would
 * rather show a Master too little for one frame than show a Lite account the
 * name of a group it cannot open.
 */
export function docLevelFor(role: Role | null | undefined): DocLevel {
  switch (role) {
    case 'staff': return 'basic'
    case 'steward': return 'advanced'
    case 'owner': return 'master'
    default: return 'lite'
  }
}

/** One guide. */
export interface DocEntry {
  /** Its own id, and the last part of its address -- `searching`. */
  id: string
  title: string
  /** One line of what it answers. */
  answers: string
  /**
   * The lowest level that may read it: Lite reads the Lite guides; Basic adds
   * the Basic ones; Advanced adds the Advanced ones; Master reads everything.
   */
  minLevel: DocLevel
  /**
   * Where the reader opens it -- `/docs/<id>`. A row with no `to` is read, not
   * opened, and the page draws no affordance for it. Absent, never dead.
   */
  to?: string
}

/** `manifest.json`. */
export interface DocsManifest {
  /** Bumped when a field changes meaning. */
  bundleVersion: 1
  /** Every guide, in reading order. */
  entries: DocEntry[]
}

/** What a guide is called: the shelf's heading, and the chip a single one wears. */
export const DOCS_SHELF_TITLE = 'Job aids'
export const DOC_CHIP = 'Job aid'

/**
 * What the Guides page lists: every guide at or below this reader's level,
 * Lite through Master. A Master guide is on no shelf below Master.
 */
export function docsOnShelf(entries: DocEntry[], level: DocLevel): DocEntry[] {
  return entries.filter((entry) => docReadableBy(entry, level))
}

/**
 * Go to a page's GUIDES rows for this reader: the same shelf the Guides page
 * lists, so a row here never answers with a refusal.
 */
export function docShelfOptions(
  manifest: DocsManifest,
  level: DocLevel,
): { id: string; label: string; meta: string; to: string }[] {
  return docsOnShelf(manifest.entries, level).flatMap((entry) =>
    entry.to ? [{ id: entry.id, label: entry.title, meta: DOC_CHIP, to: entry.to }] : [],
  )
}

/**
 * The guides among `ids` that this reader may open, in the order given. What a
 * "How do I…?" list shows: a Lite reader is never shown a Basic guide's title.
 */
export function docsOpenableFrom(manifest: DocsManifest, ids: readonly string[], level: DocLevel): DocEntry[] {
  const found: DocEntry[] = []
  for (const id of ids) {
    const entry = docEntryById(manifest, id)
    if (entry && docReadableBy(entry, level)) found.push(entry)
  }
  return found
}

/* ------------------------------------------------------------------ the body
 *
 * Everything above this line is the shelf's. Everything below is the reader's:
 * what a guide is made of, once it is opened.
 *
 * It is a typed block list rather than a string of HTML, and that is a
 * deliberate choice with three reasons behind it. A figure has to be shown in
 * the reader's own resolved Appearance, which means the app has to know which
 * of the two captures to paint -- an HTML fragment would carry one of them,
 * baked, and be wrong for half the readers. A motion clip has to fall back to
 * its PNG sibling under `prefers-reduced-motion` and in print, which is the
 * same problem again. And the type roles are the app's: prose set from
 * `t-body-02` at a capped measure is what makes a guide read as prose.
 *
 * So the files hold blocks, and the reader renders them.
 */

/** A run of inline text with a job. A bare string is ordinary prose. */
export type DocInlineKind =
  /** The product's own word for a control, exactly as it prints it. */
  | 'ui'
  /** Emphasis the guide set itself. */
  | 'strong'
  | 'em'
  /** A literal a reader would type or read back -- the mono face. */
  | 'code'
  /**
   * A short label the guide sets apart from the sentence around it -- almost
   * always the level a row needs.
   *
   * It exists because of what `terms` replaced. The guide's three-column
   * tables carry a level in their last column, and the app's design rules
   * forbid both a table here and a `StatusPill` for a level; the answer is a
   * definition list with the level as a `Chip` inside the definition, which
   * is the same device the index already wears for the same fact. A run rather than a field on the
   * item, because a definition can carry more than one -- "Lite Basic
   * Advanced" on a row that every level has -- and because the chip belongs in
   * the reading order of the sentence, not beside it.
   */
  | 'chip'

export interface DocInlineRun {
  kind: DocInlineKind
  text: string
}

/** One paragraph's worth of inline runs, in order. */
export type DocText = (string | DocInlineRun)[]

/** One published image: same-origin, with the size the PNG itself reports. */
export interface DocImage {
  /** Same-origin, under `/docs/`. Never a data URL and never cross-origin. */
  src: string
  /** The file's own pixel size, so the frame can reserve its box before it loads. */
  w: number
  h: number
  /**
   * Device pixels per CSS pixel the picture was captured at. The job-aid stills
   * are 3x; absent means 2x, the clips and older
   * stills. The reader shows a picture at `w / scale`, its true size.
   */
  scale?: number
}

/** The capture scale a published picture was taken at: its own, or 2x. */
export function imageScale(image: DocImage): number {
  return image.scale && image.scale > 0 ? image.scale : 2
}

/**
 * One numbered item on a figure: the disc drawn on the picture, and the row
 * beneath it that says what the disc is pointing at.
 *
 * `rect` is `[x, y, w, h]` as **fractions of the uncropped image, 0..1** --
 * not pixels, and the choice is load-bearing in three places at once. The
 * overlay positions every marker as a percentage of the rendered image, so it
 * is correct at any width without measuring anything: no resize observer, no
 * layout read, nothing to go stale when the window changes or the zoom
 * setting moves. The magnification the focus uses falls out of `w` alone
 * (`calloutZoom`), so even that needs no measurement.
 *
 * The numbers are measured from the DOM at capture time, in the same
 * evaluation as the screenshot's own clip, so the two cannot drift; the app
 * never computes them and never adjusts them.
 */
export interface DocCallout {
  /**
   * The reading order a person would follow, not the DOM order. Unique within
   * the figure and contiguous from 1 -- `validate-bundle.mjs` fails on a gap,
   * because a legend that skips 3 reads as a missing instruction.
   */
  n: number
  /** The guide's own word for the thing, <= 48 characters. Never a synonym. */
  label: string
  /** `[x, y, w, h]`, fractions of the uncropped image, 0..1. */
  rect: [number, number, number, number]
}

/**
 * Where a disc sits under 30rem, when the corner outside its subject's top-left
 * is taken: `'left'` is on the subject's own row, just outside its left edge
 * and centred on its height; `'right'` is the same outside its right edge;
 * `'above-end'` is on the subject's top edge, its right end under the disc's
 * right edge, for a subject with no free side; `'below-end'` and `'below-start'`
 * are the same under the subject's bottom edge, right end or left end, for a
 * subject whose top and sides are all text; `'edge'` is on the subject's own
 * row at the picture's right edge, where a row of small print has a blank end.
 *
 * A phone shows a still at about a fifth of the size it was shot at, so an
 * 18px disc is 80-95 pixels of the picture -- more than the gap between a
 * form's rows. Outside the corner it then lands on the row above: on
 * searching-start disc 3 sat on Town or county and read as its number, and on
 * master-dashboard-needs-you disc 2 touched "The oldest…". Which side of a
 * row is free is a fact about one picture, so it is listed per figure and
 * per callout, and nothing else moves: the desk placement, and every callout
 * not listed here, keep the corner. `FigureCallouts.test.tsx` ("the phone
 * placement") holds every entry to a real figure and callout in the guides,
 * so a re-shoot that renumbers one fails a test rather than moving a disc
 * onto the wrong row.
 */
export type PhoneMarkerPlace = 'left' | 'right' | 'above-end' | 'below-end' | 'below-start' | 'edge'

export const PHONE_MARKER_PLACES: Readonly<Record<string, Readonly<Record<number, PhoneMarkerPlace>>>> = {
  /* Empty on purpose: the guides carry no pictures, and every entry here
     named a figure that is gone.
     A figure added later brings its own entry when it is measured. */
}

/** The phone placement of one callout, or null for the corner. */
export function phoneMarkerPlace(figureKey: string, n: number): PhoneMarkerPlace | null {
  return PHONE_MARKER_PLACES[figureKey]?.[n] ?? null
}

/**
 * The margin the focus leaves around a callout's rect, as a fraction of the
 * frame, on each side.
 *
 * A zoom that crops flush to the control teaches half of what it could: the
 * reader needs to see what the thing sits next to in order to find it again
 * on their own screen. 12% a side is enough to keep its neighbours in view
 * and not so much that a small field stays small.
 */
export const CALLOUT_FOCUS_MARGIN = 0.12

/** The smallest useful magnification. A zoom that changes nothing is worse than none. */
export const CALLOUT_ZOOM_MIN = 1.6

/** The ceiling on a pointer device, and the higher one a phone frame needs. */
export const CALLOUT_ZOOM_MAX = 4
export const CALLOUT_ZOOM_MAX_NARROW = 6

/**
 * How far the figure magnifies to show this callout.
 *
 * The whole calculation is `usable / rect.w`, and both are fractions of the
 * same image, so the rendered width cancels out and nothing has to be
 * measured: a rect a tenth of the image wide is magnified until it fills
 * 76% of the frame, whether the frame is 358px on a phone or 832px on a
 * desktop. The floor and the ceiling are the two honest limits -- below the
 * floor the reader sees no change and wonders whether the control worked;
 * above the ceiling a screenshot starts showing
 * its own pixels, which teaches nothing about the product.
 */
export function calloutZoom(rect: DocCallout['rect'], max = CALLOUT_ZOOM_MAX): number {
  const usable = 1 - 2 * CALLOUT_FOCUS_MARGIN
  const width = rect[2]
  if (!(width > 0)) return max
  return Math.min(max, Math.max(CALLOUT_ZOOM_MIN, usable / width))
}

/** The centre of a callout's rect, in the same fractions. What the focus centres on. */
export function calloutCentre(rect: DocCallout['rect']): { cx: number; cy: number } {
  return { cx: rect[0] + rect[2] / 2, cy: rect[1] + rect[3] / 2 }
}

/**
 * The fraction of the image the frame keeps.
 *
 * `crop` is in image pixels from the top, so a cropped figure's frame is
 * shorter than its image. Everything the overlay draws is a fraction of the
 * *image*, which is why this number exists: it is what converts between the
 * two, and it is 1 for the figures that are not cropped at all.
 */
export function figureKeptFraction(figure: DocFigure, height: number): number {
  if (figure.crop === null || !(height > 0)) return 1
  return Math.min(1, figure.crop / height)
}

/**
 * The window a figure's phone clip is for: under 30rem, the same line the
 * phone markers and the phone layouts use. A media query in rem is read
 * against the browser's default text size, so the `<source media>` the
 * browser evaluates and the `matchMedia` the reader evaluates give the same
 * answer.
 */
export const PHONE_CLIP_MEDIA = '(max-width: 29.999rem)'

/**
 * A figure's animated take: one MP4 per theme at the desk's 16:9, and
 * optionally a 9:16 take of the same moment per theme for a phone. A phone shows the reader about 358px wide, where a
 * 16:9 clip is a strip a thumb's width tall; the portrait take fills the
 * column. Both themes or neither -- `validate-bundle.mjs` refuses half a pair,
 * and a phone take that is not portrait.
 */
export interface DocClip {
  dark: DocImage
  light: DocImage
  /** The 9:16 take for a window under 30rem, or absent where none was made. */
  phone?: Record<ThemeKey, DocImage>
}

/**
 * The clip files a figure plays in one theme: the desk take always, and the
 * phone take where there is one. Null for a figure that does not move.
 */
export function figureClipSources(
  figure: DocFigure,
  theme: ThemeKey,
): { desk: DocImage; phone: DocImage | null } | null {
  const clip = figure.clip
  if (!clip) return null
  return { desk: clip[theme], phone: clip.phone?.[theme] ?? null }
}

/**
 * A figure, and everything the reader needs to show it correctly.
 *
 * `still` carries both themes because the reader resolves Appearance before
 * paint and may swap it at any moment; one capture would be the wrong one
 * half the time. `clip` is the animated take of the same frame, and `still` is
 * its PNG sibling -- the one that replaces it under `prefers-reduced-motion`
 * and in print.
 */
export interface DocFigure {
  /** The picture's own key -- `07-results`. */
  key: string
  /** The sentence a screen reader gets. Never the caption. */
  alt: string
  /** The sentence printed under the figure. */
  caption: string
  still: Record<ThemeKey, DocImage>
  /** The animated take (with its optional phone take), or null where the figure does not move. */
  clip: DocClip | null
  /**
   * How many image pixels are kept from the top, or null for the whole image.
   */
  crop: number | null
  /**
   * The numbered items on this figure, in reading order -- `[]`, never
   * absent, when it carries none.
   *
   * One list per figure rather than one per theme: the two captures show the
   * same screen, and their boxes differ by a pixel or two at most.
   *
   * Empty is a real answer and not a degraded one: no legend, no markers, no
   * Fit control, no changed layout. There is no empty affordance.
   */
  callouts: DocCallout[]
}

/**
 * The sign-in a part of a guide is true of. A build carries one sign-in (auth/signInKind.ts): passwords kept by the app,
 * or the clinic's own identity system. A part with no mark is true of both.
 */
export type DocSignIn = 'password' | 'organization'
interface ForSignIn {
  signIn?: DocSignIn
}

/**
 * One block of a readable object.
 *
 * There is no `table` member, on purpose: the app's design rules forbid a table, and
 * the guide's own reference tables are two- and three-column definition lists
 * wearing a table's clothes. `terms` is what they become here -- a `<dl>`,
 * which reflows at 390px instead of scrolling sideways, and loses nothing.
 */
export type DocBlock = ForSignIn & (
  /** A numbered section heading -- `4.2  Filter controls`. */
  | { type: 'section'; id: string; number: string; title: string }
  /** An unnumbered sub-heading under one. */
  | { type: 'subsection'; id: string; title: string }
  | { type: 'p'; text: DocText }
  /** An aside in the muted ink, not a callout. */
  | { type: 'note'; text: DocText }
  | { type: 'list'; items: DocText[] }
  /** An ordered procedure. */
  | { type: 'steps'; items: DocText[] }
  /** A boxed note. Three tones, and the title carries the meaning. */
  | { type: 'call'; tone: 'info' | 'caution' | 'danger'; title: string; body: DocText[] }
  /** Do this, do not do that, side by side. */
  | { type: 'guidance'; items: { stance: 'do' | 'dont'; title: string; text: DocText }[] }
  /** A definition list: a term and what it means. */
  | { type: 'terms'; caption: string; items: ({ term: string; text: DocText } & ForSignIn)[] }
  | { type: 'figure'; figure: DocFigure }
)

/** One guide's content, keyed in `DocBodies` by its `DocEntry.id`. */
export interface DocBody {
  id: string
  /** The one line printed under the title. */
  standfirst: DocText
  blocks: DocBlock[]
}

/** `bodies.json`: every guide's content. */
export type DocBodies = Record<string, DocBody>

/** The guides as a build with this sign-in shows them: the parts marked for the other sign-in are left out. */
export function bodiesForSignIn(bodies: DocBodies, signIn: DocSignIn): DocBodies {
  const kept = (part: ForSignIn) => part.signIn === undefined || part.signIn === signIn
  return Object.fromEntries(Object.entries(bodies).map(([id, body]) => [id, {
    ...body,
    blocks: body.blocks.filter(kept).map((block) => (
      block.type === 'terms' ? { ...block, items: block.items.filter(kept) } : block
    )),
  }]))
}

/**
 * The measure a guide's prose is capped at, in rem.
 *
 * 38rem is 608px at the shipped root size, which is about 68 characters of
 * Plus Jakarta Sans at the body role the reader sets (`t-body-02`, 16/24) --
 * the middle of the 45-75 band that reads without the eye losing its line.
 *
 * **In rem rather than `ch`, and the reason is measured, not stylistic.** `ch`
 * is the width of the font's own `0`, so before the webfont arrives it is the
 * fallback face's zero and afterwards it is Plus Jakarta Sans's. The two
 * differ enough to matter: the same `68ch` column measured 796px against the
 * fallback and 587px once the face had loaded, which a reader would see as
 * the paragraph width snapping mid-load. A rem is the root font size, which
 * the zoom setting already scales and no font can move.
 *
 * Stated here as well as in CSS so the number is reviewable beside the rest of
 * the contract; `--docs-measure` in `index.css` applies it, and the reader's
 * test asserts the two agree.
 */
export const DOCS_MEASURE_REM = 38

/** One guide, by id. Undefined where there is none. */
export function docEntryById(manifest: DocsManifest, id: string): DocEntry | undefined {
  return manifest.entries.find((entry) => entry.id === id)
}

/** Whether this level may read this guide. */
export function docReadableBy(entry: DocEntry, level: DocLevel): boolean {
  return DOC_LEVEL_RANK[entry.minLevel] <= DOC_LEVEL_RANK[level]
}
