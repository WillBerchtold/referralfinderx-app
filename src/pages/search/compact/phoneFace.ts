import { createContext, useContext } from 'react'

/**
 * True where Search lays its
 * results out for a phone (the page's own `(max-width: 47.5rem)` query).
 * An office card then draws the phone design's `.pc` face (`PhoneOfficeCard`)
 * instead of the desk's index card. False everywhere else (a desk, the
 * gallery, a test that does not say), so nothing else changes.
 */
export const PhoneFaceContext = createContext(false)

/** Whether the office faces being drawn are a phone's. */
export function usePhoneFace(): boolean {
  return useContext(PhoneFaceContext)
}
