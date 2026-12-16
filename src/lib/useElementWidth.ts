import { useEffect, useState, type RefObject } from 'react'

/**
 * The rendered width of an element in CSS pixels, kept current by a
 * ResizeObserver. 0 until it has been measured, and always 0 where there is
 * no ResizeObserver (jsdom): a caller treats 0 as "unknown" and draws its
 * default size. Used by the hand-drawn SVG charts, which switch to a viewBox
 * in real pixels on a phone so their figures and dates stay readable instead
 * of shrinking with the picture.
 */
export function useElementWidth(ref: RefObject<Element | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      setWidth((prev) => (prev === w ? prev : w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return width
}

/**
 * The width of the drawing's viewBox. The spec's box is `wide` units wide and
 * scales with its container; when the container is narrower than that (a
 * phone), the viewBox is the container's own pixel width so 1 unit is 1 px
 * and a 12-unit label really is 12 px.
 */
export function chartWidth(measured: number, wide: number): number {
  return measured > 0 && measured < wide ? measured : wide
}
