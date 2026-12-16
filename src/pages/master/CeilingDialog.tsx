import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../lib/api'
import { ROLE_LABEL } from '../../lib/roles'
import {
  destinationsFor, receivesText, roleFromLabel, teamLabel, teamsApi, type CeilingPreview, type PreviewPerson, type Team,
} from '../../lib/teamsApi'
import type { Role, TeamCeiling } from '../../lib/types'
import Alert from '../../ui/Alert'
import Button from '../../ui/Button'
import Drawer from '../../ui/Drawer'
import Field from '../../ui/Field'
import Select from '../../ui/Select'
import Skeleton from '../../ui/Skeleton'
import { APP_NAME } from '../../lib/appName'

/**
 * The ceiling dialog. It reads `GET /teams/{id}/ceiling-preview` and says, by name,
 * who acts lower (or higher), what they lose in plain words,
 * which leads stop qualifying, and -- only when dropping to Lite -- the
 * team's open tickets and routes, with a destination that must be chosen.
 *
 * Save sends the preview's `preview_token`. When anything the preview
 * covered has changed since, the server answers 409 "The effect changed.
 * Review it again.": the dialog shows that sentence, reads
 * the preview again, and waits for a second, informed Save. It never saves
 * blind and never retries on its own.
 */

const RANK: Record<Role, number> = { lite: 0, staff: 1, steward: 2, owner: 3 }

function rankOfLabel(label: string | null | undefined): number {
  const role = roleFromLabel(label)
  return role ? RANK[role] : -1
}

/** "approve updates ..., and can no longer suggest updates ..." */
function joinAbilities(items: string[], again: string): string {
  return items.join(`, and ${again} `)
}

function personLine(p: PreviewPerson, teamName: string): string {
  const actingDown = rankOfLabel(p.acting_after) < rankOfLabel(p.acting_before)
  const actingUp = rankOfLabel(p.acting_after) > rankOfLabel(p.acting_before)
  if (actingDown) {
    const loses = p.loses.length ? ` They can no longer ${joinAbilities(p.loses, 'can no longer')}.` : ''
    return `${p.name} will work as ${p.acting_after} everywhere.${loses}`
  }
  if (actingUp) {
    const gains = p.gains.length ? ` They can also ${joinAbilities(p.gains, 'can also')}.` : ''
    return `${p.name} will work as ${p.acting_after}.${gains}`
  }
  const teamDown = rankOfLabel(p.team_role_after) < rankOfLabel(p.team_role_before)
  return teamDown
    ? `${p.name} stays ${p.acting_after} through another team, and works as ${p.team_role_after} on ${teamName}.`
    : `${p.name} works as ${p.team_role_after} on ${teamName}, and stays ${p.acting_after} elsewhere.`
}

/** The one picker both dialogs use: Master triage first, as the suggestion,
 *  then every active team whose queue someone can work -- never the team
 *  itself, and never one the server would refuse. */
