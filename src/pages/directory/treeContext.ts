import { createContext, useContext } from 'react'
import { directoryApiLoaders } from '../../lib/api'
import type { DirectoryLoaders } from '../../lib/directory'
import type { Office } from '../../lib/types'
import type { AgeSection } from '../search/sections'

/**
 * What every card in the "By group" tree reads without prop drilling: the
 * searched specialty (for the why-listed words), the one `/offices` join
 * (ages, Spanish, plan answers by office id), the plans the search names,
 * and the record loaders (place on "N people work here", person on tap,
 * group on expand). Changing only when the join lands, so the memoised
 * cards re-render once for it and not per keystroke.
 */
export interface TreeContextValue {
  searched: string
  facts: Map<number, Office> | null
  /** The join is still out: each office's answers row shows a quiet shimmer
   *  where those lines will land, so nothing jumps when they do. */
  factsPending?: boolean
  plans: string[]
  loaders: DirectoryLoaders
  /** While an age is searched: the age section an office sits in, so an
   *  ages pill that only repeats its group's heading can be left out. */
  sectionOf?: (o: Office) => AgeSection | null
}

export const TreeContext = createContext<TreeContextValue>({
  searched: '',
  facts: null,
  plans: [],
  loaders: directoryApiLoaders,
})

export const useTree = () => useContext(TreeContext)

/** The age section the enclosing list of groups sits under (By group, while
 *  an age is searched), null for none: an office's ages pill that only says
 *  the heading again is left out. */
export const SectionContext = createContext<AgeSection | null>(null)
