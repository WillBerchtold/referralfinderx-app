import { useEffect, useRef, useState } from 'react'

/** How long the "Copied" stamp rests before it fades (1.5 s, plus its 320 ms press). */
const STAMP_SHOWN_MS = 1500 + 320

/**
 * The "Copied" stamp (design standard, motion "stamp": a small stamp presses
 * onto the fax line, rests 1.5 s, then fades): pressed once per copy that
 * landed. Under reduced motion it shows and goes with no movement.
 */
export function useStamp(): [number, () => void] {
  const [n, setN] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const press = () => {
    clearTimeout(timer.current)
    setN((k) => k + 1)
    timer.current = setTimeout(() => setN(0), STAMP_SHOWN_MS)
  }
  return [n, press]
}
