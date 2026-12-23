import { useState } from 'react'
import { Link } from 'react-router-dom'
import { stalenessOf } from '../lib/staleness'
import { useFromListPlans } from '../lib/fromListPlans'
import type { Office } from '../lib/types'
import { planAnswers } from '../pages/search/compact/rowFacts'
import { type Candidate, formatted, intake, street, taking } from './directory'
import { Icon } from './Icon'
import { telHref } from '../lib/site'
import { agesFact } from '../lib/directory'
import { officeChangeLink } from '../lib/deepLinks'
import { FROM_SEARCH } from '../lib/backToSearch'
import { NOT_ON_MAP } from './words'

export function Telephone({ number, tabIndex }: { number: string; tabIndex?: number }) {
  if (!number.replace(/\D/g, '')) return <>Unknown</>
  const href = telHref(number)
  // The demo's numbers are invented: plain text, never a call link.
  if (!href) return <span className="mx-digits">{formatted(number)}</span>
  return <a href={href} tabIndex={tabIndex}>{formatted(number)}</a>
}

export function Status({ row: { office }, compact }: { row: Candidate; compact?: boolean }) {
  const known = office.is_closed || office.new_patients === 'accepted' || office.new_patients === 'declined'
  // The card's line is already headed "New patients"; in a row the words stand alone.
  const label = known || compact ? intake(office) : 'Not sure'
  const short = office.is_closed ? 'Closed' : taking(office) ? 'Taking' : known ? 'Not taking' : 'Taking: not sure'
  return <span className={taking(office) ? 'mx-status mx-yes' : 'mx-status'} title={label}>
    {compact && <span className="mx-short" aria-hidden="true">{short}</span>}
    <span className="mx-long">{label}</span>
  </span>
}

/** Where an office stands on each picked plan, in the results page's words: "Medicaid: Not sure". Nothing with no plan picked. */
export function PlanAnswers({ office, plans }: { office: Office; plans: readonly string[] }) {
  const answers = planAnswers(office.insurance, plans, useFromListPlans())
  return answers.length > 0 && <span className="mx-plans">
    {answers.map(a => <span key={a.plan} className={a.answer === 'accepted' ? 'mx-status mx-yes' : 'mx-status'}>{a.plan}: {a.word}</span>)}
  </span>
}

export function OfficeCard({ row, plans: picked, from, onStreet, zoomed, maySuggest, mapped = false }: {
  row: Candidate
  /** The map holds places, so an office without one is said to be off it. */
  mapped?: boolean
  /** The plans the search is filtered by. */
  plans: readonly string[]
  from: string
  onStreet: () => void
  zoomed: boolean
  /** The person may suggest a change to an office. */
  maySuggest?: boolean
}) {
  const { office, letter, distance } = row
  const [feedback, setFeedback] = useState('')
  const answers = planAnswers(office.insurance, picked, useFromListPlans())
  const others = Object.keys(office.insurance).filter(p => office.insurance[p] === 'accepted' && !picked.includes(p))
  // "Also" only where the office takes every plan picked.
  const othersLabel = !answers.length ? 'Plans' : answers.every(a => a.answer === 'accepted') ? 'Also takes' : 'Other plans'
  // Only what the directory knows: an answer it does not have takes no line here.
  const ages = agesFact(office.ages_text)
  const check = stalenessOf(office.verified_at, office.verified_by)
  async function copyFax() {
    try {
      await navigator.clipboard.writeText(formatted(office.fax))
      setFeedback('Copied')
    } catch { setFeedback('Select the number to copy it.') }
  }
  return <div className="mx-cardbody">
    <div className="mx-title">
      {letter && <span className="mx-letter">{letter}</span>}
      <div><h2>{office.provider_name}</h2>
        <p>{office.specialty}{Number.isFinite(distance) ? <> · {distance.toFixed(1)} mi from {from}</> : mapped && !row.point && <> · {NOT_ON_MAP}</>}</p>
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
    {answers.map(a => <div className="mx-fact" key={a.plan}><span>{a.plan}</span>
      <span className={a.answer === 'accepted' ? 'mx-status mx-yes' : 'mx-status'}>{a.word}</span></div>)}
    {others.length > 0 && <div className="mx-fact"><span>{othersLabel}</span>{others.join(' · ')}</div>}
    {ages?.tone === 'plain' && <div className="mx-fact"><span>Ages</span>{ages.text}</div>}
    {(office.spanish === 'accepted' || office.spanish === 'declined') && <div className="mx-fact"><span>Spanish</span>
      {office.spanish === 'accepted' ? 'Spoken' : 'Not spoken'}</div>}
    <p className="mx-checked">{check.intent === 'accepted' && <Icon name="check" size={15} />}Office record · {check.label}</p>
    <div className="mx-links">
      <Link className="mx-record" to={'/offices/' + office.id} state={FROM_SEARCH}>Open office <Icon name="right" size={15} /></Link>
      {maySuggest && <Link className="mx-record" to={officeChangeLink(office.id)} state={FROM_SEARCH}>Suggest a change</Link>}
    </div>
  </div>
}

export function SuitePicker({ rows, plans, choose }: { rows: Candidate[]; plans: readonly string[]; choose: (id: number) => void }) {
  return <div className="mx-cardbody">
    <h2>Choose an office</h2>
    {rows.map(row => <div className="mx-sibling" key={row.office.id}>
      <button onClick={() => choose(row.office.id)}><span className="mx-letter">{row.letter}</span>{row.office.provider_name}</button>
      <small>{street(row)} · {row.office.specialty}</small>
      <PlanAnswers office={row.office} plans={plans} />
      <small>Phone <Telephone number={row.office.phone} /> · Fax <span className="mx-digits">{formatted(row.office.fax)}</span></small>
    </div>)}
  </div>
}
