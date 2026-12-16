import type { ReactNode } from 'react'
import { fieldLabel } from '../lib/history'
import type { ChangeRequestVerification, TakeChoice, VerificationField, VerificationSite } from '../lib/types'
import {
  CHECKING_STATES, DIGIT_FIELDS, SPECIALTY_ITEM, differsFromTyped, foundOf, formatCheckedDate as checkedDate,
  formatReportedMonth, isClinicReportable, isNewOffice, offersChoice, plain, sameValue as sameValueOf, typedOf, typedWords,
} from '../lib/verifyTake'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import { Seal } from '../ui/VerificationStamp'
import { APP_NAME } from '../lib/appName'

/**
 * The check beside a change request, mounted from ReviewQueue for a reviewer
 * when the request carries `verification`. Its states:
 *
 *   - Being checked (queued / checking, inside the window): the one allowed
 *     turnaround. The queue does not draw Approve meanwhile.
 *   - Not checked yet (`late`): the check did not come back in time; Approve
 *     is open again.
 *   - Not checked (`unchecked`): the engine had nothing to
 *     compare the request with. Its own state, never shown late (it wins
 *     over a stray `late`): the muted info circle, `cl-unchecked` as the
 *     state hook, Approve open.
 *   - A `verified` field: the checked value and the one credit line, dated
 *     `credit_date` (never `checked_at` when the day is there). When it
 *     differs from what the change typed, one line says what the change says
 *     and two choices follow: "Use the checked value" / "Keep this change".
 *     Each choice is a `take` for that field, never a value.
 *   - `differs` / `could_not_verify`: "Not confirmed yet" and what the change
 *     says. No choice (the server refuses `take: verified` on them).
 *   - `clinic_reported`: the value with "Reported by a clinic · {Mon YYYY}",
 *     never the clinic. A cycle-2 field nobody has reported says so.
 *   - A new office: "Found in the directory", every found value ticked; each
 *     tick is one `take` (ticked: verified, unticked: typed).
 *   - Specialties (`specialty.0` ... from the API): one row, the main one
 *     marked "Main", each Verified or Not confirmed yet.
 *
 * An `add_offices` request whose verification carries `sites[]` shows
 * one box per location, in site order, each headed by the town and drawn in
 * the same states. A site is never offered a choice: the server refuses a
 * `take` on `add_offices`.
 *
 * Clinicians are shown for information only and never offered a choice (the
 * API refuses a take on them). No URL, no quote, no host, no reason code ever
 * reaches this panel, and no standalone "RFX": the product name inside the
 * credit line stays.
 */

/** The method half of the credit line, the same words the office
 *  insurance line prints (`ReferralFinderX data hygiene engine`). */
const CREDIT_METHOD = `${APP_NAME} data hygiene engine`

/** Re-exported where they always were (their tests import them from here). */
export const formatCheckedDate = checkedDate
export const sameValue = sameValueOf

/** A phone or fax number never breaks across lines ("555-" / "555-0100");
 *  any other value wraps as its words do. */
function Keep({ field, children }: { field: string; children: string }) {
  return DIGIT_FIELDS.has(field) ? <span className="whitespace-nowrap">{children}</span> : <>{children}</>
}

const SECTION = 'rounded-[0.875rem] border border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_55%,transparent)] px-3.5 py-3'
const ROW = 'grid gap-0.5 border-t border-[var(--line)] pt-2.5 first:border-t-0 first:pt-0'
const HEAD = 'text-[length:var(--fs-13)] text-[var(--muted)]'

/** The credit line. The no-break space keeps "· 8 Oct 2026" off the start of a line. */
function Credit({ day }: { day: string }) {
  return <p className="hint">Verified by the {CREDIT_METHOD}{' · '}<span className="whitespace-nowrap">{day}</span></p>
}

function Matches() {
  return (
    <p className="mt-1 flex items-center gap-1.5 text-[length:var(--fs-13)] text-[var(--muted)]">
      {/* Colour on a wrapper: `.icon { color: inherit }` is unlayered. */}
      <span className="flex flex-none text-[var(--ok)]"><Icon name="check" size="sm" /></span>
      Matches this change.
    </p>
  )
}

