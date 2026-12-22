import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Button from './Button'
import Checkbox from './Checkbox'
import Chip from './Chip'
import Field from './Field'
import Input from './Input'
import { MenuItem, MenuRule } from './Popover'
import SearchSelect from './SearchSelect'
import SegmentedControl from './SegmentedControl'
import Select from './Select'
import {
  AgeRangeValidationError,
  buildCustomRange,
  describeCustomPreview,
  formatAgeRange,
  joinRanges,
  validateRanges,
  type CheckedRange,
  type AgeUnit,
  type Range,
} from '../lib/ages'

/**
 * The one age-range control, used in the new-office wizard, the
 * update-request form and the bulk edit. This file holds only the
 * standalone control; each page wires it in.
 *
 * One row is one stored range, `{minAgeMonths, underAgeMonths, tagId?}`:
 * `tagId` absent or `null` is the whole-office (untagged) set; a `tagId` is
 * one program's set. Sets never overlap each other; only rows within the
 * same set are checked against one another (no overlaps within one set; two
 * programs may overlap).
 */

export interface AgeRangeRow {
  minAgeMonths: number
  underAgeMonths: number | null
  tagId?: string | null
  /**
   * Denormalized program name, for the chip's label (a program row's chip
   * carries its program name). The API serializer
   * already knows the tag's name; resolving `tagId` -> name here would only
   * duplicate that lookup.
   */
  programName?: string | null
}

export interface ProgramOption {
  id: string
  name: string
}

export interface AgeRangeEditorProps {
  ranges: AgeRangeRow[]
  /** Called with the full replacement list on every add or remove. A remove
   * never sends the "Clear all ages" flag, even when it empties the list
   * -- that is `onClearAll`'s job, exclusively. */
  onChange: (ranges: AgeRangeRow[]) => void
  /** The separate "Clear all ages" action: empties the list and
   * stamps the office-wide marker even when there were no office-wide rows
   * to begin with -- the caller sends `age_ranges: []` with
   * `age_ranges_cleared: true`, never through `onChange`. */
  onClearAll: () => void
  /** Orders the preset list: any specialty whose name
   * contains "Pediatric" (case-insensitive) leads with the child presets. */
  specialty?: string | null
  /** Several specialties; pediatric when any name
   * holds "Pediatric". Preferred over `specialty` when both are given. */
  specialties?: string[]
  /** The organization's tags for "one program", already ordered with this
   * office's own chain (office, place, practice, group, people) first. */
  programOptions?: ProgramOption[]
  /** Accepted for the callers that still pass it; no longer read. The
   * screen no longer names the office's Pedi mark, so the "Clear all ages"
   * line about it is gone. */
  readThroughPediMark?: boolean
  /** True in the shared directory (`kind = core`): every write is refused there
   * so the control shows the current
   * rows read-only and hides Add/Clear. */
  disabled?: boolean
  className?: string
}

interface Preset {
  key: string
  label: string
  range: Range
  /** All ages' own one-line hint ("Only if the office sees newborns through
   * older adults."). */
  hint?: string
}

const PRESET_CHILDREN_UNDER_18: Preset = { key: 'children-under-18', label: 'Children under 18', range: [0, 216] }
const PRESET_BIRTH_THROUGH_21: Preset = { key: 'birth-through-21', label: 'Birth through 21', range: [0, 264] }
const PRESET_ALL_AGES: Preset = {
  key: 'all-ages',
  label: 'All ages',
  range: [0, null],
  hint: 'Only if the office sees newborns through older adults.',
}
const PRESET_ADULTS_18_OVER: Preset = { key: 'adults-18-over', label: 'Adults 18 and over', range: [216, null] }
const PRESET_ADULTS_65_OVER: Preset = { key: 'adults-65-over', label: 'Adults 65 and over', range: [780, null] }

// The pediatric order leads with the child presets; the other order leads
// with All ages, so a family practice is never led to "Children under 18".
// "Birth through 18" is not offered -- age 18 is an adult age, and the broad ranges are
// Children under 18 and Adults 18 and over, which join into All ages. A
// stored (0, 228) still reads "Birth through 18" and still saves.
const PRESETS_PEDIATRIC: Preset[] = [
  PRESET_CHILDREN_UNDER_18,
  PRESET_BIRTH_THROUGH_21,
  PRESET_ALL_AGES,
  PRESET_ADULTS_18_OVER,
  PRESET_ADULTS_65_OVER,
]
const PRESETS_OTHER: Preset[] = [
  PRESET_ALL_AGES,
  PRESET_ADULTS_18_OVER,
  PRESET_ADULTS_65_OVER,
  PRESET_CHILDREN_UNDER_18,
  PRESET_BIRTH_THROUGH_21,
]

