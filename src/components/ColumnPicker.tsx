import { useLayoutEffect, useRef, useState } from 'react'
import type { ColumnDef, ColumnKey } from '../lib/columns'
import { PINNED_COLUMN, pickerColumns } from '../lib/columns'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import Popover from '../ui/Popover'
import Tooltip from '../ui/Tooltip'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../ui/controlStyles'

interface Props {
  selected: ColumnKey[]
  onToggle: (key: ColumnKey) => void
  /** The insurance plans the current search is filtered to, so the picker can
   *  offer a plan's answer only while that plan is actually the one matched. */
  activeInsurances: string[]
  /**
   * Draws the trigger as a round glyph button rather than the named one --
   * for a caller with no room for a word. The panel portals out in this mode,
   * so a clipping parent cannot cut it off.
   */
  inHeader?: boolean
}

/**
 * One entry of the picker: the spec's `.opt` (shell.css) -- 42 tall, 12
 * corners, the accent check at 16 in front, the accent wash while it is on.
 * A toggle, so `aria-pressed` carries the state; the check is hidden, not
 * removed, while off, so the labels never shift sideways.
 */
function Option({ col, on, pinned, onToggle }: {
  col: ColumnDef
  on: boolean
  pinned: boolean
  onToggle: (key: ColumnKey) => void
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={pinned}
      data-column={col.key}
      onClick={() => onToggle(col.key)}
      className={
        `${OPT} ${on ? OPT_SELECTED : ''} ` +
        (pinned ? 'cursor-default' : `cursor-pointer ${OPT_HOVER}`) +
        ' transition-colors duration-[var(--t-fast)]'
      }
    >
      <span className={`shrink-0 text-[var(--accent)] ${on ? '' : 'invisible'}`}>
        <Icon name="check" size="md" className="![stroke-width:2.4]" />
      </span>
      <span className="min-w-0 flex-1">
        {col.label}
        {pinned && (
          <small className="block text-[length:var(--fs-12)] text-[var(--muted)]">Always shown</small>
        )}
      </span>
    </button>
  )
}

/**
 * The column picker for "Every office": which facts each office card shows.
 *
 * The spec's pop-over (shell.css `.pop`, `.pop-h`, `.opt`, `.pop-foot`): one
 * list of what a card can show, in the card's own order, the office name
 * pinned (there is always something to open a record from); then, while the
 * search is filtered to insurance plans, one entry per plan. Nothing here
 * widens what a fresh account sees; it only changes what one signed-in
 * account has chosen for itself (`ui_prefs.search_columns`).
 */
export default function ColumnPicker({ selected, onToggle, activeInsurances, inHeader = false }: Props) {
  const [open, setOpen] = useState(false)
  const isSelected = (k: ColumnKey) => k === PINNED_COLUMN || selected.includes(k)
  const { fields, plans } = pickerColumns(activeInsurances)

  const listRef = useRef<HTMLDivElement>(null)
  const [maxHeight, setMaxHeight] = useState<number>()

  /*
   * An open picker list may scroll itself (the one-scrollbar rule's
   * exception), capped to the room between where it actually opens and the
   * bottom of the screen -- above the phone tab bar under 760px wide, where
   * the tab bar would otherwise sit under it. A fixed guess (the old
   * `100dvh - 9rem`) runs the panel off screen once its trigger sits low on
   * a tall "Every office" page; measured at open, and kept in step with a
   * resize or a scroll, since where the trigger sits on the page varies with
   * how far the page is scrolled.
   */
  useLayoutEffect(() => {
    if (!open) return
    const fit = () => {
      const top = listRef.current?.getBoundingClientRect().top
      if (top == null) return
      const bar = window.innerWidth <= 760 ? document.querySelector('.tabbar') : null
      const bottom = bar ? bar.getBoundingClientRect().top : window.innerHeight
      setMaxHeight(Math.max(160, Math.min(608, bottom - top - 12)))
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [open])

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="end"
      ariaLabel="Choose what each office shows"
      className="w-[18.75rem]"
      portal={inHeader}
      trigger={
        inHeader ? (
          /* aria-expanded and aria-haspopup are set here rather than left to
             Popover's clone: the clone lands on the Tooltip, which is not the
             control. */
          <Tooltip content="Choose columns">
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              icon="sliders"
              aria-label="Choose columns"
              aria-expanded={open}
              aria-haspopup="dialog"
              onClick={() => setOpen((o) => !o)}
            />
          </Tooltip>
        ) : (
          <Button size="sm" variant="secondary" icon="sliders" onClick={() => setOpen((o) => !o)}>
            Columns
          </Button>
        )
      }
    >
      <div ref={listRef} style={{ maxHeight }} className="overflow-y-auto overscroll-contain">
        <div className="pop-h">Show on each office</div>
        <div className="grid gap-0.5">
          {fields.map((col) => (
            <Option
              key={col.key}
              col={col}
              on={isSelected(col.key)}
              pinned={col.key === PINNED_COLUMN}
              onToggle={onToggle}
            />
          ))}
        </div>
        {plans.length > 0 ? (
          <>
            <div className="pop-h mt-1 border-t border-[var(--line)]">Insurance plans</div>
            <div className="grid gap-0.5">
              {plans.map((col) => (
                <Option key={col.key} col={col} on={isSelected(col.key)} pinned={false} onToggle={onToggle} />
              ))}
            </div>
          </>
        ) : (
          <p className="pop-foot">Pick an insurance plan in the search to show each office’s answer for it.</p>
        )}
      </div>
    </Popover>
  )
}
