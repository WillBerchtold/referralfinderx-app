import type { ThemeKey } from './themes'
import type { Role } from './types'

/**
 * Guides and Job Aids: the shape of the published manifest, and the two
 * questions the index asks of it -- what may this reader open, and how does it
 * group.
 *
 * The manifest is built by the guide's own build tool out of the guide's
 * sources (both kept outside this repository), and the figures it names are served same-origin under
 * `/docs/`. Everything below is the contract that bundle has to satisfy;
 * `lib/docsSource.ts` is where the app reads it, and
 * `scripts/validate-bundle.mjs` is what checks the two agree on every build.
 *
 * The filter here is a *presentation* filter, not an access control. The
 * bundle is served same-origin under `default-src 'self'`, so anyone who can
 * fetch the site can fetch it, and nothing secret may be in it. The Master
 * job aids are public in that sense: they teach the Master screens,
 * which stay Master-only by route and by the API, and their words hold
 * nothing a Lite account could use. The one object that is Master-only as a
 * document -- the vendor security package -- is served by short-lived signed
 * link instead. The rule this file enforces is the reading one: show a
 * reader their own shelf, and never the shape of somebody else's.
 */

/** The three kinds of readable object. `deck` is retired. */
export type DocKind = 'jobaid' | 'chapter' | 'reference'

/**
 * The access levels as the reader knows them -- the words in `ROLE_LABEL`, not
 * the role names underneath. The manifest is written by the docs pipeline,
 * which has never heard of `steward`.
 */
export type DocLevel = 'lite' | 'basic' | 'advanced' | 'master'

/**
 * The level order, low to high: Lite, Basic, Advanced, Master (`master` is a
 * real aid level, in the aid format, the builder, the claim check and here).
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
 * component every gated route uses and the one the guide photographs at
 * `28-access-restricted` -- so a Lite account that follows a colleague's link
 * to a Basic chapter meets the panel it already knows, with the level it needs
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

/** One readable object: a job aid, a guide chapter, or a reference appendix. */
export interface DocEntry {
  /** The bundle's own id -- `ch-4`, `ap-e`, `searching`. Stable across editions. */
  id: string
  kind: DocKind
  /** The object's own title, as the guide sets it. Never re-worded here. */
  title: string
  /** One line of what it answers. The chapter's standfirst, the aid's purpose. */
  answers: string
  /**
   * The lowest level that may read it: Lite reads the Lite aids; Basic adds
   * the Basic aids; Advanced adds the Advanced aids; Master adds the Master
   * aids, and reads everything. A chapter or a reference row
   * keeps its old level, and is never listed (it is never checked).
   */
  minLevel: DocLevel
  /* No printed page count: the PDF
     guide, the PDF job aids and the decks are not handed to anyone, so a row
     carries no `pages`, `validate-bundle.mjs` refuses one, and nothing here
     reads one. */
  /**
   * True when this object's words have passed the claim check
   * run when the guide is built: it has an aid source, every
   * sentence in it is tagged and the facts it leans on hold on the release
   * commits. Only a checked job aid is on the shelf (`docShelfGroups`). An
   * entry that is not checked publishes one pointer sentence as its body, and
   * its id stays only so the tour's coverage test and old links resolve.
   * Absent reads as not checked.
   */
  checked?: boolean
  /** True when this edition changed the material. Drives the `Updated` mark. */
  updated: boolean
  /**
   * Where the reader opens it -- `/docs/<id>`. A row with no `to` is read, not opened, and the index draws no
   * affordance for it. Absent, never dead.
   */
  to?: string
}

/** The one loud object at the top of the index. */
export interface DocsWhatsNew {
  /** Two to four lines, each with a claim in its source. Printed in order, as written. */
  lines: string[]
  /** The single link into the chapter that changed, or none. */
  link: { id: string; title: string; to?: string } | null
}

/** The published manifest, `/docs/manifest.json`. */
export interface DocsManifest {
  /** Bumped when any field above changes meaning. The app refuses a stranger. */
  bundleVersion: 1
  /** The edition this bundle was built from. Names the What's new card. */
  edition: string
  whatsNew: DocsWhatsNew
  /** Every readable object, in reading order within its kind. */
  entries: DocEntry[]
}

