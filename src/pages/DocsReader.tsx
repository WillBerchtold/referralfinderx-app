import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link, useParams } from 'react-router-dom'
import FigureCallouts from '../components/FigureCallouts'
import RequireRole from '../components/RequireRole'
import { DOCS_ROUTE } from '../components/navEntries'
import { usePageHeadingLevel } from '../components/pageTitle'
import {
  DOC_KIND_CHIP,
  DOC_LEVEL_LABEL,
  DOC_LEVEL_ROLE,
  docEntryById,
  docOpensAsAid,
  figureClipSources,
  imageScale,
  PHONE_CLIP_MEDIA,
  type DocBlock,
  type DocBody,
  type DocEntry,
  type DocFigure,
  type DocText,
} from '../lib/docs'
import { DOCS_BODIES, DOCS_MANIFEST } from '../lib/docsSource'
import { useMediaQuery } from '../lib/useMediaQuery'
import { useSettings } from '../lib/useSettings'
import type { ThemeKey } from '../lib/themes'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import EmptyState from '../ui/EmptyState'
import Icon from '../ui/Icon'

/**
 * The reader -- the frame a job aid is read in.
 *
 * A checked job aid opens here with its words and its figures. An old
 * chapter, a reference entry or an aid still being rewritten keeps its
 * address, and a link to one shows its title and the pointer sentence, never
 * the old prose. A job aid is short by construction, which is why it needs no
 * in-page navigation.
 *
 * Three things here are doing more work than they look:
 *
 *   The measure. `--docs-measure` caps prose at 68 characters, inside a
 *   column capped at `--docs-column`. A chapter set to the width of a 1920
 *   monitor is unreadable however good the type is, and the figures need more
 *   width than the sentences do -- so they are two caps, not one.
 *
 *   The figure's Appearance. Each figure is captured twice, and which capture
 *   is correct is the reader's *resolved* theme, not their stored preference:
 *   System is one or the other by the time anything paints. The resolved value
 *   comes from `useSettings().theme`, which is right on the first render, and
 *   is overridden by the nearest `data-theme-scope` ancestor where there is
 *   one -- a figure inside the Appearance tab's preview wears the preview's
 *   theme, not the page's. Both are settled before paint.
 *
 *   The refusal. A guide link travels: a colleague pastes one, somebody
 *   bookmarks one, the palette holds one. `RequireRole` is what answers a
 *   reader whose level is below the object's -- the same panel every gated
 *   route in this app already shows, and the one the guide photographs at
 *   `28-access-restricted`. Never a silent redirect to Search, which would
 *   tell somebody following a good link that they had typed a bad one.
 */


/* ---------------------------------------------------------------- the theme */

/**
 * The theme this element is actually painted in.
 *
 * `useSettings().theme` is the page's, with `system` already resolved against
 * `prefers-color-scheme` -- correct on the very first render, so a figure
 * never paints in the wrong theme for a frame. A `data-theme-scope` ancestor
 * overrides it, because that subtree is painted in its own theme whatever the
 * page is in; the lookup runs in a layout effect, which React flushes before
 * the browser paints, so that case is settled before anything is on screen
 * too.
 */
function useResolvedTheme(ref: RefObject<HTMLElement | null>): ThemeKey {
  const { theme } = useSettings()
  const [scoped, setScoped] = useState<ThemeKey | null>(null)

  useLayoutEffect(() => {
    const scope = ref.current?.closest('[data-theme-scope]')?.getAttribute('data-theme-scope')
    // React bails out when the value is unchanged, so this settles in one pass.
    setScoped(scope === 'light' || scope === 'dark' ? scope : null)
  }, [ref])

  return scoped ?? theme
}

/* ----------------------------------------------------------------- the text */

