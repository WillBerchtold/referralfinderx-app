import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type StandardListEntry, type StandardListKind } from '../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Checkbox from '../../ui/Checkbox'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import SegmentedControl from '../../ui/SegmentedControl'
import { useToast } from '../../ui/Toast'
import { ALREADY_IN_LIST } from './alreadyInList'
import { APP_NAME } from '../../lib/appName'

/**
 * The ReferralFinderX standard list
 * in Lists, for Advanced and Master on a Release 1 clinic. Every name the
 * clinic may use, each marked as on its list or not; ticked names are added at
 * once, all or nothing, as one Undo history entry. Browsing writes nothing;
 * a reserved name never reaches this screen (the API filters it out).
 */

type Show = 'all' | StandardListKind

const SHOW_OPTIONS: { value: Show; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'specialty', label: 'Specialties' },
  { value: 'subspecialty', label: 'Subspecialties' },
  { value: 'service', label: 'Services' },
  { value: 'condition', label: 'Conditions' },
  { value: 'procedure', label: 'Procedures' },
  { value: 'test', label: 'Tests' },
]

const KIND_WORD: Record<StandardListKind, string> = {
  specialty: 'Specialty',
  subspecialty: 'Subspecialty',
  service: 'Service',
  condition: 'Condition',
  procedure: 'Procedure',
  test: 'Test',
}

/** The most one add takes (the server's batch limit). */
const BATCH_MAX = 50

const names = (n: number) => `${n} ${n === 1 ? 'name' : 'names'}`

/** A name compared the way people type it, without case, spaces or punctuation ("OBGYN" is
 *  "OB/GYN", "ob gyn" too). */
const fold = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** A search of this many letters or fewer matches the start of a word, or a whole short
 *  form or other spelling, never the inside of a word ("GI" is Gastroenterology, not Surgical…). */
const SHORT_QUERY = 3

/** Does one name, short form or other spelling match the search? `probe` is already folded. */
function matches(text: string, probe: string): boolean {
  const whole = fold(text)
  if (probe.length > SHORT_QUERY) return whole.includes(probe)
  if (whole.startsWith(probe)) return true
  return text.split(/[^\p{L}\p{N}]+/u).some((word) => fold(word).startsWith(probe))
}

/** The server's own plain sentence, when a refusal carries one (not "Request failed (409)"). */
const serverSentence = (e: ApiError) =>
  /^[A-Z][^]*[.!?]$/.test(e.message.trim()) && !/^Request failed/.test(e.message) ? e.message.trim() : ''

/** A failed add in plain words; nothing was written, so every line says so. */
function addFailure(e: unknown): { title: string; body: string } {
  const title = "Couldn't add those names"
  if (e instanceof ApiError) {
    if (e.code === 'not_on_standard_list') {
      return { title, body: 'One of them is no longer on the standard list. Nothing was added.' }
    }
    if (e.code === 'standard_list_unavailable') {
      return { title, body: "The standard list isn't open for your clinic yet. Nothing was added." }
    }
    // A role refusal is the server's own plain sentence ("Needs Advanced. ..."); so is any other 4xx that
    // carries one (a 409 other than the held clinic's, a 422).
    if (e.status === 403 && e.message) return { title, body: `${e.message} Nothing was added.` }
    if (e.status >= 400 && e.status < 500) {
      const said = serverSentence(e)
      return { title, body: said ? `${said} Nothing was added.` : 'Nothing was added. Try again.' }
    }
  }
  return { title, body: 'Nothing was added. Check your connection and try again.' }
}

function loadFailure(e: unknown): string {
  if (e instanceof ApiError && e.code === 'standard_list_unavailable') {
    return "The standard list isn't open for your clinic yet."
  }
  if (e instanceof ApiError && e.status === 403 && e.message) return e.message
  return "Couldn't load the standard list. Try again."
}

