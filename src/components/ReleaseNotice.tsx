import { useEffect, useRef } from 'react'
import { useToast } from '../ui/Toast'
import { ownEntry, pageWasReloaded, watchRelease } from '../lib/releaseWatch'

interface Props {
  /** On only in a production build; tests turn it on by hand. */
  enabled?: boolean
  /** The running page's entry script; read from the page when not given. */
  own?: string | null
  fetchImpl?: typeof fetch
  /** What "Reload" does; the real page reloads itself. */
  reload?: () => void
  /**
   * This load was a reload: check at once. If the reload was answered with an
   * old edge copy of the page, the notice simply stays. Read from the page's
   * navigation timing when not given.
   */
  reloaded?: boolean
}

/**
 * Tells a tab that was opened before a release that a newer app is out,
 * with one button to reload. One standing notice, shown once; closing it hides
 * it for this tab only (nothing is stored). Draws nothing itself.
 */
export default function ReleaseNotice({
  enabled = import.meta.env.PROD,
  own,
  fetchImpl,
  reload = () => window.location.reload(),
  reloaded,
}: Props) {
  const { toast } = useToast()
  const shown = useRef(false)
  const reloadRef = useRef(reload)
  useEffect(() => {
    reloadRef.current = reload
  }, [reload])

  useEffect(() => {
    if (!enabled || shown.current) return
    const entry = own === undefined ? ownEntry(document) : own
    if (!entry) return
    const root = document.documentElement
    const announce = () => {
      if (shown.current) return
      shown.current = true
      toast({
        intent: 'info',
        // One line: the button beside the words says what to do, so no
        // sentence under it repeats the word.
        title: 'A new version is ready',
        action: { label: 'Reload', onClick: () => reloadRef.current() },
        persistent: true,
        dedupeKey: 'release',
      })
    }
    // While the tour runs (`data-touring` on <html>) both toast regions are
    // hidden, and a notice inserted into a hidden live region is never read
    // out; showing it later does not read it either. So a 'new' found during
    // the tour waits and is added when the tour ends.
    let waiting: MutationObserver | null = null
    const stop = watchRelease({
      own: entry,
      fetchImpl,
      checkNow: reloaded ?? pageWasReloaded(window),
      onNew: () => {
        if (shown.current) return
        if (!root.hasAttribute('data-touring')) {
          announce()
          return
        }
        waiting = new MutationObserver(() => {
          if (root.hasAttribute('data-touring')) return
          waiting?.disconnect()
          waiting = null
          announce()
        })
        waiting.observe(root, { attributes: true, attributeFilter: ['data-touring'] })
      },
    })
    return () => {
      stop()
      waiting?.disconnect()
    }
  }, [enabled, own, fetchImpl, reloaded, toast])

  return null
}
