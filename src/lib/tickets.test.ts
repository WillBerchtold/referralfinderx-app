import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { AppNotification, NotificationType } from './types'
import type { TicketRow } from './ticketsApi'
import { teamLabel as teamsTeamLabel } from './teamsApi'
import {
  EscalationNote, FOR_ME_MEANING, FOR_ME_MEANING_MASTER, LOCKED_CATEGORIES, OVERDUE_LABEL, ROUTED_CATEGORIES,
  TICKET_CATEGORY_LABEL, TRIAGE_REASON_LABEL, filterRowsByWords, firstName,
  forMeMeaning, initialsOf, officeSubject, overdueLabel, plainTicketText, stateLabel, stateTone, subjectText, teamLabel,
  ticketNotificationText, ticketNumberText, unreadTicketIds,
} from './tickets'

// The words a ticket is described by, in one place.

describe('tickets: categories', () => {
  it('labels each stored value in the raiser\'s words', () => {
    expect(TICKET_CATEGORY_LABEL).toEqual({
      data_problem: 'Wrong or missing directory info',
      question: 'Question',
      access: "I can't get in, or need different access",
      bug: 'Something in the app is broken',
      feature_request: 'An idea for the app',
    })
  })

  it('splits routed from locked exactly as the server does', () => {
    expect([...ROUTED_CATEGORIES]).toEqual(['data_problem', 'question'])
    expect([...LOCKED_CATEGORIES]).toEqual(['access', 'bug', 'feature_request'])
  })
})

describe('tickets: names and numbers', () => {
  it('teamLabel is the teams helper, re-exported: a cleared name reads "Unnamed team (name removed)"', () => {
    expect(teamLabel).toBe(teamsTeamLabel)
    expect(teamLabel('')).toBe('Unnamed team (name removed)')
    expect(teamLabel('Referrals')).toBe('Referrals')
  })

  it('prints a clinic ticket number as #42, and a cleared subject as removed', () => {
    expect(ticketNumberText(42)).toBe('#42')
    expect(ticketNumberText(null)).toBe('a ticket')
    expect(subjectText('')).toBe('Subject removed')
  })

  it('builds a structured subject from an office', () => {
    expect(officeSubject('wrong_contact', 'Sample Cardiology (Main St)')).toBe('Wrong phone or fax: Sample Cardiology (Main St)')
    expect(officeSubject('moved_or_closed', 'Sample Clinic')).toBe('Moved or closed: Sample Clinic')
    expect(officeSubject('not_taking', 'Sample Clinic')).toBe('Not taking referrals: Sample Clinic')
    expect(officeSubject('insurance', 'Sample Clinic')).toBe('Insurance is wrong: Sample Clinic')
    expect(officeSubject('other', 'Sample Clinic')).toBe('Something else: Sample Clinic')
  })
})

