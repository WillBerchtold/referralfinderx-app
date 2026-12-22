import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  CALLOUT_ZOOM_MAX,
  CALLOUT_ZOOM_MAX_NARROW,
  calloutCentre,
  calloutZoom,
  figureKeptFraction,
  phoneMarkerPlace,
  type DocCallout,
  type DocFigure,
  type DocImage,
} from '../lib/docs'
import { useMediaQuery } from '../lib/useMediaQuery'

/**
 * The numbered callouts on a figure: the discs on the picture, the legend
 * under it, and the focus that highlights a named region and then magnifies
 * the figure onto it.
 *
 * This is the part of the reading room that does the teaching. A caption
 * saying "the freshness badge is at the top of the record" asks a reader to
 * find something in a screenshot of a screen they have not learned yet; a
 * number on the badge and a row saying what it is removes the search
 * entirely, and the focus then shows them the thing at a size they can
 * actually read. Everything below serves that and nothing else.
 *
 * Five things here are load-bearing and would each be easy to get subtly
 * wrong:
 *
 *   **Nothing is measured.** Every rect is a fraction of the image, so a
 *   marker is a percentage and the magnification is `0.76 / rect.w`. No
 *   resize observer, no layout read, nothing to recompute when the window
 *   moves or the zoom setting changes, and nothing that can be one frame
 *   stale. The same numbers drive the print layer, which is what keeps a marker
 *   in print on the same control as the marker here.
 *
 *   **The markers are an overlay, never baked into the image.** That is what
 *   lets them be interactive, what lets them stay aligned when a figure is
 *   retaken, and what lets the same capture serve a reader who never touches
 *   a callout.
 *
 *   **One driver animates everything.** `--co-k`, `--co-cx` and `--co-cy` are
 *   registered custom properties (`@property` in `index.css`), so the browser
 *   interpolates them as numbers and both the stage's `scale()` and each
 *   marker's counter-`scale()` are recomputed from the *same* k on every
 *   frame. Transitioning the two transforms separately instead would make
 *   their product bloom by half again at the midpoint -- the discs would
 *   visibly swell and settle. Only `transform` and `opacity` ever change.
 *
 *   **Hover only highlights; a click or a key magnifies.** A hover-dwell zoom
 *   reads as jarring: a pointer crossing the legend flings the picture about.
 *   Hover draws the ring and nothing
 *   else; magnifying is always a deliberate act and stays until the reader
 *   ends it.
 *
 *   **Never past the capture's own pixels.** A zoom that asks for more pixels
 *   than the still holds is an upscale, and an upscaled screenshot is grainy.
 *   The ceiling is the capture's width over the frame's width in device
 *   pixels, so a figure magnifies only as far as it stays sharp, and where it
 *   cannot magnify usefully at all (a 2x capture on a 2x screen) the callout
 *   highlights in place instead. This is the one measurement the layer makes.
 *
 *   **There are three ways back.** Escape, the Fit control, and pressing the
 *   active row again. Nobody is stranded in a magnified figure, on any input
 *   device.
 *
 * Accessibility, stated because this is a health-center application and the
 * decision is not obvious: the legend rows carry the tab stops, one per
 * callout, and the markers are `aria-hidden` spans with `tabindex="-1"`, not
 * buttons, so nothing counts them as controls. They are a
 * second rendering of the same control, and two tab stops per callout is a
 * defect rather than a feature. A marker click moves focus to its legend row,
 * so pointer and keyboard converge on one place. Each row's accessible name
 * is its number and its label together, which is how the relationship between
 * a disc and its words reaches a screen reader at all.
 */

interface Props {
  figure: DocFigure
  /** The still capture on screen. Its pixel size is the overlay's own box. */
  still: DocImage
  /** The frame's aspect ratio -- crop-aware, so shorter than the image where one is set. */
  frameRatio: string
  /** The `<picture>` the reader built. Rendered inside the stage, untouched. */
  children: ReactNode
}

/** Which callout the reader magnified. */
interface Focused {
  n: number
}

/** Below this, magnifying shows nothing new: the callout highlights in place instead. */
const ZOOM_WORTH_IT = 1.25

