import notesJson from './releaseNotes.json'
import { APP_NAME } from './appName'
import { renameIn } from './appNameRule'

/**
 * The app's release notes -- the What's new card at the top of Guides.
 *
 * `releaseNotes.json` is generated, never edited here: it is built from one
 * release-notes source kept outside this repository, which also builds the
 * website's What's new page (and a check fails when either copy drifts).
 * Imported, not fetched, like the
 * guides manifest: the notes ship with the release they describe.
 *
 * Newest first. A minor or major release carries its bird and its sections; a
 * patch carries one line. The card shows the newest minor or major release and
 * every patch since it, one line each.
 */

export type ReleaseClass = 'major' | 'minor' | 'patch'

export interface Release {
  version: string
  /** Minor and major only: the release's name is its version and bird, "1.1 Avocet". */
  bird?: string
  class: ReleaseClass
  /** YYYY-MM-DD, the release day. */
  date: string
  summary?: string
  new?: string[]
  improved?: string[]
  fixed?: string[]
  /** True when the release carried security improvements; the detail is on the Security page. */
  security?: boolean
  directory?: string[]
  /** A patch's one line. */
  line?: string
}

export interface ReleaseNotes {
  generatedFrom: string
  sourceSha256: string
  releases: Release[]
}

export const RELEASE_NOTES: ReleaseNotes = renameIn(notesJson as ReleaseNotes, APP_NAME)

/** The card's sections, in the order the policy prints them. */
export const RELEASE_SECTIONS: { key: 'new' | 'improved' | 'fixed' | 'security' | 'directory'; title: string }[] = [
  { key: 'new', title: 'New' },
  { key: 'improved', title: 'Improved' },
  { key: 'fixed', title: 'Fixed' },
  { key: 'security', title: 'Security' },
  { key: 'directory', title: 'Directory' },
]

/** The one line the Security section prints: never the weakness, never a method. */
export const SECURITY_LINE = 'Security improvements.'

export function releaseName(release: Release): string {
  return release.bird ? `${release.version} ${release.bird}` : release.version
}

/** A section's lines, or none (an empty section is absent, never a heading over nothing). */
export function sectionLines(release: Release, key: (typeof RELEASE_SECTIONS)[number]['key']): string[] {
  if (key === 'security') return release.security ? [SECURITY_LINE] : []
  return release[key] ?? []
}

/**
 * What the card shows: the newest minor or major release, and the patches that
 * came after it (newest first). No such release yet: nothing, and the card is
 * absent rather than empty.
 */
export function currentRelease(notes: ReleaseNotes): { release: Release; patches: Release[] } | null {
  const at = notes.releases.findIndex((r) => r.class !== 'patch')
  if (at < 0) return null
  return { release: notes.releases[at], patches: notes.releases.slice(0, at) }
}
