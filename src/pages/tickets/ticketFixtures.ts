import type { TicketAction, TicketFull, TicketRow } from '../../lib/ticketsApi'

/**
 * Test-only ticket shapes, mirroring the API's
 * `TicketOut` and `TicketDetailOut`. Every name here is synthetic; no health
 * center is named.
 */

export const TICKET_ID = '3f9c2a10-0000-4000-8000-000000000001'

export function ticketRow(over: Partial<TicketRow> = {}): TicketRow {
  return {
    id: TICKET_ID,
    number: 42,
    category: 'data_problem',
    category_label: 'Wrong or missing directory info',
    subject: 'Wrong phone or fax: Sample Cardiology (Main St)',
    status: 'open',
    team_id: 'ref',
    team_name: 'Referrals',
    team_kind: 'team',
    team_archived: false,
    user_id: 'rosa',
    submitted_by: 'Rosa Sample',
    raised_by_app: false,
    holder_id: null,
    holder_name: '',
    escalated_at: null,
    escalated_by: '',
    message_count: 1,
    created_at: '2026-09-24T14:00:00Z',
    updated_at: '2026-09-24T14:00:00Z',
    resolved_at: null,
    about: { kind: 'office', id: '12', label: 'Sample Cardiology (Main St)', can_open: true },
    context_route: '/offices/:id',
    overdue_reason: null,
    ...over,
  }
}

export function ticketFull(actions: TicketAction[], over: Partial<TicketFull> = {}): TicketFull {
  return {
    ...ticketRow(),
    messages: [{
      id: 1, kind: 'reply', author_id: 'rosa', author_name: 'Rosa Sample',
      from_submitter: true, body: 'The fax line rings as a phone.', removed: false, created_at: '2026-09-24T14:00:00Z',
    }],
    events: [{
      id: 1, type: 'created', actor_kind: 'person', actor_id: 'rosa', actor_name: 'Rosa Sample',
      from_team_id: null, from_team_name: null, to_team_id: 'ref', to_team_name: 'Referrals', subject_user_id: null,
      subject_user_name: '', from_value: null, to_value: null, created_at: '2026-09-24T14:00:00Z',
    }],
    actions,
    notice: '',
    ...over,
  }
}

/** The ticket's action columns, as the API answers them for an
 *  unheld, open ticket. */
export const ACTIONS_BY_COLUMN: Record<'raiser' | 'basic' | 'advanced' | 'master', TicketAction[]> = {
  raiser: ['reply', 'withdraw', 'resolve'],
  basic: ['reply', 'note', 'ask_raiser', 'take', 'resolve', 'send_to_triage'],
  advanced: ['reply', 'note', 'ask_raiser', 'take', 'resolve', 'assign', 'move', 'send_to_triage'],
  master: ['reply', 'note', 'ask_raiser', 'take', 'resolve', 'assign', 'move', 'change_category'],
}
