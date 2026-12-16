import { createContext, useContext, useEffect, type MutableRefObject } from 'react'
import type { Office } from './types'
import type { IconName } from '../ui/Icon'

export interface PaletteAction { id: string; label: string; icon?: IconName; run: () => void }

export interface PagePaletteHandlers {
  /** Opens a provider's record on this page. Absent -> the palette navigates to /offices/:id. */
  openRecord?: (office: Office) => void
  /** Opens the record with a change request started. Absent -> the palette navigates to /offices/:id. */
  requestUpdate?: (office: Office) => void
  /** Page-level actions under ACTIONS, e.g. Export current results as CSV. */
  actions?: PaletteAction[]
}

/** A ref, not state: a page re-registers on every render and nothing must re-render for it. */
export const PaletteContext = createContext<MutableRefObject<PagePaletteHandlers>>({ current: {} })

/** A page hands the palette what it can do while mounted; cleared on unmount. */
export function usePaletteRegistration(handlers: PagePaletteHandlers): void {
  const ref = useContext(PaletteContext)
  useEffect(() => {
    ref.current = handlers
    return () => { ref.current = {} }
  })
}
