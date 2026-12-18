import { useState } from 'react'
import { Link } from 'react-router-dom'
import { stalenessOf } from '../lib/staleness'
import { type Candidate, formatted, intake, street, taking } from './directory'
import { Icon } from './Icon'
import { telHref } from '../lib/site'
import { FROM_SEARCH } from '../lib/backToSearch'

export function Telephone({ number, tabIndex }: { number: string; tabIndex?: number }) {
  if (!number.replace(/\D/g, '')) return <>Unknown</>
  const href = telHref(number)
  // The demo's numbers are invented: plain text, never a call link.
  if (!href) return <span className="mx-digits">{formatted(number)}</span>
  return <a href={href} tabIndex={tabIndex}>{formatted(number)}</a>
}

export function Status({ row: { office }, compact }: { row: Candidate; compact?: boolean }) {
  const label = intake(office)
  const short = office.is_closed ? 'Closed' : taking(office) ? 'Taking' : office.new_patients === 'declined' ? 'Not taking' : 'Unknown'
  return <span className={taking(office) ? 'mx-status mx-yes' : 'mx-status'} title={label}>
    {compact && <span className="mx-short" aria-hidden="true">{short}</span>}
    <span className="mx-long">{label}</span>
  </span>
}

export function OfficeCard({ row, from, onStreet, zoomed }: {
  row: Candidate
  from: string
  onStreet: () => void
  zoomed: boolean
}) {
  const { office, letter, distance } = row
  const [feedback, setFeedback] = useState('')
  const plans = Object.keys(office.insurance).filter(p => office.insurance[p] === 'accepted')
  const check = stalenessOf(office.verified_at, office.verified_by)
  async function copyFax() {
    try {
      await navigator.clipboard.writeText(office.fax)
      setFeedback('Copied')
    } catch { setFeedback('Select the number to copy it.') }
  }
  return <div className="mx-cardbody">
    <div className="mx-title">
      <span className="mx-letter">{letter}</span>
      <div><h2>{office.provider_name}</h2>
        <p>{office.specialty}{Number.isFinite(distance) && <> · {distance.toFixed(1)} mi from {from}</>}</p>
      </div>
    </div>
    <div className="mx-location">
      {row.point && <button className="mx-street" onClick={onStreet}><Icon name="fit" size={15} />{zoomed ? 'Area' : 'Street'}</button>}
      {street(row) && <>{street(row).split(', ' + office.location)[0]}<br /></>}{office.location}
    </div>
    <div className="mx-numbers">
      <div><small>Phone</small><Telephone number={office.phone} /></div>
      <div><small>Fax</small><span className="mx-digits">{formatted(office.fax)}</span>
        {office.fax && <button onClick={copyFax} aria-label="Copy fax"><Icon name="copy" size={15} />Copy</button>}
      </div>
    </div>
    <p role="status">{feedback}</p>
    <div className="mx-fact"><span>New patients</span><Status row={row} /></div>
    <div className="mx-fact"><span>Plans</span>{plans.join(' · ') || 'None confirmed'}</div>
    <p className="mx-checked">{check.intent === 'accepted' && <Icon name="check" size={15} />}Office record · {check.label}</p>
    <Link className="mx-record" to={'/offices/' + office.id} state={FROM_SEARCH}>Open office <Icon name="right" size={15} /></Link>
  </div>
}

export function SuitePicker({ rows, choose }: { rows: Candidate[]; choose: (id: number) => void }) {
  return <div className="mx-cardbody">
    <h2>Choose an office</h2>
    {rows.map(row => <div className="mx-sibling" key={row.office.id}>
      <button onClick={() => choose(row.office.id)}><span className="mx-letter">{row.letter}</span>{row.office.provider_name}</button>
      <small>{street(row)} · {row.office.specialty}</small>
      <small>Phone <Telephone number={row.office.phone} /> · Fax <span className="mx-digits">{formatted(row.office.fax)}</span></small>
    </div>)}
  </div>
}
