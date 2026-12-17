import { useEffect, useState } from 'react'
import { closestMatch } from './placeMyself'
import type { OfficePlace as Place } from '../lib/types'
import { api } from '../lib/api'
import PlaceOfficeDrawer from '../map/PlaceOfficeDrawer'
import Alert from '../ui/Alert'
import Button from '../ui/Button'

interface Props {
  officeId: number
  officeName: string
}

/**
 * One office's place on its own page, while the clinic's map is on (the read
 * answers 404 otherwise, and this shows nothing). Everyone sees where it
 * stands; those who may change the office's address directly also get the
 * actions: take the Census Bureau's closest match, place it themselves, take
 * it off the map, undo their last change, or keep a place whose address
 * changed.
 */
export default function OfficePlace({ officeId, officeName }: Props) {
  const [place, setPlace] = useState<Place | null>(null)
  const [placing, setPlacing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api.officePlace(officeId).then((p) => { if (live) setPlace(p) }).catch(() => { if (live) setPlace(null) })
    return () => { live = false }
  }, [officeId])

  if (!place) return null

  const act = async (run: () => Promise<Place>) => {
    setBusy(true)
    setError('')
    try {
      setPlace(await run())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The place was not changed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const can = place.can_place
  const undo = place.can_undo && (
    <Button variant="text" disabled={busy} onClick={() => void act(() => api.undoOfficePlace(officeId))}>Undo</Button>
  )
  const myself = can && (
    <Button variant="secondary" icon="map-pin" disabled={busy} onClick={() => setPlacing(true)}>
      {place.point ? 'Move it myself' : 'Place it myself'}
    </Button>
  )

  let line: string
  if (place.point) {
    line = place.source === 'person' ? 'On the map, placed by hand.' : 'On the map.'
  } else if (place.reason_label) {
    line = `Not on the map. ${place.reason_label}.`
  } else {
    line = 'Not on the map yet.'
  }

  return (
    <div className="mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" data-office-place>
      <p className="lbl">Map</p>
      {place.check_place ? (
        <Alert intent="caution" title={place.check_label}>
          {can ? 'Its pin stays where it was placed. Keep it, or place it again.' : 'Its pin stays where it was placed.'}
        </Alert>
      ) : (
        <p className="text-[length:var(--fs-15)]">{line}</p>
      )}
      {place.suggestion && !place.point && (
        <p className="text-[length:var(--fs-15)] text-[var(--ds-color-muted)]">{closestMatch(place.suggestion.address)}</p>
      )}
      {can && (
        <div className="flex flex-wrap items-center gap-2">
          {place.check_place && (
            <Button variant="primary" disabled={busy} onClick={() => void act(() => api.keepOfficePlace(officeId))}>
              Keep this place
            </Button>
          )}
          {place.suggestion && !place.point && (
            <Button variant="primary" disabled={busy}
              onClick={() => void act(() => api.placeOffice(officeId, { use_suggestion: true }))}>
              Use this place
            </Button>
          )}
          {myself}
          {place.point && (
            <Button variant="quiet" disabled={busy} onClick={() => void act(() => api.removeOfficePlace(officeId))}>
              Remove from the map
            </Button>
          )}
          {undo}
        </div>
      )}
      {error && <Alert intent="negative" title="The place was not changed">{error}</Alert>}
      {placing && (
        <PlaceOfficeDrawer
          open
          officeName={officeName}
          place={place}
          onClose={() => setPlacing(false)}
          onSaved={(p) => { setPlace(p); setPlacing(false) }}
        />
      )}
    </div>
  )
}