/** A kind, with the entries of it this reader may open. Never empty -- see `docGroups`. */
export interface DocGroup {
  kind: DocKind
  title: string
  entries: DocEntry[]
}

/** The order the index prints them in, and the words it prints. */
export const DOC_KIND_ORDER: DocKind[] = ['jobaid', 'chapter', 'reference']

export const DOC_KIND_TITLE: Record<DocKind, string> = {
  jobaid: 'Job aids',
  chapter: 'Guide chapters',
  reference: 'Reference',
}

/**
 * The same three words in the singular, for the chip the reader wears.
 *
 * A job aid and a chapter read in one frame -- same shell, same header, same
 * measure -- and this chip is the only thing that differs between them, which
 * is why it says what the object is rather than which shelf it came from.
 */
export const DOC_KIND_CHIP: Record<DocKind, string> = {
  jobaid: 'Job aid',
  chapter: 'Guide chapter',
  reference: 'Reference',
}

/** Whether this object's words have passed the claim check. See `DocEntry.checked`. */
export function docIsChecked(entry: DocEntry): boolean {
  return entry.checked === true
}

/** Everything at or below this reader's level. */
export function docsReadableBy(entries: DocEntry[], level: DocLevel): DocEntry[] {
  return entries.filter((entry) => DOC_LEVEL_RANK[entry.minLevel] <= DOC_LEVEL_RANK[level])
}

/**
 * The reader's groups, in kind order.
 *
 * **A group with nothing in it is absent, not empty.** That is the whole point
 * of the final filter on this function: a Lite account must not see a "Guide
 * chapters" heading over an empty card, or an "opens at Basic" line, or a
 * count of what it cannot read. Nothing on this page may name material above
 * the reader's level -- not as a heading, not as a placeholder, not as a
 * number.
 */
export function docGroups(entries: DocEntry[], level: DocLevel): DocGroup[] {
  const readable = docsReadableBy(entries, level)
  return DOC_KIND_ORDER
    .map((kind) => ({
      kind,
      title: DOC_KIND_TITLE[kind],
      entries: readable.filter((entry) => entry.kind === kind),
    }))
    .filter((group) => group.entries.length > 0)
}

/**
 * What the Guides page lists: this reader's checked job aids, and nothing
 * else (every claim-checked aid at or below the reader's level, Lite through
 * Master). A
 * chapter or a reference entry is never checked, and an aid whose new text is
 * not ready is not checked, so old words never reach a shelf. The same level
 * filter as `docGroups`, so a Master aid is on no shelf below Master.
 */
export function docsOnShelf(entries: DocEntry[], level: DocLevel): DocEntry[] {
  return docsReadableBy(entries, level).filter(docIsChecked)
}

/**
 * Whether the reader opens this object as a job aid -- its own words, its
 * figures -- or as the pointer sentence.
 *
 * Only a checked job aid opens. A chapter, a reference entry and an aid still
 * being rewritten keep their rows and their addresses (the tour's coverage
 * test reads them, and old links still land), but what a link to one shows is
 * the pointer, never old prose -- whatever its body in the bundle says. The
 * builder writes the pointer as that row's `answers` and the claim check
 * proves it (`POINTER`).
 */
export function docOpensAsAid(entry: DocEntry): boolean {
  return entry.kind === 'jobaid' && docIsChecked(entry)
}

/**
 * Go to a page's GUIDES rows for this reader: the job aids on its own shelf,
 * and nothing else -- the same `docsOnShelf` the Guides page lists. So a Lite
 * account is never offered a Basic aid's title, a non-Master never a Master
 * aid, and nobody a chapter, a reference entry or an aid still
 * being rewritten. A row here never answers with a refusal.
 */
export function docShelfOptions(
  manifest: DocsManifest,
  level: DocLevel,
): { id: string; label: string; meta: string; to: string }[] {
  return docsOnShelf(manifest.entries, level).flatMap((entry) =>
    entry.to ? [{ id: entry.id, label: entry.title, meta: DOC_KIND_CHIP[entry.kind], to: entry.to }] : [],
  )
}

/** `docGroups`, over the shelf only: a group with nothing on it is absent. */
export function docShelfGroups(entries: DocEntry[], level: DocLevel): DocGroup[] {
  return docGroups(docsOnShelf(entries, level), level)
}