export default function VerifiedPanel({
  verification, typed = {}, changeType, take = {}, onTake,
}: {
  verification: ChangeRequestVerification
  /** The request's payload: the values the change typed, by field. */
  typed?: Record<string, unknown>
  /** The request's `change_type`: `add_office` draws "Found in the directory". */
  changeType?: string
  /** field -> the reviewer's choice so far (the queue's state). */
  take?: Record<string, TakeChoice>
  /** Present only while the request can still be decided by this reader;
   *  `null` takes a choice back. Without it the rows explain but offer no
   *  control. */
  onTake?: (field: string, choice: TakeChoice | null) => void
}) {
  const sites = changeType === 'add_offices' ? verification.sites : undefined
  if (sites && sites.length > 0) {
    const ordered = [...sites].sort((a, b) => a.site_index - b.site_index)
    return (
      <>
        {/* The tour's verify-panel callout anchors on the first site's box
            only: one anchor, never three identical ones. */}
        {ordered.map((site, i) => (
          <SiteBox key={site.site_index} site={site} typed={typed} callout={i === 0} />
        ))}
      </>
    )
  }
  return <Box verification={verification} typed={typed} changeType={changeType} take={take} onTake={onTake} />
}

/** One location's box on an `add_offices` request: the same states, headed
 *  by the town in the panel's own label style, with no choices. */
function SiteBox({ site, typed, callout }: { site: VerificationSite; typed: Record<string, unknown>; callout: boolean }) {
  const town = site.town.trim() || `Location ${site.site_index + 1}`
  return <Box verification={site.verification} typed={typed} heading={town} label={`Verification: ${town}`} callout={callout} />
}

/** Lead keys are where to look, never office fields: never a row, a label or
 *  a take, even if a server sent one in `fields[]`. */
const LEAD_KEYS = new Set(['group_name', 'group_website', 'same_group_office_id'])

