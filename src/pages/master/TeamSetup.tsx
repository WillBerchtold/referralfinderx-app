import { useId, useMemo, useState, type ReactNode } from 'react'
import { refuse, type Refusal } from '../../lib/phiGuard'
import { ROLE_LABEL } from '../../lib/roles'
import {
  CEILING_CHOICE, CEILINGS, lowerRole, peopleCount, peopleOnTeams, ROUTE_NOUN, ROUTED_CATEGORIES, roleAtLeast,
  teamLabel, teamsApi,
  type CeilingPreview, type Team, type TicketRouteRow,
} from '../../lib/teamsApi'
import type { CurrentUser, Role, TeamCeiling } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Checkbox from '../../ui/Checkbox'
import ChoiceRow from '../../ui/ChoiceRow'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import SensitiveWarning from '../../ui/SensitiveWarning'
import Skeleton from '../../ui/Skeleton'

/**
 * Setting up:
 * five steps, one screen each, then a review by name before the one save.
 *
 *   1. Name the teams (starters: Referrals, Scheduling, Front desk).
 *   2. Set each ceiling, one line per choice.
 *   3. Place people. "Placing someone here takes them off All staff." Nobody
 *      has to be placed to move on: whoever is left simply stays on All
 *      staff, keeping what All staff gives them, and the step names who that
 *      is. Placing someone later, from the Teams page, still takes them off
 *      it then.
 *   4. Pick leads (Basic or above on that team).
 *   5. Route tickets (to a team someone can answer, or Master triage).
 *
 * The review runs the ceiling preview for every existing team whose ceiling
 * the setup changes, lists what each person will work as, and names everyone
 * who will stay on All staff (nobody placed on a drafted team). The save
 * then runs the server's own routes in the one order that keeps each step
 * valid: ceiling changes first (while their preview tokens are fresh), then
 * names, new teams, places and leads, removals last (so nobody is ever on no
 * team -- a person taken off a drafted team without being placed elsewhere
 * falls back to All staff, the server's own rule). It stops at the first
 * refusal and says what did not save; nothing is retried on its own. An
 * emptied All staff is offered for archiving afterwards, on the Teams page
 * (never while someone is still on it).
 */

const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }
const CEILING_OPTIONS = CEILINGS.map((c) => ({ value: c, label: CEILING_CHOICE[c] }))
const STARTERS = ['Referrals', 'Scheduling', 'Front desk']
const STEPS = ['Name the teams', "Set each team's access level", 'Place people', 'Pick leads', 'Route tickets'] as const

interface Draft {
  key: string
  name: string
  ceiling: TeamCeiling
  existingId?: string
}

let draftSeq = 0
const nextKey = () => `draft-${++draftSeq}`

function actingFrom(role: Role, ceilings: TeamCeiling[]): Role {
  if (role === 'owner') return 'owner'
  if (ceilings.length === 0) return 'lite'
  const best = ceilings.reduce<Role>((acc, c) => (RANK[c] > RANK[acc] ? c : acc), 'lite')
  return lowerRole(role, best)
}

