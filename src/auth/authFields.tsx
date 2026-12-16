import type { ReactNode } from 'react'

/**
 * The sign-in screens' form parts, on the design standard: the form grid,
 * the password cell's Show / Hide, and the quiet text action under a form.
 *
 * `FieldStack`: the intake form's boxes for one short form (Email or
 * username over Password), joined into one box: the 1.5 px `form` edge at
 * radius 6 around them all, a hairline between them, each still its own
 * labelled cell (ui/Field). The focused cell keeps the standard's green
 * edge, drawn inside the box; a refused answer turns the box's edge to the
 * declined ink, and the error says it in words under it.
 */
export function FieldStack({ children }: { children: ReactNode }) {
  return (
    <div
      className={
        'grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)] ' +
        'bg-[var(--ds-color-surface)] has-[[aria-invalid=true]]:border-[var(--ds-color-no)] ' +
        '[&_.field-cell]:min-h-16 [&_.field-cell]:rounded-none [&_.field-cell]:border-0 ' +
        '[&>.field+.field_.field-cell]:border-t-[length:var(--ds-line-hair)] [&>.field+.field_.field-cell]:border-t-[var(--ds-color-line-2)] ' +
        // Inside the joined box the focused cell's light is its inset green
        // edge only: the outer ring would lie over the next cell.
        '[&_.field-cell:focus-within]:shadow-[inset_0_0_0_var(--ds-line-rule)_var(--ds-color-accent)] ' +
        '[&_.field-cell_.input]:text-[length:var(--fs-17)]'
      }
    >
      {children}
    </div>
  )
}

/**
 * Show / Hide inside a password cell, at its right:
 * the green word, 15 at 600, a 44 target, its words 24 from the cell's right
 * edge (the cell's 12 and its own 12). The name carries the visible
 * word, so a voice user saying "click Show" reaches it (label in name).
 * Its cell's input leaves room for it (`REVEAL_ROOM`).
 */
export function RevealButton({ shown, onToggle, what = 'password' }: {
  shown: boolean
  onToggle: () => void
  /** Read after Show or Hide: "password", or "passwords" when one press shows two boxes. */
  what?: string
}) {
  return (
    <button
      type="button"
      aria-label={shown ? `Hide ${what}` : `Show ${what}`}
      onClick={onToggle}
      className={
        'absolute top-1/2 right-3 min-h-[var(--ds-size-touch)] -translate-y-1/2 rounded-[var(--ds-radius-s)] border-0 bg-transparent px-3 ' +
        'text-[length:var(--fs-15)] leading-[var(--ds-type-lh-ui)] font-semibold text-[var(--ds-color-accent)] hover:underline hover:underline-offset-4'
      }
    >
      {shown ? 'Hide' : 'Show'}
    </button>
  )
}

/** The room a password input leaves at its right for `RevealButton`. */
export const REVEAL_ROOM = 'pr-20'

/**
 * A quiet text action under a form: the green
 * word at 15/600, flush left, a 44 target, no box ("Forgot password?",
 * "I already have an account"). `self-start` as well as `justify-self-start`:
 * on a phone the form is a flex column, where only `align-self` keeps the
 * target as wide as its words (stretched, a tap beside the words opened it).
 */
export const TEXT_ACTION =
  'min-h-[var(--ds-size-touch)] self-start justify-self-start border-0 bg-transparent p-0 text-left text-[length:var(--fs-15)] leading-[var(--ds-type-lh-ui)] ' +
  'font-semibold text-[var(--ds-color-accent)] underline-offset-4 hover:underline'

/**
 * The phone's thumb room: on a phone the last
 * action sits at the bottom of the screen, at least 32 under the form; at a
 * desk it takes no room.
 */
export function ThumbRoom() {
  return <div aria-hidden="true" className="hidden min-h-8 grow max-[30rem]:block" />
}