export function DestinationPicker({
  teams, except, value, onChange,
}: {
  teams: readonly Team[]
  except: string
  value: string
  onChange: (id: string) => void
}) {
  const options = destinationsFor(teams, except)
  return (
    <Field label="Where they go" className="max-w-xs">
      {(f) => (
        <Select value={value} onChange={(e) => onChange(e.target.value)} {...f}>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {t.kind === 'master_triage' ? 'Master triage (suggested)' : teamLabel(t.name)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}

export default function CeilingDialog({
  team, to, teams, onClose, onSaved,
}: {
  team: Team
  to: TeamCeiling
  teams: readonly Team[]
  onClose: () => void
  onSaved: (team: Team) => void
}) {
  const [preview, setPreview] = useState<CeilingPreview | null>(null)
  const [loadError, setLoadError] = useState('')
  const [stale, setStale] = useState('')
  const [saveError, setSaveError] = useState('')
  const [destination, setDestination] = useState('')
  const [saving, setSaving] = useState(false)

  const name = teamLabel(team.name)
  const from = (team.ceiling ?? 'lite') as TeamCeiling
  const lowering = RANK[to] < RANK[from]
  const verb = lowering ? 'Lower' : 'Raise'
  const title = `${verb} ${name} from ${ROLE_LABEL[from]} to ${ROLE_LABEL[to]}?`

  const load = useCallback(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- clears the last preview before reading it again (on open, and after a stale 409)
    setPreview(null)
    setLoadError('')
    teamsApi
      .ceilingPreview(team.id, to)
      .then(setPreview)
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Could not work out the effect. Nothing changed.'))
  }, [team.id, to])

  // The preview is read when the dialog opens.
  useEffect(load, [load])

  const needsDestination = Boolean(preview?.needs_destination)
  const canSave = preview !== null && !saving && (!needsDestination || destination !== '')

  const save = async () => {
    if (!preview) return
    setSaving(true)
    setSaveError('')
    try {
      const saved = await teamsApi.updateTeam(team.id, {
        ceiling: to,
        preview_token: preview.preview_token,
        ...(needsDestination ? { destination_team_id: destination } : {}),
      })
      onSaved(saved)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.message === 'The effect changed. Review it again.') {
        setStale(e.message)
        load()
      } else {
        setSaveError(e instanceof Error ? e.message : "Could not change the team's access level. Nothing changed.")
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      subtitle={`A team's access level caps what people on it may do, everywhere in ${APP_NAME}.`}
      width="min(34rem, 94vw)"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!canSave} loading={saving}>
            {`${verb} to ${ROLE_LABEL[to]}`}
          </Button>
        </>
      }
    >
      {stale && (
        <Alert intent="caution" className="mb-3" title="Review it again">{stale}</Alert>
      )}
      {saveError && <Alert intent="negative" className="mb-3">{saveError}</Alert>}
      {loadError && (
        <Alert intent="negative" className="mb-3" actions={<Button size="sm" icon="refresh" onClick={load}>Retry</Button>}>
          {loadError}
        </Alert>
      )}

      {!preview && !loadError && <Skeleton rows={4} />}

      {preview && (
        <div className="space-y-4 text-[length:var(--fs-14)] text-[var(--ink)]">
          {preview.people.length === 0 ? (
            <p>No one's level changes.</p>
          ) : (
            <ul className="space-y-2" aria-label="Who this changes">
              {preview.people.map((p) => (
                <li key={p.user_id} className="rounded-[var(--r-s)] border border-[var(--line)] px-3 py-2">
                  {personLine(p, name)}
                </li>
              ))}
            </ul>
          )}

          {preview.leads_lost.length > 0 && (
            <ul className="space-y-1" aria-label="Leads who stop qualifying">
              {preview.leads_lost.map((p) => (
                <li key={p.user_id}>{p.name} stops being a lead: a lead needs Basic or above on this team.</li>
              ))}
            </ul>
          )}

          {needsDestination && (
            <div className="space-y-3 rounded-[var(--r-s)] border border-[var(--warn-line)] bg-[var(--warn-soft)] p-3">
              <p>
                No one on this team will answer tickets. Choose where its {preview.open_tickets} open ticket
                {preview.open_tickets === 1 ? '' : 's'} and its ticket kinds go:
              </p>
              {preview.held_tickets.length > 0 && (
                <ul className="space-y-0.5" aria-label="Tickets someone holds">
                  {preview.held_tickets.map((t) => (
                    <li key={t.ticket_id}>
                      <span className="num">#{t.number ?? '?'}</span> held by {t.holder_name || 'Someone'}
                    </li>
                  ))}
                </ul>
              )}
              {preview.routes.length > 0 && <p className="byline">Ticket kinds sent here: {receivesText(preview.routes)}</p>}
              <DestinationPicker teams={teams} except={team.id} value={destination} onChange={setDestination} />
              <p className="hint">Internal notes move with the tickets.</p>
            </div>
          )}

          {lowering ? (
            <p className="text-[var(--muted)]">
              Nothing already done is undone. Updates they approved stay approved. Their own level stays as it is, so raising the team again restores everything.
            </p>
          ) : null}
          <p className="text-[var(--muted)]">Each person gets a note in the app.</p>
        </div>
      )}
    </Drawer>
  )
}