export default function TeamSetup({
  teams, users, routes, onClose, onDone, onCreateOneAtATime,
}: {
  teams: readonly Team[]
  users: readonly CurrentUser[]
  routes: readonly TicketRouteRow[]
  onClose: () => void
  onDone: () => void
  /** Only need a team or two: skip the wizard and go straight to the Teams
   *  page's own "Create a team" form. Omitted, the line is not offered. */
  onCreateOneAtATime?: () => void
}) {
  const headingId = useId()
  const existing = useMemo(() => teams.filter((t) => t.kind === 'team' && !t.archived), [teams])
  const triageId = routes.find((r) => r.to_masters && r.team_id)?.team_id ?? teams.find((t) => t.kind === 'master_triage')?.id ?? ''
  const people = useMemo(() => users.filter((u) => u.role !== 'owner' && !u.disabled_at), [users])
  const today = useMemo(() => peopleOnTeams(users, teams), [users, teams])

  // The draft opens from the teams the clinic already has: their names,
  // ceilings, people and leads, and the routes that point at them.
  const [initial] = useState(() => {
    const drafts: Draft[] = existing.map((t) => ({
      key: nextKey(), name: t.name, ceiling: (t.ceiling ?? 'staff') as TeamCeiling, existingId: t.id,
    }))
    const placed: Record<string, string[]> = {}
    const leads: Record<string, string[]> = {}
    for (const d of drafts) {
      const team = existing.find((t) => t.id === d.existingId)
      placed[d.key] = (team?.members ?? []).map((m) => m.user_id)
      leads[d.key] = (team?.members ?? []).filter((m) => m.is_lead).map((m) => m.user_id)
    }
    const routeChoice: Record<string, string> = {}
    for (const c of ROUTED_CATEGORIES) {
      const current = routes.find((x) => x.category === c)?.team_id
      const draft = drafts.find((d) => d.existingId && d.existingId === current)
      routeChoice[c] = draft ? `draft:${draft.key}` : `team:${triageId}`
    }
    return { drafts, placed, leads, routeChoice }
  })

  const [step, setStep] = useState(0) // 0-4 the steps, 5 the review
  const [drafts, setDrafts] = useState<Draft[]>(initial.drafts)
  const [placed, setPlaced] = useState<Record<string, string[]>>(initial.placed)
  const [leads, setLeads] = useState<Record<string, string[]>>(initial.leads)
  const [routeChoice, setRouteChoice] = useState<Record<string, string>>(initial.routeChoice)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [previews, setPreviews] = useState<Record<string, CeilingPreview> | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const draftName = (d: Draft) => d.name.trim()
  const teamRoleOn = (u: CurrentUser, d: Draft): Role => lowerRole(u.role, d.ceiling)
  const onDraft = (d: Draft) => placed[d.key] ?? []

  // --- Step checks --------------------------------------------------------------

  const names = drafts.map((d) => draftName(d).toLowerCase())
  const blank = names.some((n) => !n)
  const duplicate = names.some((n, i) => n && names.indexOf(n) !== i)
  const unplaced = people.filter((u) => !drafts.some((d) => onDraft(d).includes(u.id)))
  const answering = (d: Draft) =>
    d.ceiling !== 'lite' && users.some((u) => onDraft(d).includes(u.id) && roleAtLeast(teamRoleOn(u, d), 'staff'))

  // Step 2 never blocks on who is left: they simply stay on All staff (the
  // server's own rule keeps them there), and the step names them.
  const canNext = step === 0 ? drafts.length > 0 && !blank && !duplicate : true

  const goNext = () => {
    if (step === 0) {
      const refused = refuse(Object.fromEntries(drafts.map((d, i) => [`team_${i + 1}`, d.name])))
      if (refused) { setRefusal(refused); return }
    }
    if (step === 4) void loadPreviews()
    setStep((s) => s + 1)
  }

  // --- The review's previews ------------------------------------------------------

  const ceilingChanges = drafts.filter((d) => {
    const team = existing.find((t) => t.id === d.existingId)
    return team && team.ceiling !== d.ceiling
  })

  const loadPreviews = async () => {
    setPreviews(null)
    setPreviewError('')
    try {
      const out: Record<string, CeilingPreview> = {}
      for (const d of ceilingChanges) out[d.key] = await teamsApi.ceilingPreview(d.existingId!, d.ceiling)
      setPreviews(out)
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : 'Could not work out the effect of the access-level changes.')
    }
  }

  // --- Saving ---------------------------------------------------------------------

  const resolveRoute = (value: string, ids: Record<string, string>): string | null => {
    if (value.startsWith('team:')) return value.slice(5) || null
    if (value.startsWith('draft:')) return ids[value.slice(6)] ?? null
    return null
  }

  const save = async () => {
    setSaving(true)
    setSaveError('')
    const ids: Record<string, string> = {}
    for (const d of drafts) if (d.existingId) ids[d.key] = d.existingId
    let doing = ''
    try {
      for (const d of ceilingChanges) {
        doing = `the access level of ${teamLabel(d.name)}`
        const preview = previews?.[d.key]
        await teamsApi.updateTeam(d.existingId!, {
          ceiling: d.ceiling,
          preview_token: preview?.preview_token,
          ...(preview?.needs_destination && triageId ? { destination_team_id: triageId } : {}),
        })
      }
      for (const d of drafts) {
        const team = existing.find((t) => t.id === d.existingId)
        if (team && draftName(d) !== team.name) {
          doing = `the name of ${teamLabel(team.name)}`
          await teamsApi.updateTeam(team.id, { name: draftName(d) })
        }
        if (!d.existingId) {
          doing = draftName(d)
          const created = await teamsApi.createTeam({ name: draftName(d), description: '', ceiling: d.ceiling })
          ids[d.key] = created.id
        }
      }
      for (const d of drafts) {
        const team = existing.find((t) => t.id === d.existingId)
        const before = new Set((team?.members ?? []).map((m) => m.user_id))
        const leadBefore = new Set((team?.members ?? []).filter((m) => m.is_lead).map((m) => m.user_id))
        const wantLeads = new Set(d.ceiling === 'lite' ? [] : leads[d.key] ?? [])
        for (const u of users) {
          if (!onDraft(d).includes(u.id)) continue
          const lead = wantLeads.has(u.id) && roleAtLeast(teamRoleOn(u, d), 'staff')
          if (!before.has(u.id) || leadBefore.has(u.id) !== lead) {
            doing = `placing ${u.display_name || u.username} on ${draftName(d)}`
            await teamsApi.putMember(ids[d.key], u.id, lead)
          }
        }
      }
      for (const d of drafts) {
        const team = existing.find((t) => t.id === d.existingId)
        for (const m of team?.members ?? []) {
          if (onDraft(d).includes(m.user_id)) continue
          doing = `taking ${m.name} off ${draftName(d)}`
          await teamsApi.removeMember(team!.id, m.user_id)
        }
      }
      const body: Record<string, string> = {}
      for (const c of ROUTED_CATEGORIES) {
        const id = resolveRoute(routeChoice[c] ?? '', ids)
        const current = routes.find((r) => r.category === c)?.team_id ?? null
        if (id && id !== current) body[c] = id
      }
      if (Object.keys(body).length > 0) {
        doing = 'where tickets go'
        await teamsApi.putRoutes(body)
      }
      onDone()
    } catch (e) {
      const why = e instanceof Error ? e.message : 'It was refused.'
      setSaveError(`Stopped at ${doing}: ${why} Nothing after it was saved. Check the Teams page, then run the setup again.`)
    } finally {
      setSaving(false)
    }
  }

  // --- Screens --------------------------------------------------------------------

  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)))

  const toggle = (map: Record<string, string[]>, set: (m: Record<string, string[]>) => void, key: string, id: string, on: boolean) => {
    const current = map[key] ?? []
    set({ ...map, [key]: on ? [...current, id] : current.filter((x) => x !== id) })
  }

  const personName = (u: CurrentUser) => u.display_name || u.username

  let body: ReactNode
  if (step === 0) {
    body = (
      <div className="space-y-3">
        <p className="byline">Name each team your clinic works in. You can add more later.</p>
        {onCreateOneAtATime && (
          <button
            type="button"
            className="focus-inset rounded-[var(--r-xs)] text-[length:var(--fs-13)] font-medium text-[var(--accent)] [text-wrap:balance] hover:underline"
            onClick={onCreateOneAtATime}
          >
            Only need a team or two? Create them one at a time
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <Button key={s} size="sm" variant="secondary" icon="plus" aria-label={`Add ${s}`}
              onClick={() => { setRefusal(null); setDrafts((ds) => [...ds, { key: nextKey(), name: s, ceiling: 'staff' }]) }}>
              {s}
            </Button>
          ))}
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setDrafts((ds) => [...ds, { key: nextKey(), name: '', ceiling: 'staff' }])}>
            Add a team
          </Button>
        </div>
        <ul className="space-y-2">
          {drafts.map((d, i) => (
            <li key={d.key} className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={`Team ${i + 1} name`}
                value={d.name}
                maxLength={60}
                className="w-64"
                onChange={(e) => { setRefusal(null); update(d.key, { name: e.target.value }) }}
              />
              {d.existingId ? (
                <span className="byline">Already a team</span>
              ) : (
                <Button size="sm" variant="ghost" icon="x" aria-label={`Remove team ${i + 1}`}
                  onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        {duplicate && <p role="alert" className="text-[length:var(--fs-14)] text-[var(--no)]">Two teams have the same name.</p>}
        <SensitiveWarning text={drafts.map((d) => d.name).join(' ')} refusal={refusal} />
      </div>
    )
  } else if (step === 1) {
    body = (
      <div className="grid gap-5">
        <p className="byline">A team's access level is the highest anyone works at on it. Only a Master is above every team.</p>
        {/* The same choice rows as Create a team, one set per drafted team. */}
        {drafts.map((d) => (
          <ChoiceRow
            key={d.key}
            legend={`${draftName(d)} goes up to`}
            options={CEILING_OPTIONS}
            value={d.ceiling}
            onChange={(c) => update(d.key, { ceiling: c })}
          />
        ))}
      </div>
    )
  } else if (step === 2) {
    body = (
      <div className="space-y-3">
        <p className="text-[length:var(--fs-14)] text-[var(--ink)]">Placing someone here takes them off All staff.</p>
        {unplaced.length > 0 && (
          <p role="status" className="byline">
            {peopleCount(unplaced.length, true)} {unplaced.length === 1 ? 'stays' : 'stay'} on All staff for now:{' '}
            {unplaced.map(personName).join(', ')}. You can place them later on the Teams page.
          </p>
        )}
        <ul className="divide-y divide-[var(--line)]">
          {people.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="w-40 text-[length:var(--fs-14)] font-medium text-[var(--ink)]">
                {personName(u)} <span className="byline">{ROLE_LABEL[u.role]}</span>
              </span>
              {drafts.map((d) => (
                <Checkbox
                  key={d.key}
                  label={draftName(d)}
                  aria-label={`${personName(u)} on ${draftName(d)}`}
                  checked={onDraft(d).includes(u.id)}
                  onChange={(e) => toggle(placed, setPlaced, d.key, u.id, e.target.checked)}
                />
              ))}
            </li>
          ))}
        </ul>
      </div>
    )
  } else if (step === 3) {
    body = (
      <div className="space-y-4">
        <p className="byline">A lead hears first: new-ticket pop-ups go to leads, and to everyone who works the team only when it has no lead.</p>
        {drafts.map((d) => {
          if (d.ceiling === 'lite') {
            return <p key={d.key} className="text-[length:var(--fs-14)]">{draftName(d)} goes up to Lite, so it has no queue and no lead.</p>
          }
          const eligible = users.filter((u) => onDraft(d).includes(u.id) && roleAtLeast(teamRoleOn(u, d), 'staff'))
          return (
            <div key={d.key}>
              <p className="text-[length:var(--fs-14)] font-semibold text-[var(--ink)]">{draftName(d)}</p>
              {eligible.length === 0 ? (
                <p className="byline">No one on {draftName(d)} works at Basic or above yet.</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {eligible.map((u) => (
                    <Checkbox
                      key={u.id}
                      label={personName(u)}
                      aria-label={`${personName(u)} leads ${draftName(d)}`}
                      checked={(leads[d.key] ?? []).includes(u.id)}
                      onChange={(e) => toggle(leads, setLeads, d.key, u.id, e.target.checked)}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  } else if (step === 4) {
    const choices = drafts.filter(answering)
    body = (
      <div className="space-y-3">
        <p className="byline">
          Choose which team answers each kind of ticket. Only a team someone can answer from is offered. The other kinds
          always go to your clinic's Masters.
        </p>
        {ROUTED_CATEGORIES.map((c) => (
          <div key={c} className="flex flex-wrap items-center gap-3">
            <span className="w-48 text-[length:var(--fs-14)] text-[var(--ink)]">{ROUTE_NOUN[c]}</span>
            <Select
              value={routeChoice[c] ?? ''}
              size="sm"
              className="w-56"
              aria-label={`${ROUTE_NOUN[c]} go to`}
              onChange={(e) => setRouteChoice((r) => ({ ...r, [c]: e.target.value }))}
            >
              {triageId && <option value={`team:${triageId}`}>Master triage</option>}
              {choices.map((d) => <option key={d.key} value={`draft:${d.key}`}>{draftName(d)}</option>)}
            </Select>
          </div>
        ))}
      </div>
    )
  } else {
    body = (
      <div className="space-y-4 text-[length:var(--fs-14)] text-[var(--ink)]">
        <ul className="space-y-1" aria-label="What each person will work as">
          {people.map((u) => {
            const before = today.get(u.id)?.acting ?? u.role
            const placedNow = drafts.filter((d) => onDraft(d).includes(u.id))
            // Nobody placed on a drafted team is unchanged: they stay on All
            // staff exactly as they are today, not "on no team".
            const after = placedNow.length === 0 ? before : actingFrom(u.role, placedNow.map((d) => d.ceiling))
            return (
              <li key={u.id}>
                {before === after
                  ? `${personName(u)}: stays ${ROLE_LABEL[after]}.`
                  : `${personName(u)}: works as ${ROLE_LABEL[before]} now, ${ROLE_LABEL[after]} after this.`}
              </li>
            )
          })}
        </ul>
        {unplaced.length > 0 && (
          <p>
            {peopleCount(unplaced.length, true)} {unplaced.length === 1 ? 'stays' : 'stay'} on All staff for now:{' '}
            {unplaced.map(personName).join(', ')}. You can place them later on the Teams page.
          </p>
        )}
        {ceilingChanges.length > 0 && (
          <div>
            <p className="lbl mb-1">Access-level changes on existing teams</p>
            {previewError && <Alert intent="negative">{previewError}</Alert>}
            {!previews && !previewError && <Skeleton rows={2} />}
            {previews && ceilingChanges.map((d) => {
              const p = previews[d.key]
              return (
                <p key={d.key}>
                  {teamLabel(d.name)} goes up to {ROLE_LABEL[d.ceiling]}.{' '}
                  {p && p.people.length > 0
                    ? `It changes what ${p.people.map((x) => x.name).join(', ')} can do there.`
                    : 'No one on it changes level.'}
                  {p?.needs_destination ? ' Its open tickets and ticket kinds go to Master triage.' : ''}
                </p>
              )
            })}
          </div>
        )}
        <p className="text-[var(--muted)]">Nothing already done is undone. Each person whose level changes gets a note in the app.</p>
        {saveError && <Alert intent="negative">{saveError}</Alert>}
      </div>
    )
  }

  return (
    <section aria-labelledby={headingId} className="rounded-[var(--r-l)] border border-[var(--line)] bg-[var(--surface)] p-[var(--panel-pad)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="region-title">Set up your teams</h2>
        <Button size="sm" variant="ghost" onClick={onClose} disabled={saving}>Leave setup</Button>
      </div>
      <ol className="mt-3 flex flex-wrap gap-2" aria-label="Setup steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined}
            className={`rounded-[var(--r-pill)] border px-2 py-0.5 text-[length:var(--fs-12)] ${i === step ? 'border-[var(--accent)] text-[var(--ink)]' : 'border-[var(--line)] text-[var(--muted)]'}`}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>
      <h3 className="t-heading-03 mt-4 mb-3 text-[var(--ink)]">
        {step < 5 ? `Step ${step + 1} of 5: ${STEPS[step]}` : 'Review'}
      </h3>
      {body}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {step > 0 && <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={saving}>Back</Button>}
        {step < 5 ? (
          <Button variant="primary" onClick={goNext} disabled={!canNext}>Next</Button>
        ) : (
          <Button variant="primary" onClick={() => void save()} loading={saving}
            disabled={saving || (ceilingChanges.length > 0 && !previews)}>
            Save the setup
          </Button>
        )}
      </div>
    </section>
  )
}
