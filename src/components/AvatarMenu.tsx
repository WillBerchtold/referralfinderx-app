import { startTransition, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { hasRole, levelLabel, useAuth } from '../auth/authAccess'
import { USES_SETUP_LINKS } from '../auth/signInKind'
import { APPEARANCE_KEYS, APPEARANCE_LABELS } from '../lib/themes'
import type { Appearance } from '../lib/themes'
import { useAppearancePref } from '../lib/uiPrefs'
import type { CurrentUser } from '../lib/types'
import Icon from '../ui/Icon'
import PersonName from '../ui/PersonName'
import Popover, { MenuItem, MenuRule } from '../ui/Popover'
import SegmentedControl from '../ui/SegmentedControl'
import HowDoI from './HowDoI'
import { OFF_PHONE_BAR } from './navEntries'
import { useTutorial } from './tutorialContext'

/**
 * Up to two letters from the display name, a username's first letter after
 * that. Empty when there is nothing to take, and the caller draws the person
 * glyph instead -- initials of "" would read as a bug rather than a fallback.
 */
function initialsFor(displayName: string | undefined, username: string | undefined): string {
  const words = (displayName ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
  if (words.length) return words.map((word) => word[0]).join('').toUpperCase()
  const handle = (username ?? '').trim()
  return handle ? handle[0].toUpperCase() : ''
}

/**
 * The person's access level in words: "Advanced", or "Advanced ·
 * works as Basic" when a team holds them lower. Read through the one
 * chokepoint that may name the granted level (`levelLabel`, auth/authAccess):
 * this menu gates on nothing and reads no role of its own
 * (noProfileRoleGates.test.ts). Only the verb is this menu's: it says
 * "works as", and once `levelLabel` says it too the swap is a no-op.
 */
function accessLevel(profile: CurrentUser): string {
  return levelLabel(profile).replace(' · acts as ', ' · works as ')
}

/** The account menu's "How do I…?": where people sign in with their organization's account, that aid first. */
const ACCOUNT_AIDS = USES_SETUP_LINKS ? ['clinic-sign-in', 'signing-in'] : ['signing-in']

const APPEARANCE_OPTIONS = APPEARANCE_KEYS.map((key) => ({ value: key, label: APPEARANCE_LABELS[key] }))

interface Props {
  /**
   * `rail`: the side menu's foot (shell.css `.rail-foot`) -- the avatar,
   * the name and the level, opening upwards. `phone`: the avatar alone in
   * the phone's top bar, opening downwards, and the menu also carries the
   * destinations the phone tab bar leaves out.
   */
  place: 'rail' | 'phone'
}

/**
 * Who you are signed in as, how the app looks, and the way out.
 *
 * Appearance lives here rather than on the rail: it is a setting about the
 * person, not a destination. The menu stays open while it is changed and
 * closes on anything that moves you. Navigation is not a choice: there is
 * one frame, the side menu.
 */
export default function AvatarMenu({ place }: Props) {
  const { profile, signOut } = useAuth()
  const { value: appearance, set: setAppearance } = useAppearancePref()
  const navigate = useNavigate()
  const tour = useTutorial()
  const [open, setOpen] = useState(false)
  const phone = place === 'phone'
  const initials = initialsFor(profile?.display_name, profile?.username)
  const name = profile?.display_name || profile?.username || 'Signed in'
  const level = profile ? accessLevel(profile) : ''
  const elsewhere = phone ? OFF_PHONE_BAR.filter((entry) => !entry.min || hasRole(profile, entry.min)) : []
  const avatar = (
    <span className="avatar" aria-hidden="true">
      {initials || <Icon name="user" size="md" />}
    </span>
  )

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align={phone ? 'end' : 'start'}
      ariaLabel="Account menu"
      /* The `.pop`: 300 wide (max(100%, 300px) against a small
         trigger), never past the screen. From the rail's foot it opens
         upwards -- there is no room below the last thing on the screen. */
      className={'w-[18.75rem] ' + (phone ? '' : '!top-auto bottom-full !mt-0 mb-2')}
      trigger={
        phone ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Account menu" className="me-btn w-auto" data-tour="account-menu">
            {avatar}
          </button>
        ) : (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Account menu" className="me-btn focus-inset" data-tour="account-menu">
            {avatar}
            <span className="who">
              <b>{name}</b>
              <span>{level}</span>
            </span>
          </button>
        )
      }
    >
      {/* Not a menu entry: pressing your own name does nothing anywhere else
          in the app either, and a row that looks pressable but isn't is worse
          than a caption. */}
      <div className="pop-me">
        {avatar}
        <div className="who">
          <b><PersonName name={name} /></b>
          <span>{profile?.username ?? profile?.email ?? ''}</span>
        </div>
      </div>

      <MenuRule />

      <div className="pop-h">Appearance</div>
      <div className="px-3 pb-2">
        {/* Each option takes its own label's width and the spare room is
            shared, rather than three equal thirds: in the 300 menu a third
            is 91 and "Same as computer" needs 102, so it would be cut. The
            three fit whole with room to spare. */}
        <SegmentedControl
          size="sm"
          fullWidth
          className="[&>button]:flex-auto"
          ariaLabel="Appearance"
          options={APPEARANCE_OPTIONS}
          value={appearance}
          /* A transition: re-skinning the whole app re-renders every
             settings reader, and done inside the click that work lands in
             one long frame.
             As a transition React renders it in slices and commits the new
             theme in one go, so the page still changes mode at once. */
          onChange={(value) => startTransition(() => setAppearance(value as Appearance))}
        />
      </div>

      <MenuRule />

      {elsewhere.length > 0 && (
        <>
          {elsewhere.map((entry) => (
            <MenuItem
              key={entry.to}
              icon={entry.icon}
              onClick={() => {
                setOpen(false)
                navigate(entry.to)
              }}
            >
              {entry.label}
            </MenuItem>
          ))}
          <MenuRule />
        </>
      )}

      {/* The guided tour, from the start (Settings offers any chapter). */}
      {tour.available && (
        <MenuItem
          icon="info-circle"
          onClick={() => {
            setOpen(false)
            tour.replay()
          }}
        >
          Replay the tour
        </MenuItem>
      )}

      {/* The account menu's "How do I…?": signing in and out, beside the
          tour, above Sign out. One of the menu's rows: the same
          height, icon column, ink and type as Replay the tour and Sign out
          (48 on a phone, as theirs). Following it closes the menu, as every
          entry here does; nothing draws when the person turned the links
          off. Chrome: the shell's own, never the screen's one link. */}
      <div className="contents" onClick={() => setOpen(false)}>
        <HowDoI ids={ACCOUNT_AIDS} look="row" chrome />
      </div>

      <MenuItem
        icon="log-out"
        onClick={() => {
          setOpen(false)
          void signOut()
        }}
      >
        Sign out
      </MenuItem>

      {/* The access level, in the pop-over footer. */}
      {profile && <p className="pop-foot">Access level: {level}</p>}
    </Popover>
  )
}
