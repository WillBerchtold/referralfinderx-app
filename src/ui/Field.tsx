import { Children, Fragment, isValidElement, useId } from 'react'
import type { ReactNode } from 'react'
import Icon from './Icon'

interface RenderProps {
  /** Put this on the control -- the <label> already points at it. */
  id: string
  /** Undefined when there's no hint and no error, so it can be spread as-is. */
  'aria-describedby': string | undefined
}

interface Props {
  label: string
  hint?: string
  error?: string
  required?: boolean
  /**
   * Suggest a change: this box was edited. It says "Changed" beside the label
   * on the soft green ground, and `was` shows what the record held, in words.
   */
  changed?: boolean
  /** What was there before, shown under the value of a changed box ("Was 920-555-0133"). */
  was?: string
  /** Supply when the control already owns an id; otherwise one is generated. */
  htmlFor?: string
  className?: string
  children: ReactNode | ((props: RenderProps) => ReactNode)
}

/**
 * Children are a render prop rather than a cloned element. cloneElement is the
 * usual trick here, but it silently does nothing when the child is a fragment,
 * a wrapper div, or two controls (a date range), and it clobbers an
 * aria-describedby the caller set deliberately. Handing the ids down is one
 * line at the call site and always correct:
 *
 *   <Field label="Email" error={err}>
 *     {(f) => <Input type="email" {...f} />}
 *   </Field>
 *
 * Plain children still work for controls that manage their own wiring -- pass
 * `htmlFor` so the label stays connected.
 *
 * The box is the control's. When the children are a fragment, its FIRST child
 * is the control and goes inside the box; anything after it (a sensitive-data
 * warning, a field's own alert line) is a note about the box and sits under
 * it, beside the hint, as it did before the label moved inside.
 */
export default function Field({
  label,
  hint,
  error,
  required = false,
  changed = false,
  was,
  htmlFor,
  className = '',
  children,
}: Props) {
  const generated = useId()
  const id = htmlFor ?? generated
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  const node = typeof children === 'function'
    ? children({ id, 'aria-describedby': describedBy })
    : children
  const parts = isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment
    ? Children.toArray(node.props.children)
    : [node]
  const [control, ...after] = parts

  /* The design standard's intake form: one box per question (`.field-cell`
     in controls.css), the label on top inside it and the value under it, the
     1.5 px `form` edge, the green edge and ring on focus. The hint and the
     error live under the box, in plain words -- never a placeholder alone,
     never a server code. Packed to the top, so a field stretched to its
     neighbour's height in a form grid keeps its box on the control instead of
     spreading out. */
  return (
    <div className={`field content-start ${className}`}>
      <div className={`field-cell ${error ? 'is-error' : ''} ${changed ? 'edited' : ''}`}>
        <label htmlFor={id} className="label">
          {label}
          {required && (
            <>
              {/* A marker, not a colour: the asterisk carries the meaning on its
                  own, and the parenthetical is what gets read aloud. */}
              <span aria-hidden="true"> *</span>
              <span className="sr-only"> (required)</span>
            </>
          )}
          {changed && <span className="chg">Changed</span>}
        </label>

        {control}

        {changed && was && <span className="was">{was}</span>}
      </div>

      {after}

      {hint && (
        /* Honest hints: what good looks like, living with the field rather
           than in a tooltip. */
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}

      {error && (
        /* role="alert" so a validation failure arriving after submit is
           announced without moving focus. */
        <p id={errorId} role="alert" className="error-line">
          <Icon name="alert-triangle" size="md" className="mt-px" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
