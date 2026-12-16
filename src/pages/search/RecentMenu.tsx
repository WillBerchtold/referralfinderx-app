import { useState } from 'react'
import type { RecentFilterCombo } from '../../lib/useSettings'
import Popover from '../../ui/Popover'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../../ui/controlStyles'
import { OptCheck, POP_WIDTH } from '../../components/FiltersSection'
import Glyph from './glyphs'
import { comboParts } from './summary'

interface Props {
  combos: RecentFilterCombo[]
  /** Whether a combination is the search on screen now (its row is checked). */
  isCurrent: (combo: RecentFilterCombo) => boolean
  onApply: (combo: RecentFilterCombo) => void
}

/** The title row's secondary button (the spec's `.btn-secondary` with a
 *  trailing muted chevron). Its width is the page's (compact.css
 *  `.cr-tools`): on a phone Recent and Saved show as their icons. */
export const FINDER_BUTTON =
  'btn btn-secondary [&_.chev]:!size-3.5 [&_.chev]:text-[var(--muted)]'

/**
 * Recent: the last five distinct searches actually run, on this
 * computer only -- an undo for an accidental navigation. Each row reads as
 * the search it was: its specialty (or name) first, the rest under it.
 */
export default function RecentMenu({ combos, isCurrent, onApply }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-w-0">
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        align="end"
        ariaLabel="Recent searches"
        className={POP_WIDTH}
        trigger={
          <button type="button" className={FINDER_BUTTON} data-search-tool="recent" onClick={() => setOpen((o) => !o)}>
            <Glyph name="history" />
            Recent
            <Glyph name="chev" className="chev" />
          </button>
        }
      >
        <div className="pop-h">Recent searches<span>last 5 on this computer</span></div>
        {combos.length === 0 ? (
          <p className="px-3 pt-1 pb-2.5 text-[length:var(--fs-14)] text-[var(--muted)]">
            Searches you run show here, newest first.
          </p>
        ) : (
          combos.map((c, i) => {
            const [title, ...rest] = comboParts(c)
            const on = isCurrent(c)
            return (
              <button
                key={i}
                type="button"
                aria-pressed={on}
                onClick={() => { onApply(c); setOpen(false) }}
                className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''}`}
              >
                <OptCheck on={on} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{title ?? 'Every office'}</span>
                  {rest.length > 0 && (
                    <small className="block truncate text-[length:var(--fs-12)] text-[var(--muted)]">{rest.join(' · ')}</small>
                  )}
                </span>
              </button>
            )
          })
        )}
      </Popover>
    </div>
  )
}
