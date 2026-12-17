import { useCallback, useState } from 'react'
import type { OfficePlace as Place } from '../lib/types'
import { api } from '../lib/api'
import PlaceOfficeDrawer from '../map/PlaceOfficeDrawer'

/** "Closest match: 630 W 5th St, Los Angeles, CA 90013". */
export const closestMatch = (address: string) => `Closest match: ${address}`

/**
 * Opens "Place it myself" for any office by id: reads its place first (where
 * the map opens), then shows the drawer. `onDone` runs after a save.
 */
export function usePlaceMyself(onDone: () => void) {
  const [target, setTarget] = useState<{ name: string; place: Place } | null>(null)
  const [error, setError] = useState('')
  const open = useCallback(async (officeId: number, name: string) => {
    setError('')
    try {
      setTarget({ name, place: await api.officePlace(officeId) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The office’s place did not load.')
    }
  }, [])
  const drawer = target && (
    <PlaceOfficeDrawer
      open
      officeName={target.name}
      place={target.place}
      onClose={() => setTarget(null)}
      onSaved={() => { setTarget(null); onDone() }}
    />
  )
  return { open, drawer, error }
}
