import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import PlacePicker from './PlacePicker'
import Icon from '../ui/Icon'
import { POP_SURFACE } from '../ui/controlStyles'
import { townPickOf, type TownPick } from '../lib/townPick'
import { api, ApiError } from '../lib/api'
import { ASK_OR_REPORT_ACTION, useListAsk } from '../lib/listAsk'
import type { PlaceOption } from '../lib/types'
import TechDetailsNote from './TechDetailsNote'
import { useTechDetails } from '../lib/techDetails'
import { APP_NAME } from '../lib/appName'

export type { TownPick } from '../lib/townPick'

/*
 * The one Town field of every form that files an
 * office -- Add an office, Suggest a change, bulk edit, the review queue's
 * correction. A closed field like the form's other pickers; pressing it opens
 * the "Town or county" picker (towns and their other names only) in a solid
 * panel under it, in the form's own flow, so it is never cut by a drawer's
 * edge and fits a 390 phone. A pick closes it. The county is not asked: it
 * comes with the town and shows, read only, under the field. A town that is
 * not on the list is not typed in: "Not on the list? Ask us to add it."
 */

export interface TownFieldProps {
  /** The field's label ("Town"). */
  label?: string
  options: readonly PlaceOption[]
  value: TownPick | null
  onChange: (pick: TownPick | null) => void
  /** What the closed field says with nothing picked ("Choose a town", "No change", the office's own text). */
  emptyText?: string
  /** The API's refusal, drawn under the field as written. */
  error?: string
  /** Show the county under the field after a pick (default true). */
  showCounty?: boolean
  /** Show "Not on the list? Ask us to add it." (default true). */
  askLine?: boolean
  className?: string
  /** For a caller's own focus target. */
  id?: string
  /** The office's own town text, shown as the value while nothing is picked (an edit form). */
  currentText?: string
  /** Inside a caller's own form cell (Suggest a change's FormField): no label or cell of its own, named by
   *  `labelledBy`; the caller draws the error and the hint. */
  bare?: boolean
  labelledBy?: string
}

export default function TownField({
  label = 'Town', options, value, onChange, emptyText = 'Choose a town', error, showCounty = true,
  askLine = true, className = '', id, currentText = '', bare = false, labelledBy,
}: TownFieldProps) {
  const [open, setOpen] = useState(false)
  // The ask line's own rule: with nothing to offer, no empty hint line either.
  const listAsk = useListAsk()
  const base = useId()
  const labelId = `${base}-label`
  const countyId = `${base}-county`
  const errorId = `${base}-error`
  const panelId = `${base}-panel`
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // An outside press closes the panel (as every pop-over here does).
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // The picker clears typed text first (and marks it handled); an empty box closes the panel only,
    // never the drawer behind it.
    if (e.key === 'Escape' && !e.isDefaultPrevented()) {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
    }
  }

  const picked = value ? [value.place ?? value.town] : []
  const describedBy = [error && !bare ? errorId : '', value && showCounty && value.county ? countyId : ''].filter(Boolean).join(' ') || undefined
  const shown = value?.label ?? (currentText.trim() || null)

  const trigger = (
        <div className="sel-wrap min-w-0">
          <button
            ref={triggerRef}
            id={id}
            type="button"
            className="input input-chev input-trig"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            aria-labelledby={bare ? labelledBy : labelId}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            data-empty={shown ? undefined : true}
            title={shown ?? undefined}
            onClick={() => setOpen((v) => !v)}
            onKeyDown={onTriggerKey}
          >
            <span className={`pv ${shown ? '' : 'none'}`}>{shown ?? emptyText}</span>
          </button>
          <span className={`sel-chev ${open ? 'open' : ''}`}>
            <Icon name="chevron-down" size="md" />
          </span>
        </div>
  )

  const panel = open && (
        <div id={panelId} className={`${POP_SURFACE} mt-1 grid min-w-0 grid-cols-[minmax(0,1fr)] px-1`} onKeyDown={onPanelKey} data-town-panel="">
          <PlacePicker
            options={options}
            value={picked}
            onChange={(next) => {
              const pick = next[0] ? townPickOf(next[0], options) : null
              onChange(pick)
            }}
            multiple={false}
            kinds={['town', 'place']}
            label="Towns"
            placeholder="Type a town"
            showCounts={false}
            onPicked={close}
            autoFocus
          />
        </div>
  )

  const county = value && showCounty && value.county && (
        <p className="hint" id={countyId} data-town-county="">
          <span className="sr-only">County: </span>{value.county}
        </p>
  )

  if (bare) {
    return (
      <div ref={rootRef} className={`grid min-w-0 grid-cols-[minmax(0,1fr)] ${className}`} data-town-field="">
        {trigger}
        {panel}
        {county}
      </div>
    )
  }

  return (
    <div ref={rootRef} className={`field content-start min-w-0 ${className}`} data-town-field="">
      <div className={`field-cell ${error ? 'is-error' : ''}`}>
        <span className="label" id={labelId}>{label}</span>
        {trigger}
      </div>
      {panel}
      {county}
      {error && (
        <p id={errorId} role="alert" className="error-line">
          <Icon name="alert-triangle" size="md" className="mt-px" />
          <span>{error}</span>
        </p>
      )}
      {askLine && (listAsk.request || listAsk.ask) && <p className="hint"><TownAskLine /></p>}
    </div>
  )
}

