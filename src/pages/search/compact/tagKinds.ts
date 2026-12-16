import { createContext, useContext } from 'react'
import type { TagType } from '../../../lib/directory'

/**
 * What kind each tag name is (subspecialty, procedure,
 * condition, test, service), for a row's tag shapes and the 1920 Tags
 * column. Search fills it from the tag list it already reads for the Tags
 * filter (`listSearchTags`); a held clinic has no tag list, so its tags are
 * its subspecialties and read as that kind. Keys are lower-cased names.
 */
export interface TagKinds {
  kinds: ReadonlyMap<string, TagType>
  /** The kind a name with no entry reads as (Search: `subspecialty`, with tags on or held). */
  fallback: TagType | null
}

const NONE: TagKinds = { kinds: new Map(), fallback: 'subspecialty' }

export const TagKindsContext = createContext<TagKinds>(NONE)

export function useTagKinds(): TagKinds {
  return useContext(TagKindsContext)
}

export function kindOf(kinds: TagKinds, name: string): TagType | null {
  return kinds.kinds.get(name.trim().toLowerCase()) ?? kinds.fallback
}

/** The lists.css class for a kind (`.tag.k-sub` and its shape). */
export const KIND_CLASS: Record<TagType, string> = {
  subspecialty: 'k-sub',
  procedure: 'k-proc',
  condition: 'k-cond',
  test: 'k-test',
  service: 'k-serv',
}
