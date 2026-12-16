import { describe, expect, it } from 'vitest'
import backendCopy from '../test/ticket_context_routes.json'
import appSource from '../App.tsx?raw'
import { TICKET_CONTEXT_ROUTES, contextRouteFor } from './ticketContextRoutes'

/**
 * `context_route` is sent as a pattern. The web app's copy of the list must
 * equal the API's `ticket_context_routes.json` exactly, and name no pattern
 * `App.tsx` does not define.
 *
 * The API's file is read through its byte-for-byte copy at
 * `src/test/ticket_context_routes.json`: the API is a separate repository,
 * so a relative path across the two would break.
 */

describe('ticket context routes: the frontend copy', () => {
  it('equals the backend allow-list exactly, in order', () => {
    expect([...TICKET_CONTEXT_ROUTES]).toEqual(backendCopy.patterns)
  })

  it('names only patterns App.tsx defines as a route', () => {
    for (const pattern of TICKET_CONTEXT_ROUTES) {
      expect(appSource.includes(`path="${pattern}"`), `${pattern} is not a route in App.tsx`).toBe(true)
    }
  })
})

describe('contextRouteFor: the pattern, never the address', () => {
  it('maps a static page to itself', () => {
    expect(contextRouteFor('/')).toBe('/')
    expect(contextRouteFor('/requests')).toBe('/requests')
    expect(contextRouteFor('/tickets')).toBe('/tickets')
  })

  it('collapses an id into the pattern', () => {
    expect(contextRouteFor('/offices/482')).toBe('/offices/:id')
    expect(contextRouteFor('/docs/37-wizard-contact')).toBe('/docs/:id')
    expect(contextRouteFor('/tickets/3f9c2a10-0000-4000-8000-000000000001')).toBe('/tickets/:id')
  })

  it('sends nothing for a page off the list, a query string or typed words', () => {
    expect(contextRouteFor('/directory/group/12')).toBe('')
    expect(contextRouteFor('/offices/482?name=Smith')).toBe('')
    expect(contextRouteFor('/offices/482/extra')).toBe('')
    expect(contextRouteFor('Smith')).toBe('')
    expect(contextRouteFor('')).toBe('')
  })
})
