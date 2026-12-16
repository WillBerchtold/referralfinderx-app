/**
 * The field: `.input` in src/styles/controls.css. Shared here so Input, Select
 * and Textarea cannot drift apart.
 *
 * `.input` lives in the components layer, so the utilities below win over it:
 *   - the global focus ring in index.css is unlayered and would otherwise draw
 *     a second ring around the field's own focus edge, so it is switched off
 *     (important, which is the only way a layered rule beats an unlayered one);
 *   - aria-invalid turns the line to the declined ink.
 */
export const CONTROL_BASE =
  'input text-left text-[var(--ds-color-ink)] focus-visible:!outline-none ' +
  'aria-[invalid=true]:border-[var(--ds-color-no)] ' +
  'disabled:opacity-45 disabled:cursor-not-allowed'

/**
 * The float (overlays.css `.pop-surface`): the opaque surface, the large
 * shadow, the 2 px green rule on top and a 6 corner at the foot. Every
 * floating panel -- a picker's list, a menu, the tour's card -- wears it, so
 * there is one overlay language. It brings its own opaque ground, so nothing
 * behind an open panel reads through it. No glass, no blur.
 *
 * `POP_SURFACE_GLASS` is the old name for the same class, kept so the tour's
 * card (components/Tutorial.tsx) keeps compiling until it imports the new
 * name.
 */
export const POP_SURFACE = 'pop-surface'
export const POP_SURFACE_GLASS = POP_SURFACE

/**
 * A pop-over's entrance (a list unfold): opacity, a 6 drop and a
 * short vertical open from the top edge over --ds-motion-base, from
 * @starting-style so nothing is measured or re-laid out. Opacity and
 * transforms only. The reduced-motion rule in base.css turns it off.
 */
export const POP_ENTER =
  'origin-top transition-[opacity,translate,scale] duration-[var(--ds-motion-base)] ease-[var(--ds-ease-out)] ' +
  'starting:opacity-0 starting:-translate-y-1.5 starting:scale-y-[.94]'

/**
 * One row of a pop-over list (overlays.css `.opt`): 40 tall, 16 across, the
 * 15 size in full ink; 48 on a phone. `OPT_HOVER` is the hover tone (the
 * surface step) with the 3 px nudge of the row's content; `OPT_ACTIVE` is the
 * same tone on the row the keyboard cursor is on (a row that says
 * `data-active="true"` wears it without the class); `OPT_SELECTED` is the
 * chosen row: bold, its green tick is the caller's.
 */
export const OPT = 'opt focus-inset'
export const OPT_ACTIVE = 'opt-active'
export const OPT_HOVER = 'opt-hover'
export const OPT_SELECTED = 'opt-selected'
