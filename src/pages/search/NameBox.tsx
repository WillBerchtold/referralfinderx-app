import { forwardRef, useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { OfficeSearchField } from '../../lib/types'
import { NAME_CELL, NAME_FIELDS, nameField } from './fields'
import Popover from '../../ui/Popover'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../../ui/controlStyles'
import { OptCheck } from '../../components/FiltersSection'
import Glyph from './glyphs'

interface Props {
  value: string
  onChange: (value: string) => void
  field: OfficeSearchField
  onField: (field: OfficeSearchField) => void
  /** One line under the box while it is in use: what the words say besides a name (OfferLine.tsx). */
  offer?: ReactNode
  onEnter?: () => void
}

/**
 * The intake form's first cell (design standard "The intake form"; the
 * design's `.cell.name`): its label on
 * top -- what the box finds, "Office or doctor" -- and under it the search
 * glyph and the box, "Type a name". The small "Search by" choice sits at the
 * label line's end and always shows its label; the label and the box's
 * words follow it ("Doctor", "Type a name or NPI"), never repeating the
 * choice's own label beside them. The box's own
 * name stays the field's whole sentence ("Find an office, practice or
 * doctor by name"). When even its words won't fit (a phone at 125 % text)
 * the box shows the longest shorter one that does, so it never ends cut off
 * mid-word. Focused, the cell takes the accent's inset edge (compact.css).
 * The offer floats under the cell, so nothing on the page moves when it comes.
 */

const NameBox = forwardRef<HTMLInputElement, Props>(function NameBox({ value, onChange, field, onField, offer, onEnter }, ref) {
  const [open, setOpen] = useState(false)
  const offerId = useId()
  const active = nameField(field)
  const cell = NAME_CELL[active.value] ?? NAME_CELL.provider_name
  const inputRef = useRef<HTMLInputElement | null>(null)
  const setRefs = useCallback((el: HTMLInputElement | null) => {
    inputRef.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }, [ref])
  const placeholder = useFittingText(inputRef, cell.placeholder, cell.shorter)
  return (
    <div data-tour="name-box" className="ff-cell ff-name" data-set={value.trim() ? true : undefined}>
      <span className="ff-l ff-name-l">
        <span className="ff-name-t" title={cell.label}>{cell.label}</span>
        <Popover
          open={open}
          onClose={() => setOpen(false)}
          align="end"
          ariaLabel="Search by"
          className="w-[min(15rem,calc(100vw-2rem))]"
          trigger={
            <button
              type="button"
              aria-label={`Search by: ${active.label}`}
              title={`Search by: ${active.label}`}
              onClick={() => setOpen((o) => !o)}
              className="ff-by focus-inset"
            >
              <span>{active.label}</span>
              <Glyph name="chev" className="!size-3.5" />
            </button>
          }
        >
          <div className="pop-h">Search by</div>
          {NAME_FIELDS.map((f) => {
            const on = f.value === field
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={on}
                onClick={() => { onField(f.value); setOpen(false) }}
                className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''}`}
              >
                <OptCheck on={on} />
                {f.label}
              </button>
            )
          })}
        </Popover>
      </span>
      <span className="ff-name-v">
        <Glyph name="search" className="ff-name-g" />
        <input
          ref={setRefs}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onEnter?.() }}
          placeholder={placeholder}
          aria-label={active.ariaLabel}
          aria-describedby={offer ? offerId : undefined}
          autoComplete="off"
          className="ff-name-in"
        />
      </span>
      <p id={offerId} className="ff-offer pop-surface" role="status">{offer}</p>
    </div>
  )
})

/** One canvas for measuring placeholder text; made on first use. */
let measureCtx: CanvasRenderingContext2D | null | undefined

/**
 * The first of `whole`, then `shorter`, that fits the input's own width in
 * the input's font (the last one if none does). Read after layout (a
 * ResizeObserver callback), never in a click's frame; React skips the render
 * when the answer is unchanged. Without ResizeObserver or a canvas (a test
 * runner) the whole text stays.
 */
function useFittingText(inputRef: RefObject<HTMLInputElement | null>, whole: string, shorter: readonly string[]) {
  const [pick, setPick] = useState(0)
  useEffect(() => {
    // Observing fires once at once (before the next paint), so a new field
    // gets its own answer without a reset here.
    const el = inputRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d')
      if (!measureCtx) return
      // Built from its parts: the computed shorthand can carry a line height
      // or variant a canvas refuses, which would leave it on its 10px default.
      const cs = getComputedStyle(el)
      measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      const ctx = measureCtx
      const all = [whole, ...shorter]
      // A few px of room so a near-fit doesn't end on the box's edge.
      const i = all.findIndex((t) => ctx.measureText(t).width + 4 <= entry.contentRect.width)
      setPick(i === -1 ? all.length - 1 : i)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [inputRef, whole, shorter])
  return pick === 0 ? whole : shorter[pick - 1] ?? whole
}

export default NameBox
