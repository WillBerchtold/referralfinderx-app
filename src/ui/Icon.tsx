import sprite from '../assets/icons.svg?raw'

export type IconName =
  | 'alert-triangle' | 'arrow-down' | 'arrow-up' | 'bell' | 'bookmark' | 'building' | 'calendar'
  | 'chart' | 'chart-line' | 'chat' | 'check' | 'check-circle' | 'chevron-down' | 'chevron-left'
  | 'chevron-right' | 'chevron-up' | 'chevrons-up-down' | 'clipboard-check' | 'clipboard-list'
  | 'clock' | 'cog' | 'copy' | 'download' | 'external-link' | 'file-text' | 'filter'
  | 'eye' | 'fax' | 'flag' | 'gauge' | 'hand' | 'help' | 'history' | 'lock'
  | 'info-circle' | 'layout-rows' | 'life-buoy' | 'log-out' | 'mail' | 'map-pin' | 'menu' | 'minus'
  | 'more-horizontal' | 'note' | 'panel-left' | 'pencil' | 'phone' | 'plus' | 'refresh' | 'reply'
  | 'search' | 'send' | 'settings' | 'shield' | 'sliders' | 'spinner' | 'swap' | 'ticket' | 'trash'
  | 'updates' | 'user' | 'user-plus' | 'users' | 'x' | 'x-circle'

/**
 * sm, md, lg and xl are `.icon--*` in src/index.css (`--icon-sm` ... `--icon-xl`,
 * 14, 16, 18 and 24 px; the stroke is 1.75). A size change belongs in a
 * `--icon-*` step, not in this file; `px` draws 17 (a button or menu glyph)
 * and 13 (the check box tick). The sprite holds every glyph named in
 * `IconName`, including bookmark, eye, fax, flag, help and lock.
 */
type Size = 'sm' | 'md' | 'lg' | 'xl'

/**
 * Mounted once, at the top of the tree. Inlining the sprite rather than
 * referencing `/icons.svg#id` avoids an extra request, a first-paint icon
 * flash, and the cross-document `currentColor` inconsistencies older Safari
 * has with external `<use>`.
 */
export function IconSprite() {
  return <div hidden aria-hidden="true" dangerouslySetInnerHTML={{ __html: sprite }} />
}

interface Props {
  name: IconName
  size?: Size
  className?: string
  /**
   * An exact size in px where a glyph needs one the scale does not have
   * (the button and menu glyph at 17, the check box tick at 13). It wins over
   * `size`; the stroke is the shared one, set by the caller's class if it
   * differs.
   */
  px?: number
  /**
   * Only for an icon that carries meaning no adjacent text repeats. The default
   * is decorative -- an icon beside a label, or inside a button that already
   * has an aria-label, must stay hidden so screen readers don't announce it
   * twice. This is the contract the emoji nav had no way to express.
   */
  title?: string
}

export default function Icon({ name, size = 'md', className = '', px, title }: Props) {
  return (
    <svg
      className={`icon icon--${size} ${className}`}
      style={px ? { width: px, height: px } : undefined}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <use href={`#i-${name}`} />
    </svg>
  )
}
