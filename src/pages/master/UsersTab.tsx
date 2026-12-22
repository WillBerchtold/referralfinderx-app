import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import {
  clinicUsesTeams, peopleOnTeams, teamLabel, teamsApi, teamsPageLink, type Team,
} from '../../lib/teamsApi'
import { historyDate } from '../../lib/history'
import { useAuth } from '../../auth/AuthProvider'
import type { CurrentUser, Provisioning, Role } from '../../lib/types'
import { ROLE_LABEL, ROLE_ORDER } from '../../lib/roles'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Checkbox from '../../ui/Checkbox'
import Skeleton from '../../ui/Skeleton'
import StatusPill from '../../ui/StatusPill'
import Chip from '../../ui/Chip'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/Icon'
import Panel from '../../ui/Panel'
import ConfirmButton from '../../components/ConfirmButton'
import { useToast } from '../../ui/Toast'
import { USES_SETUP_LINKS } from '../../auth/signInKind'

/** One person: the standard's card -- the 6 corner (`--ds-radius-m`) on the
 *  surface inside the hairline, 14 in, flat. Every width gets the
 *  card: a row carries two inline editors, a level picker, a team list and up
 *  to six actions, which no table column could hold without clipping or
 *  stacking its buttons (nothing is cut off, nothing
 *  scrolls sideways; under 760 wide this is the table-as-cards pattern). */
const PERSON_CARD =
  'grid gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-3.5'

/** A fact on a person's card: its name above, the value under it. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1">
      <dt className="lbl">{label}</dt>
      <dd className="min-w-0 text-[length:var(--fs-14)] text-[var(--ink)]">{children}</dd>
    </div>
  )
}

interface Reveal {
  username: string
  kind: 'password' | 'link'
  value: string
  isNewAccount: boolean
  /** Set when the server emailed the link and the send failed -- the callout
   * says so, and the link shown is the manual fallback. */
  emailFailed?: boolean
}

/** Option nodes, not a component. `Select` reads `<option>` / `<optgroup>`
 *  children (and fragments) itself -- a wrapper component is opaque to that
 *  walk, so the access-level dropdown rendered with no choices. */
function roleOptionNodes() {
  return ROLE_ORDER.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)
}

function RevealCallout({ reveal, onDismiss }: { reveal: Reveal; onDismiss: () => void }) {
  const { toast } = useToast()

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reveal.value)
      toast({ intent: 'positive', title: 'Copied to clipboard' })
    } catch {
      // Was a fire-and-forget `void`, so on a non-secure context the button
      // did nothing and said nothing -- with a one-time secret on screen.
      toast({
        intent: 'negative',
        title: 'Could not copy',
        body: 'Select the value and copy it manually — it will not be shown again.',
      })
    }
  }

  return (
    <Alert
      intent="info"
      className="mb-4"
      onDismiss={onDismiss}
      title={
        reveal.isNewAccount
          ? `Account created for ${reveal.username}`
          : reveal.kind === 'link'
            ? `New setup link for ${reveal.username}`
            : `New temporary password for ${reveal.username}`
      }
    >
      {/* The secret is shown exactly once, so its arrival has to be announced
          rather than just appearing. */}
      <div aria-live="polite">
        <p>
          {reveal.emailFailed
            ? 'The invite email could not be sent — share this link with them directly instead.'
            : "Share it with them directly — it won't be shown again."}
        </p>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <code className="rounded-[var(--r-xs)] px-2 py-1 text-[length:var(--fs-14)] num break-all bg-[var(--bg)] border border-[var(--line)] text-[var(--ink)]">
            {reveal.value}
          </code>
          <Button size="sm" icon="copy" onClick={() => void copy()}>Copy</Button>
        </div>
        <p className="byline mt-2">
          {reveal.kind === 'link' && USES_SETUP_LINKS
            ? "They open it and sign in with their organization's account at the address you entered. It works once."
            : reveal.kind === 'link'
            ? "Opening this link lets them set their own password directly — they'll never need to know one you chose."
            : "They'll be asked to set their own password the first time they sign in."}
        </p>
      </div>
    </Alert>
  )
}

/**
 * Inline edit for one name on one row -- a username or a display name.
 *
 * Three states, not two. Reading and editing are the obvious pair; the third is
 * confirming, and it exists only where `confirmBody` is given. Changing a
 * username changes the name that person signs in with, which is not something to
 * discover afterwards. A display name is a label, so it saves straight from the
 * edit state.
 *
 * `onSave` is deliberately not caught here by the caller: a refusal (a username
 * already taken, most often) comes back to the field with the typed value still
 * in it and the server's own message underneath, so it can be corrected rather
 * than retyped.
 */
