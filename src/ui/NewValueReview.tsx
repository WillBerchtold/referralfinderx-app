import type { ReactNode } from 'react'
import type { NewValue } from '../lib/types'
import { spellCount } from '../lib/history'
import Alert from './Alert'
import Select from './Select'
import Icon from './Icon'
import { NEW_KIND_LABEL } from './newValueKinds'


/**
 * The values a pending request would add to the directory, with a way to
 * correct each one before approving.
 *
 * Approving is what adds a new specialty -- there is no list to add it to
 * first -- so this is the only moment a typo can be caught before it becomes
 * a permanent option in everyone's filter list. Correcting one value must not
 * bounce the whole request, so each row is corrected in place and the office
 * still goes through.
 *
 * Each value is one row in a well inside the caution notice -- the kind as a
 * label, the value in the ink (struck through once corrected, with the
 * correction in the "yes" green beside it), then the choice. Nothing here is wider than its
 * column: the select fills the row up to 22rem and the words wrap.
 */
export default function NewValueReview({
  values, remap, onRemap, renderPick,
}: {
  values: NewValue[]
  /** field → corrected value. Absent means "accept as submitted". */
  remap: Record<string, string>
  onRemap: (field: string, corrected: string) => void
  /** A row's own correction control in place of the select
   *  (the review queue's Town picker for a new town); undefined keeps the select. */
  renderPick?: (value: NewValue) => ReactNode | undefined
}) {
  if (values.length === 0) return null

  return (
    <Alert
      intent="caution"
      title={`Adds ${spellCount(values.length)} new ${values.length === 1 ? 'name' : 'names'} to the directory`}
    >
      <p className="mb-3">
        Approving adds {values.length === 1 ? 'it' : 'them'} to the lists everyone picks from. If one is a
        typo, pick the existing name instead: the office still goes through, with your fix.
      </p>
      <ul className="grid gap-2.5">
        {values.map((v) => {
          const corrected = remap[v.field]
          return (
            <li
              key={`${v.field}-${v.value}`}
              className="min-w-0 rounded-[var(--ds-radius-s)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-3"
              data-new-value={v.kind}
            >
              <p className="lbl !text-[length:var(--fs-13)]">{NEW_KIND_LABEL[v.kind]}</p>
              <p className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-[length:var(--fs-15)]">
                <span className={corrected ? 'struck [overflow-wrap:anywhere]' : 'font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]'}>
                  “{v.value}”
                </span>
                {corrected && (
                  <>
                    <Icon name="chevron-right" size="sm" className="text-[var(--ds-color-muted)]" />
                    <span className="font-semibold text-[var(--ds-color-ok)] [overflow-wrap:anywhere]">{corrected}</span>
                  </>
                )}
              </p>

              {v.also_pending > 0 && (
                // Two requests introducing the same value can otherwise be
                // resolved inconsistently -- one corrected, one not -- which
                // creates the near-duplicate this review exists to prevent.
                <p className="mt-1.5 flex items-start gap-1.5 text-[length:var(--fs-13)] text-[var(--ds-color-warn)]">
                  <Icon name="clock" size="sm" className="mt-0.5 flex-none" />
                  <span className="numeric">
                    {spellCount(v.also_pending)} other waiting suggestion{v.also_pending === 1 ? '' : 's'} also
                    add{v.also_pending === 1 ? 's' : ''} this. Decide {v.also_pending === 1 ? 'both' : 'them all'} the same way.
                  </span>
                </p>
              )}

              {renderPick?.(v) !== undefined ? (
                <div className="mt-2 min-w-0 max-w-[22rem]">{renderPick(v)}</div>
              ) : v.suggestions.length > 0 ? (
                <Select
                  size="sm"
                  className="mt-2 w-full max-w-[22rem]"
                  value={corrected ?? ''}
                  onChange={(e) => onRemap(v.field, e.target.value)}
                  aria-label={`Correct “${v.value}”`}
                >
                  <option value="">Add “{v.value}” as new</option>
                  {v.suggestions.map((s) => (
                    <option key={s.value} value={s.value}>
                      Use “{s.value}” instead ({Math.round(s.similarity * 100)}% alike)
                    </option>
                  ))}
                </Select>
              ) : (
                <p className="hint mt-1.5">Nothing like it is on the list yet.</p>
              )}
            </li>
          )
        })}
      </ul>
    </Alert>
  )
}
