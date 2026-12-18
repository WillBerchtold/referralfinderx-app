import type { CurrentUser, SavedFilterPayload } from './types'
import { TAG_TYPE_LABEL, type SearchTagOption, type TagPick, type TagType } from './directory'

/**
 * Tags in search: pick keys, local narrowing by type, the cross-type hint,
 * saved-filter wires and the words a pick reads as.
 */

/** Every wire type a `tags` value may carry: the five kinds, or `any`. */
export type TagWireType = TagType | 'any'

/** The pick key and wire value of one chosen tag: `<type>:<name>`. */
export function pickKey(pick: TagPick): string {
  return `${pick.type}:${pick.name}`
}

/** A pick of an option: its type, or `any` for an untyped option. */
export function pickFromOption(option: SearchTagOption): TagPick {
  return { type: option.type ?? 'any', name: option.value }
}

/** Picks to the repeated `tags` query/saved values. */
export function picksToWire(picks: TagPick[]): string[] {
  return picks.map(pickKey)
}

/**
 * One wire value back to a pick. Split on the first `:` only — a name may
 * itself hold one — with a known type and a 1–200 character name.
 */
export function parseTagWire(value: string): TagPick | null {
  const at = value.indexOf(':')
  if (at <= 0) return null
  const type = value.slice(0, at)
  const name = value.slice(at + 1).trim()
  if (type !== 'any' && (TAG_TYPE_LABEL as Record<string, string>)[type] === undefined) return null
  if (!name || name.length > 200) return null
  return { type: type as TagWireType, name }
}

/**
 * Narrowing is local, from the one `listSearchTags()` fetch. A typed
 * abbreviation matches too ("PT" finds Physical Therapy), on name
 * OR abbreviation.
 */
export function filterByType(
  options: SearchTagOption[],
  type: TagType | 'all',
  query: string,
): SearchTagOption[] {
  const q = query.trim().toLowerCase()
  return options.filter(
    (o) =>
      (type === 'all' || o.type === type) &&
      (!q || o.value.toLowerCase().includes(q) || (o.abbreviation ?? '').toLowerCase().includes(q)),
  )
}

/**
 * The empty state's second line: the first option of another type the query
 * names ("Echocardiography is a test."). Only while narrowed — under All
 * there is no other type to point at.
 */
export function crossTypeHint(
  options: SearchTagOption[],
  query: string,
  activeType: TagType | 'all',
): { name: string; type: TagType } | undefined {
  const q = query.trim().toLowerCase()
  if (activeType === 'all' || !q) return undefined
  const found = options.find((o) => o.type && o.type !== activeType && o.value.toLowerCase().includes(q))
  if (!found?.type) return undefined
  return { name: found.value, type: found.type }
}

const TYPE_PLURAL: Record<TagType | 'all', string> = {
  all: 'tags',
  subspecialty: 'subspecialties',
  procedure: 'procedures',
  condition: 'conditions',
  test: 'tests',
  service: 'services',
}

/** The empty state's first line: "No procedures match “echo”." */
export function emptyTitle(type: TagType | 'all', query: string): string {
  return `No ${TYPE_PLURAL[type]} match “${query.trim()}”.`
}

/** A saved filter's `tags`, as stored: `SavedFilterPayload` does not declare it. */
function storedTags(payload: SavedFilterPayload): unknown {
  return 'tags' in payload ? payload.tags : undefined
}

/** A saved filter's tag wires. */
export function savedTagWires(payload: SavedFilterPayload): string[] {
  const tags = storedTags(payload)
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : []
}

/**
 * The wires a saved filter applies as: its `tags`, or — for a filter saved
 * before Tags — its `subspecialties` as `any` picks under All.
 */
export function payloadTagWires(payload: SavedFilterPayload): string[] {
  const tags = savedTagWires(payload)
  if (tags.length > 0 || storedTags(payload) !== undefined) return tags
  return (payload.subspecialties ?? []).map((name) => `any:${name}`)
}

/** A pick in words: "Procedure: Allergy Immunotherapy", an `any` by name. */
export function tagPickWord(pick: TagPick): string {
  return pick.type === 'any' ? pick.name : `${TAG_TYPE_LABEL[pick.type]}: ${pick.name}`
}

/**
 * Whether the Tags filter and tag type words show: the hover `title` and
 * the screen-reader ", {Type}", and every Tags branch of Search. On for a
 * Release 1 clinic, or for a held clinic whose `/me` says
 * `tag_types: true`. A held clinic without it renders without Tags. This
 * helper is the one per-clinic switch.
 */
export function showsTagTypes(
  profile: Pick<CurrentUser, 'release1' | 'tag_types'> | null | undefined,
): boolean {
  return profile?.release1 === true || profile?.tag_types === true
}
