import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { NO_PHRASE, filtersOf, keepPlace, namesAny, readPhrase, samePhraseFilters, writePhrase, writePlace, type PhraseFilters, type PhraseVocabulary } from '../../lib/phrase'
import { isSure, sayMeaning, type Meaning } from '../../lib/everydayWords'
import { detectSensitive } from '../../lib/sensitiveData'
import { Icon, type IconName } from '../../map/Icon'
import { isIndexId, loadPlaceIndex, loadZips, onPlacesLoaded, peekPlaceIndex, plain, type Place } from '../../map/placeIndex'
import { suggest, type OfficeHit, type Suggestion } from './suggest'

interface Props {
  vocabulary: PhraseVocabulary
  /** The search the page is showing now. */
  current: PhraseFilters
  /** The person moved the starting point: the distance is no longer from the place. */
  moved?: boolean
  /** `replace`: the same typing goes on, so the step replaces the last instead of adding one for Back. */
  onApply: (filters: PhraseFilters, replace?: boolean) => void
  /** Offices whose names match the words, for the list under the box. */
  findOffices?: (text: string) => Promise<OfficeHit[]>
  /** Opens one office's card. */
  onOffice?: (office: OfficeHit) => void
  /** The location id a suggested place stands for (the sample's own town, where it has one). */
  placeId?: (place: Place) => string
}

/** How long a phrase with words the lists do not know waits before what it does name applies. */
export const SETTLE_MS = 500
/** How long the page has to reach a search the box sent before the box follows the page again. */
export const ARRIVE_MS = 1500

const touchScreen = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

const KIND_ICON: Record<Suggestion['kind'], IconName> = { place: 'pin', specialty: 'heart', plan: 'shield', office: 'group' }
const KIND_WORD: Record<Suggestion['kind'], string> = { place: 'Place', specialty: 'Specialty', plan: 'Plan', office: 'Office' }
/** The offices whose whole name these words are. */
const whole = (offices: readonly OfficeHit[], words: string) => offices.filter(o => plain(o.name) === plain(words))
/** A specialty offered for another word: why is said under its name ("Treats back pain"), so both read whole on a phone. */
const leads = (item: Suggestion) => item.kind === 'specialty' && !!item.detail && item.detail !== KIND_WORD.specialty

/**
 * The map page's one search box: "Search by specialty, place or plan". A typed
 * phrase becomes the page's filters as it is typed (lib/phrase.ts), and the
 * filters show as chips under it. Words the lists do not know never stop the
 * rest: the box waits a moment, then applies what it read and says which
 * words it left out. An everyday word ("diabetes", "blue cross") says what it
 * shows, asks which one is meant, or says the directory has none
 * (lib/everydayWords.ts). Words that name no place keep the page's place, and the
 * box says so; an empty box clears it. A list under the box suggests places, specialties,
 * plans and offices as the words come; arrow keys, Enter and Escape work it.
 * Text that looks like a patient's details is never read: the search pauses
 * and says why. Nothing typed leaves the browser.
 */