const ASK_LINK =
  'font-semibold text-[var(--ds-color-accent-strong)] underline decoration-[var(--ds-color-accent)] underline-offset-2'

/** BE request text limit (POST /requests/addition): 1-120 characters. */
const TOWN_REQUEST_MAX = 120

/**
 * "Not on the list? Ask us to add it." -- sends a town request
 * (POST /requests/addition, kind town) with the name typed in
 * a small box on the same line, then says "Sent to ReferralFinderX." It sits
 * inside the office forms and their hint lines, so it is no form of its own:
 * Enter in the box sends, and never submits the form around it.
 *
 * The request route is for Advanced and Master accounts.
 * A Lite or Basic account gets "Tell us in Ask or report", which opens that drawer; outside the app shell, nothing.
 */
export function TownAskLine() {
  const { request, ask } = useListAsk()
  if (request) return <TownRequestLine />
  if (!ask) return null
  return (
    <span data-town-ask="">
      Not on the list?{' '}
      <button type="button" className={ASK_LINK} onClick={() => ask.open({ category: 'data_problem' })}>
        {ASK_OR_REPORT_ACTION}
      </button>
      .
    </span>
  )
}

function TownRequestLine() {
  const [state, setState] = useState<'closed' | 'open' | 'sending' | 'sent'>('closed')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const boxId = useId()

  // The note the request carries, shown under its box.
  const techDetails = useTechDetails(window.location.pathname, state === 'open')

  const send = async () => {
    const name = text.trim()
    if (!name || state === 'sending') return
    setState('sending')
    setError('')
    try {
      await api.requestAddition({ kind: 'town', text: name, tech_details: techDetails })
      setText('')
      setState('sent')
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : 'Couldn’t send that. Try again.')
      setState('open')
    }
  }

  if (state === 'sent') {
    return <span data-town-ask="" role="status">Sent to {APP_NAME}.</span>
  }
  if (state === 'closed') {
    return (
      <span data-town-ask="">
        Not on the list?{' '}
        <button type="button" className={ASK_LINK} onClick={() => setState('open')}>
          Ask us to add it.
        </button>
      </span>
    )
  }
  return (
    <span data-town-ask="" className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>Not on the list?</span>
      <input
        id={boxId}
        className="input h-8 w-[14rem] max-w-full"
        aria-label="Town name"
        placeholder="Town name"
        autoFocus
        value={text}
        maxLength={TOWN_REQUEST_MAX}
        aria-invalid={error ? true : undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void send()
          }
        }}
      />
      <button type="button" className={ASK_LINK} disabled={!text.trim() || state === 'sending'} onClick={() => void send()}>
        Send request
      </button>
      {error && <span role="alert">{error}</span>}
      <TechDetailsNote details={techDetails} title="Technical details sent with this request" />
    </span>
  )
}
