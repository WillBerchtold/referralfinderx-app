import { createContext } from 'react'

/**
 * "Suggest a change for this office" opens
 * the office's own Suggest a change (its record, in the page's drawer, with the
 * form open), as Full details then Suggest a change does. The page that docks
 * records provides the opener; null (no page, or this account cannot suggest)
 * means the foot keeps the one-office bulk edit.
 */
export const SuggestOfficeContext = createContext<((officeId: number) => void) | null>(null)
