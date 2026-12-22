import { USES_SETUP_LINKS } from '../auth/signInKind'
import {
  bodiesForSignIn,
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
 * Where the guides come from -- the one seam in the app.
 *
 * To change a guide, edit the two files above: `manifest.json` lists the
 * guides (title, the line under it, the level it is for), and `bodies.json`
 * holds their words. The guides carry no pictures. A block, or a term in a
 * list of terms, that is true of one sign-in only carries
 * `"signIn": "password"` or `"signIn": "organization"` (`DocSignIn`).
 *
 * They are imported rather than fetched, deliberately. The shell reads the
 * manifest to build the palette's GUIDES group and the breadcrumb on first
 * paint, and the Guides page reads it to draw itself; a fetch would put a
 * loading state in front of both for a file the build already has. The bodies
 * are a separate import so the reader's chunk carries them and the shell's
 * does not.
 *
 * `scripts/validate-bundle.mjs` checks both files against the types in
 * `docs.ts` on every `npm run build`. The casts below are what a JSON import
 * always needs (TypeScript widens `1` to `number`), and that script, not this
 * line, is the thing checking the shape.
 */

/** The manifest the app is reading. */
export const DOCS_MANIFEST = manifestJson as unknown as DocsManifest

/** The bodies behind it, keyed by `DocEntry.id`, with only the parts that are true of this build's sign-in. */
export const DOCS_BODIES = renameIn(
  bodiesForSignIn(bodiesJson as unknown as DocBodies, USES_SETUP_LINKS ? 'organization' : 'password'),
  APP_NAME,
)

/**
 * What a guide is called, for the breadcrumb -- and only when this reader
 * may open it.
 *
 * The level matters here, which is not obvious until you watch it fail: a Lite
 * account following a colleague's link to a Basic guide is refused the page,
 * and the shell bar above the refusal would otherwise still read
 * `Guides / Marking a record verified` -- naming the guide it had just been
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
