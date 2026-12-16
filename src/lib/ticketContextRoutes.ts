/**
 * The page patterns a ticket may record as where it was raised from
 * (`context_route`).
 *
 * A copy of the API's `ticket_context_routes.json`. The client
 * sends the pattern, never the address: `/offices/:id`, not `/offices/482`,
 * and never a query string. The server stores anything off its list as `''`,
 * so this is a courtesy, not the control -- but a courtesy that keeps typed
 * words out of the request body in the first place.
 *
 * Parity: `lib/ticketContextRoutes.test.ts` compares this list with the
 * byte-for-byte copy at `src/test/ticket_context_routes.json` and checks every
 * pattern against `App.tsx`'s routes. Re-copy whenever the API's file
 * changes; the open edition's list has no `/analytics`.
 */
export const TICKET_CONTEXT_ROUTES = [
  '/',
  '/offices/:id',
  '/requests',
  '/settings',
  '/docs',
  '/docs/:id',
  '/catalog',
  '/history',
  '/master',
  '/master-dashboard',
  '/tickets',
  '/tickets/:id',
] as const

export type TicketContextRoute = (typeof TICKET_CONTEXT_ROUTES)[number]

/** One path segment that an `:id` stands for: never a slash, a query or a hash. */
const SEGMENT = '[A-Za-z0-9_-]{1,64}'

const MATCHERS: { pattern: TicketContextRoute; re: RegExp }[] = TICKET_CONTEXT_ROUTES.map((pattern) => ({
  pattern,
  re: new RegExp(`^${pattern.replace(/:id/g, SEGMENT)}$`),
}))

/**
 * The pattern a pathname matches, or `''` when it matches none. Given a
 * `location.pathname`; anything carrying a query string, a hash or typed
 * text matches nothing and sends `''`.
 */
export function contextRouteFor(pathname: string): TicketContextRoute | '' {
  const hit = MATCHERS.find((m) => m.re.test(pathname))
  return hit ? hit.pattern : ''
}
