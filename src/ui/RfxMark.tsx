import { sitePath } from '../lib/site'
/**
 * The ReferralFinderX mark, in both faces.
 *
 * The mark keeps its colors, so one image cannot serve both themes: the dark
 * theme wears the white figure (/rfx-mark.svg), the light theme and print the
 * dark-ink figure (/rfx-mark-on-light.svg). Both are rendered and the theme
 * tokens `--mark-on-dark` / `--mark-on-light` (src/styles/base.css, print in
 * src/index.css) hide the one that does not belong, via `img.rfx-mark--on-*`
 * in src/styles/shell.css. `display: none` also takes the hidden one out of
 * the accessibility tree, so the name is announced once.
 *
 * The boot screens (index.html and ui/BootScreen.tsx) spell the same pair out
 * by hand, because index.html cannot use a component.
 */
export default function RfxMark({
  alt = '',
  className = '',
  size,
}: {
  /** Empty when the name stands beside the mark. */
  alt?: string
  className?: string
  size?: number
}) {
  const cls = className ? ` ${className}` : ''
  return (
    <>
      <img
        className={`rfx-mark rfx-mark--on-dark${cls}`}
        src={sitePath('/rfx-mark.svg')}
        alt={alt}
        width={size}
        height={size}
      />
      <img
        className={`rfx-mark rfx-mark--on-light${cls}`}
        src={sitePath('/rfx-mark-on-light.svg')}
        alt={alt}
        width={size}
        height={size}
      />
    </>
  )
}