/**
 * The checked aids among `ids` that this reader may open, in the order given.
 * What a "How do I…?" list shows: a Lite reader is never shown a Basic aid's
 * title, and an aid still being rewritten is not offered.
 */
export function docsOpenableFrom(manifest: DocsManifest, ids: readonly string[], level: DocLevel): DocEntry[] {
  const found: DocEntry[] = []
  for (const id of ids) {
    const entry = manifest.entries.find((e) => e.id === id)
    if (entry && entry.kind === 'jobaid' && docIsChecked(entry) && docReadableBy(entry, level)) found.push(entry)
  }
  return found
}

/**
 * The What's new card's link, or none.
 *
 * Resolved against what this reader may open before it is drawn, because the
 * chapter that changed is still a chapter: naming it to a Lite account would
 * tease material that account has no way to read. The card's lines are about
 * the product, which every level uses, and they stand on their own.
 */
export function docsWhatsNewLink(manifest: DocsManifest, level: DocLevel): DocsWhatsNew['link'] {
  const link = manifest.whatsNew.link
  if (!link) return null
  const target = manifest.entries.find((entry) => entry.id === link.id)
  if (!target || DOC_LEVEL_RANK[target.minLevel] > DOC_LEVEL_RANK[level]) return null
  return { ...link, to: link.to ?? target.to }
}

/**
 * Two columns at `lg`, filled by weight rather than by turn: each group joins
 * whichever column is currently shorter, counted in rows. With the real
 * manifest that puts the 30 job aids beside the 27 chapters and the 7
 * reference entries, which is the only arrangement of three groups that does
 * not leave half the page blank -- and it keeps working when a group is
 * absent, which is the case that matters.
 *
 * The second column comes back empty when there is only one group. The index
 * checks for that and spans the first column across the page rather than
 * drawing a gutter beside nothing.
 */
export function docColumns(groups: DocGroup[]): [DocGroup[], DocGroup[]] {
  const columns: [DocGroup[], DocGroup[]] = [[], []]
  const rows = [0, 0]
  for (const group of groups) {
    const into = rows[1] < rows[0] ? 1 : 0
    columns[into].push(group)
    rows[into] += group.entries.length
  }
  return columns
}

/* ------------------------------------------------------------------ the body
 *
 * Everything above this line is the index's contract. Everything below is the
 * reader's: what a chapter or a job aid is made of, once it is opened.
 *
 * It is a typed block list rather than a string of HTML, and that is a
 * deliberate choice with three reasons behind it. A figure has to be shown in
 * the reader's own resolved Appearance, which means the app has to know which
 * of the two captures to paint -- an HTML fragment would carry one of them,
 * baked, and be wrong for half the readers. A motion clip has to fall back to
 * its PNG sibling under `prefers-reduced-motion` and in print, which is the
 * same problem again. And the type roles are the app's, not the
 * guide pipeline's: prose set from `t-body-02` at a capped measure is what
 * makes a chapter read as prose, and that cannot be recovered from a fragment
 * written for an A4 page.
 *
 * So the bundle publishes blocks, the reader renders them, and the two
 * pipelines share the source rather than the markup.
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

/**
 * The claim a piece of prose leans on, carried from the aid's source
 * (`build/aids/<id>.json`) so the claim check can prove the published body
 * says what its source says. A claim id, the word `advice`, the word `tour`,
 * or a list of ids. The reader ignores it.
 */
export type DocClaim = string | string[]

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
 * (`calloutZoom`), so even that needs no measurement. And the print layer
 * reads the identical numbers, which is what keeps a marker in the PDF on the
 * same control as the marker in the reader.
 *
 * The numbers are measured from the DOM at capture time, in the same
 * evaluation as the screenshot's own clip, so the two cannot drift; the app
 * never computes them and never adjusts them.
 */