describe('tickets: states', () => {
  type Facts = Pick<TicketRow, 'status' | 'submitted_by' | 'raised_by_app' | 'overdue_reason'>
  const row = (status: TicketRow['status'], over: Partial<Facts> = {}): Facts => ({
    status, submitted_by: 'Rosa Sample', raised_by_app: false, overdue_reason: null, ...over,
  })

  it("reads one way to the raiser and another to the team, in plain words", () => {
    expect(stateLabel(row('open'), 'raiser')).toBe('Sent')
    expect(stateLabel(row('in_progress'), 'raiser')).toBe('In progress')
    expect(stateLabel(row('waiting'), 'raiser')).toBe('Needs your reply')
    expect(stateLabel(row('resolved'), 'raiser')).toBe('Resolved')
    expect(stateLabel(row('open'), 'team')).toBe('New')
    expect(stateLabel(row('in_progress'), 'team')).toBe('In progress')
    expect(stateLabel(row('waiting'), 'team')).toBe('Waiting on Rosa')
    expect(stateLabel(row('waiting', { raised_by_app: true }), 'team')).toBe('Waiting on reply')
    expect(stateLabel(row('resolved'), 'team')).toBe('Resolved')
  })

  it('an overdue ticket reads Overdue until it is resolved', () => {
    expect(stateLabel(row('in_progress', { overdue_reason: 'no_progress' }), 'team')).toBe('Overdue')
    expect(stateLabel(row('resolved', { overdue_reason: 'no_progress' }), 'team')).toBe('Resolved')
  })

  it("gives every state its tone", () => {
    expect(stateTone(row('open'))).toBe('new')
    expect(stateTone(row('in_progress'))).toBe('prog')
    expect(stateTone(row('waiting'))).toBe('wait')
    expect(stateTone(row('resolved'))).toBe('done')
    expect(stateTone(row('open', { overdue_reason: 'new_in_team' }))).toBe('late')
  })

  it('addresses people by first name, and draws their initials', () => {
    expect(firstName('Rosa Sample')).toBe('Rosa')
    expect(firstName('  ')).toBe('')
    expect(initialsOf('Rosa Maria Sample')).toBe('RM')
    expect(initialsOf('')).toBe('')
  })

  it('names the reasons and the overdue rules in plain words', () => {
    expect(TRIAGE_REASON_LABEL).toEqual({
      belongs_to_other_team: 'Belongs to another team',
      needs_master_decision: 'Needs a Master decision',
      might_be_app_problem: 'Might be an app problem',
    })
    expect(Object.keys(OVERDUE_LABEL).sort()).toEqual([
      'escalated_before_upgrade', 'moved_often', 'new_in_team', 'new_in_triage', 'no_progress', 'no_reply',
    ])
    expect(OVERDUE_LABEL.no_reply).toBe('No reply in 5 days: resolve or chase')
    // The raiser reads their own line, not the team's instruction.
    expect(overdueLabel({ status: 'waiting', overdue_reason: 'no_reply' }, 'team')).toBe('No reply in 5 days: resolve or chase')
    expect(overdueLabel({ status: 'waiting', overdue_reason: 'no_reply' }, 'raiser')).toBe('Waiting on your answer for over 5 days')
    expect(overdueLabel({ status: 'open', overdue_reason: 'new_in_team' }, 'raiser')).toBe('Not picked up yet after 2 working days')
    expect(overdueLabel({ status: 'resolved', overdue_reason: 'no_reply' }, 'raiser')).toBe('')
  })

  it('states what For me means, in one line for a worker and one for a Master', () => {
    expect(FOR_ME_MEANING).toBe('Tickets you hold, and new ones in your team.')
    expect(FOR_ME_MEANING_MASTER).toBe('Tickets you hold, and new tickets for the Masters.')
    expect(forMeMeaning(true, true)).toBe(FOR_ME_MEANING_MASTER)
    expect(forMeMeaning(false, true)).toBe(FOR_ME_MEANING)
    expect(forMeMeaning(false, false)).toBe('Your tickets with a new answer, or waiting on you.')
  })
})

describe('tickets: the unread dot', () => {
  const NOW = Date.parse('2026-09-27T12:00:00Z')
  const note = (id: number, ticket: string | undefined, created: string, dismissed: string | null = null): AppNotification => ({
    id, type: 'ticket_reply' as NotificationType, payload: ticket ? { ticket_id: ticket } : {}, created_at: created, dismissed_at: dismissed,
  })

  it('joins bell notices still showing, from the last 30 days, on ticket_id', () => {
    const ids = unreadTicketIds([
      note(1, 'a', '2026-09-26T10:00:00Z'),
      note(2, 'b', '2026-09-26T10:00:00Z', '2026-09-26T11:00:00Z'),
      note(3, 'c', '2026-08-01T10:00:00Z'),
      note(4, undefined, '2026-09-26T10:00:00Z'),
      note(5, 'a', '2026-09-25T10:00:00Z'),
    ], NOW)
    expect([...ids]).toEqual(['a'])
  })
})

describe('tickets: the Filter this page box works in the browser only', () => {
  it('narrows loaded rows by words in the subject, case-insensitively', () => {
    const rows = [{ subject: 'Wrong phone or fax: Sample Clinic' }, { subject: 'Moved or closed: Other Place' }, { subject: '' }]
    expect(filterRowsByWords(rows, 'sample')).toEqual([rows[0]])
    expect(filterRowsByWords(rows, '  ')).toEqual(rows)
    expect(filterRowsByWords(rows, 'moved other')).toEqual([rows[1]])
  })
})