export default function StandardListTab() {
  const [rows, setRows] = useState<StandardListEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [ticked, setTicked] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const { toast } = useToast()
  const headingId = useId()
  const introId = useId()
  const rowId = useId()
  const searchRef = useRef<HTMLDivElement>(null)

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async read below
    setLoading(true)
    setError('')
    api.listStandardList()
      .then(setRows)
      .catch((e) => setError(loadFailure(e)))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const shown = useMemo(() => {
    const probe = fold(query)
    return rows.filter((r) =>
      (show === 'all' || r.kind === show)
      && (!probe || [r.name, r.abbreviation, ...(r.also ?? [])].some((t) => matches(t, probe))))
  }, [rows, show, query])

  const full = ticked.length >= BATCH_MAX
  /** F7: ticked names the kind filter or the search hides; the button still counts them. */
  const hidden = useMemo(() => {
    const seen = new Set(shown.map((r) => r.key))
    return ticked.filter((k) => !seen.has(k)).length
  }, [shown, ticked])
  const toggle = (key: string) =>
    setTicked((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : cur.length >= BATCH_MAX ? cur : [...cur, key]))

  const add = async () => {
    if (ticked.length === 0 || adding) return
    setAdding(true)
    const keys = ticked
    try {
      const out = await api.addStandardNames(keys)
      // All or nothing: every ticked name is on the list now, added or already there.
      const done = new Set(keys)
      setRows((cur) => cur.map((r) => (done.has(r.key) ? { ...r, on_list: true } : r)))
      setTicked([])
      // F8: the ticked rows are now disabled; the next search starts where the eye is.
      searchRef.current?.querySelector('input')?.focus()
      const added = out.added?.length ?? 0
      const already = out.already?.length ?? 0
      if (added === 0) toast({ ...ALREADY_IN_LIST, title: 'Already on your list' })
      else {
        toast({
          intent: 'positive',
          title: `Added ${names(added)} to your list`,
          body: already > 0 ? `${already} ${already === 1 ? 'was' : 'were'} on it already.` : undefined,
        })
      }
    } catch (e) {
      toast({ intent: 'negative', ...addFailure(e) })
    } finally {
      setAdding(false)
    }
  }

  /* The list scrolls inside the panel and the page does not: its height is what
     the scrolling column (the shell's <main>, else the window) shows below the
     list's top, less everything the column holds below the list -- the button
     row, the panel's and the column's bottom padding. That tail is measured,
     not guessed (a fixed allowance lets the page scroll at
     1366x768 and 1024x768): for one synchronous layout the list is made taller
     than the column, so the column's content end is real, then let go. Never
     under a few rows (a phone scrolls the page past the filters instead). */
  const listRef = useRef<HTMLDivElement>(null)
  const footRef = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<number | null>(null)
  const fit = useCallback(() => {
    const list = listRef.current
    if (!list) return
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const phone = window.innerWidth < 40 * rem
    const main = list.closest<HTMLElement>('#main')
    const column = main ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement
    const shows = main ? main.getBoundingClientRect().top + main.clientTop + main.clientHeight : window.innerHeight
    const was = { height: list.style.height, maxHeight: list.style.maxHeight }
    list.style.maxHeight = 'none'
    list.style.height = `${Math.ceil(shows + column.clientHeight)}px`
    const box = list.getBoundingClientRect()
    const top = main ? main.getBoundingClientRect().top + main.clientTop : 0
    const contentEnd = top + column.scrollHeight - column.scrollTop
    const below = Math.max(0, contentEnd - box.bottom)
    list.style.height = was.height
    list.style.maxHeight = was.maxHeight
    const left = shows - box.top - below
    setRoom(Math.floor(Math.max((phone ? 18 : 9) * rem, left)))
  }, [])
  const count = ticked.length
  // The button row grows a line when either note shows; the list gives that room back.
  const footNote = full || hidden > 0
  useLayoutEffect(() => {
    fit()
    window.addEventListener('resize', fit)
    // Anything above the list that changes height after the first fit -- the Lists tabs
    // wrapping to a second row once the fonts or the help link arrive, at 1024x768 -- moves the list down; the
    // column's content is watched and the list re-fitted on the next frame (never inside the observer's own pass).
    // A re-fit that changes nothing sets the same height, so this settles at once.
    let frame = 0
    const refit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    const main = listRef.current?.closest<HTMLElement>('#main')
    const watched = main ? Array.from(main.children) : [document.body]
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refit) : null
    for (const el of watched) observer?.observe(el)
    return () => {
      window.removeEventListener('resize', fit)
      observer?.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [fit, loading, error, footNote])

  return (
    <div className="space-y-4">
      <p id={introId} className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        Every name on the {APP_NAME} standard list. Names you tick are added to your own list.
      </p>

      {error && (
        <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {error}
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          options={SHOW_OPTIONS}
          value={show}
          onChange={(v) => setShow(v as Show)}
          ariaLabel="Show"
          size="sm"
        />
        <div ref={searchRef} className="min-w-0 flex-[1_1_14rem] sm:max-w-[20rem]">
          <Input
            type="search"
            icon="search"
            size="sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a name"
            aria-label="Find a name"
          />
        </div>
      </div>

      {loading ? (
        <Skeleton rows={6} rowHeight="var(--row-h)" />
      ) : error && rows.length === 0 ? null : (
        <>
          <span id={headingId} className="sr-only">Standard list names</span>
          <div
            ref={listRef}
            role="group"
            aria-labelledby={headingId}
            aria-describedby={introId}
            className="overflow-y-auto overscroll-contain rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]"
            style={{ maxHeight: room ?? undefined }}
          >
            {shown.length === 0 ? (
              <p className="px-3 py-3 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
                {query.trim() ? `No names match “${query.trim()}”.` : 'No names here.'}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--ds-color-line)]">
                {shown.map((r) => {
                  const id = `${rowId}-${r.key}`
                  const isTicked = ticked.includes(r.key)
                  const described = [
                    r.abbreviation ? `${id}-short` : '',
                    `${id}-kind`,
                    r.on_list ? `${id}-have` : '',
                  ].filter(Boolean).join(' ')
                  return (
                    <li
                      key={r.key}
                      data-row={r.key}
                      className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-0.5"
                    >
                      <span className="flex min-w-[10rem] flex-1 flex-wrap items-baseline gap-x-2">
                        <Checkbox
                          label={r.name}
                          checked={isTicked}
                          disabled={r.on_list || adding || (full && !isTicked)}
                          onChange={() => { if (!r.on_list) toggle(r.key) }}
                          aria-describedby={described}
                          className="[overflow-wrap:anywhere]"
                        />
                        {r.abbreviation && (
                          <span id={`${id}-short`} className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
                            {r.abbreviation}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-none items-center gap-3 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
                        {r.on_list && (
                          <span id={`${id}-have`} className="font-semibold">On your list</span>
                        )}
                        <span id={`${id}-kind`}>{KIND_WORD[r.kind] ?? r.kind}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div ref={footRef} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              variant="primary"
              icon="plus"
              loading={adding}
              disabled={count === 0}
              onClick={() => void add()}
            >
              {count === 0 ? 'Add to our list' : `Add ${count} to our list`}
            </Button>
            {full && (
              <span className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
                {BATCH_MAX} at a time; add these first.
              </span>
            )}
            {hidden > 0 && (
              <span className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
                {hidden} ticked under other filters
              </span>
            )}
            <p aria-live="polite" className="sr-only">
              {count > 0 ? `${names(count)} ticked` : ''}
            </p>
          </div>
        </>
      )}
    </div>
  )
}
