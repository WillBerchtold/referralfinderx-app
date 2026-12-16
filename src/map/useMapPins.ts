import { useEffect, useMemo, useState } from 'react'
import { api, isNoMap } from '../lib/api'
import type { OfficeFilters, OfficePoint } from '../lib/types'

/**
 * The pins for the list's search. One filter state drives both: Search hands in the
 * query its list is answering, and the pins are asked for with the same filters less the page (`limit`,
 * `offset`) and the order (`sort`, `direction`): the list shows a page in an order, the map shows the whole
 * filtered set up to the route's own ceiling, and the points route reads no order. A filter change aborts the
 * older request; a new page or a new order of the list sends nothing. A failed read leaves no pins and is not
 * tried again by itself. Once the route answers that the organization has no map (404), nothing more is asked
 * while the page is open.
 *
 * `key` names the search whose pins are in `points`: while a new search is out, the old pins and their key
 * stay together (status `loading`), and the new key arrives with the new pins, so the map fits each search to
 * its own pins.
 */

export type MapPinsStatus = 'idle' | 'loading' | 'ready' | 'nomap' | 'error'

export interface MapPins {
  status: MapPinsStatus
  /** The query `points` answer (the list's filters less page and order), so the map can tell a new search. */
  key: string
  points: OfficePoint[]
  /** The list's own total for the same filters (offices without a point included). */
  total: number
  /** How many of those offices have no point yet. */
  unplaced: number
}

const IDLE: MapPins = { status: 'idle', key: '', points: [], total: 0, unplaced: 0 }

/** The list's filters less its page and its order: what the pins are asked for. */
export function pinsFilters(filters: OfficeFilters): OfficeFilters {
  const { limit: _limit, offset: _offset, sort: _sort, direction: _direction, ...rest } = filters
  void _limit
  void _offset
  void _sort
  void _direction
  return rest
}

/** `filters`: the list's filters while the map is on and a search is running; null otherwise (nothing sent). */
export function useMapPins(filters: OfficeFilters | null): MapPins {
  const query = useMemo(() => (filters ? pinsFilters(filters) : null), [filters])
  const key = query ? JSON.stringify(query) : ''
  const [answer, setAnswer] = useState<MapPins>(IDLE)
  // The route said this organization has no map: asked no more while the page is open.
  const noMap = answer.status === 'nomap'

  useEffect(() => {
    if (!key || noMap) return undefined
    const sent = JSON.parse(key) as OfficeFilters
    const controller = new AbortController()
    // The old pins stay with their own key until the new ones land.
    // oxlint-disable-next-line react/set-state-in-effect -- the new search's pins are pending from the moment it is sent
    setAnswer((prev) => (prev.status === 'loading' ? prev : { ...prev, status: 'loading' }))
    api.listOfficePoints(sent, { signal: controller.signal })
      .then((a) => {
        if (controller.signal.aborted) return
        setAnswer(isNoMap(a)
          ? { status: 'nomap', key, points: [], total: 0, unplaced: 0 }
          : { status: 'ready', key, points: a.points, total: a.total, unplaced: a.unplaced })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setAnswer({ status: 'error', key, points: [], total: 0, unplaced: 0 })
      })
    return () => controller.abort()
  }, [key, noMap])

  if (noMap) return answer
  if (!key) return IDLE
  return key === answer.key ? answer : { ...answer, status: 'loading' }
}
