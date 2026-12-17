import { sitePath } from '../lib/site'

/**
 * The map's build setting: the address of the PMTiles file the basemap is
 * drawn from, `VITE_MAP_TILES_URL` (a path on this site, such as
 * `/map/sample.pmtiles`, or a full https URL on a host that answers HTTP
 * Range requests). Empty by default, and empty means no basemap: the map area
 * is one plain line, no map code is fetched, and search, list and record work
 * as before. Read when the stage renders, so a test can set it.
 */
export function mapTilesUrl(): string {
  const raw: unknown = import.meta.env.VITE_MAP_TILES_URL
  // A path on this site follows the base path (src/lib/site.ts).
  return typeof raw === 'string' ? sitePath(raw.trim()) : ''
}
