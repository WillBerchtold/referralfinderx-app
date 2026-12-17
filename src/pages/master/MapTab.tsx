import { useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { SENT_SENTENCE, count, offices, placedSentence, retryWords, useMapPlaces } from './mapPlaces'
import { AuthContext } from '../../auth/authContext'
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
      {on && data.cannot_place > 0 && (compact ? (
        <p>
          {`${offices(data.cannot_place)} could not be placed. `}
          <Link className="font-semibold text-[var(--accent)] hover:underline" to="/master?tab=map">See which, and why</Link>
        </p>
      ) : (
        <div className="grid min-w-0 gap-4">
          <div>
            <h3 className="text-[length:var(--fs-16)] font-semibold mb-1">{`Not on the map (${count(data.cannot_place)})`}</h3>
            <p className="byline">Open an office to fix its address. It is placed again by itself once it changes.</p>
          </div>
          {data.reasons.map((group) => (
            <section key={group.reason} className="grid min-w-0 gap-1.5" aria-label={group.label}>
              <h4 className="text-[length:var(--fs-14)] font-semibold">{`${group.label} (${count(group.count)})`}</h4>
              <ListRows
                ariaLabel={group.label}
                rows={group.offices}
                keyOf={(o) => o.id}
                primary={(o) => o.name}
                secondary={(o) => o.town || 'No town'}
                to={(o) => `/offices/${o.id}`}
              />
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
