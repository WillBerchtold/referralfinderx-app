import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import TicketTimeline from './TicketTimeline'
import { ticketFull } from './ticketFixtures'

afterEach(cleanup)

describe('a ticket that asks for a name to be added', () => {
  it('says so in plain words, never "updated it" and never the event’s own name', () => {
    const base = ticketFull(['reply'])
    const asked = {
      ...base.events[0], id: 9001, type: 'sent_to_vendor', actor_kind: 'person', actor_id: 'fx-rosa', actor_name: 'Rosa Quill',
      to_team_id: null, to_team_name: null, from_value: null, to_value: 'sent',
    }
    render(<TicketTimeline ticket={{ ...base, events: [asked] }} />)
    const line = screen.getByRole('list', { name: 'Timeline' })
    expect(line).toHaveTextContent('Rosa Quill asked for a name to be added to the list')
    expect(line).not.toHaveTextContent(/updated it|vendor/i)
  })
})
