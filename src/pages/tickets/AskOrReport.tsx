import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ticketsApi, type TicketFull } from '../../lib/ticketsApi'
import { teamsApi, type Team, type TicketRouteRow } from '../../lib/teamsApi'
import {
  TICKET_CATEGORIES, TICKET_CATEGORY_HINT, TICKET_CATEGORY_LABEL, WHATS_WRONG, isLockedCategory, officeSubject,
  teamLabel, ticketNumberText, type AskOrReportSeed, type WhatsWrong,
} from '../../lib/tickets'
import { ticketLink } from '../../lib/deepLinks'
import { STANDING_LINE, refuse, refusalFromError, type Refusal } from '../../lib/phiGuard'
import type { TicketCategory } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import ChoiceRow from '../../ui/ChoiceRow'
import Field from '../../ui/Field'
import Icon from '../../ui/Icon'
import Input from '../../ui/Input'
import Textarea from '../../ui/Textarea'
import SensitiveWarning from '../../ui/SensitiveWarning'
import TechDetailsNote from '../../components/TechDetailsNote'
import { useTechDetails } from '../../lib/techDetails'

/**
 * Ask or report: the one drawer that files a ticket, opened from the
 * top bar on every page, from the Tickets page, and from an office panel.
 *
 * "What's this about?" in the raiser's words; "What's wrong?" for a
 * directory problem raised from an office, which builds the subject; "Goes
 * to: Referrals team" before anything is sent, with "Send somewhere else"
 * for the routed categories only (a locked one reads "Goes to: your clinic's
 * Masters"); the linked item; the details with the patient-info line. After Send:
 * "Sent to Referrals as #42" and Open #42.
 *
 * No screenshots or files: the link to the office and the page
 * pattern the drawer was opened on carry the context instead. The pattern
 * is sent, never the address; nothing typed is ever put in the page address.
 *
 * On the design standard: every choice is the shared
 * ChoiceRow; the linked office and the "Goes to" line sit in the ticket's
 * inset box (the second surface inside a hairline, radius 6, with the panel
 * head's square icon tile). The patient-info line shows once, always,
 * under Details, the length limit after its hint (as the composer has it
 * beside Send); the live check and a refusal still show under the box they
 * are about.
 */

const MAX_SUBJECT = 200
const MAX_BODY = 4000
/** Kept whole with no-break spaces, so a narrow drawer never leaves
 *  "characters." alone on the next line. */
const LIMIT_LINE = `Up to ${MAX_BODY.toLocaleString('en-US')} characters.`.replace(/ /g, '\u00a0')

interface Props {
  seed?: AskOrReportSeed
  onClose: () => void
}

