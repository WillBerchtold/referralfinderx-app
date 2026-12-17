import { useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { SENT_SENTENCE, count, offices, placedSentence, retryWords, useMapPlaces } from './mapPlaces'
import { AuthContext } from '../../auth/authContext'
import { closestMatch, usePlaceMyself } from '../placeMyself'
import type { MapPlaceOffice } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import ListRows from '../../ui/ListRows'
import Panel from '../../ui/Panel'
import Skeleton from '../../ui/Skeleton'
import Switch from '../../ui/Switch'

interface SectionProps {
  /** On the spreadsheet's done page the offices not placed are a link to Master settings, not a list. */
  compact?: boolean
}

export function MapSwitchSection({ compact = false }: SectionProps) {
  const { data, setData, error, placing } = useMapPlaces()
  const auth = useContext(AuthContext)
  const [busy, setBusy] = useState(false)
  const [switchError, setSwitchError] = useState('')
  const [rowBusy, setRowBusy] = useState<number | null>(null)
  const [rowError, setRowError] = useState('')
  const reload = () => { void api.mapPlaces().then(setData).catch(() => undefined) }
  const myself = usePlaceMyself(reload)

  const rowAct = async (id: number, run: () => Promise<unknown>) => {
    setRowBusy(id)
    setRowError('')
    try {
      await run()
      reload()
    } catch (e) {
      setRowError(e instanceof Error ? e.message : 'The place was not changed. Try again.')
    } finally {
      setRowBusy(null)
    }
  }

  const turn = async (on: boolean) => {
    setBusy(true)
    setSwitchError('')
    try {
      setData(await api.mapSwitch(on))
      // /me carries the switch: the search page shows the map from the next visit to it.
      await auth?.refreshProfile()
    } catch (e) {
      setSwitchError(e instanceof Error ? e.message : 'The map was not switched. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) return <Alert intent="negative" title="The map’s state did not load">{error}</Alert>
  if (!data) return <Skeleton rows={2} />

  const on = data.map_on
  const canPlace = data.can_place === true
  const officeList = (label: string, rows: MapPlaceOffice[], actions: (o: MapPlaceOffice) => ReactNode) => (
    <ListRows
      ariaLabel={label}
      rows={rows}
      keyOf={(o) => o.id}
      primary={(o) => (
        <Link className="hover:underline" to={`/offices/${o.id}`}>{o.name}</Link>
      )}
      primaryTitle={(o) => o.name}
      secondary={(o) => o.town || 'No town'}
      tertiary={(o) => (o.suggestion ? closestMatch(o.suggestion) : undefined)}
      actions={canPlace ? actions : undefined}
    />
  )
  const placeButtons = (o: MapPlaceOffice) => (
    <div className="flex flex-wrap gap-2">
      {o.suggestion && (
        <Button size="sm" variant="secondary" disabled={rowBusy !== null}
          onClick={() => void rowAct(o.id, () => api.placeOffice(o.id, { use_suggestion: true }))}>
          Use this place
        </Button>
      )}
      <Button size="sm" variant="secondary" icon="map-pin" disabled={rowBusy !== null}
        onClick={() => void myself.open(o.id, o.name)}>Place it myself</Button>
    </div>
  )
  const checkButtons = (o: MapPlaceOffice) => (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" disabled={rowBusy !== null}
        onClick={() => void rowAct(o.id, () => api.keepOfficePlace(o.id))}>Keep this place</Button>
      <Button size="sm" variant="secondary" icon="map-pin" disabled={rowBusy !== null}
        onClick={() => void myself.open(o.id, o.name)}>Place it myself</Button>
    </div>
  )
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 text-[length:var(--fs-15)] text-[var(--ink)]">
      <div className="grid min-w-0 gap-2">
        <Switch label="Show your offices on a map" checked={on} disabled={busy} onChange={(v) => void turn(v)}
          className="justify-self-start" />
        <p className="text-pretty text-[var(--muted)]">{SENT_SENTENCE}</p>
      </div>
      {switchError && <Alert intent="negative" title="The map was not switched">{switchError}</Alert>}
      {on && !data.lookups_allowed && (
        <Alert intent="info" title="This server sends no addresses">
          Offices are placed only from a directory source. Ask whoever runs your server to allow address lookups.
        </Alert>
      )}
      {on && data.lookups_allowed && !data.lookups_on && (
        <div className="grid gap-2">
          <p>Your offices are not being placed from their street addresses yet.</p>
          <Button variant="secondary" icon="map-pin" disabled={busy} className="justify-self-start"
            onClick={() => void turn(true)}>Place offices from their addresses</Button>
        </div>
      )}
      {on && (
        <p className="font-semibold" role="status" aria-live="polite">
          {placing && !data.problem
            ? `Placing your offices from their addresses: ${count(data.placed)} of ${offices(data.offices)} so far.`
            : placedSentence(data)}
        </p>
      )}
      {on && data.problem && (
        <Alert intent="caution" title={data.problem.sentence || 'The address service did not answer.'}>
          {`Your offices stay listed and searchable. ${retryWords(data.problem.retry_at)}`}
        </Alert>
      )}
      {(rowError || myself.error) && (
        <Alert intent="negative" title="The place was not changed">{rowError || myself.error}</Alert>
      )}
      {myself.drawer}
      {on && !compact && data.check && data.check.count > 0 && (
        <section className="grid min-w-0 gap-1.5" aria-label={data.check.label}>
          <h3 className="text-[length:var(--fs-16)] font-semibold">{`${data.check.label} (${count(data.check.count)})`}</h3>
          <p className="byline">Placed by hand before the address changed. Its pin stays until someone checks it.</p>
          {officeList(data.check.label, data.check.offices, checkButtons)}
        </section>
      )}
      {on && data.cannot_place > 0 && (compact ? (
        <p>
          {`${offices(data.cannot_place)} could not be placed. `}
          <Link className="font-semibold text-[var(--accent)] hover:underline" to="/master?tab=map">See which, and why</Link>
        </p>
      ) : (
        <div className="grid min-w-0 gap-4">
          <div>
            <h3 className="text-[length:var(--fs-16)] font-semibold mb-1">{`Not on the map (${count(data.cannot_place)})`}</h3>
            <p className="byline">
              {canPlace
                ? 'Fix an office’s address and it is placed again by itself, or place it yourself.'
                : 'Open an office to fix its address. It is placed again by itself once it changes.'}
            </p>
          </div>
          {data.reasons.map((group) => (
            <section key={group.reason} className="grid min-w-0 gap-1.5" aria-label={group.label}>
              <h4 className="text-[length:var(--fs-14)] font-semibold">{`${group.label} (${count(group.count)})`}</h4>
              {canPlace
                ? officeList(group.label, group.offices, placeButtons)
                : (
                  <ListRows
                    ariaLabel={group.label}
                    rows={group.offices}
                    keyOf={(o) => o.id}
                    primary={(o) => o.name}
                    secondary={(o) => o.town || 'No town'}
                    tertiary={(o) => (o.suggestion ? closestMatch(o.suggestion) : undefined)}
                    to={(o) => `/offices/${o.id}`}
                  />
                )}
              {group.count > group.offices.length && (
                <p className="byline">{`And ${offices(group.count - group.offices.length)} more.`}</p>
              )}
            </section>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Master settings > Map. */
export default function MapTab() {
  return (
    <Panel title="Map" icon="map-pin">
      <MapSwitchSection />
    </Panel>
  )
}
