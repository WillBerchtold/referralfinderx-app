import type { ReactNode } from 'react'

/**
 * Parts shared by the review queue, Directory history, Suggest a change for
 * several offices (bulk edit) and Add an office: the ledger line with its
 * dotted leader, the boxed list it sits in, and the form cell for a picker
 * that names itself by `aria-labelledby`.
 */

/** The dotted leader from a name to its value (`.lead`): 28
 *  at the least, lifted 4 to sit on the text's baseline, and drawn in green
 *  from the left while its line is under the pointer (a transform only; at
 *  once under reduced motion). The line that holds it carries `group`. */
export function Leader() {
  return (
    <span
      aria-hidden="true"
      data-leader=""
      className="relative min-w-7 flex-[1_0_1.75rem] -translate-y-1 border-b-[length:var(--ds-line-strong)] border-dotted border-[var(--ds-color-line-2)]
        after:absolute after:inset-x-0 after:-bottom-[var(--ds-line-strong)] after:origin-left after:scale-x-0 after:border-b-[length:var(--ds-line-strong)] after:border-dotted after:border-[var(--ds-color-accent)] after:transition-transform after:duration-[var(--ds-motion-mid)] after:ease-[var(--ds-ease-out)] after:content-['']
        group-hover:after:scale-x-100 motion-reduce:after:transition-none"
    />
  )
}

/** A boxed list of ledger lines (the `.facts` edge around the
 *  record's `.ledger` lines): a hairline box at radius 6 on the surface, the
 *  lines split by hairlines, 12 in at the sides. */
export const LEDGER_BOX =
  'm-0 grid min-w-0 grid-cols-[minmax(0,1fr)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] px-3'

/** One ledger line: what it is in the muted 14, then the leader, then the
 *  value in ink at 600. Words break only between words (a town is never
 *  split, "Crans / ton"); a value too long for any line (a website address)
 *  breaks inside itself rather than pushing the line wider, and on a narrow
 *  screen the value wraps under its label. */
export const LEDGER_LINE =
  'group flex min-h-8 min-w-0 flex-wrap items-baseline gap-x-2.5 border-t border-[var(--ds-color-line)] py-1.5 first:border-t-0 ' +
  'text-[length:var(--fs-15)]'
export const LEDGER_LABEL = 'min-w-0 max-w-full flex-[0_1_auto] text-[length:var(--fs-14)] text-[var(--ds-color-muted)] break-words'
export const LEDGER_VALUE =
  'min-w-0 max-w-full flex-[0_1_auto] text-right font-semibold text-[var(--ds-color-ink)] break-words'

/** A value that is blank: said in muted words, never a bare dash (blank
 *  means unknown). */
export function NotRecorded({ words = 'Not recorded' }: { words?: string }) {
  return <span className="font-normal text-[var(--ds-color-muted)]">{words}</span>
}

/**
 * The intake form's cell for a picker (SearchSelect, SpecialtyPicker) that is
 * named by `aria-labelledby` rather than by a `<label for>`: one box per
 * question, the label on top inside it and the value under it, the 1.5 px
 * form edge and the green focus ring of `.field-cell` (controls.css), which
 * also takes the picker's own box away. The hint sits under the box, as
 * ui/Field puts it.
 *
 * `label` is the label itself, `<span className="label" id="...">Town</span>`,
 * written at the call site with the id the picker's `ariaLabelledBy` names
 * (the job aids quote that markup).
 */
export function PickField({ label, hint, children, className = '' }: {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`field content-start ${className}`}>
      <div className="field-cell">
        {label}
        <div className="min-w-0">{children}</div>
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}
