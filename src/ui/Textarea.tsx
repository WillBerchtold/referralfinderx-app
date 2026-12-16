import type { TextareaHTMLAttributes } from 'react'

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
}

/* The same box as Input (`.input`), drawn as the standard's note box: 84 tall
   at rest (`.input-area`), 12 in, the 14 size. Height is a floor, not a fixed
   `h-`: the box grows with what is typed (field-sizing), so it does not
   become a second scroller on the page, and it never fights the resize
   handle -- resize-y only, because horizontal resizing breaks the
   surrounding grid. Lines wrap, so it never scrolls sideways either. */
export default function Textarea({ invalid = false, className = '', ...props }: Props) {
  return (
    <textarea
      className={`input input-area ${className}`}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
}
