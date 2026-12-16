import { Fragment, useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { api } from '../../lib/api'
import { refuse, refusalFromError, type Refusal } from '../../lib/phiGuard'
import { ROLE_LABEL } from '../../lib/roles'
import {
  actingCountsText, CEILING_CHOICE, CEILING_LABEL, CEILINGS, destinationsFor, isWorkingTeam, LOCKED_CATEGORIES,
  openTicketsText, peopleOnTeams, receivesText, RECEIVES_LABEL, roleFromLabel, ROUTE_NOUN, ROUTED_CATEGORIES,
  teamLabel, teamsApi, type Team, type TeamMember, type TicketRouteRow,
} from '../../lib/teamsApi'
import type { CurrentUser, Role, TeamCeiling } from '../../lib/types'
import ActionRow from '../../ui/ActionRow'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Checkbox from '../../ui/Checkbox'
import Chip from '../../ui/Chip'
import ChoiceRow from '../../ui/ChoiceRow'
import EmptyState from '../../ui/EmptyState'
import Field from '../../ui/Field'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import SensitiveWarning from '../../ui/SensitiveWarning'
import Skeleton from '../../ui/Skeleton'
import StatusPill from '../../ui/StatusPill'
import { useToast } from '../../ui/Toast'
import ArchiveDialog from './ArchiveDialog'
import CeilingDialog from './CeilingDialog'
import SetupPrompts, { setupPrompts } from './SetupPrompts'
import TeamSetup from './TeamSetup'

/**
 * Master Settings > Teams: the team cards, the setup prompts, where
 * tickets go, the people view, creating a team, the setup steps and the
 * ceiling and archive dialogs.
 *
 * Only a Master reaches this page (the route's `RequireRole min="owner"`),
 * and only a Master's `GET /teams` carries ceilings, members and counts.
 * Every write is the server's to allow: this page never works out on its own
 * who may do what, it shows what the server answered and redraws from a
 * fresh read after each change.
 */

const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }

const CARD =
  'rounded-[var(--r-l)] border border-[var(--line)] bg-[var(--surface)] p-[var(--panel-pad)] scroll-mt-4'

