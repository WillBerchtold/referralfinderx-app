import { useEffect, useRef } from 'react'
import type { InputHTMLAttributes } from 'react'
import Icon from './Icon'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: string
  /**
   * Mixed state for a "select all" that only covers part of the list. It has no
   * HTML attribute -- it exists solely as a DOM property -- so it's applied via
   * a ref below.
   */
  indeterminate?: boolean
}

/**
 * The native input stays in the tree with `appearance-none` and is styled
 * directly (`.chk-box input` in controls.css), instead of the usual sr-only
 * input plus a fake box. That keeps the focus light, the disabled cursor and
 * the click target on the real control rather than reconstructing each with
 * peer- variants.
 *
 * The design standard's check box (`.chk`): 18 square at radius 2, a strong
 * line of one and a half, on the surface. Ticking draws the 13 tick and the
 * edge in green; the box is never filled. Part ticked is a short green bar.
 */
export default function Checkbox({
  label,
  indeterminate = false,
  className = '',
  disabled,
  ...props
}: Props) {
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])

  return (
    /* min-height 32 keeps the target above 24 (SC 2.5.8) while the box stays
       18, and the whole label is clickable, not just the box. */
    <label className={`chk ${className}`}>
      <span className="chk-box">
        <input ref={ref} type="checkbox" disabled={disabled} {...props} />
        {/* The tick sits after the input, so `input:checked ~ .ico-tick`
            reaches it. `.icon` is unlayered and beats layered sizes, hence the
            exact 13 px of the standard's tick and the important stroke of 3. */}
        <Icon name={indeterminate ? 'minus' : 'check'} size="sm" px={13} className="ico-tick !stroke-3" />
      </span>
      <span>{label}</span>
    </label>
  )
}
