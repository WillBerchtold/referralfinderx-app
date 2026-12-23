import { useLocation, useNavigate } from 'react-router-dom'

/**
 * The map page's own state that Back, Forward and a reload keep, held in the
 * address's fragment beside the search's query:
 *
 *  - `view=list`: the ordinary directory instead of the map page;
 *  - `within=2`: the distance ring that filters the list, in miles;
 *  - `card=12` (or `card=12,13` for the suites of one building): the open card;
 *  - `taking=1`: only offices taking new patients (the map's All offices /
 *    Taking new patients switch).
 *
 * Opening a card adds a history entry, so Back (or a phone's back gesture)
 * closes the card instead of leaving the page. Every other change replaces
 * the current entry.
 *
 * A starting point the person dragged is not kept here, nor anywhere that
 * outlives the page: it may be where a patient lives, and an address bar's
 * history can be synced and read by the next person at a shared computer.
 * After a reload, distances start again from the town.
 */

/** The distances the page offers. A phrase may name another, up to MAX_MILES. */
export const RADII = [0.5, 1, 2, 3, 4, 5, 10, 25] as const
export const MAX_MILES = 100
/** How far "near a place" reaches when no distance is said. */
export const NEAR_MILES = 10

export interface MapHash {
  list: boolean
  within: number | null
  card: number[]
  taking: boolean
}

export function parseMapHash(hash: string): MapHash {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  const within = Number(params.get('within'))
  const card = (params.get('card') ?? '').split(',').map(Number).filter(id => Number.isSafeInteger(id) && id > 0)
  return {
    list: params.get('view') === 'list',
    within: within > 0 && within <= MAX_MILES ? within : null,
    card: [...new Set(card)].slice(0, 50),
    taking: params.get('taking') === '1',
  }
}

export function formatMapHash({ list, within, card, taking }: MapHash): string {
  const params = new URLSearchParams()
  if (list) params.set('view', 'list')
  if (within !== null && !list) params.set('within', String(within))
  if (card.length && !list) params.set('card', card.join(','))
  if (taking && !list) params.set('taking', '1')
  const text = params.toString().replace(/%2C/g, ',')
  return text ? '#' + text : ''
}

/** Read and change the map page's fragment. `push` adds a history entry (a card opening); the rest replace. */
export function useMapHash(): [MapHash, (patch: Partial<MapHash>, how?: 'push' | 'replace') => void, boolean] {
  const location = useLocation()
  const navigate = useNavigate()
  const current = parseMapHash(location.hash)
  const pushedCard = Boolean((location.state as { mapCard?: unknown } | null)?.mapCard)
  function set(patch: Partial<MapHash>, how: 'push' | 'replace' = 'replace') {
    const hash = formatMapHash({ ...current, ...patch })
    if (hash === (location.hash === '#' ? '' : location.hash)) return
    navigate({ pathname: location.pathname, search: location.search, hash },
      { replace: how === 'replace', state: how === 'push' ? { mapCard: true } : location.state })
  }
  return [current, set, pushedCard]
}
