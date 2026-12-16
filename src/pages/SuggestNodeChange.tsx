import { createContext, useContext, useState, type ReactNode } from 'react'
import { AuthContext } from '../auth/authContext'
import { hasRole } from '../auth/authAccess'
import Icon from '../ui/Icon'
import BulkEditDrawer from './BulkEditDrawer'
import {
  groupRecordScope, officesPhrase, placeRecordScope, practiceRecordScope, scopeCount, type BulkScope,
} from './bulkScope'
import type { GroupPractice, GroupRecordData, PlaceRecordData } from '../lib/directory'

/* The link-weight action (like "Group details" beside a group's name): the 14 size at 600 in the accent, with its glyph. `button` is the
   solid secondary button (controls.css `.btn`, radius 6, 40 tall), for the
   foot of a place card and a record's header. It is never wider than its box
   (containment): `.btn` caps it there and wraps "Suggest a
   change for these 128 offices" inside the button, so nothing here may hold
   the label to one line. */
const LOOK = {
  link:
    'inline-flex min-h-6 items-center gap-1.5 rounded-[var(--ds-radius-s)] border-0 bg-transparent p-0 text-left ' +
    'text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)] hover:text-[var(--ds-color-accent-strong)]',
  button: 'btn btn-secondary text-[length:var(--fs-14)] max-[47.5rem]:flex-1',
  /* Beside "Group details" on a result's group band: the band's own link
     type (`.cr-g-link` in compact.css -- the 13 size it inherits from the
     band's right side, at 650, its 5 gap, one line), in the accent. */
  band:
    'cr-g-link border-0 bg-transparent p-0 text-left text-[var(--ds-color-accent)] hover:underline',
} as const

/* `iconOnly` (the band's pencil beside "Group details"):
   the glyph alone, centred in a 24 x 24 floor (WCAG 2.5.8), with a small
   radius for the focus ring. Hover darkens it, as the link look does. */
const ICON_ONLY =
  'min-h-6 min-w-6 justify-center rounded-[var(--ds-radius-s)] hover:text-[var(--ds-color-accent-strong)]'

/* The glyph at the band link's 13 (`.cr-g-right .cr-g-link .ico`); the app's
   icon sizes are unlayered, so the band size has to be marked important. */
const GLYPH: Record<keyof typeof LOOK, string> = {
  link: 'flex-none',
  button: 'flex-none',
  band: 'flex-none size-[0.8125rem]!',
}

/**
 * Whether the signed-in user may suggest a change here: anyone who can
 * suggest one (Basic and up), and never outside the signed-in app (a test
 * rendering a card on its own).
 */
function useCanSuggest(): boolean {
  const auth = useContext(AuthContext)
  return !!auth && hasRole(auth.profile, 'staff')
}

/* A list (Search's "By group" tree) reads `useCanSuggest` ONCE and hands the
   answer down, so the dozens of group, practice and place cards it draws
   each read one plain context value instead of each reading the account on
   every expand. Outside a
   `SuggestGate` (a record page's own entries) each action reads it itself. */
const SuggestGateContext = createContext<boolean | null>(null)

export function SuggestGate({ children }: { children: ReactNode }) {
  return <SuggestGateContext.Provider value={useCanSuggest()}>{children}</SuggestGateContext.Provider>
}

interface SuggestProps {
  build: () => BulkScope
  /** How many offices the label names before anything is read; null says
   *  "every office here". */
  count: number | null
  look?: keyof typeof LOOK
  /** Visible "Suggest a change" only; the office count stays in the
   *  accessible name as screen-reader-only text. */
  short?: boolean
  /** The pencil alone (the result band): every word is screen-reader-only,
   *  the same words as a `title` for a mouse user. */
  iconOnly?: boolean
  className?: string
}

/**
 * "Suggest a change for these 12 offices" on a group, a practice or a place
 * opens bulk edit with exactly the offices under that node.
 *
 * `build` is called on the click, not on every render, so a card in a long
 * list pays nothing for carrying the action. The drawer is mounted on the
 * first open and stays mounted, so it can animate closed.
 *
 * Shown only when `useCanSuggest` says so -- read once per list inside a
 * `SuggestGate`, or here on its own outside one.
 */
export default function SuggestNodeChange(props: SuggestProps) {
  const gate = useContext(SuggestGateContext)
  if (gate === null) return <SelfGated {...props} />
  return gate ? <SuggestAction {...props} /> : null
}

function SelfGated(props: SuggestProps) {
  return useCanSuggest() ? <SuggestAction {...props} /> : null
}

function SuggestAction({ build, count, look = 'link', short = false, iconOnly = false, className = '' }: SuggestProps) {
  const [scope, setScope] = useState<BulkScope | null>(null)
  const [open, setOpen] = useState(false)
  const name = `Suggest a change for ${officesPhrase(count)}`

  if (count === 0) return null

  return (
    <>
      <button
        type="button"
        className={`${LOOK[look]}${iconOnly ? ` ${ICON_ONLY}` : ''} ${className}`}
        title={iconOnly ? name : undefined}
        onClick={() => { setScope(build()); setOpen(true) }}
        data-suggest-node
        data-tour="suggest-node"
      >
        <Icon name="pencil" size="sm" className={GLYPH[look]} />
        {iconOnly ? (
          <span className="sr-only">{name}</span>
        ) : short ? (
          // The space sits outside the hidden span: the name is built from each
          // part trimmed, so a space inside it would read "changefor".
          <span className="numeric text-start">Suggest a change{' '}<span className="sr-only">for {officesPhrase(count)}</span></span>
        ) : (
          /* text-start: a label that wraps (a narrow card, a phone) starts
             each line beside the pencil instead of centring both lines away
             from it. Balanced, so "offices" never sits alone on the second
             line. A wrapped label keeps the
             button's own radius 6: there is no pill to turn lumpy. */
          <span className="numeric text-start [text-wrap:balance]">Suggest a change for {officesPhrase(count)}</span>
        )}
      </button>
      {scope && (
        <BulkEditDrawer open={open} scope={scope} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

/* The record pages' own entries (the `actions` / `practiceActions`
   slots on GroupRecord and PlaceRecord). No search led to a record, so
   "these offices" is every office under the node: a place's are already on
   the page; a group's or a practice's are read once, when the drawer opens. */

export function GroupRecordSuggest({ data }: { data: GroupRecordData }) {
  return <SuggestNodeChange look="button" count={scopeCount(groupRecordScope(data))} build={() => groupRecordScope(data)} />
}

export function PracticeRecordSuggest({ practice }: { practice: GroupPractice }) {
  return <SuggestNodeChange look="button" count={practice.office_count} build={() => practiceRecordScope(practice)} />
}

export function PlaceRecordSuggest({ data }: { data: PlaceRecordData }) {
  return <SuggestNodeChange look="button" count={data.offices.length} build={() => placeRecordScope(data)} />
}
