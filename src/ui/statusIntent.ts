import type { IconName } from './Icon'

/**
 * Two vocabularies, deliberately kept apart.
 *
 * A *pill* says what an office reported: accepted, declined, pending, or
 * unknown (nobody has asked). It never borrows the accent -- the accent means
 * "you can act here", a status word means "this is what they said" -- and it
 * is the vocabulary every badge in the app speaks, including the ones that
 * stand for a ticket's state or a KPI's direction.
 *
 * A *message* says how a notice should be read: positive, negative, caution,
 * info, or neutral. Alerts, toasts and notifications speak it; `info` rides on
 * the accent because an informational notice is an invitation to act.
 */
export type PillIntent = 'accepted' | 'declined' | 'pending' | 'unknown'
export type MessageIntent = 'positive' | 'negative' | 'caution' | 'info' | 'neutral'

/** The `.status` modifier for each intent (lists.css): `ok`, `no`, `warn`,
 *  and the bare `.status` for unknown, which is its default. The standard's
 *  state line (`.st`): the word in the state's colour after a dot of it. */
export const PILL_STATUS: Record<PillIntent, string> = {
  accepted: 'ok',
  declined: 'no',
  pending: 'warn',
  unknown: '',
}

export const STATUS_ICONS: Record<MessageIntent, IconName> = {
  positive: 'check-circle',
  negative: 'x-circle',
  caution: 'alert-triangle',
  info: 'info-circle',
  neutral: 'info-circle',
}

export const STATUS_FG: Record<MessageIntent, string> = {
  positive: 'text-[var(--ds-color-ok)]',
  negative: 'text-[var(--ds-color-no)]',
  caution: 'text-[var(--ds-color-warn)]',
  info: 'text-[var(--ds-color-accent)]',
  neutral: 'text-[var(--ds-color-unknown)]',
}

const STATUS_INTENTS: Record<string, PillIntent> = {
  accepted: 'accepted',
  approved: 'accepted',
  declined: 'declined',
  rejected: 'declined',
  pending: 'pending',
  unknown: 'unknown',
  // A grouped row whose sites hold different answers. Pending rather than
  // unknown, which is reserved for "nobody has asked yet" -- this is the
  // opposite, and a coordinator who read it as unknown would take the row at
  // face value and call the one site that cannot help.
  varies: 'pending',
}

/** Maps the app's status vocabulary onto a pill intent; anything unrecognised reads as unknown. */
export function statusIntentFor(value: string): PillIntent {
  return STATUS_INTENTS[value.trim().toLowerCase()] ?? 'unknown'
}
