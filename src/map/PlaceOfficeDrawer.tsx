import { Suspense, lazy, useState } from 'react'
import type { OfficePlace } from '../lib/types'
import { api } from '../lib/api'
import { useSettings } from '../lib/useSettings'
import { mapTilesUrl } from './config'
import { webglSupported } from './webgl'
import type { Spot } from './nudge'
import Alert from '../ui/Alert'
import Button from '../ui/Button'
import Drawer from '../ui/Drawer'
import Skeleton from '../ui/Skeleton'

// The engine and its style load only when a person opens this drawer (src/map/lazy.test.ts).
const PlacePinPanel = lazy(() => import('./PlacePinPanel'))

export const HOW_TO = 'Click the map where the office is, or drag the pin. With the map selected, the arrow keys move the pin; Shift moves it further.'

/** Where the map opens, in words, for the line under a map with no streets. */
function opensAt(place: OfficePlace): string {
  if (place.point) return 'It opens at the office’s pin.'
  if (place.suggestion) return 'It opens at the Census Bureau’s closest match.'
  if (place.start?.near === 'town') return 'It opens at the middle of the office’s town.'
  return 'It opens on the whole country.'
}

interface Props {
  open: boolean
  officeName: string
  place: OfficePlace
  onClose: () => void
  onSaved: (place: OfficePlace) => void
}

/**
 * "Place it myself": the app's own map, opened at the office's street when the
 * Census Bureau knows one, else its town's center, else the country. The
 * person clicks, drags or uses the arrow keys, then saves; the place is theirs
 * (`source` "person") and no later run moves it. With no street map set up on
 * the server it still works, on plain ground, and says so.
 */
export default function PlaceOfficeDrawer({ open, officeName, place, onClose, onSaved }: Props) {
  const { theme } = useSettings()
  const tilesUrl = mapTilesUrl()
  const [drawable] = useState(() => webglSupported())
  const [failed, setFailed] = useState(false)
  const [pin, setPin] = useState<Spot | null>(
    place.point ?? (place.start?.near === 'street' ? { lat: place.start.lat, lon: place.start.lon } : null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    if (!pin) return
    setBusy(true)
    setError('')
    try {
      onSaved(await api.placeOffice(place.office_id, { lat: pin.lat, lon: pin.lon }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The place was not saved. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const canDraw = drawable && !failed
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Place it on the map"
      subtitle={officeName}
      footer={
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon="map-pin" disabled={!pin || busy || !canDraw} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save this place'}
          </Button>
          <Button variant="quiet" onClick={onClose}>Not now</Button>
        </div>
      }
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 text-[length:var(--fs-15)]">
        {canDraw && <p className="text-pretty text-[var(--ds-color-muted)]">{HOW_TO}</p>}
        {canDraw && !tilesUrl && (
          <Alert intent="info" title="No street map is set up on this server">
            {`The pin sits on plain ground. ${opensAt(place)} Place it as near as you can.`}
          </Alert>
        )}
        {!canDraw && (
          <Alert intent="negative" title="This browser cannot draw the map">
            Try another browser, or use the Census Bureau’s closest match if one is offered.
          </Alert>
        )}
        {canDraw && (
          <Suspense fallback={<Skeleton rows={4} />}>
            <PlacePinPanel
              theme={theme}
              tilesUrl={tilesUrl}
              start={place.point ? { ...place.point, near: 'street' } : place.start}
              pin={pin}
              onPin={setPin}
              onFail={() => setFailed(true)}
              label={`Map to place ${officeName}. ${HOW_TO}`}
            />
          </Suspense>
        )}
        <p role="status" aria-live="polite" className="byline">
          {pin ? `The pin is at ${pin.lat.toFixed(5)}, ${pin.lon.toFixed(5)}.` : 'No pin yet.'}
        </p>
        {error && <Alert intent="negative" title="The place was not saved">{error}</Alert>}
      </div>
    </Drawer>
  )
}