describe('tickets: toast sentences, built from codes and resolved names', () => {
  const n = (type: NotificationType, payload: AppNotification['payload']): AppNotification => ({
    id: 1, type, payload, created_at: '2026-09-25T00:00:00Z', dismissed_at: null,
  })

  it('writes each type\'s sentence from its payload', () => {
    expect(ticketNotificationText(n('ticket_new', {
      ticket_id: 't', number: 42, category: 'data_problem', team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Rosa',
    }))?.sentence).toBe('New in Referrals: #42, Wrong or missing directory info, from Rosa')
    expect(ticketNotificationText(n('ticket_moved_in', {
      ticket_id: 't', number: 46, team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Priya',
    }))?.sentence).toBe('Moved to Referrals: #46, by Priya')
    expect(ticketNotificationText(n('ticket_escalated', {
      ticket_id: 't', number: 44, reason: 'belongs_to_other_team', team_id: 's', team_name: 'Scheduling', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Dev sent #44 to Master triage: belongs to Scheduling')
    expect(ticketNotificationText(n('ticket_escalated', {
      ticket_id: 't', number: 44, reason: 'needs_master_decision', team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Dev sent #44 to Master triage: needs a Master decision')
    expect(ticketNotificationText(n('ticket_assigned', {
      ticket_id: 't', number: 45, team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Priya',
    }))?.sentence).toBe('Priya gave you #45')
    expect(ticketNotificationText(n('ticket_reply', {
      ticket_id: 't', number: 42, team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Dev (Referrals) replied on #42')
    expect(ticketNotificationText(n('ticket_status_changed', {
      ticket_id: 't', number: 42, previous: 'in_progress', current: 'waiting', team_id: 'r', team_name: 'Referrals', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Referrals needs your reply on #42')
    expect(ticketNotificationText(n('ticket_status_changed', {
      ticket_id: 't', number: 42, previous: 'in_progress', current: 'resolved', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Dev resolved #42')
    expect(ticketNotificationText(n('ticket_status_changed', {
      ticket_id: 't', number: 42, previous: 'resolved', current: 'in_progress', actor_id: 'u', actor_name: 'Dev',
    }))?.sentence).toBe('Dev reopened #42')
    expect(ticketNotificationText(n('team_access_changed', {
      team_id: 'a', team_name: 'Site A front desk', reason: 'ceiling', previous: 'steward', current: 'staff', actor_id: 'u', actor_name: 'Maureen',
    }))?.sentence).toBe("Site A front desk's access level changed. You work as Basic.")
  })

  it('prints "Someone" for a deleted actor and "Unnamed team (name removed)" for a cleared team', () => {
    expect(ticketNotificationText(n('ticket_reply', {
      ticket_id: 't', number: 42, team_id: 'r', team_name: '', actor_id: 'u', actor_name: '',
    }))?.sentence).toBe('Someone (Unnamed team (name removed)) replied on #42')
  })

  it('never carries a subject, even from an older payload that still has one', () => {
    const out = ticketNotificationText(n('ticket_reply', { ticket_id: 't', subject: 'Sample secret words', author_name: 'Dev' }))
    expect(JSON.stringify(out)).not.toContain('Sample secret words')
    expect(out?.sentence).toBe('Dev replied on a ticket')
  })

  it('is null for a type it does not describe', () => {
    expect(ticketNotificationText(n('security_alert', {}))).toBeNull()
  })
})

// `EscalationNote` names who escalated through `PersonName`.
describe('tickets: EscalationNote', () => {
  afterEach(() => cleanup())

  it('says who sent the ticket to Master triage', () => {
    const ticket = { escalated_at: '2026-09-24T15:00:00Z', escalated_by: 'Dev Sample' }
    render(createElement(EscalationNote, { ticket }))
    expect(screen.getByText('Sent to Master triage by')).toBeInTheDocument()
    expect(screen.getByText('Dev Sample')).toBeInTheDocument()
  })

  it('renders nothing for a ticket nobody escalated', () => {
    const { container } = render(createElement(EscalationNote, { ticket: { escalated_at: null, escalated_by: '' } }))
    expect(container).toBeEmptyDOMElement()
  })

  it('falls back to "a reviewer" when the name is empty (a deleted account)', () => {
    render(createElement(EscalationNote, {
      ticket: { escalated_at: '2026-09-24T15:00:00Z', escalated_by: '' },
    }))
    expect(screen.getByText('a reviewer')).toBeInTheDocument()
    expect(screen.queryByText(', ReferralFinderX owner')).toBeNull()
  })
})

describe('plainTicketText: no content hashes in front of people', () => {
  const OLD = '3f7a'.repeat(16)
  const NEW = '9c0b'.repeat(16)

  it('drops a system ticket\'s hash lines and keeps the rest', () => {
    const body = `Source: #12\nOld sha256: ${OLD}\nNew sha256: ${NEW}\nAffected rule ids: 3, 4`
    expect(plainTicketText(body)).toBe('Source: #12\nAffected rule ids: 3, 4')
    expect(plainTicketText(body)).not.toMatch(/sha256|[0-9a-f]{32}/i)
  })

  it('drops a method-prefixed digest line and takes a digest out of a sentence', () => {
    expect(plainTicketText(`Changed\nhash: bytes:${OLD}`)).toBe('Changed')
    expect(plainTicketText(`The page changed (${NEW}) this week.`)).toBe('The page changed this week.')
    expect(subjectText(`Source changed ${OLD}`)).toBe('Source changed')
  })

  it('leaves text with no digest untouched, spacing included', () => {
    const typed = 'Fax  rings as a phone.\n\n\n  Call 262-555-0100, ticket #42, NPI 1234567890 (main line).'
    expect(plainTicketText(typed)).toBe(typed)
    expect(subjectText('Wrong phone or fax')).toBe('Wrong phone or fax')
    expect(subjectText('')).toBe('Subject removed')
  })
})
