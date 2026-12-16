import type { ButtonHTMLAttributes } from 'react'
import Icon, { type IconName } from './Icon'

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-solid' | 'ghost' | 'quiet' | 'text'
type Size = 'sm' | 'md' | 'lg'

/**
 * The buttons (`.btn` in src/styles/controls.css): radius 6,
 * 40 tall, 16 in, the 15 size at 600. `primary` is the green plate -- one per
 * view, named for its action ("Mark verified", "Copy fax"), flat at rest and
 * lit only on hover and focus; `secondary` is the solid surface inside the
 * hairline; `text` is the green word (Undo); `quiet` (and its older name,
 * `ghost`) is the muted word alone. `danger` says what it does in the
 * declined ink on the surface -- never a red block -- and `danger-solid` is
 * the signed second press (see ConfirmButton): the same button with a heavier
 * edge and a bolder word. Hover lifts a button by a pixel; a press scales it
 * to .98. Transforms only, so nothing re-lays out, and the reduced-motion rule
 * stills all of it.
 */
const VARIANTS: Record<Variant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  danger: 'btn-danger',
  'danger-solid': 'btn-danger btn-danger-solid',
  ghost: 'btn-ghost',
  quiet: 'btn-quiet',
  text: 'btn-text',
}

/**
 * md is the plain `.btn`. sm is its small button (32 tall, the 14 size:
 * the dashboard's "Needs you today" action, a popover's footer). lg is the
 * phone-tap height (48, the 16 size) without the block button's full width.
 * A quiet or text button keeps its tighter inset at every size. On a phone
 * (under 30rem) every button is a 44 target, and every primary, at every
 * size, is 48 (one rule in controls.css).
 */
const SIZES: Record<Size, string> = {
  sm: 'btn-sm',
  md: '',
  lg: 'btn-lg',
}

/**
 * Icon-only buttons are the square `.iconbtn` (40, or 32 for sm):
 * the ink glyph with no box, a surface wash on hover. A secondary icon button
 * is `boxed` (the surface and the hairline), for one that stands alone. A
 * quiet or text one stays bare. The plates (primary, danger-solid) stay
 * plates, squared.
 */
const ICON_ONLY: Record<Size, string> = {
  sm: 'iconbtn sm',
  md: 'iconbtn',
  lg: 'iconbtn size-12',
}
const ICON_ONLY_PLATE: Record<Size, string> = {
  sm: 'w-8 px-0',
  md: 'w-10 px-0',
  lg: 'w-12 px-0',
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: IconName
  iconEnd?: IconName
  /**
   * The busy state: three dots before the label, and the control disabled, so
   * a slow request can't be double-submitted. The label stays, so the button
   * keeps its width; pass `busyLabel` ("Saving…") to say what is happening.
   * The dots are the only loop a button has.
   */
  loading?: boolean
  /** What a busy button says instead of its label ("Saving…", "Sending…"). */
  busyLabel?: string
  /**
   * Square, no label. Callers must pass `aria-label`. With `icon`, that icon is
   * the glyph and children are not drawn; without one, children are the glyph.
   */
  iconOnly?: boolean
}

export default function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconEnd,
  loading = false,
  busyLabel,
  iconOnly = false,
  className = '',
  children,
  disabled,
  ...props
}: Props) {
  // A button's glyph is 17 (`.btn .ico`); the small button
  // keeps the app's small step (14).
  const plate = variant === 'primary' || variant === 'danger-solid'
  // The square icon button draws its glyph at 20 (15 when small): `.iconbtn .ico`.
  const iconProps =
    iconOnly && !plate
      ? ({ size: size === 'sm' ? 'sm' : 'md', px: size === 'sm' ? 15 : 20 } as const)
      : size === 'sm'
        ? ({ size: 'sm' } as const)
        : ({ size: 'md', px: 17 } as const)

  let shape: string
  if (iconOnly && !plate) {
    shape =
      `${ICON_ONLY[size]} ` +
      (variant === 'secondary' || variant === 'danger' ? 'boxed ' : '') +
      (variant === 'danger' ? 'text-[var(--ds-color-no)]' : '')
  } else {
    shape =
      `btn ${VARIANTS[variant]} ` +
      SIZES[size] +
      (iconOnly ? ` ${ICON_ONLY_PLATE[size]}` : '')
  }

  // `.btn[disabled]` dims to 45%. A busy control is disabled too, but must not
  // read as unavailable: the dots and the words stay at full strength.
  const busy = loading ? 'opacity-100 cursor-progress' : ''

  const content = loading ? (
    <>
      <span className="busy" aria-hidden="true"><i /><i /><i /></span>
      {/* An icon-only button has no room for words: they stay in the
          accessible name while visually gone. */}
      {iconOnly ? <span className="sr-only">{busyLabel ?? children}</span> : (busyLabel ?? children)}
    </>
  ) : (
    <>
      {icon && <Icon name={icon} {...iconProps} />}
      {/* An icon-only button with no `icon` draws its children as the
          glyph (the bell and its count); with an `icon`, the icon is the
          glyph and the label is aria-label's job. */}
      {(!iconOnly || !icon) && children}
      {iconEnd && <Icon name={iconEnd} {...iconProps} />}
    </>
  )

  return (
    <button
      className={`${shape} ${busy} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {content}
    </button>
  )
}
