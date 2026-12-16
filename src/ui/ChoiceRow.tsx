import { useId } from 'react'

export interface Choice<T extends string> {
  value: T
  label: string
  /** One plain line under the label (the Ask or report kinds). */
  hint?: string
}

type Layout = 'stack' | 'wrap'

interface Props<T extends string> {
  /** The question the choices answer. It names the radio group, and is shown
   *  as the group's label unless `hideLegend` (when a line beside it already
   *  says what the choice is). */
  legend: string
  hideLegend?: boolean
  options: readonly Choice<T>[]
  value: T | null
  onChange: (value: T) => void
  /** stack: one full-width row per choice (choices with hints, long lists).
   *  wrap: rows sized to their words, flowing onto a second line when the
   *  column runs out -- never a sideways scroller. */
  layout?: Layout
  disabled?: boolean
  /** The boxed row (a hairline box, the chosen one on the soft green ground),
   *  only where a caller asks for it. The default is the plain
   *  radio: a dot and the word, no box and no fill. */
  boxed?: boolean
  className?: string
}

/*
 * The one choice row: a radio set drawn as the shared radio (`.rad-o`,
 * `.choice` in controls.css): a plain dot and the word, no
 * box and no fill, 32 tall, the 15 size, 8 between the dot and the word. The
 * dot is 18 with the 1.5 px form edge; the chosen one takes the green edge
 * and the 8 px green dot, so "chosen" is carried by shape, not by color
 * alone. A hint sits under its word in the muted 13.
 *
 * `boxed` draws the older row only where a caller asks for it: a hairline box
 * at radius 6, at least 42 tall, the chosen one on the soft green ground with
 * a green edge and bold words.
 *
 * A real <input type="radio"> sits under each row -- keyboard, forms and
 * screen readers get the native contract -- visually hidden, with the ring
 * drawn on the row when it has keyboard focus. The input's name is its
 * label; the hint is its description.
 */
const ROW = 'choice'
const ROW_BOXED = 'choice choice-boxed focus-ring-within-inset'

export default function ChoiceRow<T extends string>({
  legend, hideLegend = false, options, value, onChange, layout = 'stack', disabled = false, boxed = false, className = '',
}: Props<T>) {
  const base = useId()
  return (
    <fieldset className={`m-0 min-w-0 border-0 p-0 ${className}`} disabled={disabled}>
      <legend className={hideLegend ? 'sr-only' : 'label mb-2'}>{legend}</legend>
      <div
        role="radiogroup"
        aria-label={legend}
        className={layout === 'stack'
          ? (boxed ? 'grid gap-1.5' : 'grid gap-1')
          : (boxed ? 'flex flex-wrap gap-1.5' : 'flex flex-wrap gap-x-4 gap-y-1')}
      >
        {options.map((o, i) => {
          const on = value === o.value
          const hintId = o.hint ? `${base}-h${i}` : undefined
          return (
            <label
              key={o.value}
              data-choice={o.value}
              className={boxed ? ROW_BOXED : ROW}
              data-on={on}
              data-stack={layout === 'stack'}
              data-off={disabled || undefined}
            >
              <input
                type="radio"
                className="sr-only"
                name={`${base}-choice`}
                value={o.value}
                checked={on}
                aria-label={o.label}
                aria-describedby={hintId}
                onChange={() => onChange(o.value)}
              />
              <span aria-hidden="true" className="choice-dot" />
              <span className="min-w-0">
                <span className={`choice-t block ${o.hint ? 'font-semibold' : ''}`}>{o.label}</span>
                {o.hint && <span id={hintId} className="choice-hint">{o.hint}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