function NameEdit({
  value, placeholder, fieldLabel, editLabel, required = false, confirmBody, onSave,
}: {
  value: string
  placeholder: string
  /** Both name the user. A row control read on its own -- by a screen reader
   * moving through the table -- otherwise says nothing about whose name it
   * edits, and every row offers an identical one. */
  fieldLabel: string
  editLabel: string
  required?: boolean
  confirmBody?: (next: string) => string
  onSave: (next: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const close = () => {
    setDraft(null)
    setConfirming(null)
    setError('')
  }

  const save = async (next: string) => {
    setBusy(true)
    setError('')
    try {
      await onSave(next)
      close()
    } catch (e) {
      setConfirming(null)
      setError(e instanceof Error ? e.message : 'Could not save that name')
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next = (draft ?? '').trim()
    if (required && !next) {
      setError('Enter a username.')
      return
    }
    if (next === value) {
      close()
      return
    }
    if (confirmBody) {
      setConfirming(next)
      return
    }
    void save(next)
  }

  if (draft === null) {
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1">
        <span className="truncate" title={value || undefined}>{value || '—'}</span>
        <Button
          size="sm"
          variant="ghost"
          icon="pencil"
          iconOnly
          aria-label={editLabel}
          title="Edit"
          onClick={() => { setDraft(value); setError('') }}
        />
      </span>
    )
  }

  if (confirming !== null) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span className="text-[length:var(--fs-12)] text-[var(--muted)]">
          {confirmBody?.(confirming)}
        </span>
        <Button size="sm" variant="primary" loading={busy} onClick={() => void save(confirming)}>Save</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>Cancel</Button>
      </span>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-[0.32em]">
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          // Escape leaves without saving, the way every other inline edit in a
          // table is expected to.
          onKeyDown={(e) => { if (e.key === 'Escape') close() }}
          placeholder={placeholder}
          aria-label={fieldLabel}
          invalid={Boolean(error)}
          size="sm"
          className="w-32 max-w-full min-w-0"
        />
        <Button type="submit" size="sm" variant="primary" loading={busy}>Save</Button>
        <Button type="button" size="sm" variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
      </span>
      {error && (
        <span role="alert" className="text-[length:var(--fs-12)] text-[var(--no)]">
          {error}
        </span>
      )}
    </form>
  )
}

/** The reset method's choices, shared by the select and its width sizer. */
const RESET_METHOD_LABEL: Record<Provisioning, string> = {
  password: 'Temporary password',
  link: 'Setup link',
  email: 'Emailed link',
}

function ResetAction({
  targetUser, onReveal, onError,
}: {
  targetUser: CurrentUser
  onReveal: (reveal: Reveal) => void
  onError: (message: string) => void
}) {
  const [mode, setMode] = useState<Provisioning>(USES_SETUP_LINKS ? 'link' : 'password')
  // Setup links only: the person's work address, replacing the account's sign-in address (an account from an
  // installation that signed in with usernames holds a made-up one, which no link can be used with). Empty keeps it.
  const [workAddress, setWorkAddress] = useState('')

  const { toast } = useToast()

  const run = async () => {
    onError('')
    try {
      const address = USES_SETUP_LINKS ? workAddress.trim() : ''
      const { temporary_password, setup_link, email_sent } = await api.resetUserPassword(
        targetUser.id, mode, address || undefined)
      if (email_sent === true) {
        toast({ intent: 'positive', title: `Recovery link emailed to ${targetUser.username}` })
        return
      }
      const value = temporary_password ?? setup_link
      if (!value) {
        onError(`Couldn't generate a new ${mode === 'password' ? 'password' : 'link'} for ${targetUser.username}.`)
        return
      }
      onReveal({
        username: targetUser.username,
        kind: temporary_password ? 'password' : 'link',
        value,
        isNewAccount: false,
        emailFailed: email_sent === false,
      })
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not reset that password. Nothing changed.')
    }
  }

  const confirmLabels: Record<Provisioning, string> = {
    password: 'Issue a new temporary password',
    link: 'Issue a new setup link',
    email: 'Email them a recovery link',
  }

  // The method says what the new password arrives as; the button says what
  // it resets (a bare "Password" menu beside "Reset" said neither).
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span aria-hidden="true" className="text-[length:var(--fs-13)] text-[var(--muted)]">
        {USES_SETUP_LINKS ? 'New setup link by' : 'New password by'}
      </span>
      {/* Sized to its longest choice, whatever the font: an invisible copy of
          each label shares the select's grid cell, so the box is as wide as
          "Temporary password" and never cuts it short. */}
      {/* The cell asks for the longest label but may shrink inside a narrow
          row. */}
      <span className="inline-grid max-w-full grid-cols-[minmax(0,max-content)]">
        {Object.values(RESET_METHOD_LABEL).map((l) => (
          <span
            key={l}
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 whitespace-nowrap border pl-3 pr-9 text-[length:var(--fs-14)]"
          >
            {l}
          </span>
        ))}
        <span className="col-start-1 row-start-1">
          <Select
            value={mode}
            onChange={(e) => setMode(e.target.value as Provisioning)}
            size="sm"
            aria-label={`${USES_SETUP_LINKS ? 'New setup link by' : 'New password by'}, for ${targetUser.username}`}
          >
            {!USES_SETUP_LINKS && <option value="password">{RESET_METHOD_LABEL.password}</option>}
            <option value="link">{RESET_METHOD_LABEL.link}</option>
            <option value="email">{RESET_METHOD_LABEL.email}</option>
          </Select>
        </span>
      </span>
      {USES_SETUP_LINKS && (
        <Input
          type="email"
          size="sm"
          value={workAddress}
          onChange={(e) => setWorkAddress(e.target.value)}
          placeholder="New work address (optional)"
          aria-label={`New work address for ${targetUser.username}, replacing the one they sign in with (optional)`}
          className="w-56 max-w-full min-w-0"
        />
      )}
      <ConfirmButton
        label={USES_SETUP_LINKS ? 'New setup link' : 'Reset password'}
        confirmLabel={confirmLabels[mode]}
        onConfirm={run}
      />
    </span>
  )
}

