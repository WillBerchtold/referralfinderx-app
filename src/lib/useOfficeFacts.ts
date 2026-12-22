import { useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { readCached, writeCached } from './searchReadCache'
import type { Office, OfficeFilters } from './types'

/**
 * The "By group" tree's ages, Spanish and plan answers:
 * `GET /directory/search` does not carry them, so the tree is joined on
 * office id to ONE parallel `GET /offices` read with the same filters. Never
 * a read per row.
 *
 * Paging: the tree pages by group (at most 200 a page, `offset` counting
 * groups), `/offices` by office (at most 1000). The two offsets mean
 * different things, so this read drops the tree's `limit`/`offset` (and the
 * table's sort) and asks for the first 1000 offices of the same match set --
 * one read that serves every page of the tree while the filters stay the
 * same. When the match set is larger than that, the offices past it simply
 * show no ages or plan line (their new-patients answer still comes from the
 * tree itself).
 */
export const OFFICE_FACTS_LIMIT = 1000

/** The `/offices` query for a tree query: same filters, no paging or sort. */
export function officeFactsQuery(filters: OfficeFilters): OfficeFilters {
  const query: OfficeFilters = { ...filters }
  delete query.limit
  delete query.offset
  delete query.sort
  delete query.direction
  return { ...query, limit: OFFICE_FACTS_LIMIT }
}

const byId = (page: { rows: Office[] }) => new Map(page.rows.map((o) => [o.id, o]))

/** The same answers for a file: the ones the page holds, else read now. */
export async function readOfficeFacts(filters: OfficeFilters, scope = ''): Promise<Map<number, Office>> {
  const query = officeFactsQuery(filters)
  const held = scope ? readCached<Map<number, Office>>(`facts|${scope}|${JSON.stringify(query)}`) : undefined
  return held ?? byId(await api.listOffices(query))
}

/**
 * Offices of the current search by id, or null until the one read lands (or
 * when there are no filters to read with, or the read fails -- the tree then
 * renders without those lines). `enabled` false skips the read entirely.
 * The read never holds the tree up: the tree is on screen before it starts
 * (CompactGroups mounts with the tree's answer), a read the filters have
 * moved on from is canceled, and with a `scope` (the account) the answer is
 * kept per filter set (`searchReadCache`), so By group again, or Back from a
 * record, costs no call.
 */
export function useOfficeFacts(filters: OfficeFilters | undefined, enabled = true, scope = ''): Map<number, Office> | null {
  // Keyed on the query's text, so a new page of the tree (only limit/offset
  // change) or a re-render with an equal filters object never reads again.
  const key = useMemo(() => (filters && enabled ? JSON.stringify(officeFactsQuery(filters)) : ''), [filters, enabled])
  const cacheKey = key && scope ? `facts|${scope}|${key}` : ''
  const cached = cacheKey ? readCached<Map<number, Office>>(cacheKey) : undefined
  const [state, setState] = useState<{ key: string; byId: Map<number, Office> } | null>(null)
  const known = cached !== undefined || state?.key === key

  useEffect(() => {
    if (!key || known) return undefined
    const controller = new AbortController()
    const query = JSON.parse(key) as OfficeFilters
    // Read `api` at call time, so `/ui-shell`'s fixture swap reaches it.
    Promise.resolve()
      .then(() => api.listOffices(query, { signal: controller.signal }))
      .then((page) => {
        if (controller.signal.aborted) return
        const found = byId(page)
        if (cacheKey) writeCached(cacheKey, found)
        setState({ key, byId: found })
      })
      .catch(() => {
        // A failed join is not an error on screen: the tree stands without it.
        if (!controller.signal.aborted) setState({ key, byId: new Map() })
      })
    return () => controller.abort()
  }, [key, known, cacheKey])

  if (!key) return null
  if (state && state.key === key) return state.byId
  return cached ?? null
}