/** One paragraph's runs. A bare string is prose; a run has a job. */
function Text({ text }: { text: DocText }) {
  return (
    <>
      {text.map((run, i) => {
        if (typeof run === 'string') return <span key={i}>{run}</span>
        switch (run.kind) {
          /* The product's own word for a control, in the ink the product sets
             it in. Not italic and not quoted: a control's name is a proper
             noun here, and the weight is what says so. */
          case 'ui':
            return <b key={i} className="font-semibold text-[var(--ink)]">{run.text}</b>
          case 'strong':
            return <strong key={i} className="font-semibold text-[var(--ink)]">{run.text}</strong>
          case 'em':
            return <em key={i}>{run.text}</em>
          /* A literal somebody types or reads back -- the mono face's job. */
          case 'code':
            return <code key={i} className="num text-[length:var(--fs-14)]">{run.text}</code>
          /* The level a row needs, in the chip the index already uses for it.
             The guide sets these in the last column of a table; this route
             uses neither a table nor a `StatusPill` for a level, so the
             column becomes this, inside the definition. */
          case 'chip':
            return <Chip key={i} size="sm">{run.text}</Chip>
        }
      })}
    </>
  )
}

/* --------------------------------------------------------------- the figure */

/**
 * A figure, in the reader's resolved Appearance.
 *
 * A still is one `<img>`, whatever happens, and deliberately so: swapping its
 * `src` leaves the browser painting the frame it already has until the new
 * file decodes, so an Appearance change re-skins the page and the picture
 * follows without either of them blanking. Remounting a second `<img>` in its
 * place would flash.
 *
 * A clip is a `<video>`: the MP4 the studio
 * renders, same origin, muted, looping, with no controls drawn over the
 * picture. Its PNG sibling is the poster, the print source, and the whole
 * answer under `prefers-reduced-motion` -- reduced motion removes the
 * animation, never the information, so a reader who asks
 * for it gets the still and the clip never plays. The clip plays only while
 * it is on screen, and a Pause button sits under the picture, never on it
 * (WCAG 2.2.2: anything that moves for more than five seconds can be stopped).
 * Callouts are drawn on the still only: their boxes were measured on that
 * frame and would sit on the wrong thing while the camera moves.
 *
 * A clip may carry a 9:16 phone take. Under 30rem the
 * video lists it first as a `<source media>`, so the browser picks the take
 * that fits the window, and the frame is sized to that take's own ratio so the
 * column does not jump when it plays. A source is chosen once, when the video
 * loads, so the video is keyed on the take (and the theme): a window that
 * crosses 30rem, or an Appearance change, loads the right file afresh rather
 * than playing a portrait take in a landscape frame.
 */
