import { useState, type ReactNode } from 'react'
import type { ComboOption } from '../ui/SearchSelect'
import Popover from '../ui/Popover'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../ui/controlStyles'

export interface SentenceOperator {
  value: string
  label: string
  multiple: boolean
}

/** One of the search's pickers (a segment of the filter bar). */
export interface SentenceField {
  key: string
  /** 'Specialty' -- the segment's label and the picker's accessible name. */
  label: string
  /** operators[0] is the single-value default; any `multiple` makes it a
   *  pick-several picker. */
  operators: SentenceOperator[]
  options: ComboOption[]
  /** The picker's search box: "Type a specialty". */
  placeholder: string
  values: string[]
  onChange: (values: string[]) => void
  /** The segment's glyph, beside its label. */
  icon?: ReactNode
  /** A first "Any" row that clears the field ("Any", "Anywhere"); also what
   *  the segment reads while nothing is picked. */
  any?: string
  /** The foot line beside Clear: "Pick one", "Pick one or more". */
  hint?: string
  /**
   * The picker's own content, in place of the default `FieldPicker`. `close` shuts the segment's popover.
   */
  picker?: (close: () => void) => ReactNode
  /**
   * A wider pop-over for this field only (the Tags picker), so names read in full. The panel still
   * keeps inside the viewport.
   */
  wide?: boolean
  /** The segment's value, replacing the joined option labels. */
  valueNode?: ReactNode
  /** The value is cut at the last whole word ("Physical Medicine…"), not mid-word. */
  wholeWord?: boolean
  /** Choices the typed words mean under another name ("counselor"), with a short reason where the word is not a name. */
  meant?: (typed: string) => readonly { value: string; why?: string }[]
}

/** One criterion in force, for the page's own bookkeeping (Clear all, the
 *  live count). Not drawn as a chip: each filter shows its value in its own
 *  segment of the bar. */
export interface FilterClause {
  /** Matches a field's `key` when the criterion is one of the bar's fields. */
  key: string
  field: string
  operator?: string
  values?: string[]
  builderField?: string
  /** Takes this one criterion off. A field's segment calls it from its round
   *  clear button, so it must do what the picker's "Any" does. */
  onRemove: () => void
}

/* The design standard's checkbox: a plain 18 box with the 1.5 form edge and 2 corners, the word
   beside it at 15 in full ink. Ticked, the edge turns green and a green tick
   shows -- never a filled box, never a pill. Only the tick's opacity moves
   (the tap time); the hover tone appears with no transition. Styles in
   compact.css (`.ff-chk`, `.ff-box`). */
function CheckBox({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={on ? 'ff-box ff-on' : 'ff-box'}>
      <svg className="ico" viewBox="0 0 24 24" focusable="false">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    </span>
  )
}

export interface ChipMenuOption {
  value: string
  label: string
  /** A second, smaller line under the label. */
  hint?: string
}

interface ToggleChipProps {
  pressed: boolean
  onToggle: () => void
  children: ReactNode
  /**
   * A small menu at the chip's end: the ways the toggle can apply (Taking
   * new patients: "Taking" / "Taking or not recorded"). Choosing one also
   * turns the chip on.
   */
  menu?: {
    ariaLabel: string
    title: string
    options: ChipMenuOption[]
    value: string
    onChange: (value: string) => void
  }
}

/**
 * A yes/no filter under the form's cells: the standard's checkbox, with
 * `aria-pressed` carrying the state. With `menu`, a small chevron after its
 * word opens the choice of how it applies.
 */
export function ToggleChip({ pressed, onToggle, children, menu }: ToggleChipProps) {
  const [open, setOpen] = useState(false)
  if (!menu) {
    return (
      <button type="button" aria-pressed={pressed} onClick={onToggle} className="ff-chk focus-inset">
        <CheckBox on={pressed} />
        <span className="ff-chk-t">{children}</span>
      </button>
    )
  }
  return (
    <span className="ff-chkm" data-chip-menu>
      <button type="button" aria-pressed={pressed} onClick={onToggle} className="ff-chk focus-inset">
        <CheckBox on={pressed} />
        <span className="ff-chk-t">{children}</span>
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={menu.ariaLabel}
        className="w-[min(18.75rem,calc(100vw-2rem))]"
        trigger={
          <button
            type="button"
            aria-label={menu.ariaLabel}
            data-chip-menu-trigger
            onClick={() => setOpen((o) => !o)}
            className="ff-chk-dd focus-inset"
          >
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
            </svg>
          </button>
        }
      >
        <div className="pop-h">{menu.title}</div>
        {menu.options.map((o) => {
          const chosen = pressed && o.value === menu.value
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={chosen}
              onClick={() => { menu.onChange(o.value); setOpen(false) }}
              className={`${OPT} ${OPT_HOVER} ${chosen ? OPT_SELECTED : ''}`}
            >
              <svg
                className={`ico !size-4 ![stroke-width:2.4] text-[var(--accent)] ${chosen ? '' : 'invisible'}`}
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              <span className="min-w-0">
                {o.label}
                {o.hint && (
                  <small className="block text-[length:var(--fs-12)] text-[var(--muted)]">{o.hint}</small>
                )}
              </span>
            </button>
          )
        })}
      </Popover>
    </span>
  )
}

interface Props {
  /** The toggle chips, in order. */
  children: ReactNode
}

/** The checkbox row's own group: the toggles, read left to right (one to a
 *  line on a phone, compact.css `.ff-tgl`). */
export default function FilterChips({ children }: Props) {
  return (
    <div role="group" aria-label="More filters" className="ff-tgl">
      {children}
    </div>
  )
}
