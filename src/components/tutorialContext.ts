import { createContext, useContext } from 'react'

interface TutorialControls {
  /** Replays the tour on demand, from the start or from one chapter -- Settings and the account menu. */
  replay: (chapterId?: string) => void
  /** False while the profile is still loading, so the entry point can wait. */
  available: boolean
  /** True while the tour is on screen. */
  running?: boolean
  /** The chapters this person can replay from, in order. */
  chapters: Array<{ id: string; title: string }>
}

export const TutorialContext = createContext<TutorialControls>({ replay: () => {}, available: false, chapters: [] })

export const useTutorial = () => useContext(TutorialContext)
