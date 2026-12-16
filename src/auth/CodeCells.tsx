import { useId, useState, type Ref } from 'react'
import Icon from '../ui/Icon'
import { CODE_LENGTH, normalizeCode } from './mfaCode'

interface Props {
  code: string
  setCode: (v: string) => void
  disabled?: boolean
  /** Read by screen readers as the field's name; the cells themselves are silent. */
  label?: string
  /** The wrong-code line, drawn under the cells and announced. */
  error?: string
  /** The enrolment steps set the cells smaller on a phone (every use is flush left). */
  inSteps?: boolean
  autoFocus?: boolean
  inputRef?: Ref<HTMLInputElement>
}

/**
 * The six-digit code box (spec `.code-cells` in base.css): ONE real
 * `<input autocomplete="one-time-code" inputmode="numeric">` laid over six
 * drawn cells.
 *
 * The digits themselves are drawn INTO the cells from `code`, not left to
 * the input's own text: the earlier approach set the input's letter-spacing
 * to the cells' pitch (`--cell + --gap - --glyph`) so its text would land on
 * top of the drawn boxes, which depends on the browser rendering that
 * spacing exactly as guessed and on `--glyph` matching the font's actual
 * rendered digit width -- on the live site every digit sat one cell off
 * (first cell empty, each digit straddling the gap to its right). Centring
 * each digit in its own cell with flexbox needs none of that: no glyph width
 * to guess, nothing that can drift before the font has loaded, and no
 * per-browser letter-spacing quirk to match. The input's own text is made
 * transparent (`text-transparent caret-transparent`) so it draws nothing --
 * it is only ever the thing that is focused, typed into, pasted into, and
 * autofilled; screen readers and phone autofill still meet the single
 * `one-time-code` field regardless of what is visible.
 *
 * The cells stay `aria-hidden` (paint only), and focus is shown by the lit
 * cell's ring (`.cells span.on`), not a text caret -- there is no visible
 * caret to line up any more, so none is drawn.
 *
 * No `maxlength`: a pasted "123 456" or "123-456" would be cut at six
 * characters before the change handler saw it, losing a digit.
 * `normalizeCode` keeps digits only and stops at six instead.
 */
export default function CodeCells({
  code, setCode, disabled = false, label = '6-digit code', error, inSteps = false,
  autoFocus = true, inputRef,
}: Props) {
  const id = useId()
  const errorId = `${id}-error`
  const [focused, setFocused] = useState(false)
  // The cell the next digit lands in; the last one once all six are in.
  const active = focused && !disabled ? Math.min(code.length, CODE_LENGTH - 1) : -1

  const stepsSize = inSteps
    ? 'mt-3 max-[30rem]:h-12.5 max-[30rem]:[--cell:2.375rem] max-[30rem]:[--gap:0.375rem]'
    : ''
  const stepsFont = inSteps ? 'max-[30rem]:text-[length:var(--fs-22)]' : ''

  return (
    // One track that may shrink, so the cells' max-width: 100% has something
    // to resolve against in a narrow column instead of spilling out of it.
    <div className="field grid-cols-[minmax(0,1fr)]">
      <label className="sr-only" htmlFor={id}>{label}</label>
      {/* Flush left (`mx-0` over controls.css's centring), so the cells start
          on the column edge under the heading and over the button. */}
      <div className={`code-cells @container mx-0 ${error ? 'bad' : ''} ${stepsSize}`} data-code-cells="">
        <div className="cells" aria-hidden="true">
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span key={i} className={`code-digit ${stepsFont} ${i === active ? 'on' : ''}`}>
              {code[i] ?? ''}
            </span>
          ))}
        </div>
        <input
          ref={inputRef}
          id={id}
          // The lit cell is the focus mark (spec `.code-input:focus-visible`),
          // so the app-wide ring, unlayered, is switched off here by force.
          // text-transparent/caret-transparent: this box draws nothing --
          // the cells above carry every visible digit.
          className="code-input text-transparent caret-transparent focus-visible:outline-none!"
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          spellCheck={false}
        />
      </div>
      {error && (
        <p className="error-line" id={errorId} role="alert">
          <Icon name="alert-triangle" className="mt-px" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