/** A create or update body with the teams the server asks for below Master
 *  (`UserCreate.team_ids` and `UserUpdate.team_ids` in the API's schemas).
 *  `lib/api.ts`'s method types do not name the field; these bodies are the
 *  named subtype. */
type CreateBody = Parameters<typeof api.createUser>[0] & { team_ids?: string[] }
type UpdateBody = Parameters<typeof api.updateUser>[1] & { team_ids?: string[] }

/** Cards shown at a time in All users. */
const USERS_PAGE = 20

/** All, each level from Master down, and Disabled (a level count includes its
 *  switched-off people; Disabled is everyone switched off). */
type LevelFilter = 'all' | Role | 'disabled'
const LEVEL_FILTERS: LevelFilter[] = ['all', 'owner', 'steward', 'staff', 'lite', 'disabled']
const levelWord = (key: LevelFilter) => (key === 'all' ? 'All' : key === 'disabled' ? 'Disabled' : ROLE_LABEL[key])
const inLevel = (u: CurrentUser, key: LevelFilter) =>
  key === 'all' ? true : key === 'disabled' ? Boolean(u.disabled_at) : u.role === key

/** The plain-word filter row, as the dashboard's tour filters draw it: the
 *  chosen word is ink and bold over the green rule; no boxed chips. It
 *  wraps, never scrolls sideways; a 44 target on a phone. */
const LEVEL_BTN =
  'focus-inset inline-flex min-h-8 items-center justify-center gap-1 rounded-[var(--ds-radius-s)] border-b-2 px-1 ' +
  'text-[length:var(--fs-13)] max-[30rem]:min-h-11 max-[30rem]:min-w-11'
const LEVEL_ON = 'border-[var(--accent)] font-[650] text-[var(--ink)]'
const LEVEL_OFF = 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'

const TEAM_REQUIRED = 'Choose at least one team. Everyone below Master is on a team.'

