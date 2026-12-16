import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import Icon, { type IconName } from './Icon'

export interface SegmentOption {
  value: string
  label: string
  icon?: IconName
}

type Size = 'sm' | 'md'

interface Props {
  options: readonly SegmentOption[]
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  size?: Size
  /**
   * Fills the container, the segments sharing the width between them. For a
   * control that is one row of a panel rather than one item in a toolbar --
   * the appearance and navigation switches in the account menu, where a
   * shrink-to-fit group would leave a ragged edge down the card.
   */
  fullWidth?: boolean
  className?: string
}

/* The design standard's segmented control (`.seg` in controls.css): a square
   hairline box at radius 6, each segment 32 tall, 12 in, the 14 size at 500 in
   the muted ink. The chosen one is ink on the page's colour, bold: it says
   "chosen" by weight and tone, not tone alone. `.seg button` draws the rest.
   sm is the one tighter seg the standard draws: 11 in instead of 12 (`.seg.sm`).
   No smaller height or type -- the standard has none. */
const SEGMENT_BASE = 'focus-inset inline-flex items-center justify-center gap-1.5 whitespace-nowrap'

export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = false,
  className = '',
}: Props) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  // With nothing chosen yet, the first segment holds the group's tab stop,
  // as a native radio set does; otherwise no segment could be reached by Tab.
  const hasChoice = options.some((option) => option.value === value)

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index === last ? 0 : index + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index === 0 ? last : index - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next < 0) return

    e.preventDefault()
    const target = options[next].value
    onChange(target)
    refs.current[target]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`seg ${size === 'sm' ? 'sm' : ''} ${fullWidth ? 'flex w-full' : ''} ${className}`}
    >
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[option.value] = el
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            /* One tab stop for the group, arrows to choose within it -- the
               same contract a native radio set has. */
            tabIndex={selected || (!hasChoice && index === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`${SEGMENT_BASE} ${fullWidth ? 'min-w-0 flex-1' : ''}`}
          >
            {option.icon && <Icon name={option.icon} size="sm" />}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
