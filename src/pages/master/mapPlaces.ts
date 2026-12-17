import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import type { MapPlaces } from '../../lib/types'

/** How often the page asks again while offices are still being placed. */
export const POLL_MS = 4000
/** How often it asks while the address service is down or asked to wait (the server retries on its own). */
export const SLOW_POLL_MS = 30000

/** The one sentence beside the switch: what is sent, and to whom. */
export const SENT_SENTENCE =
  'When the map is on, the street addresses of your offices are sent to the U.S. Census Bureau to place them on the map. Office and doctor names are not sent.'

export const count = (n: number) => n.toLocaleString('en-US')
export const offices = (n: number) => `${count(n)} ${n === 1 ? 'office' : 'offices'}`

/** "212 of 230 offices are on the map" (or "1 of 1 office is"). */
export function placedSentence(p: Pick<MapPlaces, 'placed' | 'offices'>): string {
  if (p.offices === 0) return 'Your directory has no offices yet.'
  return `${count(p.placed)} of ${offices(p.offices)} ${p.offices === 1 ? 'is' : 'are'} on the map.`
}

export function retryWords(iso: string | null): string {
  if (!iso) return 'It tries again on its own.'
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return 'It tries again on its own.'
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `It tries again on its own at ${time}.`
}

/** The switch, its sentence, the progress and the count. Shared by Master settings and the spreadsheet's done page. */
export function useMapPlaces() {
  const [data, setData] = useState<MapPlaces | null>(null)
  const [error, setError] = useState('')
  const alive = useRef(true)
  const load = useCallback(async () => {
    try {
      const next = await api.mapPlaces()
      if (alive.current) {
        setData(next)
        setError('')
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'The map’s state did not load.')
    }
  }, [])
  useEffect(() => {
    alive.current = true
    // oxlint-disable-next-line react/set-state-in-effect -- the first read; load() sets state only after the fetch
    void load()
    return () => {
      alive.current = false
    }
  }, [load])
  // While offices are being placed, ask again; slower while the service is down (the server waits anyway).
  const placing = !!data && data.lookups_on && data.lookups_allowed && data.waiting > 0
  const slow = !!data?.problem
  useEffect(() => {
    if (!placing) return
    const timer = window.setTimeout(() => void load(), slow ? SLOW_POLL_MS : POLL_MS)
    return () => window.clearTimeout(timer)
  }, [placing, slow, data, load])
  return { data, setData, error, placing }
}
