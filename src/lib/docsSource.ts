import {
  docEntryById,
  docLevelFor,
  docReadableBy,
  type DocBodies,
  type DocsManifest,
} from './docs'
import bodiesJson from './docsBundle/bodies.json'
import manifestJson from './docsBundle/manifest.json'
import { APP_NAME } from './appName'
import { renameIn } from './appNameRule'
import type { Role } from './types'

/**
 * Where the reading room's material comes from -- the one seam in the app.
 *
 * The two files above are the published bundle, built by the guide's own
 * build tool out of the guide's sources (kept outside this repository): the
 * 27 chapters and 7 appendices, the 30 job aids as block references into
 * those same chapters. The guide pictures and clips are
 * retired: the bundle carries no figure block and
 * `public/docs/` is gone, so no guide shows a picture or a player.
 *
 * They are imported rather than fetched, deliberately. The shell reads the
 * manifest to build the palette's GUIDES group and the breadcrumb on first
 * paint, and the index reads it to draw itself; a fetch would put a loading
 * state in front of both for a file the build already has. The bodies are a
 * separate import so the reader's chunk carries them and the shell's does not.
 *
 * `scripts/validate-bundle.mjs` parses both files against the types in
 * `docs.ts` on every `npm run build`, which is what stops the two drifting.
 * The casts below are what a JSON import always needs -- TypeScript widens
 * `"jobaid"` to `string` and `1` to `number` -- and they are honest precisely
 * because that validator, not this line, is the thing checking the shape.
 */

/** The manifest the app is reading. */
export const DOCS_MANIFEST = manifestJson as unknown as DocsManifest

/** The bodies behind it, keyed by `DocEntry.id`. */
export const DOCS_BODIES = renameIn(bodiesJson as unknown as DocBodies, APP_NAME)

/**
 * What an object is called, for the breadcrumb -- and only when this reader
 * may open it.
 *
 * The level matters here, which is not obvious until you watch it fail: a Lite
 * account following a colleague's link to a Basic chapter is refused the page,
 * and the shell bar above the refusal would otherwise still read
 * `Guides / Marking a record verified` -- naming the chapter it had just been
 * told it cannot read. Nothing on this route may name material above the
 * reader, and the bar is part of the route.
 *
 * Undefined rather than a fallback string, both for an unknown id and for one
 * above the level: the shell already has a word for that case, and the two
 * must be indistinguishable from outside.
 */
export function docTitleFor(id: string, role: Role | null | undefined): string | undefined {
  const entry = docEntryById(DOCS_MANIFEST, id)
  if (!entry || !docReadableBy(entry, docLevelFor(role))) return undefined
  return entry.title
}
