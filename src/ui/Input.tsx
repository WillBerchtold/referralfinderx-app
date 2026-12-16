import type { InputHTMLAttributes } from 'react'
import Icon, { type IconName } from './Icon'

type Size = 'sm' | 'md'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  icon?: IconName
  invalid?: boolean
  size?: Size
}

/**
 * The design standard's field (`.input` in src/styles/controls.css): the
 * surface inside the 1.5 px `form` edge at radius 6, and on focus the green
 * edge and a soft green ring (the focused element's light, one of the two
 * things that glow). md is 48 tall, sm 40 (the picker's search box and the
 * ticket number box). Inside a `Field` the box belongs to the form cell and
 * this gives up its own edge, fill and height.
 *
 * The leading icon's room is a class (`input-icon`), not a utility, so the
 * cell can take it back; the icon sits in the muted ink, as the placeholder
 * does.
 */
export default function Input({ icon, invalid = false, size = 'md', className = '', ...props }: Props) {
  const control = (
    <input
      className={`input ${size === 'sm' ? 'input-sm' : ''} ${icon ? 'input-icon' : ''} ${className}`}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )

  if (!icon) return control

  return (
    <span className="relative block">
      {control}
      {/* Colour is set on the wrapper, not on <Icon>: `.icon { color: inherit }`
          is unlayered CSS and outranks any Tailwind text-* utility. */}
      <span className={`in-ico ${size === 'sm' ? 'sm' : ''}`}>
        <Icon name={icon} size={size === 'sm' ? 'sm' : 'md'} />
      </span>
    </span>
  )
}
