import { forwardRef, useCallback, useEffect, useRef, useState } from 'react'
import { readPhrase, samePhraseFilters, writePhrase, type PhraseFilters, type PhraseVocabulary } from '../../lib/phrase'
import { detectSensitive } from '../../lib/sensitiveData'
import { Icon } from '../../map/Icon'

interface Props {
  vocabulary: PhraseVocabulary
  /** The search the page is showing now. */
  current: PhraseFilters
  onApply: (filters: PhraseFilters) => void
}

/** How long a phrase with words the lists do not know waits before what it does name applies. */
export const SETTLE_MS = 500

/**
 * The map page's one search box: "Search by specialty, place or plan". A typed
 * phrase becomes the page's filters as it is typed (lib/phrase.ts), and the
 * filters show as chips under it. Words the lists do not know never stop the
 * rest: the box waits a moment, then applies what it read and says which
 * words it left out. Text that looks like a patient's details is never read:
 * the search pauses and says why. Nothing typed leaves the browser.
 */
const PhraseBox = forwardRef<HTMLInputElement, Props>(function PhraseBox({ vocabulary, current, onApply }, ref) {
  const [text, setText] = useState(() => writePhrase(current, vocabulary))
  const [note, setNote] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const input = useRef<HTMLInputElement | null>(null)
  const setRefs = useCallback((el: HTMLInputElement | null) => {
    input.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }, [ref])
  // A search changed from outside the box (a chip removed, Back, a shared
  // link, the lists arriving) rewrites the box when what it reads differs.
  // Never while the box is being typed in: the page catches up a step at a time.
  const [seen, setSeen] = useState({ current, vocabulary })
  if (!samePhraseFilters(seen.current, current) || seen.vocabulary !== vocabulary) {
    setSeen({ current, vocabulary })
    const typing = typeof document !== 'undefined' && input.current !== null && document.activeElement === input.current
    if (!typing && !samePhraseFilters(readPhrase(text, vocabulary), current)) setText(writePhrase(current, vocabulary))
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function read(value: string, now: boolean) {
    window.clearTimeout(timer.current)
    const findings = detectSensitive(value)
    if (findings.length) {
      setNote('Search paused: this looks like ' + findings.map(f => f.label.replace(/^Looks like /, '')).join(' and ') + '. Search by specialty, place or plan only.')
      return
    }
    if (!value.trim()) {
      setNote('')
      onApply({ specialty: null, location: null, plan: null, taking: false })
      return
    }
    const reading = readPhrase(value, vocabulary)
    const named = reading.specialty || reading.location || reading.plan || reading.taking
    const apply = () => {
      if (!named) {
        setNote('Try a specialty, a town or county, or a plan.')
        return
      }
      setNote(reading.rest.length ? 'Not used: ' + reading.rest.join(' ') : '')
      const { rest: _rest, ...filters } = reading
      void _rest
      if (!samePhraseFilters(filters, current)) onApply(filters)
    }
    if (now || !reading.rest.length) apply()
    else {
      setNote('')
      timer.current = window.setTimeout(apply, SETTLE_MS)
    }
  }

  return <>
    <div className="mx-phrase">
      <Icon name="search" />
      <input ref={setRefs} type="search" value={text} autoComplete="off" autoCapitalize="none" spellCheck={false}
        aria-label="Search by specialty, place or plan" placeholder="Search by specialty, place or plan"
        aria-describedby="mx-phrase-note"
        onChange={e => { setText(e.target.value); read(e.target.value, false) }}
        onKeyDown={e => { if (e.key === 'Enter') read(text, true) }} />
      {text && <button type="button" className="icon" aria-label="Clear search" onClick={() => { setText(''); read('', true) }}><Icon name="x" size={16} /></button>}
    </div>
    <p id="mx-phrase-note" className="mx-phrase-note" role="status">{note}</p>
  </>
})

export default PhraseBox