export interface DocCallout {
  /**
   * The reading order a person would follow, not the DOM order. Unique within
   * the figure and contiguous from 1 -- the bundle's build fails on a gap,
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
 * placement") holds every entry to a real figure and callout in the bundle,
 * so a re-shoot that renumbers one fails a test rather than moving a disc
 * onto the wrong row.
 */
export type PhoneMarkerPlace = 'left' | 'right' | 'above-end' | 'below-end' | 'below-start' | 'edge'

export const PHONE_MARKER_PLACES: Readonly<Record<string, Readonly<Record<number, PhoneMarkerPlace>>>> = {
  /* Empty on purpose: the guides carry no pictures, and every entry here
     named a figure that is gone.
     A figure in a later bundle brings its own entry when it is measured. */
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
 * column. Both themes or neither -- the guide's build and
 * `validate-bundle.mjs` both refuse half a pair, and a phone take that is not
 * portrait.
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
  /** The shot list's own key -- `07-results`. Stable across editions. */
  key: string
  /** The sentence a screen reader gets. Never the caption. */
  alt: string
  /** The sentence printed under the figure, as the guide's build generates it. */
  caption: string
  still: Record<ThemeKey, DocImage>
  /** The animated take (with its optional phone take), or null where the figure does not move. */
  clip: DocClip | null
  /**
   * How many image pixels are kept from the top, or null for the whole image.
   * The guide build's existing `crop=`, carried forward so the app and the PDF
   * frame a figure the same way.
   */
  crop: number | null
  /**
   * The numbered items on this figure, in reading order -- `[]`, never
   * absent, when it carries none.
   *
   * One list per figure rather than one per theme, and the build is what
   * makes that safe: the two captures are separate runs whose measured boxes
   * differ by a pixel or two, so the guide's build asserts they carry the
   * same count and the same labels and publishes a single set. A count or
   * label mismatch there means the two runs photographed different screens,
   * which is a build failure and not something this component can paper over.
   *
   * Empty is a real answer and not a degraded one: no legend, no markers, no
   * Fit control, no changed layout. There is no empty affordance.
   */
  callouts: DocCallout[]
}

/**
 * One block of a readable object.
 *
 * There is no `table` member, on purpose: the app's design rules forbid a table, and
 * the guide's own reference tables are two- and three-column definition lists
 * wearing a table's clothes. `terms` is what they become here -- a `<dl>`,
 * which reflows at 390px instead of scrolling sideways, and loses nothing.
 */
export type DocBlock =
  /** A numbered section heading -- `4.2  Filter controls`. */
  | { type: 'section'; id: string; number: string; title: string }
  /** An unnumbered sub-heading under one. */
  | { type: 'subsection'; id: string; title: string }
  | { type: 'p'; text: DocText; claim?: DocClaim }
  /** An aside in the muted ink, not a callout. */
  | { type: 'note'; text: DocText; claim?: DocClaim }
  /** `claims`, here and on `steps` and `call`, runs parallel to the items. */
  | { type: 'list'; items: DocText[]; claims?: DocClaim[] }
  /** An ordered procedure. */
  | { type: 'steps'; items: DocText[]; claims?: DocClaim[] }
  /** A boxed note. Three tones, and the title carries the meaning. */
  | { type: 'call'; tone: 'info' | 'caution' | 'danger'; title: string; body: DocText[]; claims?: DocClaim[] }
  /** Do this, do not do that, side by side. */
  | { type: 'guidance'; items: { stance: 'do' | 'dont'; title: string; text: DocText; claim?: DocClaim }[] }
  /** A definition list: a term and what it means. */
  | { type: 'terms'; caption: string; items: { term: string; text: DocText; claim?: DocClaim }[] }
  | { type: 'figure'; figure: DocFigure }

/** One readable object's content, keyed in `DocBodies` by its `DocEntry.id`. */
export interface DocBody {
  id: string
  /** The one line printed under the title. */
  standfirst: DocText
  /** The claim behind the standfirst. See `DocClaim`. */
  standfirstClaim?: DocClaim
  blocks: DocBlock[]
}

/** Every published body. The bundle serves one file per object; this is the map. */
export type DocBodies = Record<string, DocBody>

/**
 * The measure a chapter's prose is capped at, in rem.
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

/** One entry, by id. Undefined where the manifest has never heard of it. */
export function docEntryById(manifest: DocsManifest, id: string): DocEntry | undefined {
  return manifest.entries.find((entry) => entry.id === id)
}

/** Whether this level may read this object. The same comparison `docsReadableBy` makes. */
export function docReadableBy(entry: DocEntry, level: DocLevel): boolean {
  return DOC_LEVEL_RANK[entry.minLevel] <= DOC_LEVEL_RANK[level]
}