export default function AskOrReport({ seed, onClose }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // The page the drawer was opened on, fixed at open: a ticket raised about
  // the office page stays about it even if the person moves on.
  const [contextPath] = useState(pathname)
  // The technical details note Send carries, shown above it (the page path here, its pattern above).
  const techDetails = useTechDetails(contextPath)

  const [category, setCategory] = useState<TicketCategory | null>(seed?.category ?? null)
  const [about, setAbout] = useState(seed?.about ?? null)
  const [whatsWrong, setWhatsWrong] = useState<WhatsWrong | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [routes, setRoutes] = useState<TicketRouteRow[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [elsewhere, setElsewhere] = useState(false)
  const [teamId, setTeamId] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [sent, setSent] = useState<TicketFull | null>(null)

  useEffect(() => {
    let live = true
    teamsApi.listRoutes().then((r) => { if (live) setRoutes(r) }).catch(() => {})
    teamsApi.listTeams().then((t) => { if (live) setTeams(t) }).catch(() => {})
    return () => { live = false }
  }, [])

  const locked = category !== null && isLockedCategory(category)
  const structured = category === 'data_problem' && about?.kind === 'office'
  const queues = useMemo(() => teams.filter((t) => t.takes_tickets), [teams])
  const chosen = teamId ? queues.find((t) => t.id === teamId) ?? null : null
  const route = category ? routes.find((r) => r.category === category) ?? null : null

  const goesTo = (() => {
    if (!category) return ''
    if (locked) return "Goes to: your clinic's Masters"
    if (chosen) return chosen.kind === 'master_triage' ? "Goes to: your clinic's Masters" : `Goes to: ${teamLabel(chosen.name)} team`
    if (!route) return ''
    if (route.to_masters) return "Goes to: your clinic's Masters"
    return `Goes to: ${teamLabel(route.team_name)} team`
  })()

  const builtSubject = structured && whatsWrong && about ? officeSubject(whatsWrong, about.label) : ''
  const finalSubject = (builtSubject || subject).trim()
  const trimmedBody = body.trim()

  const pick = (c: TicketCategory) => {
    setCategory(c)
    setError('')
    // A locked category never goes anywhere but the Masters.
    if (isLockedCategory(c)) { setElsewhere(false); setTeamId(null) }
  }

  const send = async () => {
    if (!category) { setError("Pick what it's about first."); return }
    if (structured && !whatsWrong) { setError("Pick what's wrong with this office."); return }
    if (!trimmedBody) { setError('Say what happened, so someone can act on it without asking first.'); return }
    if (finalSubject.length > MAX_SUBJECT || trimmedBody.length > MAX_BODY) {
      setError('That is longer than the limit. Shorten it and try again.')
      return
    }
    const found = refuse({ subject: finalSubject, body: trimmedBody })
    if (found) { setRefusal(found); return }
    setSending(true)
    setError('')
    try {
      const created = await ticketsApi.file({
        category,
        subject: finalSubject,
        body: trimmedBody,
        ...(teamId && !locked ? { teamId } : {}),
        ...(about ? { about: { kind: about.kind, id: about.id } } : {}),
        contextPath,
        techDetails,
      })
      setSent(created)
    } catch (e) {
      const server = refusalFromError(e)
      if (server) { setRefusal(server); return }
      setError(e instanceof Error ? e.message : 'Could not send that')
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    const where = sent.team_kind === 'master_triage' || !sent.team_name ? 'your Masters' : teamLabel(sent.team_name)
    const num = ticketNumberText(sent.number)
    const href = ticketLink(sent.id)
    return (
      <div className="grid gap-3" aria-live="polite">
        <Alert intent="positive" title={`Sent to ${where} as ${num}`}>
          Answers come back to you here, under Tickets, and as a pop-up.
        </Alert>
        <div className="flex flex-wrap gap-2">
          {href && (
            <Button variant="primary" onClick={() => { onClose(); navigate(href) }}>
              {`Open ${num}`}
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setSent(null); setBody(''); setSubject(''); setWhatsWrong(null); setCategory(null); setAbout(null)
              setTeamId(null); setElsewhere(false)
            }}
          >
            Ask something else
          </Button>
        </div>
      </div>
    )
  }

  /* The ticket's inset box: 12 by 16 in, the second surface inside a hairline
     at radius 6; its icon tile is the panel head's (`.panel-tile`). */
  const insetBox =
    'flex flex-wrap items-center gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] ' +
    'bg-[var(--ds-color-surface-2)] px-4 py-3'
  const insetIcon = 'panel-tile'

  return (
    <div className="grid gap-4">
      <p className="hint">Ask a question or report a problem. Say which page; we link it for you.</p>

      <ChoiceRow
        legend="What's this about?"
        options={TICKET_CATEGORIES.map((c) => ({ value: c, label: TICKET_CATEGORY_LABEL[c], hint: TICKET_CATEGORY_HINT[c] }))}
        value={category}
        onChange={pick}
        disabled={sending}
      />

      {about && (
        <div className={insetBox}>
          <span className={insetIcon}><Icon name="map-pin" size="sm" /></span>
          <p className="min-w-0 flex-1 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)]">
            {`About: ${about.label}`}
            <small className="block text-[length:var(--fs-12)] font-medium text-[var(--ds-color-muted)]">Office, linked for you</small>
          </p>
          <Button size="sm" variant="ghost" onClick={() => { setAbout(null); setWhatsWrong(null) }}>
            Remove the link
          </Button>
        </div>
      )}

      {structured && (
        <div className="grid gap-2">
          <ChoiceRow
            legend="What's wrong?"
            layout="wrap"
            options={WHATS_WRONG.map((w) => ({ value: w.key, label: w.label }))}
            value={whatsWrong}
            onChange={setWhatsWrong}
            disabled={sending}
          />
          {builtSubject && <p className="text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{`Subject: ${builtSubject}`}</p>}
        </div>
      )}

      {category && goesTo && (
        <div className="grid gap-2">
          <div className={insetBox}>
            <span className={insetIcon}><Icon name="users" size="sm" /></span>
            <p className="min-w-0 flex-1 text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)]">{goesTo}</p>
            {!locked && (
              <Button size="sm" variant="ghost" aria-expanded={elsewhere} onClick={() => setElsewhere((o) => !o)}>
                Send somewhere else
              </Button>
            )}
          </div>
          {!locked && elsewhere && (
            <ChoiceRow
              legend="Send it to"
              hideLegend
              layout="wrap"
              options={queues.map((q) => ({
                value: q.id, label: q.kind === 'master_triage' ? "Your clinic's Masters" : teamLabel(q.name),
              }))}
              value={teamId}
              onChange={setTeamId}
              disabled={sending}
            />
          )}
        </div>
      )}

      {!structured && (
        <div>
          <Field label="Subject" hint="Optional. One line, so it's easy to find.">
            {(f) => (
              <Input
                value={subject}
                onChange={(e) => { setSubject(e.target.value); setRefusal(null) }}
                disabled={sending}
                maxLength={MAX_SUBJECT}
                {...f}
              />
            )}
          </Field>
          <SensitiveWarning text={subject} refusal={refusal?.field === 'subject' ? refusal : null} standing={false} />
        </div>
      )}

      <div>
        {/* The limit shares the hint's one line (one text run, one baseline):
            the hint is kept short enough that both fit the drawer's 531. */}
        <Field
          label="Details"
          hint={`What you did, what you expected, what happened instead. ${LIMIT_LINE}`}
        >
          {(f) => (
            <Textarea
              value={body}
              onChange={(e) => { setBody(e.target.value); setRefusal(null) }}
              rows={5}
              disabled={sending}
              {...f}
            />
          )}
        </Field>
        <SensitiveWarning text={body} refusal={refusal && refusal.field !== 'subject' ? refusal : null} standing={false} />
        {/* Under Details: the standing line, always. */}
        <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">
          <Icon name="shield" size="sm" />
          <span>{STANDING_LINE}</span>
        </p>
      </div>

      <TechDetailsNote details={techDetails} />

      <div aria-live="polite">
        {error && <Alert intent="negative" onDismiss={() => setError('')}>{error}</Alert>}
      </div>

      {/* The action row, apart from the last field by the standard's 24 (16
          from the grid, 8 here). */}
      {/* On a phone (under 30rem) the row is stuck to the drawer's foot as the
          scroll passes: the drawer's surface, a hairline above, and the safe-
          area inset below, so Send is always at the thumb. The negative
          margins carry it across the body's 16 padding to the sheet's edges. */}
      <div className="mt-2 flex flex-wrap items-center gap-3 max-[30rem]:sticky max-[30rem]:bottom-0 max-[30rem]:z-10 max-[30rem]:-mx-4 max-[30rem]:-mb-4 max-[30rem]:flex-nowrap max-[30rem]:border-t max-[30rem]:border-[var(--ds-color-line-2)] max-[30rem]:bg-[var(--ds-color-surface)] max-[30rem]:px-4 max-[30rem]:pt-3 max-[30rem]:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        {/* Phone targets: Send is the 48 phone tap,
            Cancel the 44 touch target. */}
        <Button variant="primary" icon="send" loading={sending} onClick={() => void send()} className="max-[30rem]:min-h-[var(--ds-size-phoneTap)] max-[30rem]:flex-1">Send</Button>
        <Button variant="ghost" onClick={onClose} className="max-[30rem]:min-h-[var(--ds-size-touch)]">Cancel</Button>
      </div>
    </div>
  )
}