function Box({
  verification: sent, typed, changeType, take = {}, onTake, heading = 'Verification', label = 'Verification', callout = true,
}: {
  verification: Omit<ChangeRequestVerification, 'sites'>
  typed: Record<string, unknown>
  changeType?: string
  take?: Record<string, TakeChoice>
  onTake?: (field: string, choice: TakeChoice | null) => void
  heading?: string
  label?: string
  /** Carries the tour's `verify-panel` anchor (false on every site box but the first). */
  callout?: boolean
}) {
  const verification = { ...sent, fields: sent.fields.filter((f) => !LEAD_KEYS.has(f.field)) }
  if (verification.fields.length === 0) {
    if (verification.unchecked) {
      return (
        <section aria-label={label} data-callout={callout ? 'verify-panel' : undefined} className={`grid grid-cols-[minmax(0,1fr)] gap-1 ${SECTION}`}>
          <h3 className={HEAD}>{heading}</h3>
          <p className="av-wait cl-unchecked"><span className="av-ico"><Icon name="info-circle" size="sm" /></span>Not checked</p>
          <p className="hint">There was nothing the engine could compare this with yet. You can approve it as it is.</p>
        </section>
      )
    }
    if (verification.late) {
      return (
        <section aria-label={label} data-callout={callout ? 'verify-panel' : undefined} className={`grid grid-cols-[minmax(0,1fr)] gap-1 ${SECTION}`}>
          <h3 className={HEAD}>{heading}</h3>
          <p className="av-wait is-late"><span className="av-ico"><Icon name="clock" size="sm" /></span>Not checked yet</p>
          <p className="hint">The check did not come back in time. You can approve it as it is.</p>
        </section>
      )
    }
    // A job that has not come back yet: say so calmly. Any other empty job
    // (canceled) has nothing to show; one sent to a person with nothing to
    // compare is `unchecked` above and says so.
    if (!CHECKING_STATES.has(verification.state)) return null
    return (
      <section aria-label={label} data-callout={callout ? 'verify-panel' : undefined} className={`grid grid-cols-[minmax(0,1fr)] gap-1 ${SECTION}`}>
        <h3 className={HEAD}>{heading}</h3>
        <p className="flex items-center gap-1.5 text-[length:var(--fs-14)] font-[650] text-[var(--ink)]">
          <span className="flex flex-none text-[var(--muted)]"><Icon name="clock" size="sm" /></span>
          Being checked
        </p>
        <p className="hint">You can approve once the check is back. We aim to check it within 1 business day.</p>
      </section>
    )
  }

  const creditAt = verification.credit_date || verification.checked_at
  const credit = creditAt ? formatCheckedDate(creditAt) : null
  const newOffice = isNewOffice(changeType, verification)
  const found = newOffice ? foundOf(verification) : []
  const foundNames = new Set(found.map((f) => f.field))
  const rest = verification.fields.filter((f) => !foundNames.has(f.field))

  // Specialties: one row, where the first `specialty.<i>` sits.
  const specs = rest
    .filter((f) => SPECIALTY_ITEM.test(f.field))
    .sort((a, b) => Number(SPECIALTY_ITEM.exec(a.field)![1]) - Number(SPECIALTY_ITEM.exec(b.field)![1]))
  const typedSpecs = Array.isArray(typed.specialties) ? (typed.specialties as unknown[]).map(String) : []

  const rows: ReactNode[] = []
  let specsDrawn = false
  rest.forEach((f, i) => {
    const item = SPECIALTY_ITEM.exec(f.field)
    if (item) {
      if (specsDrawn) return
      specsDrawn = true
      rows.push(
        <li key="specialties" className={ROW} data-verify-field="specialties">
          <p className="lbl">{fieldLabel('specialties')}</p>
          <ul className="av-specs">
            {specs.map((s) => {
              const index = Number(SPECIALTY_ITEM.exec(s.field)![1])
              const ok = s.status === 'verified'
              const name = plain(ok && s.value ? s.value : (typedOf(s, typed) ?? typedSpecs[index] ?? s.value))
              return (
                <li key={s.field}>
                  <span className="av-s-name">{name}</span>
                  {index === 0 && <span className="av-main">Main</span>}
                  <span className={`av-s-state${ok ? ' is-ok' : ''}`}>
                    {ok && <Seal kind="engine" />}
                    {ok ? 'Verified' : 'Not confirmed yet'}
                  </span>
                </li>
              )
            })}
          </ul>
          {credit !== null && specs.some((s) => s.status === 'verified') && <Credit day={credit} />}
        </li>,
      )
      return
    }
    rows.push(<FieldRow key={`${f.field}-${i}`} f={f} typed={typed} credit={credit} take={take} onTake={onTake} />)
  })

  return (
    <section aria-label={label} data-callout={callout ? 'verify-panel' : undefined} className={`grid grid-cols-[minmax(0,1fr)] gap-2 ${SECTION}`}>
      <h3 className={HEAD}>{heading}</h3>
      {newOffice && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <p className="text-[length:var(--fs-14)] font-[650] text-[var(--ink)]">Found in the directory</p>
            {onTake && (
              <p className="hint">These values were checked and are picked. Untick any you do not want on the new office.</p>
            )}
          </div>
          <ul className="av-found">
            {found.map((f) => {
              const label = fieldLabel(SPECIALTY_ITEM.test(f.field) ? 'specialty' : f.field)
              const typedValue = typedOf(f, typed)
              const value = plain(f.value)
              const picked = take[f.field] !== 'typed'
              return (
                <li key={f.field} data-verify-field={f.field}>
                  <label className="chk">
                    <span className="chk-box">
                      <input
                        type="checkbox"
                        checked={picked}
                        disabled={!onTake}
                        onChange={(e) => onTake?.(f.field, e.target.checked ? null : 'typed')}
                        aria-label={`Use ${label}: ${value}`}
                      />
                      <Icon name="check" size="sm" px={13} className="ico-tick !stroke-3" />
                    </span>
                    <span className="sr-only">{label}</span>
                  </label>
                  <span>
                    <span className="av-f-label">{label}</span>
                    <span className="av-f-value"><Keep field={f.field}>{value}</Keep></span>
                    {typedValue !== null && differsFromTyped(f, typed) && (
                      <span className="av-f-typed">This request says <Keep field={f.field}>{plain(typedWords(f.field, typedValue))}</Keep></span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          {credit !== null && <Credit day={credit} />}
        </>
      )}
      {rows.length > 0 && <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">{rows}</ul>}
    </section>
  )
}

function FieldRow({ f, typed, credit, take, onTake }: {
  f: VerificationField
  typed: Record<string, unknown>
  credit: string | null
  take: Record<string, TakeChoice>
  onTake?: (field: string, choice: TakeChoice | null) => void
}) {
  const label = fieldLabel(f.field)
  const typedValue = typedOf(f, typed)
  const compared = f.value !== '' && typedValue !== null && typedValue.trim() !== ''
  const differs = compared && !sameValue(f.field, f.value, typedValue)
  // What the change typed, in words: a stored answer (`accepted`) never prints raw.
  const typedShown = typedValue === null ? '' : plain(typedWords(f.field, typedValue))
  const choice = take[f.field]
  const choosable = !!onTake && offersChoice(f, typed)

  if (f.status === 'verified' || f.status === 'clinic_reported') {
    const reported = f.status === 'clinic_reported'
    return (
      <li className={ROW} data-verify-field={f.field}>
        <p className="lbl">{label}</p>
        {reported ? (
          <p className="text-[length:var(--fs-14)] font-[650] text-[var(--ink)]">{plain(f.value)}</p>
        ) : (
          <p className="text-[length:var(--fs-14)] font-[650] text-[var(--ink)] [overflow-wrap:anywhere]">
            <Keep field={f.field}>{plain(f.value)}</Keep>
          </p>
        )}
        {reported ? (
          // Month only, never a day, and never the clinic that reported it.
          <p className="hint">
            Reported by a clinic{' · '}
            <span className="whitespace-nowrap">{formatReportedMonth(f.reported_month ?? '')}</span>
          </p>
        ) : (
          credit !== null && <Credit day={credit} />
        )}
        {compared && !differs && <Matches />}
        {differs && reported && (
          <p className="mt-1 text-[length:var(--fs-14)] text-[var(--muted)] [overflow-wrap:anywhere]">This change says {typedShown}.</p>
        )}
        {differs && !reported && (
          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] justify-items-start gap-2" data-verify-differs="">
            <p className="flex items-start gap-1.5 text-[length:var(--fs-14)] text-[var(--ink)] [overflow-wrap:anywhere]">
              <span className="mt-0.5 flex flex-none text-[var(--warn)]"><Icon name="alert-triangle" size="sm" /></span>
              <span>This change says <Keep field={f.field}>{typedShown}</Keep>.</span>
            </p>
            {choice === 'verified' && <p className="hint" data-verify-used="">Approving writes the checked value.</p>}
            {choice === 'typed' && <p className="hint" data-verify-kept="">Approving keeps this change.</p>}
            {choosable && (
              choice ? (
                <div className="av-acts">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onTake?.(f.field, null)}
                    aria-label={choice === 'verified' ? `Undo: keep ${typedShown}` : `Undo: choose again for ${label}`}
                  >
                    Undo
                  </Button>
                </div>
              ) : (
                <div className="av-acts" role="group" aria-label={`${label}: which value`}>
                  <Button size="sm" variant="secondary" onClick={() => onTake?.(f.field, 'verified')}>
                    Use the checked value
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onTake?.(f.field, 'typed')}>
                    Keep this change
                  </Button>
                </div>
              )
            )}
          </div>
        )}
      </li>
    )
  }

  // `differs` / `could_not_verify`: not confirmed, and no choice.
  return (
    <li className={ROW} data-verify-field={f.field}>
      <p className="lbl">{label}</p>
      <p className="text-[length:var(--fs-14)] text-[var(--ink)]">Not confirmed yet</p>
      {typedValue !== null && typedValue.trim() !== '' ? (
        <p className="text-[length:var(--fs-14)] text-[var(--muted)] [overflow-wrap:anywhere]">This change says {typedShown}.</p>
      ) : f.value !== '' && (
        // A field the change did not type: what the check read, muted.
        <p className="text-[length:var(--fs-14)] text-[var(--muted)] [overflow-wrap:anywhere]">{plain(f.value)}</p>
      )}
      {isClinicReportable(f.field) && <p className="hint">No other clinic has reported this yet.</p>}
    </li>
  )
}