function presetsFor(specialty: string | null | undefined, specialties?: string[]): Preset[] {
  const names = specialties ?? (specialty ? [specialty] : [])
  return names.some((n) => /pediatric/i.test(n)) ? PRESETS_PEDIATRIC : PRESETS_OTHER
}

function chipLabel(row: AgeRangeRow): string {
  const base = formatAgeRange(row.minAgeMonths, row.underAgeMonths)
  return row.programName ? `${base} (${row.programName})` : base
}

/** Whole digits only; empty reads as "nothing typed" rather than 0. */
function parseWholeNumber(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  // "1.5" or "-1" is not a whole number: refused at "Use this", so the
  // preview never reads a value that Add would then refuse.
  if (!Number.isInteger(n) || n < 0) return null
  return n
}

type Step = 'scope' | 'program' | 'menu' | 'custom' | 'confirm'

/**
 * The rows an "Add" would save, with the new
 * range joined into any range of the same set it touches or overlaps --
 * Children under 18 added to Adults 18 and over is one row, All ages, the
 * same row the server stores. Throws `AgeRangeValidationError` when the
 * joined list still breaks a rule (more than 4 ranges).
 */
function joinedRows(
  ranges: AgeRangeRow[],
  range: Range,
  tagId: string | null,
  programName: string | null,
): AgeRangeRow[] {
  const added: AgeRangeRow = { minAgeMonths: range[0], underAgeMonths: range[1], tagId, programName }
  const candidate = [...ranges, added]
  const joined = joinRanges(
    candidate.map((r) => ({ minAgeMonths: r.minAgeMonths, underAgeMonths: r.underAgeMonths, tagId: r.tagId ?? null })),
  )
  validateRanges(joined.map(([m, u, t]) => ({ minAgeMonths: m, underAgeMonths: u, tagId: t })))
  // Nothing joined: the rows go back exactly as they were, plus the new one.
  if (joined.length === candidate.length) return candidate
  const nameOf = (t: string | number | null): string | null =>
    t === null ? null : (candidate.find((r) => (r.tagId ?? null) === t)?.programName ?? null)
  return joined.map(([m, u, t]: CheckedRange) => ({
    minAgeMonths: m,
    underAgeMonths: u,
    tagId: t === null ? null : String(t),
    programName: nameOf(t),
  }))
}

/** The joined range the new one became part of, for the "Reads as" line --
 * or the new range itself when the list would not save. */
function joinedPreview(ranges: AgeRangeRow[], range: Range, tagId: string | null): Range {
  try {
    const rows = joinedRows(ranges, range, tagId, null)
    const hit = rows.find(
      (r) =>
        (r.tagId ?? null) === tagId &&
        r.minAgeMonths <= range[0] &&
        (r.underAgeMonths === null || (range[1] !== null && range[1] <= r.underAgeMonths)),
    )
    return hit ? [hit.minAgeMonths, hit.underAgeMonths] : range
  } catch {
    return range
  }
}

/* The add steps and the clear question sit in the column as one solid card
   (the standard's panel: the surface inside the hairline, radius 6, no
   shade): never wider than the form, and never past a phone's edge. */
const PANEL =
  'mt-2.5 w-full max-w-[22rem] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] ' +
  'p-2.5 outline-none'

interface Pending {
  range: Range
  hint?: string
  /** Whether this candidate came from a preset/suggestion (goes "Back" to
   * the menu) or from Custom (goes "Back" to the Custom fields). */
  fromMenu: boolean
}

