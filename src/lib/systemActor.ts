import { APP_NAME } from './appName'

/**
 * The data hygiene engine's name, as the server records it where a person's
 * would go: a fill's verifier and submitter. The same words the insurance
 * line prints (`VerifiedPanel`'s CREDIT_METHOD).
 */
export const ENGINE_NAME = `${APP_NAME} data hygiene engine`

/** The engine's old name, which an older API answer may still carry. Read,
 *  never printed: `shownName` turns it into `ENGINE_NAME`. */
export const LEGACY_ENGINE_NAME = 'Harvest pipeline'

/** Whether a name field holds the engine, under either name. */
export const isEngineName = (name: string | null | undefined): boolean =>
  name === ENGINE_NAME || name === LEGACY_ENGINE_NAME

/** What a name field prints: the engine under its current name, anyone else
 *  exactly as sent. */
export const shownName = (name: string): string => (isEngineName(name) ? ENGINE_NAME : name)

/**
 * Whether a name field holds the system rather than a person: the engine,
 * under either of its names, and nothing else. DirectoryHistory, the office
 * History section, the verified line and the staleness line all read it, so a
 * reader is told the engine did it in the same words everywhere.
 */
export const isSystemName = (name: string | null | undefined): boolean => isEngineName(name)
