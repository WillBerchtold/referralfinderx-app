import { useId } from 'react'
import type { AgeBand } from '../../lib/types'
import { AGE_BAND_LABEL } from '../../lib/savedFilters'
import SegmentedControl from '../../ui/SegmentedControl'
import Button from '../../ui/Button'
import { OPT, OPT_HOVER, OPT_SELECTED } from '../../ui/controlStyles'
import { FilterSegment, OptCheck } from '../../components/FiltersSection'
import Glyph from './glyphs'
import type { AgeQuery, AgeUnit } from './age'

interface Props {
  ageText: string
  ageUnit: AgeUnit
  ageBand: AgeBand | null
  /** The age in force (after the box's pause), or null. */
  ageQuery: AgeQuery | null
  /** The box's plain-words refusal, or ''. */
  refusal: string
  onType: (value: string) => void
  onUnit: (unit: AgeUnit) => void
  onBand: (band: AgeBand) => void
  onClear: () => void
}

const BANDS: AgeBand[] = ['child', 'adult']

/** A quick choice as the segment shows it. The label above it already says
 *  "Patient's age", and "Adult (18 and over)" would be cut short beside the
 *  clear button on a 1280 screen; the picker, the name a screen reader hears
 *  and the saved-search words keep the full choice. */
const BAND_SHOWN: Record<AgeBand, string> = { child: 'Under 18', adult: '18 and over' }

/**
 * The filter bar's last segment: a number box with a years or months switch, then the two quick
 * choices, Child and Adult. The box and a choice exclude each other -- typing
 * lets go of the choice, and a choice empties the box. The design's `.age-row`:
 * a 42 box, 90 wide, beside the unit switch, 6 in, 10 below.
 */
export default function AgePicker({ ageText, ageUnit, ageBand, ageQuery, refusal, onType, onUnit, onBand, onClear }: Props) {
  const refusalId = useId()
  const value = ageQuery?.label ?? (refusal ? 'Check the age' : 'Any age')
  const set = Boolean(ageQuery || ageText.trim())
  return (
    <FilterSegment
      id="age"
      label="Patient's age"
      icon={<Glyph name="person" />}
      value={value}
      shown={ageBand && ageQuery ? BAND_SHOWN[ageBand] : undefined}
      set={set}
      align="end"
      onClear={onClear}
      sheetFit
    >
      {(close) => (
        <>
          <div className="pop-h">Patient&rsquo;s age</div>
          <div className="flex flex-wrap items-center gap-2 px-1.5 pt-1.5 pb-2.5">
            <input
              className="input !min-h-[2.625rem] !w-[5.625rem] focus-visible:!outline-none aria-[invalid=true]:border-[var(--no)]"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Age"
              value={ageText}
              onChange={(e) => onType(e.target.value)}
              aria-label="Patient's age"
              aria-invalid={refusal ? true : undefined}
              aria-describedby={refusal ? refusalId : undefined}
            />
            <SegmentedControl
              ariaLabel="Age unit"
              options={[{ value: 'years', label: 'years' }, { value: 'months', label: 'months' }]}
              value={ageUnit}
              onChange={(v) => onUnit(v as AgeUnit)}
            />
            {refusal && (
              <p id={refusalId} role="alert" className="basis-full px-0.5 text-[length:var(--fs-13)] text-[var(--no)]">
                {refusal}
              </p>
            )}
          </div>
          {BANDS.map((band) => {
            const on = ageBand === band
            return (
              <button
                key={band}
                type="button"
                aria-pressed={on}
                onClick={() => { onBand(band); if (!on) close() }}
                className={`${OPT} ${OPT_HOVER} ${on ? OPT_SELECTED : ''}`}
              >
                <OptCheck on={on} />
                {AGE_BAND_LABEL[band]}
              </button>
            )
          })}
          <div className="mt-1 flex items-center justify-between border-t border-[var(--line)] pt-2 pr-2 pb-0.5 pl-3">
            <span className="hint">Whole years, or months under 3</span>
            <Button
              variant="ghost"
              aria-label="Clear Patient's age"
              disabled={!set && !ageBand}
              onClick={() => { onClear(); close() }}
            >
              Clear
            </Button>
          </div>
        </>
      )}
    </FilterSegment>
  )
}
