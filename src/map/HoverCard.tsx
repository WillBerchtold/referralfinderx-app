import type { Map as MapLibreMap } from 'maplibre-gl'
import { building, formatted, intake, street, taking } from './directory'
import type { Group } from './markers'
import { PlanAnswers } from './OfficeCard'
import { peekPlace } from './placement'

/**
 * The card beside the marker the mouse rests on (devices with a mouse only).
 * The mouse passes through it, so it never takes the mouse off its marker;
 * it goes away as soon as the map moves.
 */
export function HoverCard({ map, group, plans, wide, foot, inset }: { map: MapLibreMap; group: Group; plans: readonly string[]; wide?: boolean; foot: number; inset: number }) {
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  const at = map.project([group.point.lon, group.point.lat])
  const many = group.rows.length > 1
  const place = peekPlace(at, width, height, foot, inset, many ? 40 + 19 * Math.min(4, group.rows.length) : plans.length ? 134 : 112)
  const first = group.rows[0]
  return <div className="mx-peek mx-float" style={{ left: place.left, top: place.top }} aria-hidden="true"
    data-below={place.side === 'below' ? '' : undefined} data-side={place.side === 'left' || place.side === 'right' ? place.side : undefined}>
    {many ? <>
      <b>{building(first) || group.rows.length + ' offices'}</b>
      {group.rows.slice(0, 4).map(r => <span key={r.office.id}>{r.office.provider_name}</span>)}
      <small>{group.rows.length > 4 ? (group.rows.length - 4) + ' more. ' : ''}Click to choose one</small>
    </> : <>
      <b>{first.office.provider_name}</b>
      <span>{[first.office.specialty, Number.isFinite(first.distance) && !wide && first.distance.toFixed(1) + ' mi'].filter(Boolean).join(' · ')}</span>
      <span>{[street(first).split(', ' + first.office.location)[0], first.office.location].filter(Boolean).join(', ')}</span>
      <PlanAnswers office={first.office} plans={plans} />
      <span className="mx-peek-line"><em data-taking={taking(first.office) ? '' : undefined}>{intake(first.office)}</em>
        {first.office.fax && <span>Fax <strong>{formatted(first.office.fax)}</strong></span>}</span>
    </>}
  </div>
}