const PhraseBox = forwardRef<HTMLInputElement, Props>(function PhraseBox({ vocabulary, current, moved, onApply, findOffices, onOffice, placeId }, ref) {
  const [text, setText] = useState(() => writePhrase(current, vocabulary))
  const [note, setNote] = useState('')
  const [unused, setUnused] = useState<string[]>([])
  const [said, setSaid] = useState<Meaning[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [offices, setOffices] = useState<{ text: string; hits: OfficeHit[] }>({ text: '', hits: [] })
  const [, setLoaded] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  const input = useRef<HTMLInputElement | null>(null)
  const list = useId()
  // The click that enters the box picks up the old search whole, so typing starts a new one; the next click sets the caret.
  const entered = useRef(false)
  const setRefs = useCallback((el: HTMLInputElement | null) => {
    input.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }, [ref])
  // A search changed from outside the box (a chip removed, Back, a shared
  // link, the lists arriving) rewrites the box when what it reads differs.
  // `sent`: a search the box itself just sent keeps the words as typed, until the page moves on from it.
  // `awaiting`: the page may reach that search in steps; until it does, what it shows on the way never rewrites the box.
  // `typed`: words typed since the box last followed the page; lists arriving late never replace them.
  const [follow, setFollow] = useState<{ sent: PhraseFilters | null; awaiting: boolean; typed: boolean }>({ sent: null, awaiting: false, typed: false })
  const awaitTimer = useRef<number | undefined>(undefined)
  const [seen, setSeen] = useState({ current, vocabulary })
  if (!samePhraseFilters(seen.current, current) || seen.vocabulary !== vocabulary) {
    setSeen({ current, vocabulary })
    const listsOnly = samePhraseFilters(seen.current, current)
    const ours = follow.sent !== null && samePhraseFilters(follow.sent, current)
    if (ours) {
      // The search arrived: stop waiting. A timer still running then changes nothing.
      if (follow.awaiting) setFollow(f => ({ ...f, awaiting: false }))
    } else if (!follow.awaiting && !(listsOnly && follow.typed)) {
      // The page has left the search the box sent: Forward to it later is a change from outside too.
      if (follow.sent) setFollow(f => ({ ...f, sent: null }))
      const reading = readPhrase(text, vocabulary)
      // A place the page has moved to, or whose name has just arrived, is written out in the box.
      if (!samePhraseFilters(listsOnly ? reading : keepPlace(reading, seen.current), current)) {
        if (follow.typed) setFollow(f => ({ ...f, typed: false }))
        setSaid([])
        setText(writePhrase(current, vocabulary))
      }
    }
  }
  // One typing, one step for Back: the first search it makes adds a step, the rest replace it.
  const typing = useRef(false)
  const send = (filters: PhraseFilters, done = false) => {
    setFollow(f => ({ ...f, sent: filters, awaiting: true }))
    window.clearTimeout(awaitTimer.current)
    awaitTimer.current = window.setTimeout(() => setFollow(f => f.awaiting ? { ...f, awaiting: false } : f), ARRIVE_MS)
    onApply(filters, typing.current)
    typing.current = !done
  }
  const settle = () => { typing.current = false }
  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(awaitTimer.current) }, [])
  // The place names arrive after the box is first used: read the words again then.
  const latest = useRef({ text, hits: [] as OfficeHit[], read: (_value: string, _now: boolean) => {}, finish: (_found: OfficeHit[]) => {} })
  useEffect(() => onPlacesLoaded(() => {
    setLoaded(n => n + 1)
    if (input.current && document.activeElement === input.current && latest.current.text.trim()) latest.current.read(latest.current.text, false)
  }), [])

  // On a touch screen the keyboard covers half the map: it closes once a search is chosen
  // (Search key, a suggestion) and when the map or the offices are touched.
  const wrap = useRef<HTMLDivElement | null>(null)
  const putAway = () => { if (touchScreen()) input.current?.blur() }
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || document.activeElement !== input.current) return
      if (!wrap.current?.contains(e.target as Node)) input.current?.blur()
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [])

  const sensitive = detectSensitive(text).length > 0
  const reading = readPhrase(text, vocabulary)
  const hits = offices.text === text ? offices.hits : []
  const items = open && !sensitive ? suggest(text, reading, vocabulary, peekPlaceIndex(), hits, placeId, current) : []
  const shown = active < items.length ? active : -1

  // The words whose offices are being looked up, and whether Enter was pressed on them meanwhile.
  // `apply`: a search an everyday word makes, held until the names say the words are not an office's own.
  const asked = useRef<{ text: string; enter: boolean; apply?: (found: OfficeHit[]) => void }>({ text: '', enter: false })
  function lookUp(value: string) {
    asked.current = { text: '', enter: false }
    // Five digits (or the start of them) load their ZIP file.
    for (const m of value.matchAll(/\b\d{3,5}\b/g)) void loadZips(m[0][0])
    const words = value.trim()
    if (!findOffices || words.length < 3 || detectSensitive(value).length) return
    asked.current = { text: value, enter: false }
    void findOffices(words).catch((): OfficeHit[] => []).then(found => {
      setOffices({ text: value, hits: found })
      if (asked.current.text !== value) return
      const { enter, apply } = asked.current
      asked.current = { text: '', enter: false }
      if (enter) latest.current.finish(found)
      else apply?.(found)
    })
  }

  function read(value: string, now: boolean) {
    window.clearTimeout(timer.current)
    const findings = detectSensitive(value)
    if (findings.length) {
      setUnused([])
      setSaid([])
      setNote('Search paused: this looks like ' + findings.map(f => f.label.replace(/^Looks like /, '')).join(' and ') + '. Search by specialty, place or plan only.')
      return
    }
    setNote('')
    if (!value.trim()) {
      setUnused([])
      setSaid([])
      send(NO_PHRASE, now)
      return
    }
    const reading = readPhrase(value, vocabulary)
    const apply = (found = latest.current.hits) => {
      // An office's whole name is that office, whatever its words mean elsewhere: the list offers it.
      if (!now && reading.said && whole(found, value).length) return
      setSaid(reading.said ?? [])
      if (!namesAny(reading)) {
        setUnused(reading.rest)
        if (!reading.said) setNote('Try a specialty, a town, county, state or ZIP code, a plan, or an office’s name.')
        return
      }
      const kept = keepPlace(reading, current), filters = filtersOf(kept)
      setUnused(kept.rest)
      if (!samePhraseFilters(filters, current)) send(filters, now)
      else if (now) settle()
    }
    // A place from the national list may be the start of a longer word ("de" is Delaware, and "dermatologist"): wait.
    const moving = reading.location !== null && reading.location !== current.location && isIndexId(reading.location) && !reading.location.startsWith('zip:')
    if (now || (!reading.rest.length && !reading.said && !moving)) apply()
    else {
      setUnused([])
      setSaid([])
      timer.current = window.setTimeout(() => {
        if (reading.said && asked.current.text === value) asked.current.apply = apply
        else apply()
      }, SETTLE_MS)
    }
  }
  useLayoutEffect(() => { latest.current = { text, hits, read, finish } })

  function pick(item: Suggestion) {
    window.clearTimeout(timer.current)
    setOpen(false)
    setActive(-1)
    setNote('')
    setUnused([])
    setSaid([])
    if (item.office) {
      setText(item.office.name)
      settle()
      onOffice?.(item.office)
      return
    }
    setText(item.text ?? text)
    putAway()
    if (item.filters && !samePhraseFilters(item.filters, current)) send(item.filters, true)
    else settle()
  }

  function enter() {
    if (shown >= 0) return pick(items[shown])
    // The offices by that name are still on their way: they decide what Enter does.
    if (asked.current.text === text) asked.current.enter = true
    else finish(hits)
  }

  function finish(found: OfficeHit[]) {
    // A word that may mean several keeps the list open, to choose from.
    const asks = reading.said?.some(m => m.here.length && !isSure(m)) ?? false
    setOpen(asks)
    const named = namesAny(reading) || Boolean(reading.said)
    // One office's whole name and Enter: that office, though its name holds a specialty or a town. The start of a name that says nothing else: the first.
    // An everyday word beside others an office's name holds ("Quarrywyn Heart") is that name.
    const exact = whole(found, text)
    const inName = !named || Boolean(reading.said && reading.rest.length)
    const office = exact.length === 1 ? exact[0] : inName && found[0]
    if (office) return pick({ key: 'office', kind: 'office', label: office.name, office })
    read(text, true)
    // A search the box could not read keeps the keyboard, to fix the words.
    if (named && !asks && !sensitive) putAway()
  }

  // While the list is open, a word it offers to finish is not left out yet, and neither is a condition waiting for it ("diabetes in mil").
  const unfinished = unused.filter(word => items.some(i => plain(i.label).split(' ').some(w => w.startsWith(word))))
  const left = unfinished.length ? readPhrase(plain(text).split(' ').filter(w => !unfinished.includes(w)).join(' '), vocabulary).rest : unused
  const still = namesAny(reading) && !reading.location ? writePlace(current, vocabulary, moved ? 'the point you set' : undefined) : ''
  const every = said.some(m => m.of === 'specialty' && !m.here.length) && namesAny(reading) && !reading.specialty
  const notUsed = left.length > 0 && `Not used: ${left.join(', ')}.`
  const say = (note ? [notUsed, note] : [...said.map(sayMeaning), every && 'Every specialty is shown.', still && `Still ${still}.`, notUsed && notUsed + ' Filters has more choices.']).filter(Boolean).join(' ')

  const option = (i: number) => `${list}-${i}`
  return <div className="mx-phrase-wrap" ref={wrap}>
    <div className="mx-phrase">
      <Icon name="search" />
      <input ref={setRefs} type="search" enterKeyHint="search" value={text} autoComplete="off" autoCapitalize="none" spellCheck={false}
        role="combobox" aria-expanded={items.length > 0} aria-controls={list} aria-autocomplete="list"
        aria-activedescendant={shown >= 0 ? option(shown) : undefined}
        aria-label="Search by specialty, place or plan" placeholder="Search by specialty, place or plan"
        aria-describedby="mx-phrase-note"
        onFocus={() => { entered.current = true; void loadPlaceIndex(); setOpen(true) }}
        onClick={e => {
          const box = e.currentTarget
          if (entered.current && box.selectionStart === box.selectionEnd) box.select()
          entered.current = false
        }}
        onBlur={() => { entered.current = false; setOpen(false); setActive(-1); settle() }}
        onChange={e => { entered.current = false; setFollow(f => f.typed ? f : { ...f, typed: true }); setText(e.target.value); setOpen(true); setActive(-1); lookUp(e.target.value); read(e.target.value, false) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!items.length) { setOpen(true); return }
            e.preventDefault()
            // Down from the box to the first item and on, round past the last back to the box.
            const step = e.key === 'ArrowDown' ? 1 : -1, spots = items.length + 1
            setActive((shown + 1 + step + spots) % spots - 1)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            enter()
          } else if (e.key === 'Escape' && items.length) {
            e.preventDefault()
            setOpen(false)
            setActive(-1)
          }
        }} />
      {text && <button type="button" className="mx-icon" aria-label="Clear search" onClick={() => { setText(''); setOpen(false); read('', true); input.current?.focus() }}><Icon name="x" size={16} /></button>}
    </div>
    <ul id={list} role="listbox" aria-label="Suggestions" className="mx-suggest mx-float" hidden={!items.length}>
      {items.map((item, i) => <li key={item.key} id={option(i)} role="option" aria-selected={i === shown}
        className={i === shown ? 'mx-on' : undefined}
        onMouseDown={e => e.preventDefault()} onMouseMove={() => { if (i !== shown) setActive(i) }} onClick={() => pick(item)}>
        <Icon name={KIND_ICON[item.kind]} size={16} />
        <span className="mx-what"><b>{item.label}</b>{(item.office || leads(item)) && <small>{item.detail}</small>}</span>
        {!leads(item) && <span className="mx-kind">{item.office ? KIND_WORD.office : item.detail ?? KIND_WORD[item.kind]}</span>}
      </li>)}
    </ul>
    <p id="mx-phrase-note" className="mx-phrase-note" role="status">{say}</p>
  </div>
})

export default PhraseBox
