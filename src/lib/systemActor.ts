import { APP_NAME, DEFAULT_APP_NAME } from './appName'

/**
 * What a name field prints when no person did it: the app itself, on its own,
 * for example applying a closing day a reviewer approved ahead. One name
 * everywhere a person reads it.
 */
export const SYSTEM_NAME = `${APP_NAME} (automatic)`

/**
 * Every name the API has recorded for it: today's, and the ones earlier
 * versions sent, which a server not yet updated still sends. Read, never
 * printed: `shownName` turns each into `SYSTEM_NAME`.
 */
const RECORDED_NAMES: ReadonlySet<string> = new Set([
  SYSTEM_NAME,
  `${DEFAULT_APP_NAME} (automatic)`,
  `${DEFAULT_APP_NAME} data hygiene engine`,
  'Data hygiene engine',
  'Harvest pipeline',
])

/** Whether a name field holds the app itself rather than a person. */
export const isSystemName = (name: string | null | undefined): boolean => !!name && RECORDED_NAMES.has(name)

/** What a name field prints: the app itself under its one name, alone or after "<person> and " (an earlier
 *  version's shared signature), anyone else exactly as sent. */
export function shownName(name: string): string {
  if (isSystemName(name)) return SYSTEM_NAME
  const [, person, other] = /^(.+ and )(.+)$/.exec(name) ?? []
  return isSystemName(other) ? person + SYSTEM_NAME : name
}