export default function TeamsTab() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const { toast } = useToast()

  const [teams, setTeams] = useState<Team[]>([])
  const [users, setUsers] = useState<CurrentUser[]>([])
  const [routes, setRoutes] = useState<TicketRouteRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [ceilingFor, setCeilingFor] = useState<{ team: Team; to: TeamCeiling } | null>(null)
  const [archiveFor, setArchiveFor] = useState<Team | null>(null)
  const [offerArchive, setOfferArchive] = useState(false)
  const [focusCreateForm, setFocusCreateForm] = useState(false)

  const setupOpen = params.get('setup') === '1'
  const setSetupOpen = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set('setup', '1')
    else next.delete('setup')
    setParams(next)
  }

  const load = useCallback(async () => {
    setError('')
    try {
      const [t, u, r] = await Promise.all([teamsApi.listTeams(), api.listUsers(), teamsApi.listRoutes()])
      setTeams(t)
      setUsers(u)
      setRoutes(r)
      return t
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the teams. Try again.')
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect -- the first read of the page
  useEffect(() => { void load() }, [load])

  // A setup prompt or a notification opens a place on this page by its
  // address (`#team-<id>`, `#teams-people`, `#teams-routes`).
  useEffect(() => {
    if (loading || !location.hash) return
    const el = document.getElementById(location.hash.slice(1))
    el?.scrollIntoView?.({ block: 'start' })
  }, [loading, location.hash])

  // "Only need a team or two?" (from the page, or from inside the wizard):
  // close the wizard if it is open and go straight to Create a team, once
  // the page it lives on has actually redrawn.
  useEffect(() => {
    if (setupOpen || !focusCreateForm) return
    const el = document.getElementById('teams-create-team')
    el?.scrollIntoView?.({ block: 'start' })
    el?.querySelector<HTMLInputElement>('input')?.focus()
    // oxlint-disable-next-line react/set-state-in-effect -- a one-shot flag, cleared once it has done its job
    setFocusCreateForm(false)
  }, [setupOpen, focusCreateForm])

  const goToCreateForm = () => {
    setFocusCreateForm(true)
    setSetupOpen(false)
  }

  const prompts = useMemo(() => setupPrompts({ teams, users }), [teams, users])
  const active = teams.filter((t) => !t.archived)
  const archived = teams.filter((t) => t.archived)

  const refreshAfter = async (message: string) => {
    toast({ intent: 'positive', title: message })
    await load()
  }

  const setupDone = async () => {
    setSetupOpen(false)
    const fresh = await load()
    const allStaff = fresh?.find((t) => t.kind === 'all_staff' && !t.archived)
    setOfferArchive(Boolean(allStaff && (allStaff.members ?? []).length === 0))
    toast({ intent: 'positive', title: 'Teams saved', body: 'Everyone affected gets a note in the app.' })
  }

  if (loading) return <Skeleton rows={6} />

  const allStaff = active.find((t) => t.kind === 'all_staff')

  return (
    <div className="space-y-[var(--space-7)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-[length:var(--fs-14)] text-[var(--muted)]">
          A team is a set of your people with a top access level and, from Basic up, a ticket queue. Putting
          someone on an Advanced team lets them work up to Advanced, and the other Masters are told.
        </p>
        {!setupOpen && (
          // ml-auto: once the column wraps under the intro it still keeps
          // the right edge, and the link's lines end on the button's edge.
          <div className="ml-auto flex flex-col items-end gap-1.5">
            <Button variant="primary" icon="users" onClick={() => setSetupOpen(true)}>Set up your teams</Button>
            <button
              type="button"
              className="focus-inset rounded-[var(--r-xs)] text-end text-[length:var(--fs-13)] max-[30rem]:min-h-11 font-medium text-[var(--accent)] [text-wrap:balance] hover:underline"
              onClick={goToCreateForm}
            >
              Only need a team or two? Create them one at a time
            </button>
          </div>
        )}
      </div>

      {error && (
        <Alert intent="negative" onDismiss={() => setError('')} actions={<Button size="sm" icon="refresh" onClick={() => void load()}>Retry</Button>}>
          {error}
        </Alert>
      )}

      {offerArchive && allStaff && (
        <Alert
          intent="info"
          title="All staff is empty"
          onDismiss={() => setOfferArchive(false)}
          actions={<Button size="sm" onClick={() => { setOfferArchive(false); setArchiveFor(allStaff) }}>Archive All staff</Button>}
        >
          Everyone is on a team of their own now. All staff can be archived; it is never created again.
        </Alert>
      )}

      {setupOpen ? (
        <TeamSetup
          teams={teams} users={users} routes={routes}
          onClose={() => setSetupOpen(false)} onDone={() => void setupDone()} onCreateOneAtATime={goToCreateForm}
        />
      ) : (
        <>
          <SetupPrompts prompts={prompts} />

          {/* Each card is only as tall as its own content: a short card (Master
              triage) beside a tall one (All staff) does not stretch to it, which
              would show about 150 px of empty space. */}
          <div className="grid grid-cols-1 items-start gap-[var(--space-5)] lg:grid-cols-2">
            {active.map((team) => (
              <TeamCard
                key={team.id}
                team={team}
                users={users}
                onCeiling={(to) => setCeilingFor({ team, to })}
                onArchive={() => setArchiveFor(team)}
                onChanged={refreshAfter}
                onError={setError}
              />
            ))}
          </div>

          {archived.length > 0 && (
            <p className="byline">
              Archived: {archived.map((t) => teamLabel(t.name)).join(', ')}. Archived teams keep their history.
            </p>
          )}

          <CreateTeamForm onCreated={(t) => void refreshAfter(`${teamLabel(t.name)} created`)} />

          <RoutesSection teams={teams} routes={routes} onSaved={(r) => { setRoutes(r); void refreshAfter('Ticket routes saved') }} onError={setError} />

          <PeopleSection users={users} teams={teams} />
        </>
      )}

      {ceilingFor && (
        <CeilingDialog
          team={ceilingFor.team}
          to={ceilingFor.to}
          teams={teams}
          onClose={() => setCeilingFor(null)}
          onSaved={(t) => { setCeilingFor(null); void refreshAfter(`${teamLabel(t.name)} now goes up to ${ROLE_LABEL[ceilingFor.to]}`) }}
        />
      )}
      {archiveFor && (
        <ArchiveDialog
          team={archiveFor}
          teams={teams}
          onClose={() => setArchiveFor(null)}
          onArchived={(t) => { setArchiveFor(null); void refreshAfter(`${teamLabel(t.name)} archived`) }}
        />
      )}
    </div>
  )
}

// --- One team -------------------------------------------------------------------

function TeamCard({
  team, users, onCeiling, onArchive, onChanged, onError,
}: {
  team: Team
  users: CurrentUser[]
  onCeiling: (to: TeamCeiling) => void
  onArchive: () => void
  onChanged: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const headingId = useId()
  const name = teamLabel(team.name)
  const members = team.members ?? []
  const leads = members.filter((m) => m.is_lead && !m.disabled)
  const triage = team.kind === 'master_triage'

  if (triage) {
    const extra = (team.receives ?? []).filter((c) => !(LOCKED_CATEGORIES as readonly string[]).includes(c))
    return (
      <section aria-labelledby={headingId} id={`team-${team.id}`} className={CARD}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 id={headingId} className="t-heading-03 text-[var(--ink)]">{name}</h3>
          <Chip size="sm">Fixed</Chip>
        </div>
        <p className="mt-2 text-[length:var(--fs-14)] text-[var(--ink)]">Its workers are the clinic's Masters.</p>
        <dl className="mt-2 space-y-1 text-[length:var(--fs-14)]">
          <div><dt className="sr-only">Always receives</dt><dd>Always receives: {receivesText(LOCKED_CATEGORIES)}</dd></div>
          {extra.length > 0 && <div><dt className="sr-only">Also receives</dt><dd>Also receives: {receivesText(extra)}</dd></div>}
          <div><dt className="sr-only">Open tickets</dt><dd className="text-[var(--muted)]">{openTicketsText(team.open_tickets)}</dd></div>
        </dl>
      </section>
    )
  }

  const counts = actingCountsText(team.acting_counts)
  return (
    <section aria-labelledby={headingId} id={`team-${team.id}`} className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        {/* One line with "..." and the whole name on hover. A phone has no
            hover and no other record of the team, so there the whole name
            wraps. */}
        <h3
          id={headingId}
          className="t-heading-03 min-w-0 truncate text-[var(--ink)] max-[47.5rem]:overflow-visible max-[47.5rem]:whitespace-normal max-[47.5rem]:[overflow-wrap:anywhere]"
          title={name}
        >
          {name}
        </h3>
        {team.ceiling && <Chip size="sm">{CEILING_LABEL[team.ceiling]}</Chip>}
        {!team.takes_tickets && (
          <StatusPill intent="declined" size="record">No one here can work tickets</StatusPill>
        )}
      </div>
      {team.description ? <p className="byline mt-1">{team.description}</p> : null}

      <dl className="mt-3 grid grid-cols-1 gap-1 text-[length:var(--fs-14)] sm:grid-cols-2">
        {/* Each count is one unbreakable piece, so a line never ends on
            "1" with "Lite" below it; the line breaks only at a " · ", and
            balanced, so no count sits alone on the second line. */}
        <div><dt className="sr-only">People</dt><dd className="[text-wrap:balance]">{counts ? counts.split(' · ').map((part, i) => (
          <Fragment key={part}>{i > 0 && ' · '}<span className="whitespace-nowrap">{part}</span></Fragment>
        )) : 'No one yet'}</dd></div>
        <div><dt className="sr-only">Leads</dt><dd>{leads.length ? `Leads: ${leads.map((m) => m.name).join(', ')}` : 'No lead'}</dd></div>
        <div><dt className="sr-only">Open tickets</dt><dd>{openTicketsText(team.open_tickets)}</dd></div>
        <div>
          <dt className="sr-only">Receives</dt>
          <dd>{(team.receives ?? []).length ? `Receives: ${receivesText(team.receives)}` : 'Receives no ticket kinds'}</dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Access level" className="w-40">
          {(f) => (
            <Select
              // Never a blank select: a team
              // this page draws always has a ceiling on the wire; if one
              // somehow arrives missing, this reads as the lowest option
              // rather than matching no <option> at all.
              value={team.ceiling ?? CEILINGS[0]}
              onChange={(e) => { if (e.target.value !== team.ceiling) onCeiling(e.target.value as TeamCeiling) }}
              size="sm"
              aria-label={`${name} access level`}
              {...f}
            >
              {CEILINGS.map((c) => <option key={c} value={c}>{ROLE_LABEL[c]}</option>)}
            </Select>
          )}
        </Field>
        {team.kind === 'team' && <RenameControl team={team} onRenamed={onChanged} />}
        {/* Archiving deletes nothing, so no trash glyph; a real delete
            (UsersTab's Remove) keeps its own. */}
        <Button size="sm" variant="secondary" onClick={onArchive}>Archive</Button>
      </div>

      <MemberList team={team} users={users} onChanged={onChanged} onError={onError} />
    </section>
  )
}

function RenameControl({ team, onRenamed }: { team: Team; onRenamed: (message: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const name = teamLabel(team.name)

  if (draft === null) {
    return <Button size="sm" variant="ghost" icon="pencil" onClick={() => setDraft(team.name)}>Rename</Button>
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const next = draft.trim()
    if (!next) { setError('Give the team a name.'); return }
    const refused = refuse({ name: next })
    if (refused) { setRefusal(refused); return }
    setBusy(true)
    try {
      await teamsApi.updateTeam(team.id, { name: next })
      setDraft(null)
      await onRenamed(`${name} is now ${next}`)
    } catch (err) {
      const server = refusalFromError(err)
      if (server) setRefusal(server)
      else setError(err instanceof Error ? err.message : 'Could not rename the team. Nothing changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="flex w-full flex-col gap-1" aria-label={`Rename ${name}`}>
      <span className="flex flex-wrap items-center gap-1">
        <Input
          autoFocus
          size="sm"
          className="w-48"
          value={draft}
          maxLength={60}
          aria-label={`New name for ${name}`}
          onChange={(e) => { setDraft(e.target.value); setRefusal(null); setError('') }}
          onKeyDown={(e) => { if (e.key === 'Escape') setDraft(null) }}
        />
        <Button type="submit" size="sm" variant="primary" loading={busy}>Save</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)} disabled={busy}>Cancel</Button>
      </span>
      <SensitiveWarning text={draft} refusal={refusal} />
      {error && <span role="alert" className="text-[length:var(--fs-12)] text-[var(--no)]">{error}</span>}
    </form>
  )
}

function MemberList({
  team, users, onChanged, onError,
}: {
  team: Team
  users: CurrentUser[]
  onChanged: (message: string) => Promise<void>
  onError: (message: string) => void
}) {
  const name = teamLabel(team.name)
  const members = team.members ?? []
  const [adding, setAdding] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const onTeam = new Set(members.map((m) => m.user_id))
  const candidates = users.filter((u) => !u.disabled_at && !onTeam.has(u.id))

  const run = async (key: string, work: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await work()
      await onChanged(message)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'That change did not save. Nothing changed.')
    } finally {
      setBusy(null)
    }
  }

  const canLead = (m: TeamMember) => {
    const role = roleFromLabel(m.team_role)
    return role !== null && RANK[role] >= RANK.staff
  }

  return (
    <div className="mt-4 border-t border-[var(--line)] pt-3">
      <p className="lbl mb-2">People ({members.length})</p>
      {members.length === 0 ? (
        <p className="byline">No one is on {name} yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]" aria-label={`People on ${name}`}>
          {members.map((m) => (
            /* An ActionRow: the person asks for
               6rem before the controls share the line, so on a phone Lead and
               Remove stay beside a name that fits; when it
               is narrower they drop under the name, at the right. */
            <ActionRow
              as="li"
              key={m.user_id}
              className="py-2"
              textBasis="6rem"
              actions={
                <>
                  <Checkbox
                    label="Lead"
                    aria-label={`${m.name} leads ${name}`}
                    checked={m.is_lead}
                    disabled={busy !== null || (!m.is_lead && !canLead(m))}
                    title={!canLead(m) ? 'A lead needs Basic or above on this team' : undefined}
                    onChange={(e) => void run(`lead-${m.user_id}`, () => teamsApi.putMember(team.id, m.user_id, e.target.checked),
                      e.target.checked ? `${m.name} now leads ${name}` : `${m.name} no longer leads ${name}`)}
                  />
                  {removing === m.user_id ? (
                    <span className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-2">
                      <span className="hint min-w-0 [overflow-wrap:anywhere]">Take {m.name} off {name}?</span>
                      <Button size="sm" variant="danger-solid" loading={busy === `remove-${m.user_id}`}
                        onClick={() => void run(`remove-${m.user_id}`, () => teamsApi.removeMember(team.id, m.user_id), `${m.name} is off ${name}`)
                          .then(() => setRemoving(null))}>
                        Yes
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" icon="x" aria-label={`Remove ${m.name} from ${name}`} onClick={() => setRemoving(m.user_id)}>
                      Remove
                    </Button>
                  )}
                </>
              }
            >
              <span className="text-[length:var(--fs-14)] font-medium text-[var(--ink)]">{m.name}</span>
              <span className="byline block">
                {m.granted_role}
                {m.team_role && m.team_role !== m.granted_role ? ` · works at ${m.team_role} here` : ''}
                {m.disabled ? ' · disabled' : ''}
              </span>
            </ActionRow>
          ))}
        </ul>
      )}

      {team.kind === 'team' && candidates.length > 0 && (
        <div className="mt-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Add a person" className="w-56">
              {(f) => (
                <Select value={adding} onChange={(e) => setAdding(e.target.value)} size="sm" aria-label={`Add a person to ${name}`} {...f}>
                  {candidates.map((u) => (
                    <option key={u.id} value={u.id}>{`${u.display_name || u.username}${u.role === 'owner' ? ' (Master)' : ''}`}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              size="sm"
              icon="user-plus"
              disabled={!adding || busy !== null}
              onClick={() => {
                const who = candidates.find((u) => u.id === adding)
                void run('add', () => teamsApi.putMember(team.id, adding, false), `${who?.display_name || who?.username || 'They'} joined ${name}`)
                  .then(() => setAdding(''))
              }}
            >
              Add
            </Button>
          </div>
          {/* Apart from the row's own controls, not squeezed against the
              button by the row's flex gap. */}
          <p className="hint mt-3">Placing someone here takes them off All staff.</p>
        </div>
      )}
    </div>
  )
}

// --- Creating a team ----------------------------------------------------------------

function CreateTeamForm({ onCreated }: { onCreated: (team: Team) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [ceiling, setCeiling] = useState<TeamCeiling>('staff')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) { setError('Give the team a name.'); return }
    const refused = refuse({ name: trimmed, description: description.trim() })
    if (refused) { setRefusal(refused); return }
    setBusy(true)
    setError('')
    try {
      const team = await teamsApi.createTeam({ name: trimmed, description: description.trim(), ceiling })
      setName('')
      setDescription('')
      setCeiling('staff')
      onCreated(team)
    } catch (err) {
      const server = refusalFromError(err)
      if (server) setRefusal(server)
      else setError(err instanceof Error ? err.message : 'Could not create the team. Nothing was created.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="Create a team" id="teams-create-team" onSubmit={submit} className={`${CARD} scroll-mt-4`}>
      <h3 className="region-title">Create a team</h3>
      <div className="mt-3 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Team name" hint="Up to 60 characters. Starters: Referrals, Scheduling, Front desk.">
            {(f) => (
              <Input value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setRefusal(null); setError('') }} {...f} />
            )}
          </Field>
          <Field label="What it does (optional)">
            {(f) => (
              <Input value={description} maxLength={200} onChange={(e) => { setDescription(e.target.value); setRefusal(null) }} {...f} />
            )}
          </Field>
        </div>
        <SensitiveWarning text={`${name} ${description}`} refusal={refusal} />
        <ChoiceRow
          legend="Access level"
          options={CEILINGS.map((c) => ({ value: c, label: CEILING_CHOICE[c] }))}
          value={ceiling}
          onChange={setCeiling}
        />
      </div>
      {/* A separate action row, apart from the field stack, so the button
          never reads as touching the last choice row above it. */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {error && <p role="alert" className="text-[length:var(--fs-14)] text-[var(--no)]">{error}</p>}
        <Button type="submit" variant="primary" icon="plus" loading={busy}>Create team</Button>
      </div>
    </form>
  )
}

// --- Where tickets go -------------------------------------------------------------------

function RoutesSection({
  teams, routes, onSaved, onError,
}: {
  teams: Team[]
  routes: TicketRouteRow[]
  onSaved: (routes: TicketRouteRow[]) => void
  onError: (message: string) => void
}) {
  const headingId = useId()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const options = destinationsFor(teams)
  const byCategory = new Map(routes.map((r) => [r.category, r]))
  const changed = Object.entries(draft).filter(([c, id]) => byCategory.get(c)?.team_id !== id)

  const save = async () => {
    setBusy(true)
    try {
      const saved = await teamsApi.putRoutes(Object.fromEntries(changed))
      setDraft({})
      onSaved(saved)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save where tickets go. Nothing changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={headingId} id="teams-routes" className={CARD}>
      <h3 id={headingId} className="region-title">Where tickets go</h3>
      <p className="byline mt-1">
        Three kinds of ticket go to a team you choose. The other three always go to your clinic's Masters.
      </p>
      <div className="mt-3 space-y-3">
        {ROUTED_CATEGORIES.map((c) => {
          const current = byCategory.get(c)
          const value = draft[c] ?? current?.team_id ?? ''
          return (
            <div key={c} className="flex flex-wrap items-center gap-3">
              <span className="w-56 text-[length:var(--fs-14)] text-[var(--ink)]">{RECEIVES_LABEL[c]}</span>
              <Select
                value={value}
                size="sm"
                className="w-56"
                aria-label={`${ROUTE_NOUN[c]} go to`}
                onChange={(e) => setDraft((d) => ({ ...d, [c]: e.target.value }))}
              >
                {options.map((t) => <option key={t.id} value={t.id}>{teamLabel(t.name)}</option>)}
              </Select>
            </div>
          )
        })}
        {LOCKED_CATEGORIES.map((c) => (
          <div key={c} className="flex flex-wrap items-center gap-3 text-[length:var(--fs-14)]">
            <span className="w-56 text-[var(--ink)]">{RECEIVES_LABEL[c]}</span>
            <span className="text-[var(--muted)]">Goes to your clinic's Masters</span>
          </div>
        ))}
      </div>
      <Button className="mt-3" variant="primary" size="sm" disabled={changed.length === 0 || busy} loading={busy} onClick={() => void save()}>
        Save where tickets go
      </Button>
    </section>
  )
}

// --- The people view ---------------------------------------------------------------------

function PeopleSection({ users, teams }: { users: CurrentUser[]; teams: Team[] }) {
  const headingId = useId()
  const people = peopleOnTeams(users, teams)
  const usesTeams = teams.some(isWorkingTeam)
  return (
    <section aria-labelledby={headingId} id="teams-people" className={CARD}>
      <h3 id={headingId} className="region-title">People</h3>
      <p className="byline mt-1">
        Each person, their teams, and what they work as. Place people from a team's card.
      </p>
      {users.length === 0 ? (
        <EmptyState icon="users" title="No one yet">Add people under Users.</EmptyState>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--line)]">
          {users.map((u) => {
            const p = people.get(u.id)
            const display = u.display_name || u.username
            const acting = p?.acting ?? u.role
            const below = RANK[acting] < RANK[u.role]
            return (
              /* An ActionRow: the name keeps one
                 line with "..." and says itself on hover (on a phone, with no
                 hover, it wraps); the teams take what is left and drop to
                 their own line when that is under 8rem, so a pill never sits
                 past the row; the role drops under them, at the right. */
              <ActionRow
                as="li"
                key={u.id}
                aria-label={display}
                className="py-2"
                textClassName="flex flex-wrap items-center gap-2"
                actions={
                  <span className="min-w-0 text-right text-[length:var(--fs-14)] text-[var(--ink)]">
                    {below ? `${ROLE_LABEL[u.role]} · works as ${ROLE_LABEL[acting]}` : ROLE_LABEL[u.role]}
                    {below && p?.reason && <span className="byline block">{p.reason}</span>}
                    {p?.onlyViaAllStaff && <span className="byline block">only through All staff</span>}
                  </span>
                }
              >
                <span
                  className="w-40 max-w-full min-w-0 truncate text-[length:var(--fs-14)] font-medium text-[var(--ink)] max-[47.5rem]:overflow-visible max-[47.5rem]:whitespace-normal max-[47.5rem]:[overflow-wrap:anywhere]"
                  title={display}
                >
                  {display}
                </span>
                <span className="flex min-w-0 flex-[1_1_8rem] flex-wrap gap-1">
                  {/* A long team name ends in "..." with the whole name on hover; a phone
                      has no hover, so there the chip wraps the whole name.
                      `contents` keeps the chip a flex child of the row. */}
                  {(p?.teams ?? []).map((t) => (
                    <span key={t.id} title={t.name} className="contents">
                      <Chip
                        size="sm"
                        className="max-[47.5rem]:[&>span]:overflow-visible max-[47.5rem]:[&>span]:whitespace-normal max-[47.5rem]:[&>span]:[overflow-wrap:anywhere]"
                      >
                        {teamLabel(t.name)}
                      </Chip>
                    </span>
                  ))}
                  {p?.noTeam && usesTeams && u.role !== 'owner' && (
                    <StatusPill intent="declined" size="compact">No team</StatusPill>
                  )}
                </span>
              </ActionRow>
            )
          })}
        </ul>
      )}
    </section>
  )
}
