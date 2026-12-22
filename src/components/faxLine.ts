import { createContext, useContext, useEffect } from 'react'

/**
 * What a page says in the fax header line: the search in words and the count. The shell draws the line
 * (AppShell, shell.css `.faxline`) with the day and the time first; a page
 * that has nothing to say leaves it to the shell, which names the page.
 *
 * Search publishes the search in words and the office count while
 * it holds a search, `busy` while one is running ("Searching…" with the green
 * rule running under the line) and `problem` when one did not finish.
 * Changing `words` retypes that part of the line; the rest stays still.
 */
export interface FaxLineSay {
  /** The search in words: "Cardiology, taking new patients". */
  words?: string
  /** The count after the words, with its noun as the page wants it said. */
  count?: { n: number; noun: string }
  /** A search is running. */
  busy?: boolean
  /** The words are a problem ("Search didn't finish"): said in the declined ink. */
  problem?: boolean
}

/**
 * `over`: said over the page's own words, by a form open on top of the page. The page's words are kept underneath, still
 * brought up to date by the page, and show again once null takes back what was said over them.
 */
type Publish = (say: FaxLineSay | null, over?: boolean) => void

/** The shell's setter. Outside the shell (a test, the sign-in screens) a no-op. */
export const FaxLineContext = createContext<Publish>(() => {})

/**
 * Say `say` in the fax header line while the calling page is mounted; pass
 * null to hand the line back to the shell. Re-said only when a value changes.
 * `over`: for a form open on top of the page (see Publish).
 */
export function useFaxLine(say: FaxLineSay | null, over = false): void {
  const publish = useContext(FaxLineContext)
  const words = say?.words
  const n = say?.count?.n
  const noun = say?.count?.noun
  const busy = say?.busy
  const problem = say?.problem
  const off = say === null
  useEffect(() => {
    if (off) {
      publish(null, over)
      return
    }
    publish({
      words,
      count: n === undefined || noun === undefined ? undefined : { n, noun },
      busy,
      problem,
    }, over)
    return () => publish(null, over)
  }, [publish, over, off, words, n, noun, busy, problem])
}
