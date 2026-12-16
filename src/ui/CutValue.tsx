import { useLayoutEffect, useRef } from 'react'
import { fitWholeWords } from '../lib/wholeWords'
import WholeWords from './WholeWords'

/**
 * A filter segment's value that is cut at the last whole word with "…"
 * ("Physical Medicine…") instead of mid-word ("Physical Medi…"), the same cut
 * the Tags value uses (`lib/wholeWords`). The full text stays in the title
 * and in the segment button's accessible name. `title` says something other
 * than `text` on hover: a short form's long form ("Cardiology +2" -> the list).
 */
export default function CutValue({ text, title }: { text: string; title?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    fitWholeWords(el)
    const ro = new ResizeObserver(() => fitWholeWords(el))
    ro.observe(el)
    return () => ro.disconnect()
  }, [text])
  return (
    <span ref={ref} className="block truncate" title={title ?? text}>
      <WholeWords text={text} />
    </span>
  )
}