export default function UsersTab() {
  const { profile: me, refreshProfile } = useAuth()
  const [users, setUsers] = useState<CurrentUser[]>([])
  // The Teams and Works as facts and the
  // create form's team picker read a Master's GET /teams. Null when it could
  // not be read: the columns then print a dash and nothing is blocked -- the
  // server still decides.
  const [teams, setTeams] = useState<Team[] | null>(null)
  const [teamIds, setTeamIds] = useState<string[]>([])
  const [demoting, setDemoting] = useState<{ user: CurrentUser; role: Role; teamIds: string[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [adding, setAdding] = useState(false)
  const [find, setFind] = useState('')
  /** The level filter beside "Find a user". */
  const [level, setLevel] = useState<LevelFilter>('all')
  /** How many cards the list shows: 20 at a time, so a big clinic's list
   *  isn't one very long column (Logs pages its entries the same way). */
  const [limit, setLimit] = useState(USERS_PAGE)
  const [pendingRole, setPendingRole] = useState<string | null>(null)

  const [username, setUsername] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<Role>('staff')
  const [provisioning, setProvisioning] = useState<Provisioning>(USES_SETUP_LINKS ? 'link' : 'password')

  const { toast } = useToast()

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading before the async fetch below
    setLoading(true)
    api
      .listUsers()
      .then(setUsers)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the user list. Try again.'))
      .finally(() => setLoading(false))
    teamsApi
      .listTeams()
      .then(setTeams)
      .catch(() => setTeams(null))
  }
  useEffect(load, [])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    // The guard used to return silently, so submitting an empty username
    // looked like the button was broken.
    if (!username.trim()) {
      setError('Enter a username to create an account.')
      return
    }
    if (USES_SETUP_LINKS && !contactEmail.trim()) {
      setError("Enter their work address. They sign in with their organization's account at that address.")
      return
    }
    if (provisioning === 'email' && !contactEmail.trim()) {
      setError('Enter their email address to email the invite.')
      return
    }
    if (teams && role !== 'owner' && teamIds.length === 0) {
      setError(TEAM_REQUIRED)
      return
    }
    if (adding) return
    setError('')
    setAdding(true)
    try {
      const body: CreateBody = {
        username: username.trim(), email: contactEmail.trim() || undefined,
        display_name: displayName.trim(), role, provisioning,
        ...(role !== 'owner' && teamIds.length > 0 ? { team_ids: teamIds } : {}),
      }
      const created = await api.createUser(body)
      const sentTo = contactEmail.trim()
      setUsername(''); setContactEmail(''); setDisplayName(''); setRole('staff'); setTeamIds([])
      const value = created.temporary_password ?? created.setup_link
      if (created.email_sent === true) {
        // The link went out by mail; there is no secret for Master to carry.
        setReveal(null)
        toast({ intent: 'positive', title: `Invite emailed to ${sentTo}` })
      } else if (value) {
        setReveal({
          username: created.username,
          kind: created.temporary_password ? 'password' : 'link',
          value,
          isNewAccount: true,
          emailFailed: created.email_sent === false,
        })
      } else {
        setReveal(null)
        setError(
          `Added ${created.username}, but couldn't generate a ${provisioning === 'password' ? 'password' : 'link'} for them automatically. Use "Reset" on their row once it appears below.`,
        )
      }
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that user. Nothing was created - check the details and try again.')
    } finally {
      setAdding(false)
    }
  }

  const changeRole = async (id: string, newRole: Role, withTeams?: string[]) => {
    setError('')
    // Demoting a Master needs the teams they join in the same
    // request, once the clinic is on teams. Ask first; send once.
    const target = users.find((x) => x.id === id)
    if (!withTeams && target?.role === 'owner' && newRole !== 'owner' && teams && clinicUsesTeams(teams)) {
      setDemoting({ user: target, role: newRole, teamIds: [] })
      return
    }
    setPendingRole(id)
    try {
      const body: UpdateBody = withTeams ? { role: newRole, team_ids: withTeams } : { role: newRole }
      await api.updateUser(id, body)
      setDemoting(null)
      toast({ intent: 'positive', title: 'Access level updated' })
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change that role. It is unchanged.')
    } finally {
      setPendingRole(null)
    }
  }

  const removeUser = async (u: CurrentUser) => {
    try {
      await api.deleteUser(u.id)
      toast({ intent: 'positive', title: `Removed ${u.username}` })
      load()
    } catch (e) {
      // `.then(load)` with no catch: deleting a user could fail and the row
      // would just stay there.
      toast({
        intent: 'negative',
        title: `Could not remove ${u.username}`,
        body: e instanceof Error ? e.message : undefined,
      })
    }
  }

  /**
   * Ends every session this account has open.
   *
   * The access token is a stateless JWT with an hour's life, so the sign-out in
   * the app breaks the refresh chain but leaves the token already in the browser
   * working until it expires. On a shared clinic machine that meant a session
   * left open could not actually be ended. This refuses it on the next request.
   *
   * Allowed against your own account on purpose -- "I left myself signed in at
   * the front desk" is the most likely reason anyone reaches for this.
   */
  const signOutEverywhere = async (u: CurrentUser) => {
    setError('')
    try {
      await api.signOutUserEverywhere(u.id)
      toast({
        intent: 'positive',
        title: `Signed ${u.username} out everywhere`,
        body: u.id === me?.id ? 'Including this browser -- you will be asked to sign in again.' : undefined,
      })
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign that account out. It is still signed in.')
    }
  }

  /**
   * Suspends an account without destroying it. Removing someone used to be the
   * only way to revoke their access, which also threw away the username, the
   * role and their history -- so the safe action and the destructive one were
   * the same action. Disabling takes effect on the account's next request and
   * revokes its open sessions at the same time.
   */
  const changeDisabled = async (u: CurrentUser, disabled: boolean) => {
    setError('')
    try {
      await api.updateUser(u.id, { disabled })
      toast({
        intent: 'positive',
        title: disabled ? `${u.username} disabled` : `${u.username} re-enabled`,
        body: disabled ? 'Their sessions have ended. Nothing has been deleted.' : undefined,
      })
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update that account. It is unchanged.')
    }
  }

  /**
   * Clears someone's authenticator so they can set up a new one.
   *
   * For the lost or replaced phone. Supabase issues no recovery codes for
   * authenticator apps, so without this the person is locked out for good --
   * and if that person is the only Master account, so is the organisation.
   */
  const resetMfa = async (u: CurrentUser) => {
    setError('')
    try {
      await api.resetUserMfa(u.id)
      toast({
        intent: 'positive',
        title: `Reset two-step sign-in for ${u.username}`,
        body: "They'll set up their authenticator app again at their next sign-in. Their open sessions have ended.",
      })
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reset two-step sign-in for that account. It is unchanged.")
    }
  }

  /**
   * Changes the username. Naming conventions are still being settled, so people
   * ask for a different one through Get help and a Master applies it here.
   *
   * For anyone signing in by username this also moves the name they sign in
   * with, which is why the control confirms first. `sign_in_name_changed` says
   * whether it actually did -- accounts created under the older email invite
   * sign in with their address, and renaming one moves nothing about that, so
   * the toast must not claim otherwise.
   *
   * Errors are left to throw. NameEdit puts them back on the field, which is
   * where a rejected name is fixed.
   */
  const renameUser = async (u: CurrentUser, username: string) => {
    setError('')
    const updated = await api.updateUser(u.id, { username })
    toast({
      intent: 'positive',
      title: `${u.username} is now ${updated.username}`,
      body: updated.sign_in_name_changed
        ? u.id === me?.id
          ? `Sign in as ${updated.username} from now on.`
          : `They will sign in as ${updated.username} from now on.`
        : undefined,
    })
    // Their own name is on screen elsewhere in the app, and the signed-in
    // profile is a separate copy from this list.
    if (u.id === me?.id) await refreshProfile()
    load()
  }

  /** The display name is a label -- it gates nothing and no one signs in with
   * it, so it saves without a confirm step. */
  const renameDisplayName = async (u: CurrentUser, displayName: string) => {
    setError('')
    await api.updateUser(u.id, { display_name: displayName })
    toast({ intent: 'positive', title: `Name updated for ${u.username}` })
    if (u.id === me?.id) await refreshProfile()
    load()
  }

  /** Shared by the mobile cards and the desktop table so a fix lands in both. */
  const roleControl = (u: CurrentUser) =>
    u.id === me?.id ? (
      <span className="text-[length:var(--fs-14)] text-[var(--ink)]">{ROLE_LABEL[u.role]} (you)</span>
    ) : (
      <Select
        value={u.role}
        onChange={(e) => void changeRole(u.id, e.target.value as Role)}
        size="sm"
        disabled={pendingRole === u.id}
        // Nothing previously said which user this control belonged to.
        aria-label={`Access level for ${u.username}`}
      >
        {roleOptionNodes()}
      </Select>
    )

  /** Remove sits in the card's header beside "Added ...", apart from the
   *  everyday actions (as the sixth action it would wrap alone onto a second
   *  row at 1280). */
  const removeAction = (u: CurrentUser) => {
    if (u.id === me?.id) return null
    return (
      <ConfirmButton
        label="Remove"
        confirmLabel={`Remove ${u.username}`}
        variant="danger"
        icon="trash"
        onConfirm={() => removeUser(u)}
      />
    )
  }

  const rowActions = (u: CurrentUser) => (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <ResetAction targetUser={u} onReveal={setReveal} onError={setError} />
      {/* With the clinic's own sign-in, the second step is reset there, not here. */}
      {!USES_SETUP_LINKS && (
        <ConfirmButton
          label="Reset two-step"
          confirmLabel={`Reset ${u.username}'s two-step sign-in`}
          variant="secondary"
          icon="refresh"
          onConfirm={() => resetMfa(u)}
        />
      )}
      <ConfirmButton
        label="Sign out"
        confirmLabel={`Sign ${u.username} out everywhere`}
        variant="secondary"
        icon="log-out"
        onConfirm={() => signOutEverywhere(u)}
      />
      {u.id !== me?.id && (
        u.disabled_at ? (
          <ConfirmButton
            label="Enable"
            confirmLabel={`Re-enable ${u.username}`}
            variant="secondary"
            icon="check"
            onConfirm={() => changeDisabled(u, false)}
          />
        ) : (
          <ConfirmButton
            label="Disable"
            confirmLabel={`Disable ${u.username}`}
            variant="secondary"
            icon="shield"
            onConfirm={() => changeDisabled(u, true)}
          />
        )
      )}
    </div>
  )

  /** The suspended badge stays conditional, so the common case gains no visual
   * noise beyond the edit control itself. */
  const usernameCell = (u: CurrentUser) => (
    // A div rather than a span: the editor renders a form when it opens, which
    // is flow content and may not sit inside phrasing content.
    <div className="flex items-center gap-2">
      <NameEdit
        value={u.username}
        placeholder="jsmith"
        fieldLabel={`Username for ${u.username}`}
        editLabel={`Change username for ${u.username}`}
        required
        // With the organization's own sign-in a username is only a label.
        confirmBody={USES_SETUP_LINKS ? undefined : (next) =>
          u.id === me?.id
            ? `You will sign in as ${next} from now on.`
            : `They will sign in as ${next} from now on.`}
        onSave={(next) => renameUser(u, next)}
      />
      {u.disabled_at && <StatusPill intent="declined" size="compact">Disabled</StatusPill>}
    </div>
  )

  const displayNameCell = (u: CurrentUser) => (
    <span className="inline-flex items-center gap-1">
      <NameEdit
        value={u.display_name}
        placeholder="Optional"
        fieldLabel={`Name for ${u.username}`}
        editLabel={`Change name for ${u.username}`}
        onSave={(next) => renameDisplayName(u, next)}
      />
    </span>
  )

  const people = teams ? peopleOnTeams(users, teams) : null
  /** "Find a user": by username, name or email, as typed. */
  const needle = find.trim().toLowerCase()
  const found = needle
    ? users.filter((u) => [u.username, u.display_name, u.email].some((v) => v?.toLowerCase().includes(needle)))
    : users
  // Each level's count is the rows it shows, with what is typed in Find.
  const levelCount = (key: LevelFilter) => found.filter((u) => inLevel(u, key)).length
  const shown = found.filter((u) => inLevel(u, level))
  const onTeams = teams ? clinicUsesTeams(teams) : false
  const pickable = (teams ?? []).filter((t) => t.kind === 'team' && !t.archived)

  /** The person's teams, and "No team" for someone below Master
   *  on none. */
  const teamsCell = (u: CurrentUser) => {
    const p = people?.get(u.id)
    if (!p) return <span className="byline">—</span>
    if (p.noTeam && onTeams && u.role !== 'owner') return <StatusPill intent="declined" size="compact">No team</StatusPill>
    if (p.teams.length === 0) return <span className="byline">—</span>
    return (
      <span className="flex flex-wrap gap-1">
        {p.teams.map((t) => <Chip key={t.id} size="sm">{teamLabel(t.name)}</Chip>)}
      </span>
    )
  }

  /** The level someone works at and, when it's below their own, why in a
   *  few words: "Lite (not on a team yet)", "Basic (Site A front desk’s
   *  limit)". Their own level is already the Access level fact beside it. */
  const worksAsCell = (u: CurrentUser) => {
    const p = people?.get(u.id)
    if (!p) return <span className="byline">—</span>
    const below = ROLE_ORDER.indexOf(p.acting) < ROLE_ORDER.indexOf(u.role)
    let why: string | null = null
    if (below && p.reason) {
      const capping = p.teams.filter((t) => t.ceiling === p.acting)
      why = p.noTeam
        ? 'not on a team yet'
        : p.teams.length === 1 && capping.length === 1
          ? `${teamLabel(capping[0].name)}’s limit`
          : 'their teams’ limit'
    }
    return (
      <span className="text-[length:var(--fs-14)] text-[var(--ink)]">
        {ROLE_LABEL[p.acting]}
        {why && <span className="text-[var(--muted)]"> ({why})</span>}
      </span>
    )
  }

  const toggleIn = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id))

  return (
    <>
      {error && (
        <Alert intent="negative" onDismiss={() => setError('')}>{error}</Alert>
      )}

      {demoting && (
        <div role="group" aria-label={`Teams for ${demoting.user.username}`}
          className="rounded-[1.125rem] border border-[var(--warn-line)] bg-[var(--warn-soft)] p-4 text-[length:var(--fs-14)]">
          <p className="text-[var(--ink)]">
            Choose the teams {demoting.user.display_name || demoting.user.username} joins as {ROLE_LABEL[demoting.role]}.
            Everyone below Master is on a team.
          </p>
          {pickable.length === 0 ? (
            <p className="mt-2"><Link to={teamsPageLink()} className="focus-inset underline underline-offset-[var(--underline-offset)] text-[var(--accent)]">Create a team first</Link></p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {pickable.map((t) => (
                <Checkbox
                  key={t.id}
                  label={teamLabel(t.name)}
                  checked={demoting.teamIds.includes(t.id)}
                  onChange={(e) => setDemoting({ ...demoting, teamIds: toggleIn(demoting.teamIds, t.id, e.target.checked) })}
                />
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={demoting.teamIds.length === 0 || pendingRole === demoting.user.id}
              loading={pendingRole === demoting.user.id}
              onClick={() => void changeRole(demoting.user.id, demoting.role, demoting.teamIds)}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDemoting(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {reveal && <RevealCallout reveal={reveal} onDismiss={() => setReveal(null)} />}

      <Panel icon="user-plus" title="Add a user">
        <p className="mb-4 text-[length:var(--fs-14)] text-[var(--muted)]">
          {USES_SETUP_LINKS
            ? "Enter their work address. Share the one-time setup link with them (or email it); they open it and sign in with their organization's account at that address."
            : 'No email needed. Share a temporary password or a one-time setup link with them; they choose their own password the first time they sign in.'}
        </p>
        {/* A real form, so Enter submits -- five fields and a button that only
            responded to a click. */}
        <form
          onSubmit={add}
          aria-label="Add a user"
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-6 2xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
        >
          {/* A deliberate 3 + 2 (who they are; how they get in) until the
              panel is wide enough for all five on one row -- auto-fit left
              "How they'll sign in" alone under four at 1280. */}
          <Field label="Username" className="sm:col-span-2 2xl:col-span-1">
            {(f) => <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="jsmith" {...f} />}
          </Field>
          <Field label="Name" className="sm:col-span-2 2xl:col-span-1">
            {(f) => <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Optional" {...f} />}
          </Field>
          <Field label="Email" className="sm:col-span-2 2xl:col-span-1">
            {(f) => (
              <Input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder={USES_SETUP_LINKS ? 'Their work address' : provisioning === 'email' ? 'Needed to email the invite' : 'Optional'}
                required={USES_SETUP_LINKS || provisioning === 'email'}
                {...f}
              />
            )}
          </Field>
          <Field label="Access level" className="sm:col-span-3 2xl:col-span-1">
            {(f) => <Select value={role} onChange={(e) => setRole(e.target.value as Role)} {...f}>{roleOptionNodes()}</Select>}
          </Field>
          <Field label="How they'll sign in" className="sm:col-span-3 2xl:col-span-1">
            {(f) => (
              <Select value={provisioning} onChange={(e) => setProvisioning(e.target.value as Provisioning)} {...f}>
                {!USES_SETUP_LINKS && <option value="password">Temporary password</option>}
                <option value="link">Setup link</option>
                <option value="email">Emailed invite</option>
              </Select>
            )}
          </Field>
          {/* A team picker on create, below Master. With no team
              yet it says so and links to Teams. */}
          {role !== 'owner' && teams && (
            <fieldset className="col-span-full">
              <legend className="label mb-2">Teams</legend>
              {pickable.length === 0 ? (
                <p className="text-[length:var(--fs-14)]">
                  <Link to={teamsPageLink()} className={`focus-inset underline underline-offset-[var(--underline-offset)] text-[var(--accent)] ${INLINE_TAP}`}>
                    Create a team first
                  </Link>
                  <span className="text-[var(--muted)]">: everyone below Master is on a team.</span>
                </p>
              ) : (
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {pickable.map((t) => (
                    <Checkbox
                      key={t.id}
                      label={teamLabel(t.name)}
                      checked={teamIds.includes(t.id)}
                      onChange={(e) => setTeamIds((ids) => toggleIn(ids, t.id, e.target.checked))}
                    />
                  ))}
                </div>
              )}
            </fieldset>
          )}
          <div className="col-span-full">
            <Button type="submit" variant="primary" icon="user-plus" loading={adding}>
              Add user
            </Button>
          </div>
        </form>
      </Panel>

      <Panel icon="users" title="All users" meta={!loading && users.length > 0 ? users.length : undefined}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_22rem]">
            <p className="text-[length:var(--fs-14)] text-[var(--muted)]">
              Everyone who can sign in to this clinic. Use the pencil beside a username or name to change it.
            </p>
            <AccessLevelsHelp />
          </div>
          {users.length > 6 && (
            <Input
              type="search"
              size="sm"
              value={find}
              onChange={(e) => { setFind(e.target.value); setLimit(USERS_PAGE) }}
              placeholder="Find a user"
              aria-label="Find a user"
              className="w-full sm:w-64"
            />
          )}
        </div>
        {users.length > 6 && (
          <div role="group" aria-label="Show by level" className="mt-3 flex flex-wrap gap-x-3 gap-y-1" data-level-filter="">
            {LEVEL_FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={level === key}
                className={`${LEVEL_BTN} ${level === key ? LEVEL_ON : LEVEL_OFF}`}
                onClick={() => { setLevel(key); setLimit(USERS_PAGE) }}
              >
                {levelWord(key)} <span className="num">{levelCount(key)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="mt-4">
          {loading ? (
            <Skeleton rows={5} rowHeight="var(--row-h)" />
          ) : users.length === 0 ? (
            <EmptyState icon="users" title="No one here yet">
              Add the first person above.
            </EmptyState>
          ) : shown.length === 0 ? (
            <p className="hint">
              {needle
                ? `No one matches “${find.trim()}”${level === 'all' ? '' : ` in ${levelWord(level)}`}.`
                : level === 'disabled' ? 'No one is disabled.' : `No one at ${levelWord(level)}.`}
            </p>
          ) : (
            <>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5" aria-label="Users">
              {shown.slice(0, limit).map((u) => (
                <li key={u.id} className={PERSON_CARD} data-user-row={u.username}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    {/* Divs, not paragraphs: the name controls render a form
                        when they open, which a <p> may not contain. */}
                    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-0.5">
                      <div className="min-w-0 text-[length:var(--fs-15)] font-[650] text-[var(--ink)]">{usernameCell(u)}</div>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-[length:var(--fs-13)] text-[var(--muted)]">
                        {displayNameCell(u)}
                        {/* The whole address, never cut -- it wraps -- and on hover too. */}
                        {u.email && <span className="min-w-0 [overflow-wrap:anywhere]" title={u.email}>{u.email}</span>}
                      </div>
                    </div>
                    {/* May shrink and wrap: at 125 %
                        text on a phone the date and Remove stay inside the card. */}
                    <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="meta whitespace-nowrap">Added {historyDate(u.created_at)}</span>
                      {removeAction(u)}
                    </div>
                  </div>
                  <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-x-4 gap-y-3">
                    <Fact label="Access level">{roleControl(u)}</Fact>
                    <Fact label="Works as">{worksAsCell(u)}</Fact>
                    <Fact label="Teams">{teamsCell(u)}</Fact>
                  </dl>
                  <div className="border-t border-[var(--line)] pt-3">{rowActions(u)}</div>
                </li>
              ))}
            </ul>
            {shown.length > limit && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="secondary" icon="chevron-down" onClick={() => setLimit((n) => n + USERS_PAGE)}>
                  Show {Math.min(USERS_PAGE, shown.length - limit)} more
                </Button>
                <span className="meta num">Showing {limit} of {shown.length}</span>
              </div>
            )}
            </>
          )}
        </div>
      </Panel>
    </>
  )
}

/**
 * A link inside a sentence, on a phone: a 44 px target whose negative margins
 * give the line back what it grew, so the sentence's lines keep their spacing
 * (the design standard's 44 px phone target).
 */
const INLINE_TAP =
  'max-[30rem]:inline-flex max-[30rem]:min-h-11 max-[30rem]:min-w-11 max-[30rem]:items-center max-[30rem]:justify-center ' +
  'max-[30rem]:my-[calc((1lh_-_2.75rem)/2)]'

/**
 * "How access levels work": one line and this expander. Closed by default; what each level can do, what
 * teams change, and what each action on a card does -- in plain words.
 */
function AccessLevelsHelp() {
  return (
    <details className="group mt-2" data-help="access-levels">
      <summary className="focus-inset inline-flex cursor-pointer list-none items-center gap-1.5 rounded-[var(--r-xs)] text-[length:var(--fs-13)] font-[650] text-[var(--accent)] max-[30rem]:min-h-11 [&::-webkit-details-marker]:hidden">
        How access levels work
        <Icon name="chevron-down" size="sm" className="transition-transform duration-[var(--t-mid)] ease-[var(--ease)] group-open:rotate-180" />
      </summary>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[0.875rem] border border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_45%,transparent)] px-4 py-3.5 text-[length:var(--fs-14)] text-[var(--muted)]">
        <dl className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {HELP_LEVELS.map(([term, text]) => (
            <div key={term} className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <dt className="font-[650] text-[var(--ink)]">{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>
          Everyone below Master is on at least one team. <strong className="font-[650] text-[var(--ink)]">Works as</strong>{' '}
          shows the level someone works at, and why when it's lower than their own. Change teams under{' '}
          <Link to={teamsPageLink()} className={`focus-inset underline underline-offset-[var(--underline-offset)] text-[var(--accent)] ${INLINE_TAP}`}>Teams</Link>.
        </p>
        <dl className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-[var(--line)] pt-3">
          {HELP_ACTIONS.filter(([term]) => !(USES_SETUP_LINKS && term === 'Reset two-step')).map(([term, text]) => (
            <div key={term} className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <dt className="font-[650] text-[var(--ink)]">{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  )
}

const HELP_LEVELS: [string, string][] = [
  ['Lite', 'For front-desk staff helping patients face to face. They can search, save searches, export and copy office details. They can’t suggest changes, add offices or keep personal notes. What they do is still logged.'],
  ['Basic', 'Everything in Lite, plus personal notes, confirming an office’s details and suggesting changes for review.'],
  ['Advanced', 'Everything in Basic, plus reviewing suggested changes and editing the lists (insurance, custom fields, areas).'],
  ['Master', 'Everything in Advanced, plus managing people and teams.'],
]

const HELP_ACTIONS: [string, string][] = [
  ['Username', USES_SETUP_LINKS
    ? 'Changing a username changes the name this app shows for that person. How they sign in, their access level and history stay as they are.'
    : 'Changing a username changes the name that person signs in with. Their password, access level and history stay as they are.'],
  ['Sign out', 'Ends every session the account has open now. Use it if someone left themselves signed in on a shared computer.'],
  ['Disable', 'Pauses the account until you turn it back on, and keeps the username, access level and history. Reach for this rather than Remove.'],
  ['Remove', 'Deletes the account for good.'],
  ['Reset two-step', 'For a lost or replaced phone: clears their authenticator app so they can set it up again, and ends their open sessions. It’s the one action here that makes an account easier to get into, so check who you’re talking to first.'],
]
