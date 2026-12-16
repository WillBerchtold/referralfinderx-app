import { createContext, useContext } from 'react'

/** True inside a phone's bottom sheet (`PickerSheet`): a picker lays its
 *  list out to fill the sheet instead of capping it as a pop-over does. */
export const SheetContext = createContext(false)

/** Whether the picker being drawn sits in a phone sheet. */
export function useInSheet(): boolean {
  return useContext(SheetContext)
}

/** A picker's search box (the standard's `.pop-search`: the 1.5 form edge,
 *  6 corners; 48 tall in a phone sheet). compact.css `.ff-psearch`. */
export const PICK_SEARCH = 'ff-psearch'

/** A picker's option list: under the search box, the one part that
 *  scrolls -- capped in a pop-over, filling the rest of a phone sheet. */
export function pickListClass(inSheet: boolean): string {
  return inSheet
    ? 'ff-plist grid grid-cols-1 content-start min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain'
    : 'ff-plist grid grid-cols-1 max-h-[min(20rem,48vh)] overflow-x-hidden overflow-y-auto overscroll-contain'
}
