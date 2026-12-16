import type { ButtonHTMLAttributes } from 'react'

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'type'> {
  /** What the switch controls, in words ("“How do I…?” links"). */
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  /** The words for each state; On and Off unless the setting reads better another way. */
  onWord?: string
  offWord?: string
}

/**
 * The design standard's switch (`.sw` in controls.css): a square track with a
 * square thumb and its word, On or Off, so the state is never said by
 * position or colour alone. Never a pill. A real button with role="switch",
 * so it takes Space and Enter and reads as a switch (with its state) to a
 * screen reader; the visible word is for the eye and is hidden from the
 * accessible name, so the state is not read twice.
 */
export default function Switch({
  label,
  checked,
  onChange,
  onWord = 'On',
  offWord = 'Off',
  className = '',
  disabled,
  ...props
}: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`sw ${className}`}
      onClick={() => onChange(!checked)}
      {...props}
    >
      <span className="track" aria-hidden="true" />
      <span>{label}</span>
      <span className="sw-w" aria-hidden="true">{checked ? onWord : offWord}</span>
    </button>
  )
}