export default function AgeRangeEditor({
  ranges,
  onChange,
  onClearAll,
  specialty = null,
  specialties,
  programOptions = [],
  disabled = false,
  className = '',
}: AgeRangeEditorProps) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('scope')
  const [scope, setScope] = useState<'whole' | 'program' | ''>('')
  const [programId, setProgramId] = useState<string | null>(null)
  const [customFrom, setCustomFrom] = useState('')
  const [customFromUnit, setCustomFromUnit] = useState<AgeUnit>('years')
  const [customThrough, setCustomThrough] = useState('')
  const [customThroughUnit, setCustomThroughUnit] = useState<AgeUnit>('years')
  const [customAndUp, setCustomAndUp] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const panelId = useId()
  const addId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  // Opening moves focus into the steps, so the keyboard lands where the
  // choice is; Escape (below) hands it back to "Add ages".
  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true })
  }, [open])

  const presets = presetsFor(specialty, specialties)

  function resetForm() {
    setStep('scope')
    setScope('')
    setProgramId(null)
    setCustomFrom('')
    setCustomFromUnit('years')
    setCustomThrough('')
    setCustomThroughUnit('years')
    setCustomAndUp(false)
    setPending(null)
    setError(null)
  }

  function handleOpenAdd() {
    resetForm()
    setOpen(true)
  }

  function handleCloseAdd() {
    setOpen(false)
    resetForm()
  }

  function onPanelKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Escape') return
    // Kept inside the editor: the drawer around it must not close too.
    e.stopPropagation()
    handleCloseAdd()
    document.getElementById(addId)?.focus()
  }

  function chooseScope(next: 'whole' | 'program') {
    setError(null)
    setScope(next)
    setStep(next === 'whole' ? 'menu' : 'program')
  }

  function chooseProgram(id: string) {
    setError(null)
    setProgramId(id)
    setStep('menu')
  }

  function pickPreset(preset: Preset) {
    setError(null)
    setPending({ range: preset.range, hint: preset.hint, fromMenu: true })
    setStep('confirm')
  }

  function goCustom() {
    setError(null)
    setStep('custom')
  }

  function submitCustom() {
    const from = parseWholeNumber(customFrom)
    if (from === null) {
      setError('Enter the age as a whole number.')
      return
    }
    let through: number | null = null
    if (!customAndUp) {
      through = parseWholeNumber(customThrough)
      if (through === null) {
        setError('Enter the age as a whole number.')
        return
      }
    }
    setError(null)
    setPending({ range: buildCustomRange(from, customFromUnit, through, customThroughUnit), fromMenu: false })
    setStep('confirm')
  }

  function confirmAdd() {
    if (!pending) return
    const tagId = scope === 'program' ? programId : null
    const programName = scope === 'program' ? (programOptions.find((p) => p.id === programId)?.name ?? null) : null
    let next: AgeRangeRow[]
    try {
      // Touching and overlapping ranges in the same set join, then the
      // strict rules run on the joined list.
      next = joinedRows(ranges, pending.range, tagId, programName)
    } catch (e) {
      setError(e instanceof AgeRangeValidationError ? e.message : 'That age range is not valid.')
      return
    }
    onChange(next)
    handleCloseAdd()
  }

  function removeRange(index: number) {
    // Never sends the "Clear all ages" flag, even when this empties the
    // list.
    onChange(ranges.filter((_, i) => i !== index))
  }

  function confirmClearAll() {
    setClearConfirmOpen(false)
    onClearAll()
  }

  // The preview reads the range as it will be saved: joined with any range
  // of the same set it touches.
  const previewRange = pending ? joinedPreview(ranges, pending.range, scope === 'program' ? programId : null) : null
  const previewText = previewRange ? describeCustomPreview(previewRange[0], previewRange[1]) : ''
  // All ages, chosen or reached by a join (Children under 18 plus Adults 18
  // and over): its own hint, and not the "outside these ages" line, which
  // says nothing for All ages.
  const previewAllAges = previewRange !== null && previewRange[0] === 0 && previewRange[1] === null
  const previewHint = previewAllAges ? PRESET_ALL_AGES.hint : pending?.hint
  // The chips read youngest first (the order the server returns after a
  // reload), whatever order they were added in. Display only: each chip
  // still removes its own row.
  const chipOrder = ranges
    .map((row, index) => ({ row, index }))
    .sort((a, b) =>
      a.row.minAgeMonths - b.row.minAgeMonths ||
      (a.row.underAgeMonths ?? Infinity) - (b.row.underAgeMonths ?? Infinity) ||
      Number(a.row.tagId != null) - Number(b.row.tagId != null) ||
      a.index - b.index,
    )
  const selectedProgramName = programId ? (programOptions.find((p) => p.id === programId)?.name ?? '') : ''

  return (
    <div className={`min-w-0 ${className}`}>
      {/* Every child a list item: a chip's remove button straight under the
          list is a child a list may not have (WCAG 1.3.1). */}
      <div className="flex flex-wrap gap-1.5" role="list" aria-label="Ages seen">
        {ranges.length === 0 && <p className="hint" role="listitem">Ages not recorded</p>}
        {chipOrder.map(({ row, index: i }) => (
          <span
            key={`${row.tagId ?? 'office'}-${row.minAgeMonths}-${String(row.underAgeMonths)}-${i}`}
            role="listitem"
            className="flex min-w-0 max-w-full"
          >
            <Chip label={chipLabel(row)} onRemove={disabled ? undefined : () => removeRange(i)}>
              {chipLabel(row)}
            </Chip>
          </span>
        ))}
      </div>

      {!disabled && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button
            id={addId}
            type="button"
            icon="plus"
            size="sm"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => (open ? handleCloseAdd() : handleOpenAdd())}
          >
            Add ages
          </Button>
          {!clearConfirmOpen && (
            <Button variant="ghost" size="sm" onClick={() => setClearConfirmOpen(true)}>
              Clear all ages
            </Button>
          )}
        </div>
      )}

      {/* The add steps open in the column, under the buttons, rather than as
          a floating card: a card pinned to the button ran past the screen's
          edge on a phone, and inside a drawer it made the drawer's body
          scroll sideways. In the column it is never wider than the form. */}
      {!disabled && open && (
        <div
          id={panelId}
          ref={panelRef}
          role="group"
          aria-label="Add ages"
          tabIndex={-1}
          onKeyDown={onPanelKeyDown}
          className={PANEL}
        >
          {step === 'scope' && (
            <div className="flex flex-col gap-2">
              <p className="lbl">Whole office or one program?</p>
              <SegmentedControl
                ariaLabel="Whole office or one program?"
                fullWidth
                options={[
                  { value: 'whole', label: 'Whole office' },
                  { value: 'program', label: 'One program' },
                ]}
                value={scope}
                onChange={(v) => chooseScope(v as 'whole' | 'program')}
              />
            </div>
          )}

          {step === 'program' && (
            <div className="flex flex-col gap-2">
              <p className="lbl">Program</p>
              <SearchSelect
                placeholder="Search programs…"
                ariaLabel="Program"
                multiple={false}
                options={programOptions.map((p) => p.name)}
                value={selectedProgramName ? [selectedProgramName] : []}
                onChange={(vals) => {
                  const found = programOptions.find((p) => p.name === vals[0])
                  if (found) chooseProgram(found.id)
                }}
              />
              <p className="hint">Pick the program, or choose Whole office.</p>
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setStep('scope')}>
                Back
              </Button>
            </div>
          )}

          {step === 'menu' && (
            <div className="flex flex-col">
              {presets.map((preset) => (
                <MenuItem key={preset.key} onClick={() => pickPreset(preset)}>
                  {preset.label}
                </MenuItem>
              ))}
              <MenuItem onClick={goCustom}>Custom</MenuItem>
              <MenuRule />
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => setStep(scope === 'program' ? 'program' : 'scope')}
              >
                Back
              </Button>
            </div>
          )}

          {step === 'custom' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] items-start gap-2">
                <Field label="From">
                  {(f) => (
                    <Input {...f} type="number" min={0} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                  )}
                </Field>
                <Field label="Unit">
                  {(f) => (
                    <Select
                      {...f}
                      value={customFromUnit}
                      onChange={(e) => setCustomFromUnit(e.target.value as AgeUnit)}
                      aria-label="From, unit"
                    >
                      <option value="years">years</option>
                      <option value="months">months</option>
                    </Select>
                  )}
                </Field>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] items-start gap-2">
                <Field label="Through">
                  {(f) => (
                    <Input
                      {...f}
                      type="number"
                      min={0}
                      value={customThrough}
                      disabled={customAndUp}
                      onChange={(e) => setCustomThrough(e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Unit">
                  {(f) => (
                    <Select
                      {...f}
                      value={customThroughUnit}
                      disabled={customAndUp}
                      onChange={(e) => setCustomThroughUnit(e.target.value as AgeUnit)}
                      aria-label="Through, unit"
                    >
                      <option value="years">years</option>
                      <option value="months">months</option>
                    </Select>
                  )}
                </Field>
              </div>
              <Checkbox
                label="and up (no upper limit)"
                checked={customAndUp}
                onChange={(e) => setCustomAndUp(e.target.checked)}
              />
              {error && (
                <p role="alert" className="error-line">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="ghost" size="sm" onClick={() => setStep('menu')}>
                  Back
                </Button>
                <Button size="sm" onClick={submitCustom}>
                  Use this
                </Button>
              </div>
            </div>
          )}

          {step === 'confirm' && pending && (
            <div className="flex flex-col gap-2">
              <p className="text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)]">Reads as: {previewText}</p>
              {scope === 'whole' && !previewAllAges && (
                <p className="hint">Patients outside these ages will not find this office in search.</p>
              )}
              {previewHint && <p className="hint">{previewHint}</p>}
              {error && (
                <p role="alert" className="error-line">
                  {error}
                </p>
              )}
              <div className="mt-1 flex flex-wrap justify-between gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setError(null)
                    setStep(pending.fromMenu ? 'menu' : 'custom')
                    setPending(null)
                  }}
                >
                  Back
                </Button>
                <Button size="sm" variant="primary" onClick={confirmAdd}>
                  Add
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {!disabled && clearConfirmOpen && (
        <div className={`${PANEL} flex flex-col gap-2.5`}>
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
            Clear all ages? The office will read &ldquo;Ages not recorded&rdquo;.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" onClick={confirmClearAll}>
              Clear all ages
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setClearConfirmOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
