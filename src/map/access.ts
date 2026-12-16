import type { CurrentUser } from '../lib/types'
import { hasRole } from '../auth/authAccess'
import { mapTilesUrl } from './config'
import { webglSupported } from './webgl'

/**
 * Who sees the map: a signed-in person whose organization has the map switch
 * on (`/me` `map_view`, exactly true) and whose role may read the directory
 * (every level reads Search; Lite is the floor). Everyone else keeps the page
 * without a map, with no map code fetched and no extra request. The server is
 * the control: `GET /offices/points` answers 404 while the switch is off; this
 * decides only what the page draws.
 */
export function mapAllowed(profile: Pick<CurrentUser, 'role' | 'acting_role' | 'map_view'> | null | undefined): boolean {
  if (!profile || profile.map_view !== true) return false
  return hasRole(profile as CurrentUser, 'lite')
}

/**
 * Whether this browser and build can draw a basemap at all: a tile address is
 * set and the browser has WebGL. Only then are the pins asked for; otherwise
 * the stage shows its one line and nothing is sent.
 */
export function mapDrawable(): boolean {
  return mapTilesUrl() !== '' && webglSupported()
}
