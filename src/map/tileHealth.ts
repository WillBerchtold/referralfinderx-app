/**
 * When failed tiles mean the map is gone, and when they are a passing hiccup.
 *
 * One tile that fails to load (a dropped connection, a 500 from the tile host)
 * costs one square of the basemap, not the map: it is asked for again once,
 * a moment later, and the map stays. The map is given up only when tiles keep
 * failing: `FAIL_AFTER` failures in a row, with no tile loading in between,
 * spread over at least `FAIL_SPAN_MS`. A burst of failures from one short
 * drop (every tile in view failing in the same second) is not enough on its
 * own; the same failures still coming after the retries are.
 *
 * Errors that name no tile (the style, the tile file's header, a source that
 * cannot load at all) are not this helper's business: the panel gives up on
 * those at once, as before.
 */

export const FAIL_AFTER = 8
export const FAIL_SPAN_MS = 10_000
export const RETRY_AFTER_MS = 1_500

export interface TileId { x: number; y: number; z: number }

export type TileVerdict =
  | { kind: 'retry'; tile: TileId }
  | { kind: 'wait' }
  | { kind: 'fail' }

export interface TileHealth {
  /** A tile failed. Say whether to ask for it again, wait, or give the map up. */
  failed(tile: TileId | undefined, now: number): TileVerdict
  /** A tile loaded: the run of failures is over. */
  loaded(): void
}

export function createTileHealth(): TileHealth {
  const retried = new Set<string>()
  let streak = 0
  let since = 0
  return {
    failed(tile, now) {
      if (streak === 0) since = now
      streak += 1
      if (streak >= FAIL_AFTER && now - since >= FAIL_SPAN_MS) return { kind: 'fail' }
      if (!tile) return { kind: 'wait' }
      const key = tile.z + '/' + tile.x + '/' + tile.y
      if (retried.has(key)) return { kind: 'wait' }
      retried.add(key)
      return { kind: 'retry', tile }
    },
    loaded() {
      streak = 0
    },
  }
}

/** The canonical tile address an error or data event carries, if any. */
export function tileOf(event: unknown): TileId | undefined {
  const canonical = (event as { tile?: { tileID?: { canonical?: Partial<TileId> } } }).tile?.tileID?.canonical
  if (!canonical) return undefined
  const { x, y, z } = canonical
  return typeof x === 'number' && typeof y === 'number' && typeof z === 'number' ? { x, y, z } : undefined
}

/** An event about one tile (maplibre sets `tile` on a tile's error and load events). */
export function isTileEvent(event: unknown): boolean {
  return Boolean((event as { tile?: unknown }).tile)
}