/**
 * The deepest the figure can magnify and stay sharp: the capture's pixels over
 * the frame's device pixels. Re-read when the frame resizes or the window
 * moves to a screen of another density.
 */
function useSharpCeiling(frame: RefObject<HTMLDivElement | null>, captureWidth: number): number {
  const [ceiling, setCeiling] = useState(Infinity)
  /* The density is state, and the query below is bound to the density it
     names: a `(resolution: Ndppx)` query only reports leaving N, so each
     browser-zoom step needs a fresh query for the new N, or the second step
     goes unheard and the ceiling stays stale. */
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const read = () => {
      const w = el.clientWidth
      if (w > 0) setCeiling(captureWidth / (w * dpr))
    }
    read()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    ro?.observe(el)
    const density = window.matchMedia?.(`(resolution: ${dpr}dppx)`)
    const moved = () => setDpr(window.devicePixelRatio || 1)
    density?.addEventListener?.('change', moved)
    return () => {
      ro?.disconnect()
      density?.removeEventListener?.('change', moved)
    }
  }, [frame, captureWidth, dpr])
  return ceiling
}

export default function FigureCallouts({ figure, still, frameRatio, children }: Props) {
  const callouts = figure.callouts
  const [focused, setFocused] = useState<Focused | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  const frame = useRef<HTMLDivElement>(null)
  const sharp = useSharpCeiling(frame, still.w)

  /* The same value as the state, readable synchronously. Every decision below
     -- is this already lit -- has to be made before the event is posted, and a state updater is the one place that
     must stay free of side effects: React calls it twice in development, and
     posting from inside one would post twice. */
  const current = useRef<Focused | null>(null)
  const apply = useCallback((next: Focused | null) => {
    current.current = next
    setFocused(next)
  }, [])

  /* Hover is a fine-pointer idea. A touch screen has no hover at all, and a
     browser that synthesises one would otherwise light a region the reader
     never pointed at. The pressed state is the whole highlight there, which
     is why the highlight is not hover-only in the first place. */
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)')
  /* A 390px frame needs more magnification to make a boxed field legible, so
     the ceiling rises rather than the floor. Tailwind's `sm`, in rem, so the
     zoom setting moves it with everything else. */
  const narrow = !useMediaQuery('(min-width: 40rem)')

  /**
   * Bring the middle of the figure into view, if it is not already there.
   *
   * A focused callout always lands at the center of the frame -- that is what
   * the stage's arithmetic is for -- so the center of the frame is the thing
   * that has to be on screen. It usually already is, and then this does
   * nothing. It is not always: a portrait capture of a record panel is over
   * 1300px tall in the reader's column, which is taller than a 1024x768
   * window, so a reader working down the legend can magnify a region that is
   * a long way above the fold and see no change at all. A zoom the reader
   * cannot see is not a zoom.
   *
   * This is the one place the component reads a box, and it reads it to
   * decide whether to scroll, never to place anything. Every position on the
   * figure is still a fraction, measured by nobody.
   */
  const revealFigure = useCallback(() => {
    const box = frame.current?.getBoundingClientRect()
    if (!box) return
    const middle = box.top + box.height / 2
    const view = window.innerHeight || document.documentElement.clientHeight
    if (middle > view * 0.15 && middle < view * 0.85) return
    /* Called optionally: this is the one call here that some environments do
       not implement, and a figure that could not be scrolled is still a
       figure that focused. */
    frame.current?.scrollIntoView?.({ block: 'center' })
  }, [])

  /** Focus a callout: light it and bring its figure into view. */
  const focusCallout = useCallback(
    (n: number) => {
      apply({ n })
      revealFigure()
    },
    [apply, revealFigure],
  )

  /** Click, Enter or Space on a row or its marker. */
  const toggle = useCallback(
    (n: number) => {
      if (current.current?.n !== n) focusCallout(n)
      else apply(null)
    },
    [apply, focusCallout],
  )

  /** Back to fit, wherever the reader was. Focus stays where it is. */
  const fit = useCallback(() => {
    apply(null)
  }, [apply])

  const enter = (n: number) => {
    if (canHover) setHovered(n)
  }
  const leave = () => setHovered(null)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      /* A third way out, and the one a keyboard reader reaches for first.
         Focus is deliberately not moved: Escape undoes the zoom, not the
         reader's place in the document. */
      if (focused === null) return
      event.preventDefault()
      fit()
      return
    }

    const index = rows.current.findIndex((row) => row !== null && row === document.activeElement)
    if (index < 0) return

    let next = -1
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = Math.min(index + 1, callouts.length - 1)
        break
      case 'ArrowUp':
      case 'ArrowLeft':
        next = Math.max(index - 1, 0)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = callouts.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    rows.current[next]?.focus()
    /* Moving through the legend re-targets an active focus in one continuous
       transform -- it does not return to fit and zoom in again. With nothing
       focused, the arrows are plain navigation and start nothing. */
    if (focused !== null && callouts[next]) focusCallout(callouts[next].n)
  }

  /** The lit callout: a focus if there is one, otherwise whatever is hovered. */
  const shown = focused?.n ?? hovered ?? null
  const lit = callouts.find((callout) => callout.n === shown) ?? callouts[0]
  const target = callouts.find((callout) => callout.n === focused?.n) ?? null

  const { cx, cy } = calloutCentre((target ?? lit).rect)
  const wanted = target
    ? Math.min(calloutZoom(target.rect, narrow ? CALLOUT_ZOOM_MAX_NARROW : CALLOUT_ZOOM_MAX), sharp)
    : 1
  const zoom = wanted >= ZOOM_WORTH_IT ? wanted : 1
  const showFit = focused !== null && zoom > 1

  /* The Fit control can go while it has focus -- the window narrows or the
     density changes and the zoom drops under ZOOM_WORTH_IT -- and a focused
     element that leaves the DOM drops focus on the page body, with no blur to
     say so. The button records its own focus, and when it goes while holding
     it, focus moves to the active row. */
  const fitHasFocus = useRef(false)
  const litIndex = useRef(-1)
  useLayoutEffect(() => {
    litIndex.current = callouts.findIndex((callout) => callout.n === focused?.n)
  })
  useLayoutEffect(() => {
    if (showFit || !fitHasFocus.current) return
    fitHasFocus.current = false
    const active = document.activeElement
    if (active === null || active === document.body) rows.current[Math.max(0, litIndex.current)]?.focus()
  }, [showFit])

  const frameVars = {
    '--co-k': zoom,
    '--co-cx': cx,
    '--co-cy': cy,
    '--co-kept': figureKeptFraction(figure, still.h),
    '--co-rx': lit.rect[0],
    '--co-ry': lit.rect[1],
    '--co-rw': lit.rect[2],
    '--co-rh': lit.rect[3],
  } as CSSProperties

  return (
    <div
      className="docs-callouts"
      data-lit={shown === null ? undefined : ''}
      data-focused={focused === null ? undefined : ''}
      style={frameVars}
      onPointerLeave={leave}
      onKeyDown={onKeyDown}
    >
      <div
        ref={frame}
        className="docs-figure__frame docs-callouts__frame"
        style={{ aspectRatio: frameRatio }}
      >
        {/* The way back, kept where the reader is looking.

            It is inside the frame and sticky rather than pinned to the
            figure's top corner, and that is not a styling preference: a
            portrait capture is over 1300px tall in the reader's column, so a
            control fixed to the top of the figure is a long way above the
            fold by the time the focused region is centered, and a reader on a
            1024x768 screen would be magnified into a picture with no visible
            way out. Sticky keeps it against the top of whatever part of the
            figure is on screen.

            It also sits before the legend in the DOM, not after.
            Visually it is above the legend, and focus order that
            disagrees with visual order is the thing SC 2.4.3 is about; the
            keyboard's own way out is Escape, which works from anywhere in the
            legend, and pressing the lit row again.

            Present only while there is something to fit, and its coming and
            going moves nothing: it is a float inside a frame whose height
            comes from its aspect ratio. It hands focus back to the row it
            came from, so pressing the way out never drops the reader onto the
            document body. */}
        {showFit && (
          <div className="docs-callouts__exit">
            <button
              onFocus={() => {
                fitHasFocus.current = true
              }}
              onBlur={() => {
                fitHasFocus.current = false
              }}
              type="button"
              className="docs-callouts__fit focus-inset"
              aria-label="Fit the figure back in frame"
              onClick={() => {
                const index = callouts.findIndex((callout) => callout.n === focused.n)
                fit()
                rows.current[index]?.focus()
              }}
            >
              Fit
            </button>
          </div>
        )}

        {/* The one transformed element. The picture and the overlay ride it
            together, which is what keeps a disc on its control at every
            magnification without either being positioned twice. */}
        <div className="docs-callouts__stage">
          {children}
          <div
            className="docs-callouts__layer"
            style={{ aspectRatio: `${still.w} / ${still.h}` }}
            aria-hidden="true"
          >
            {/* The wash and the ring are always mounted so both the arrival
                and the departure are a transition rather than a mount. The
                wash is a box with nothing in it and a very large shadow --
                a flat fill outside the region, with no blur and no
                frosted-glass filter anywhere near it. */}
            <span className="docs-callouts__wash" />
            <span className="docs-callouts__ring" />
            {callouts.map((callout) => (
              /* A span, not a button: the marker is a second rendering of
                 its legend row, which is the control (and the 44px target a
                 thumb uses). It takes a pointer and a click, never focus, and
                 a target-size or role scan does not count it as a control. */
              <span
                key={callout.n}
                tabIndex={-1}
                className="docs-callouts__marker num"
                data-on={shown === callout.n ? '' : undefined}
                data-off={focused !== null && focused.n !== callout.n ? '' : undefined}
                data-phone={phoneMarkerPlace(figure.key, callout.n) ?? undefined}
                style={markerVars(callout)}
                /* The marker never takes focus: it is the same control as its
                   legend row, and the row is where focus lives. */
                onMouseDown={(event) => event.preventDefault()}
                onPointerEnter={() => enter(callout.n)}
                onPointerLeave={leave}
                onClick={() => {
                  toggle(callout.n)
                  const index = callouts.indexOf(callout)
                  rows.current[index]?.focus()
                }}
              >
                {callout.n}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* The legend is not a duplicate and not decoration: it is the
          accessible, printable, searchable form of the callout set, and it is
          the reader's "or its description" -- pointing at a row does exactly
          what pointing at its disc does. */}
      <ol
        className="docs-callouts__legend"
        /* Explicit beside `list-style: none`, which Safari otherwise reads as
           permission to drop the list semantics -- and a legend a screen
           reader announces as five loose buttons is not a legend. */
        role="list"
        aria-label="Numbered items in this figure"
      >
        {callouts.map((callout, index) => (
          <li key={callout.n}>
            <button
              type="button"
              ref={(element) => {
                rows.current[index] = element
              }}
              className="docs-callouts__row focus-inset"
              /* The number and the label as one name, spelled out rather than
                 left to the browser to join: the disc and the words are two
                 flex items with no whitespace between them, which some
                 engines concatenate into "1Request update". The relationship
                 between a marker and what it points at is the whole point of
                 the legend, and it cannot depend on how a name happens to be
                 assembled. */
              aria-label={`${callout.n}. ${callout.label}`}
              aria-pressed={focused?.n === callout.n}
              data-on={shown === callout.n ? '' : undefined}
              onPointerEnter={() => enter(callout.n)}
              onPointerLeave={leave}
              onClick={() => toggle(callout.n)}
            >
              <span className="docs-callouts__disc num">{callout.n}</span>
              <span className="docs-callouts__label">{callout.label}</span>
            </button>
          </li>
        ))}
      </ol>

    </div>
  )
}

/**
 * Where a marker sits, as two fractions.
 *
 * The disc is anchored to the top-left corner of the rect and sits *outside*
 * it, up and to the left, so it never covers the thing it points at -- the
 * corner it touches is the corner of the region the ring draws. `index.css` clamps both axes
 * against the frame with `min()` and `max()`, which is what keeps a marker on
 * a rect at the very top or the far right of an image inside the picture
 * without anything having to measure the picture.
 */
function markerVars(callout: DocCallout): CSSProperties {
  const [x, y, w, h] = callout.rect
  /* The width and height are read only by a phone placement (`data-phone`),
     which sits the disc beside its subject's row rather than on its corner. */
  return { '--co-mx': x, '--co-my': y, '--co-mw': w, '--co-mh': h } as CSSProperties
}
