import { useEffect } from 'react'
import { claimFirstBoot } from './bootClock'

/**
 * Rendered once at the app root. Its effect runs after the page's first React
 * commit, so a BootScreen in that first render has already counted its wait
 * from the start of the page; every screen after it, a BootScreen included,
 * counts from its own mount (ui/bootClock.ts, GD28).
 */
export default function FirstBootClaim() {
  useEffect(() => {
    claimFirstBoot()
  }, [])
  return null
}