export function Figure({ figure }: { figure: DocFigure }) {
  const ref = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const theme = useResolvedTheme(ref)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const phoneWindow = useMediaQuery(PHONE_CLIP_MEDIA)
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(false)
  // Without an IntersectionObserver the clip simply plays.
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')

  const still = figure.still[theme]
  const sources = figureClipSources(figure, theme)
  const clip = sources?.desk ?? null
  const phoneClip = sources?.phone ?? null
  const moving = clip !== null && !reduced
  /* The take on screen: the phone take only where the figure has one and the
     window is under 30rem -- the same answer the `<source media>` gives. */
  const take = phoneClip && phoneWindow ? 'phone' : 'desk'
  const shown = take === 'phone' ? phoneClip : clip
  const videoKey = `${theme}-${take}`

  /* Plays only while on screen (a page of clips does not decode them all at
     once). */
  useEffect(() => {
    const el = video.current
    if (!moving || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [moving, videoKey])

  useEffect(() => {
    const el = video.current
    if (!moving || !el) return
    // React does not write the `muted` attribute; autoplay rules read the property.
    el.muted = true
    el.defaultMuted = true
    // A refused or unsupported play leaves the poster showing: the still, which is the whole answer.
    try {
      if (paused || !inView) el.pause()
      else void el.play()?.catch?.(() => {})
    } catch { /* no media playback here (a test DOM): the poster stands */ }
  }, [moving, paused, inView, clip?.src, videoKey])

  /* The box the picture will occupy, reserved before it arrives, so a chapter
     does not jump as each figure lands. A crop keeps the top of the image and
     shortens the frame -- the same `crop=` the guide pipeline already applies,
     carried through so the app and the PDF frame a figure identically. */
  const boxRatio = moving && take === 'phone' && phoneClip
    ? `${phoneClip.w} / ${phoneClip.h}`
    : `${still.w} / ${figure.crop ?? still.h}`

  const picture = moving && clip && shown ? (
    <>
      <video
        key={videoKey}
        ref={video}
        className="docs-figure__img print:hidden"
        /* One take: the attribute. Two: the sources, phone first, because a
           `src` attribute would win over every `<source>`. */
        src={phoneClip ? undefined : clip.src}
        poster={still.src}
        width={shown.w}
        height={shown.h}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={figure.alt}
        data-theme-variant={theme}
        data-moving="true"
        data-take={take}
        onError={() => setFailed(true)}
      >
        {phoneClip && <source media={PHONE_CLIP_MEDIA} src={phoneClip.src} type="video/mp4" />}
        {/* With sources, a failed load is reported on the last one, not on the video. */}
        {phoneClip && <source src={clip.src} type="video/mp4" onError={() => setFailed(true)} />}
      </video>
      {/* The still prints; a video prints as nothing or one stray frame. */}
      <img className="docs-figure__img hidden print:block" src={still.src} width={still.w} height={still.h} alt="" loading="lazy" decoding="async" />
    </>
  ) : (
    <picture>
      <img
        className="docs-figure__img"
        src={still.src}
        width={still.w}
        height={still.h}
        alt={figure.alt}
        loading="lazy"
        decoding="async"
        data-theme-variant={theme}
        data-moving="false"
        onError={() => setFailed(true)}
      />
    </picture>
  )

  /* Numbers with no picture are worse than no numbers: a figure whose file
     has not been published draws the honest missing block and no legend at
     all. A figure the bundle gave no callouts draws exactly what it drew
     without callouts -- no legend, no markers, no Fit, no changed layout. */
  const annotated = !failed && !moving && figure.callouts.length > 0

  /* The figure's true size: its pixel width over the scale it was captured
     at (3x for the stills, 2x for the clips) is the width it was on
     screen. The frame never grows past it: a capture stretched wider than it was shot is an
     upscale, and an upscaled screenshot is soft. */
  const trueWidth = moving && take === 'phone' && phoneClip ? phoneClip.w / 2 : moving && clip ? clip.w / 2 : still.w / imageScale(still)

  return (
    <figure
      ref={ref}
      data-figure={figure.key}
      className="docs-figure"
      style={{ '--fig-w': `${trueWidth}px` } as CSSProperties}
    >
      {failed ? (
        /* Numbers and captions with no picture are worse than no figure at
           all, so this says what is missing rather than drawing a broken box
           around the alt text. */
        <div className="docs-figure__missing" style={{ aspectRatio: boxRatio }}>
          <Icon name="file-text" size="md" className="text-[var(--muted)]" />
          <p className="byline mt-[var(--space-4)] max-w-[44ch] text-center">{figure.alt}</p>
        </div>
      ) : annotated ? (
        <FigureCallouts figure={figure} still={still} frameRatio={boxRatio}>
          {picture}
        </FigureCallouts>
      ) : (
        <div className="docs-figure__frame" style={{ aspectRatio: boxRatio }}>
          {picture}
        </div>
      )}
      {moving && !failed && (
        <div className="mt-[var(--space-3)] print:hidden">
          <Button variant="ghost" size="sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
            {paused ? 'Play the clip' : 'Pause the clip'}
          </Button>
        </div>
      )}
      <figcaption className="docs-figure__caption">{figure.caption}</figcaption>
    </figure>
  )
}

/* --------------------------------------------------------------- the blocks */

const CALL_TONE: Record<'info' | 'caution' | 'danger', string> = {
  info: 'docs-call--info',
  caution: 'docs-call--caution',
  danger: 'docs-call--danger',
}

function Block({ block }: { block: DocBlock }) {
  switch (block.type) {
    case 'section':
      return (
        <h3 id={block.id} className="t-heading-03 docs-h2">
          <span className="docs-h2__num num">{block.number}</span>
          {block.title}
        </h3>
      )
    case 'subsection':
      return <h4 id={block.id} className="t-heading-02 docs-h3">{block.title}</h4>
    case 'p':
      return <p className="t-body-02 docs-p docs-measure"><Text text={block.text} /></p>
    case 'note':
      /* The guide's aside: muted, with a hairline rule on the leading edge.
         Not a callout -- it qualifies the paragraph above it. */
      return <p className="t-body-01 docs-note docs-measure"><Text text={block.text} /></p>
    case 'list':
      return (
        <ul className="t-body-02 docs-list docs-measure">
          {block.items.map((item, i) => <li key={i}><Text text={item} /></li>)}
        </ul>
      )
    case 'steps':
      return (
        <ol className="t-body-02 docs-steps docs-measure">
          {block.items.map((item, i) => <li key={i}><Text text={item} /></li>)}
        </ol>
      )
    case 'call':
      return (
        <div role="note" className={`docs-call docs-measure ${CALL_TONE[block.tone]}`}>
          {/* The title carries the meaning; the tone only reinforces it, so
              this reads the same in grayscale (WCAG 1.4.1). */}
          <p className="t-heading-01 docs-call__title">{block.title}</p>
          {block.body.map((para, i) => <p key={i} className="t-body-01 docs-call__body"><Text text={para} /></p>)}
        </div>
      )
    case 'guidance':
      return (
        <ul className="docs-guidance">
          {block.items.map((item, i) => (
            <li key={i} className={item.stance === 'do' ? 'docs-guidance__do' : 'docs-guidance__dont'}>
              <p className="t-heading-01 docs-guidance__title">
                <Icon name={item.stance === 'do' ? 'check' : 'x'} size="sm" />
                {item.title}
              </p>
              <p className="t-body-01 docs-guidance__body"><Text text={item.text} /></p>
            </li>
          ))}
        </ul>
      )
    case 'terms':
      /* The guide sets these as two-column tables. A definition list is what
         they are, it reflows at 390px instead of scrolling sideways, and this
         route uses no tables. Nothing is lost: the caption stays as
         the group's own label.

         Uncapped, unlike the prose: its rules have to line up with the
         section rule above them, and its definitions land inside the measure
         anyway once the term column is taken off. Running prose is capped;
         tabular and card blocks fill the column. */
      return (
        <section className="docs-terms" aria-label={block.caption}>
          <p className="lbl docs-terms__caption">{block.caption}</p>
          <dl>
            {block.items.map((item) => (
              <div key={item.term} className="docs-terms__row">
                <dt className="t-heading-01 docs-terms__term">{item.term}</dt>
                <dd className="t-body-01 docs-terms__def"><Text text={item.text} /></dd>
              </div>
            ))}
          </dl>
        </section>
      )
    case 'figure':
      return <Figure figure={block.figure} />
  }
}

/* --------------------------------------------------------------- the reader */

/** The way back to the shelf, in the words of the menu entry. */
const BACK_TO_SHELF = { to: DOCS_ROUTE, label: 'Back to Guides' }

/**
 * The frame, once the reader is allowed it.
 *
 * Mounted only inside `RequireRole`, which is what makes the event below
 * honest: an aid a reader was refused was never opened, so nothing is logged
 * for it.
 *
 * Two shapes. A checked job aid (`docOpensAsAid`) opens with its words, its
 * figures and its marks. Anything else that still has an address -- an old
 * chapter, a reference entry, an aid still being rewritten -- shows its title
 * and the pointer sentence and nothing more: never old prose, whatever its
 * body in the bundle says. The builder writes the pointer as that row's `answers`, and the
 * claim check proves it.
 */
function Reader({ entry, body }: { entry: DocEntry; body: DocBody | undefined }) {
  const asAid = docOpensAsAid(entry) && body !== undefined
  const Heading = usePageHeadingLevel() === 1 ? 'h1' : 'h2'

  return (
    /* The one motion: the shared overlay enter -- opacity
       and a 4px rise at 150ms, collapsed to 1ms with no translate under
       prefers-reduced-motion by index.css itself. The document arrives as one
       object; a block-by-block stagger would be a second motion. */
    <div className="page">
      <article className="docs-reader enter-overlay" aria-labelledby="docs-reader-title">
        <header className="docs-reader__head">
          {/* Back to the shelf. The shell draws no title over a guide (it is
              a record opened from Guides), so this is the way back. A 44px
              touch target on a phone; the desk keeps the 24 minimum so the line is no
              taller than it reads. `!` because `.docs-reader__back` in
              index.css is unlayered and outranks a plain utility. */}
          <Link to={DOCS_ROUTE} className="docs-reader__back focus-inset max-sm:min-h-[var(--hit-touch)]! max-sm:min-w-[var(--hit-touch)]!">
            <Icon name="chevron-left" size="sm" />
            Guides
          </Link>

          {/* The page's one h1 when the shell drew none (the page-title
              contract, pageTitle.ts); an h2 under a title it drew. */}
          <Heading id="docs-reader-title" className="t-heading-04 docs-reader__title">{entry.title}</Heading>

          <AidHead entry={entry} body={asAid ? body : undefined} />
        </header>

        {asAid && body && <AidBlocks body={body} />}
      </article>
    </div>
  )
}

/**
 * Under the title: the standfirst (or, for anything that is not a checked
 * aid, the pointer sentence) and the aid's marks. Pass `body` only when the
 * entry opens as an aid.
 */
export function AidHead({ entry, body }: { entry: DocEntry; body: DocBody | undefined }) {
  return (
    <>
      <p className="t-body-02 docs-reader__standfirst docs-measure">
        {body && body.standfirst.length > 0 ? <Text text={body.standfirst} /> : entry.answers}
      </p>

      {body && (
        <div className="docs-reader__marks">
          {/* No printed page count: the PDFs are retired. */}
          <Chip size="sm">{DOC_KIND_CHIP[entry.kind]}</Chip>
          <Chip size="sm">{DOC_LEVEL_LABEL[entry.minLevel]}</Chip>
          {entry.updated && <span className="byline">Updated in this edition</span>}
        </div>
      )}
    </>
  )
}

/** The aid's words and figures, in order. */
export function AidBlocks({ body }: { body: DocBody }) {
  return (
    <div className="docs-reader__body">
      {body.blocks.map((block, i) => <Block key={i} block={block} />)}
    </div>
  )
}

/**
 * The reader at `/docs/:id`.
 *
 * A link travels: a colleague pastes one, somebody bookmarks one, "How do
 * I…?" and Go to a page hold them. Three answers, none of them a silent
 * redirect to Search:
 *   - an id this edition has never heard of says so, with the way back;
 *   - an object above the reader's level meets `RequireRole`, the panel every
 *     gated route shows, with its way out back to the shelf -- the level is
 *     named, the title is not (a Master aid, for anyone below Master);
 *   - anything else opens, as an aid or as the pointer (`Reader`).
 */
export default function DocsReader() {
  const { id = '' } = useParams<{ id: string }>()
  const entry = docEntryById(DOCS_MANIFEST, id)

  if (!entry) {
    return (
      <div className="page">
        <div className="max-w-[36rem]">
          <EmptyState
            icon="file-text"
            title="This guide is not in this edition"
            action={
              <Link to={DOCS_ROUTE} className="btn btn-secondary">
                Back to Guides
              </Link>
            }
          >
            The link may be old, or the guide may have been renamed or retired. Guides lists everything
            you can read.
          </EmptyState>
        </div>
      </div>
    )
  }

  return (
    <RequireRole min={DOC_LEVEL_ROLE[entry.minLevel]} back={BACK_TO_SHELF}>
      <Reader entry={entry} body={DOCS_BODIES[entry.id]} />
    </RequireRole>
  )
}
