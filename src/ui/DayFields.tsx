import { useId, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { MONTHS_LONG, readDay } from '../lib/dates'
import Button from './Button'
import Select from './Select'

/**
 * A day typed in the app's one order, day first: three label-inside cells, Day /
 * Month / Year (dates are day-first everywhere). It replaces
 * the browser's `<input type="date">`, which draws itself in the browser's
 * locale -- "09/16/2026" for most of us -- right above the echo that said
 * "16 Sep 2026".
 *
 * The value is the machine form, `YYYY-MM-DD` or '' (what the API takes and
 * what `max` is compared against); the boxes are only how a person says it.
 * `onChange(value, problem)` reports both: a whole real day not after `max`
 * gives (value, null); nothing chosen gives ('', null); a half-chosen day, a
 * day that is not on the calendar ("31 Feb") or one after `max` gives ('',
 * words) so the caller can hold the submit.
 *
 * The words are said here, under the lists. A half-chosen day is the one
 * problem that is only a person halfway through picking, so its message waits:
 * it shows once focus has left the group, or when the caller sets `reveal`
 * (the person pressed submit). A day that is not on the calendar, or not yet
 * come, shows at once: all three lists are chosen, so nothing is mid-pick.
 * The words under the lists are
 * `.dmy-read`: 13 px, muted, 6 px under the group (the group's grid gap), the
 * width of the box so Clear stays at the box's right edge, beside the field it
 * clears. A `Clear` text button empties all three while any is set. It is as
 * tall as the 18 px read line (its 24 px hit area is drawn outside the line)
 * and sits on that line with the words (the caller's `echo`, or the problem),
 * so a pick adds one line, not two.
 *
 * The three lists are always three columns, at every width, joined in one
 * box (`.dmy` in controls.css): the 1.5 px `form` edge round the group, a
 * hairline between the cells, the green edge and ring on focus. Each cell is
 * a form cell: its label (Day, Month, Year) on top and the value
 * under it, so the labels are still there once a day is chosen (a label is
 * never only a placeholder). The columns are 72, 1.4fr and 96, the cell is the
 * field height, the month is spelled out and only Month has a chevron. From
 * 1024 up the box is no wider than 360 px, while the words under it (the
 * half-chosen message, the echo) take the form's width, so the message does
 * not wrap and strand a word. In a group under 20rem (a phone) the insets step
 * down, and again at the largest text, so every word still shows in full
 * (text is never cut); that is the container query in `.dmy`.
 */

interface Props {
  /** `YYYY-MM-DD`, or '' for no day. Read once, when the fields appear. */
  value: string
  /** The latest day allowed, `YYYY-MM-DD`: today for most days; a year ahead
   *  for the day an office closes (a scheduled closure). */
  max: string
  /** The words for a day after `max`, when `max` is not today. */
  afterMax?: string
  /** How far back the Year list reaches. */
  years?: number
  onChange: (value: string, problem: string | null) => void
  /** Names the group for a screen reader ("Closing day"). */
  labelledBy: string
  /** The id of the `echo` element, so every box reads the chosen day. */
  describedBy?: string
  /** The line that says the chosen day back (a hint); shown beside Clear. */
  echo?: ReactNode
  /** Set by the caller when the person presses submit: say a half-chosen day now. */
  reveal?: boolean
}

function split(ymd: string): { d: string; m: string; y: string } {
  const hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  return hit ? { y: String(Number(hit[1])), m: String(Number(hit[2])), d: String(Number(hit[3])) } : { d: '', m: '', y: '' }
}

export default function DayFields({ value, max, afterMax, years = 30, onChange, labelledBy, describedBy, echo, reveal = false }: Props) {
  const [parts, setParts] = useState(() => split(value))
  // Focus has left the group at least once since the last Clear.
  const [left, setLeft] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const thisYear = Number(max.slice(0, 4))

  const apply = (merged: typeof parts) => {
    setParts(merged)
    const read = readDay(merged.d, merged.m, merged.y, max, afterMax)
    setProblem(read.problem)
    onChange(read.value, read.problem)
  }
  const set = (next: Partial<typeof parts>) => apply({ ...parts, ...next })

  const anySet = Boolean(parts.d || parts.m || parts.y)
  const half = anySet && !(parts.d && parts.m && parts.y)
  const showProblem = problem !== null && (!half || left || reveal)

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
    // Leaving with nothing chosen is not a half-chosen day: the message is for
    // someone who started and stopped, so it must not be armed by a Tab
    // through three empty lists (or by Clear, then Reason) and spring on the
    // next pick.
    if (parts.d || parts.m || parts.y) setLeft(true)
  }

  const clear = () => {
    setLeft(false)
    apply({ d: '', m: '', y: '' })
    // The Clear button is about to go; keep the keyboard where it was.
    box.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
  }

  const days = Array.from({ length: 31 }, (_, i) => i + 1)
  const yearList = Array.from({ length: years + 1 }, (_, i) => thisYear - i)
  const problemId = `${id}-problem`
  const described = [showProblem ? problemId : null, describedBy].filter(Boolean).join(' ') || undefined

  return (
    <>
      <div
        ref={box}
        role="group"
        aria-labelledby={labelledBy}
        className="grid grid-cols-[minmax(0,1fr)] gap-1.5"
        data-day-fields
        onBlur={onBlur}
      >
        <div className="dmy">
          <label className="dmy-cell">
            <span className="fl" aria-hidden="true">Day</span>
            <Select
              id={`${id}-day`}
              aria-label="Day"
              aria-describedby={described}
              invalid={showProblem}
              chevron={false}
              value={parts.d}
              onChange={(e) => set({ d: e.target.value })}
            >
              <option value="">Pick</option>
              {days.map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </Select>
          </label>
          <label className="dmy-cell sel">
            <span className="fl" aria-hidden="true">Month</span>
            <Select
              id={`${id}-month`}
              aria-label="Month"
              aria-describedby={described}
              invalid={showProblem}
              value={parts.m}
              onChange={(e) => set({ m: e.target.value })}
            >
              <option value="">Pick</option>
              {MONTHS_LONG.map((name, i) => <option key={name} value={String(i + 1)}>{name}</option>)}
            </Select>
          </label>
          <label className="dmy-cell">
            <span className="fl" aria-hidden="true">Year</span>
            <Select
              id={`${id}-year`}
              aria-label="Year"
              aria-describedby={described}
              invalid={showProblem}
              chevron={false}
              value={parts.y}
              onChange={(e) => set({ y: e.target.value })}
            >
              <option value="">Pick</option>
              {yearList.map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </Select>
          </label>
        </div>
        {anySet && (
          <div className="dmy-read flex w-full max-w-[360px] items-start justify-between gap-2" data-testid="day-fields-read">
            <div className="min-w-0">
              {showProblem
                ? <span id={problemId} className="text-[var(--ds-color-no)]" role="alert" data-testid="close-date-problem">{problem}</span>
                : echo}
            </div>
            <Button type="button" variant="quiet" size="sm" className="hit-24 !h-[18px] !min-h-0 !py-0 !text-[length:var(--fs-13)] -mr-[var(--ds-space-1)] shrink-0" onClick={clear}>Clear</Button>
          </div>
        )}
      </div>
    </>
  )
}
