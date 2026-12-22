import notesJson from './releaseNotes.json'
import { APP_NAME } from './appName'
import { renameIn } from './appNameRule'

/**
 * The app's release notes: the What's new card at the top of Guides.
 *
 * `releaseNotes.json` is written by hand. To add a release, put it first in
 * `releases`:
 *   - a major or minor release has a summary and one or more sections, each a
 *     title and its lines ("New", "Improved" and "Fixed" are enough for most);
 *   - a patch has one `line`.
 * The card shows the newest major or minor release and every patch since it.
 * The version is the server repository's release number (this repository has no
 * releases of its own), and a ticket's technical details carry it, too.
 */

export type ReleaseClass = 'major' | 'minor' | 'patch'

export interface ReleaseSection {
  title: string
  lines: string[]
}

export interface Release {
  version: string
  class: ReleaseClass
  /** YYYY-MM-DD, the release day. */
  date: string
  /** Major and minor only. */
  summary?: string
  /** Major and minor only, in the order they are printed. */
  sections?: ReleaseSection[]
  /** A patch's one line. */
  line?: string
}

export interface ReleaseNotes {
  releases: Release[]
}

export const RELEASE_NOTES: ReleaseNotes = renameIn(notesJson as ReleaseNotes, APP_NAME)

/**
 * What the card shows: the newest major or minor release, and the patches that
 * came after it (newest first). No such release yet: nothing, and the card is
 * absent rather than empty.
 */
export function currentRelease(notes: ReleaseNotes): { release: Release; patches: Release[] } | null {
  const at = notes.releases.findIndex((r) => r.class !== 'patch')
  if (at < 0) return null
  return { release: notes.releases[at], patches: notes.releases.slice(0, at) }
}
