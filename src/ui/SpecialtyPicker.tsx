import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import SearchSelect, { type ComboOption } from './SearchSelect'
import Icon from './Icon'
import { api, ApiError } from '../lib/api'
import type { AdditionNameList, AdditionRequestResult, StandardNameMatch, VocabularyMatch } from '../lib/types'
import { exactMatch, jointNames, promptFor } from '../lib/vocabularyHints'
import { ASK_OR_REPORT_ACTION, useListAsk } from '../lib/listAsk'
import TechDetailsNote from '../components/TechDetailsNote'
import { useTechDetails } from '../lib/techDetails'
import { APP_NAME } from '../lib/appName'

/**
 * Several specialties over `SearchSelect`, and the same component as the subspecialty cell.
 *
 * `mode="specialties"` reads `kind=specialty`: the chips in order, the first
 * one "Main" from two with a "Make main" on every other, × on each, at most
 * ten. `mode="tags"` reads `kind=tag`: the subspecialty cell, no Main.
 *
 * Typing a joint (`exact` with `rule: 'joint'`, e.g. PT/OT) offers the row
 * "Adds two: A and B"; Enter adds both. A known spelling (OBGYN) becomes the
 * name we use with one quiet line and an optional "Add to the notes" action.
 * The specialties list is the standard list, so a
 * name that is not on it is never saved as typed: the list says "No matches"
 * and offers "Ask us to add it" (a request of kind specialty, as the
 * Insurance tab sends). The subspecialty cell (`tags`) works the same way
 * (the server refuses a tag off the list). A look-alike
 * note rides on the matching options (shown under the active one by
 * `SearchSelect`, read through the input's `aria-describedby`); choosing a
 * value whose entry is a bare note (Eating Disorders) shows the prompt box.
 */

export type SpecialtyPickerMode = 'specialties' | 'tags'

export interface SpecialtyPickerOption {
  value: string
  count?: number
}

interface Props {
  mode: SpecialtyPickerMode
  value: string[]
  onChange: (value: string[]) => void
  /** The list to pick from, with office counts where the caller has them. */
  options: SpecialtyPickerOption[]
  /** The office's notes; the "Add to the notes" action appends here.
   *  Absent in bulk edit, whose Notes box replaces every picked office's
   *  notes: the known line then reads with no button. */
  notes?: string
  onNotesChange?: (notes: string) => void
  /** Focuses the notes field; the prompt's "Go to notes" calls it. */
  onGoToNotes?: () => void
  /** Told the typed words just appended to the notes: the caller
   *  highlights them in its Notes box, e.g. with `flashNotesWords`. */
  onNotesAdded?: (words: string) => void
  ariaLabel?: string
  ariaLabelledBy?: string
  placeholder?: string
  /**
   * Shows the office count beside each name. On by default. Search passes
   * `false` while any criterion is on: the count is for the empty directory,
   * and a count that could disagree with the list must not show. The
   * specialties route still returns the counts; this only hides them.
   */
  showCounts?: boolean
  /**
   * Also lists the standard list's names the clinic has not
   * used yet, in their own group (tags and specialties). Off unless the caller
   * opts in: every Release 1 picker in the office panel, the wizard and bulk
   * edit does; the plain path does not use this picker.
   */
  standardList?: boolean
}

/** BE request text limit (POST /requests/addition): 1-120 characters. */
const REQUEST_MAX = 120

/** A subspecialty request goes as kind specialty (the route's kinds stay as they are), its text marked so. */
const SUBSPECIALTY_PREFIX = 'Tag: '

/**
 * "Ask us to add it" for a specialty that is not on the standard list: one
 * request (kind specialty, the typed words as typed), then a plain line under
 * the field. Shared by the picker and the single-specialty field of a held
 * clinic, so both say the same words. `subspecialty` marks the request's text
 * "Subspecialty: ..." so whoever reads it knows which list it is for.
 *
 * The request route is for Advanced and Master accounts:
 * a Lite or Basic account is offered "Tell us in Ask or report" instead, and
 * outside the app shell (no Ask or report) only the plain line.
 */
export function useSpecialtyAsk({ subspecialty = false }: { subspecialty?: boolean } = {}) {
  const { request, ask: askOrReport } = useListAsk()
  const [ask, setAsk] = useState<{ text: string; state: 'idle' | 'sending' | 'sent' | 'failed' } | null>(null)
  // The technical details note the request carries, shown beside "Ask us to add it" before it is pressed.
  const offered = Boolean(request && ask && ask.state !== 'sent')
  const techDetails = useTechDetails(window.location.pathname, offered)
  const send = async (text: string) => {
    setAsk({ text, state: 'sending' })
    try {
      const body = subspecialty ? `${SUBSPECIALTY_PREFIX}${text}`.slice(0, REQUEST_MAX) : text.slice(0, REQUEST_MAX)
      await api.requestAddition({ kind: 'specialty', text: body, tech_details: techDetails })
      setAsk({ text, state: 'sent' })
    } catch {
      setAsk({ text, state: 'failed' })
    }
  }
  const openAskOrReport = () => askOrReport?.open({ category: 'data_problem' })
  const line = ask ? (
    <p className="quiet" role="status">
      <Icon name={ask.state === 'sent' ? 'check' : 'info-circle'} size="sm" />
      {ask.state === 'sent' ? (
        <span>Sent to {APP_NAME}.</span>
      ) : request ? (
        <>
          <span>{ask.state === 'failed' ? 'Could not send that. ' : `“${ask.text}” isn’t on our list. `}</span>
          <button type="button" className="kn-act" disabled={ask.state === 'sending'} onClick={() => void send(ask.text)}>
            {ask.state === 'failed' ? 'Try again' : 'Ask us to add it'}
          </button>
          <TechDetailsNote details={techDetails} title="Technical details sent with this request" />
        </>
      ) : (
        <>
          <span>{`“${ask.text}” isn’t on our list. `}</span>
          {askOrReport && (
            <button type="button" className="kn-act" onClick={openAskOrReport}>{ASK_OR_REPORT_ACTION}</button>
          )}
        </>
      )}
    </p>
  ) : null
  /** For `SearchSelect`'s `emptyAction`: the button inside "No matches". */
  const emptyAction = (query: string, done: () => void) => {
    if (request) {
      return (
        // Opens the line under the field (the request and the note it carries), never a
        // send from inside the list: the person sees the note before pressing Ask us to add it.
        <button type="button" className="kn-act mt-1 !ml-0 flex" onClick={() => { done(); setAsk({ text: query, state: 'idle' }) }}>
          Ask us to add it
        </button>
      )
    }
    if (!askOrReport) return null
    return (
      <button type="button" className="kn-act mt-1 !ml-0 flex" onClick={() => { done(); openAskOrReport() }}>
        {ASK_OR_REPORT_ACTION}
      </button>
    )
  }
  return { line, emptyAction, offer: (text: string) => setAsk({ text, state: 'idle' }) }
}

/** At most this many names in one request, each at most this long. */
const REQUEST_NAMES_MAX = 10
const REQUEST_NAME_MAX = 80

/** Two typed names are the same name whatever their case or spacing (the server dedupes the same way). */
const foldName = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
const tidyName = (text: string) => text.trim().replace(/\s+/g, ' ')
const countNames = (n: number) => `${n} ${n === 1 ? 'name' : 'names'}`

/** The plain reasons a name cannot go into the request; the "No matches" button and the Enter path say the same. */
const REQUEST_FULL = `A request holds up to ${REQUEST_NAMES_MAX} names. Send these first.`
const NAME_TOO_LONG = `A name can be up to ${REQUEST_NAME_MAX} characters.`
const requestRefusal = (count: number, typed: string) =>
  count >= REQUEST_NAMES_MAX ? REQUEST_FULL : tidyName(typed).length > REQUEST_NAME_MAX ? NAME_TOO_LONG : ''

/** The server's own plain sentence, when a refusal carries one (never "Request failed (400)"). */
const serverSentence = (e: ApiError) =>
  /^[A-Z][^]*[.!?]$/.test(e.message.trim()) && !/^Request failed/.test(e.message) ? e.message.trim() : ''

type NamesPhase = { state: 'idle' } | { state: 'sending' } | { state: 'sent'; count: number } | { state: 'failed'; message: string }

/**
 * On a standard-list picker, names that match nothing are
 * gathered under the field as "Names to ask for" -- never added to the office -- and sent as ONE request
 * (`names`, kind specialty). Basic and up may send it; Lite is pointed to Ask or report; outside the app
 * shell a Lite viewer gets only "No matches". A name the server says we already use leaves the list and shows
 * "We use the name X." with "Add X", which `pick` puts into the field like any library pick.
 *
 * Those lines are read from the one polite region (mounted while any of them shows), and focus
 * moves to the first "Add X". `pick` answers false when the field is full: the line stays with `fullReason`. A
 * name the Enter path cannot list (the request is full, the name too long) says why in the same region.
 */
function useNamesRequest({ list, pick, focusField, fullReason }: {
  list: AdditionNameList
  /** Puts a name into the field; false when the field is full (nothing picked). */
  pick: (name: string) => boolean
  focusField: () => void
  fullReason: string
}) {
  const { requestNames, ask } = useListAsk()
  const [names, setNames] = useState<string[]>([])
  const [phase, setPhase] = useState<NamesPhase>({ state: 'idle' })
  const [known, setKnown] = useState<StandardNameMatch[]>([])
  // The "Add X" pressed while the field was full, and the Enter path's reason a name was not listed.
  const [fullFor, setFullFor] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const namesRef = useRef<string[]>([])
  useEffect(() => { namesRef.current = names }, [names])
  const regionRef = useRef<HTMLDivElement>(null)
  const focusKnown = useRef(false)
  const techDetails = useTechDetails(window.location.pathname, requestNames && names.length > 0)
  const headingId = useId()
  const reasonId = useId()
  const listRef = useRef<HTMLUListElement>(null)

  const add = (typed: string) => {
    const name = tidyName(typed)
    if (!name) return
    const cur = namesRef.current
    if (cur.some((n) => foldName(n) === foldName(name))) return
    // Never dropped in silence: the same plain reason the "No matches" button gives.
    const reason = requestRefusal(cur.length, name)
    if (reason) { setNotice(reason); return }
    const next = [...cur, name]
    namesRef.current = next
    setNames(next)
    setNotice('')
    setPhase({ state: 'idle' })
  }

  // Once the server's answer names the names we use, focus goes to the first "Add X" (the field if none).
  useLayoutEffect(() => {
    if (!focusKnown.current) return
    focusKnown.current = false
    const first = regionRef.current?.querySelector<HTMLButtonElement>('button[data-known-add]')
    if (first) first.focus()
    else focusField()
  }, [known, focusField])

  // Focus stays where the person is after a remove: the next name's remove button, else the field.
  const focusAfterRemove = useRef<number | null>(null)
  useLayoutEffect(() => {
    const index = focusAfterRemove.current
    if (index === null) return
    focusAfterRemove.current = null
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('button')
    const next = buttons?.[Math.min(index, buttons.length - 1)]
    if (next) next.focus()
    else focusField()
  }, [names, focusField])

  const remove = (index: number) => {
    focusAfterRemove.current = index
    setNames((cur) => cur.filter((_, i) => i !== index))
  }

  const send = async () => {
    if (!names.length || phase.state === 'sending') return
    const sent = names
    setPhase({ state: 'sending' })
    setNotice('')
    try {
      const res = await api.requestAddition({
        kind: 'specialty',
        names: sent.map((name) => ({ name, list })),
        tech_details: techDetails,
      })
      setNames((cur) => cur.filter((n) => !sent.some((s) => foldName(s) === foldName(n))))
      // The answer's `names` is the count stored (AdditionRequestResult); an older answer without it counts the sent.
      const stored = (res as Partial<AdditionRequestResult> | null | undefined)?.names
      setPhase({ state: 'sent', count: typeof stored === 'number' ? stored : sent.length })
      focusField()
    } catch (e) {
      const matched = e instanceof ApiError && e.code === 'on_standard_list' ? e.onStandardList ?? [] : []
      if (matched.length) {
        // Nothing was sent: the names we already use leave the request, each shown with the name we use.
        const gone = new Set(matched.map((m) => foldName(sent[m.index] ?? '')))
        setNames((cur) => cur.filter((n) => !gone.has(foldName(n))))
        focusKnown.current = true
        setKnown((cur) => {
          const out = [...cur]
          for (const m of matched) if (!out.some((k) => sameName(k.name, m.name))) out.push(m)
          return out
        })
        setPhase({ state: 'idle' })
        return
      }
      const said = e instanceof ApiError && e.status >= 400 && e.status < 500 ? serverSentence(e) : ''
      setPhase({ state: 'failed', message: said || 'Could not send that. Try again.' })
    }
  }

  const pickKnown = (m: StandardNameMatch) => {
    // A full field takes nothing; the line stays and says why, so the name is never lost.
    if (!pick(m.name)) { setFullFor(m.name); return }
    if (fullFor && sameName(fullFor, m.name)) setFullFor(null)
    setKnown((cur) => cur.filter((k) => !sameName(k.name, m.name)))
  }

  /** For `SearchSelect`'s `emptyAction`: the button inside "No matches". */
  const emptyAction = (query: string, done: () => void) => {
    if (requestNames) {
      const reason = requestRefusal(names.length, query)
      if (reason) {
        return (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" className="kn-act !ml-0" disabled aria-describedby={reasonId}>Add to the request</button>
            <span id={reasonId}>{reason}</span>
          </span>
        )
      }
      return (
        <button type="button" className="kn-act mt-1 !ml-0 flex" onClick={() => { done(); add(query) }}>
          Add to the request
        </button>
      )
    }
    if (!ask) return null
    return (
      <button type="button" className="kn-act mt-1 !ml-0 flex" onClick={() => { done(); ask.open({ category: 'data_problem' }) }}>
        {ASK_OR_REPORT_ACTION}
      </button>
    )
  }

  const panel = (
    <>
      {names.length > 0 && (
        <div className="mt-2">
          <p id={headingId} className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-ink)]">
            Names to ask for
          </p>
          <ul ref={listRef} aria-labelledby={headingId} className="mt-1 flex flex-wrap gap-1.5">
            {names.map((n, i) => (
              <li
                key={foldName(n)}
                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-[var(--ds-radius-pill)] border
                  border-dashed border-[var(--ds-color-line-2)] py-0.5 pl-2.5 pr-1 text-[length:var(--fs-13)]
                  text-[var(--ds-color-ink)]"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{n}</span>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  className="hit-24 inline-flex shrink-0 items-center justify-center rounded-[var(--ds-radius-pill)] p-0.5
                    text-[var(--ds-color-muted)] transition-colors hover:bg-[var(--ds-color-surface-2)]
                    hover:text-[var(--ds-color-ink)]"
                  aria-label={`Remove ${n} from the request`}
                >
                  <Icon name="x" size="sm" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              className="kn-act !ml-0"
              disabled={phase.state === 'sending'}
              aria-busy={phase.state === 'sending' || undefined}
              onClick={() => void send()}
            >
              Ask {APP_NAME} to add {countNames(names.length)}
            </button>
            <TechDetailsNote details={techDetails} title="Technical details sent with this request" />
          </div>
          {/* Save/close on the office never sends these, so say so quietly while any wait. */}
          <p className="quiet mt-1">
            <Icon name="info-circle" size="sm" />
            <span>Not sent yet. Saving the office doesn&apos;t send these.</span>
          </p>
        </div>
      )}
      {/* The polite region is drawn while a request is built or answered, so it is already there, empty, when the
          sent line fills it (a region born with its words is not reliably read); never on a picker with no request. */}
      {/* The "We use the name X." lines and the Enter path's reason sit in this one region too, and it stays
          drawn while any of them shows (the request list may be empty by then). */}
      {(names.length > 0 || phase.state !== 'idle' || known.length > 0 || notice !== '') && (
      <div ref={regionRef} role="status" aria-live="polite">
        {notice && (
          <p className="quiet">
            <Icon name="info-circle" size="sm" />
            <span>{notice}</span>
          </p>
        )}
        {known.map((m) => (
          <p key={m.name} className="quiet kn">
            <Icon name="info-circle" size="sm" />
            <span>We use the name <b>{m.name}</b>.</span>
            <button type="button" className="kn-act" data-known-add onClick={() => pickKnown(m)}>
              <Icon name="plus" size="sm" />
              Add {m.name}
            </button>
            {fullFor && sameName(fullFor, m.name) && <span>{fullReason}</span>}
          </p>
        ))}
        {phase.state === 'sent' && (
          <p className="quiet">
            <Icon name="check" size="sm" />
            <span>Sent to {APP_NAME}. One request for {countNames(phase.count)}.</span>
          </p>
        )}
        {phase.state === 'failed' && (
          <p className="quiet">
            <Icon name="info-circle" size="sm" />
            <span>{phase.message}</span>
          </p>
        )}
      </div>
      )}
    </>
  )

  return { requestNames, add, emptyAction, panel }
}

/** For a specialty `SearchSelect`: the typed text is never offered as a new name. */
export const NO_NEW_NAMES = () => false

/**
 * The picker modes that offer the standard list's names the clinic has not
 * used yet, as a second group after the clinic's own matches (the tag cell
 * and the specialty field).
 */
const LIBRARY_MODES: ReadonlySet<SpecialtyPickerMode> = new Set<SpecialtyPickerMode>(['tags', 'specialties'])

/** The second group's heading, and how many of its names show at most. */
const LIBRARY_TITLE = `More from the ${APP_NAME} list`
const LIBRARY_MAX = 8

/** The API's own limit: at most ten names in one list. */
const MAX_NAMES = 10
/** The reason "Add X" puts nothing into a full specialties field. */
const FIELD_FULL = `An office can have up to ${MAX_NAMES} specialties. Remove one to add another.`

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export default function SpecialtyPicker({
  mode,
  value,
  onChange,
  options,
  notes,
  onNotesChange,
  onGoToNotes,
  onNotesAdded,
  ariaLabel,
  ariaLabelledBy,
  placeholder = 'Search the list…',
  showCounts = true,
  standardList = false,
}: Props) {
  const kind = mode === 'specialties' ? 'specialty' : 'tag'
  // The list the render closed over is stale across the await in `commit`:
  // two quick picks would each build from the same old value. `commit`
  // writes the ref eagerly beside every `onChange`, so overlapping picks
  // chain; this effect catches outside changes (a draft loading).
  const valueRef = useRef(value)
  useEffect(() => { valueRef.current = value }, [value])
  const [typed, setTyped] = useState('')
  const [matches, setMatches] = useState<VocabularyMatch[]>([])
  // The typed text the last suggest answer was for: until it comes back no typed row is offered (specialties).
  const [answeredFor, setAnsweredFor] = useState('')
  const [jointLine, setJointLine] = useState<string | null>(null)
  const [known, setKnown] = useState<{ canonical: string; typed: string; done: boolean } | null>(null)
  const [unknown, setUnknown] = useState<string | null>(null)
  // The request for a name that is not on the standard list: the single ask on the plain path...
  const asking = useSpecialtyAsk({ subspecialty: mode === 'tags' })
  // ...and, on a standard-list picker, the several-names request.
  const many = standardList && LIBRARY_MODES.has(mode)
  const rootRef = useRef<HTMLDivElement>(null)
  const focusField = useCallback(() => rootRef.current?.querySelector<HTMLInputElement>('input')?.focus(), [])
  const requesting = useNamesRequest({
    list: mode === 'tags' ? 'subspecialty' : 'specialty',
    pick: (name) => {
      // The specialties field holds at most ten (commit's own cap); a name already in it needs no room.
      const cur = valueRef.current
      if (mode === 'specialties' && cur.length >= MAX_NAMES && !cur.some((v) => sameName(v, name))) return false
      void commit(name, null, true)
      return true
    },
    focusField,
    fullReason: FIELD_FULL,
  })
  const [prompt, setPrompt] = useState<{ value: string; note: string } | null>(null)

  // Look-alike hints while typing (debounced): suggest on ≥1 character.
  useEffect(() => {
    const q = typed.trim()
    // oxlint-disable-next-line react/set-state-in-effect -- clears stale matches when the query is erased
    if (!q) { setMatches([]); return }
    let live = true
    const t = setTimeout(() => {
      api.suggestVocabulary(kind, q).then(
        (rows) => { if (live) { setMatches(rows); setAnsweredFor(q) } },
        () => { if (live) { setMatches([]); setAnsweredFor(q) } },
      )
    }, 200)
    return () => { live = false; clearTimeout(t) }
  }, [typed, kind])

  const suggestOptions = useMemo(() => {
    // canonical → note for entries with look-alikes, and the same note for
    // each look-alike spelling (the s3 allergy row: the note sits under the
    // highlighted option, whichever family name it is).
    const notesByName = new Map<string, string>()
    for (const m of matches) {
      if (!m.note || m.look_alikes.length === 0) continue
      if (!notesByName.has(m.canonical.toLowerCase())) notesByName.set(m.canonical.toLowerCase(), m.note)
      for (const la of m.look_alikes) {
        if (!notesByName.has(la.canonical.toLowerCase())) notesByName.set(la.canonical.toLowerCase(), m.note)
      }
    }
    // A clinic name the type-ahead found for these words ("PT" → Physical Therapy) stays in view,
    // though the words are not in it: clinic rows carry no short forms of their own.
    const found = standardList && LIBRARY_MODES.has(mode) && typed.trim() && answeredFor === typed.trim()
      ? new Set(matches.filter((m) => m.rule !== 'joint').map((m) => m.canonical.toLowerCase()))
      : new Set<string>()
    const out: Exclude<ComboOption, string>[] = options.map((o) => ({
      ...o,
      note: notesByName.get(o.value.toLowerCase()),
      ...(found.has(o.value.toLowerCase()) ? { pin: true } : {}),
    }))
    const joint = exactMatch(matches)
    if (joint && joint.rule === 'joint') {
      // The joint row AND the names it stands for, with their counts, below
      // it -- pinned, so the text filter cannot hide the components the query
      // does not name. The joint row itself carries no count: the right-hand number is an office count everywhere else.
      const stoodFor = new Set(jointNames(joint).map((n) => n.toLowerCase()))
      const comps = out.filter((o) => stoodFor.has(o.value.toLowerCase()))
      const rest = out.filter((o) => !stoodFor.has(o.value.toLowerCase()))
      const head: Exclude<ComboOption, string>[] = out.some((o) => sameName(o.value, joint.canonical))
        ? []
        : [{ value: joint.canonical, hint: `Adds two: ${jointNames(joint).join(' and ')}`, pin: true }]
      return [...head, ...comps.map((o) => ({ ...o, pin: true })), ...rest]
    }
    return out
  }, [options, matches, standardList, mode, typed, answeredFor])

  /**
   * The standard list's names for the typed text that the clinic has not used
   * and the office does not have yet (joint names left out: their row sits in
   * the first group). Only once suggest has answered for these very words; a
   * failed suggest answers nothing, so no group.
   */
  const library = useMemo(() => {
    const q = typed.trim()
    if (!standardList || !LIBRARY_MODES.has(mode) || !q || answeredFor !== q) return []
    const taken = new Set([...options.map((o) => o.value), ...value].map((v) => v.toLowerCase()))
    const out: string[] = []
    for (const m of matches) {
      const k = m.canonical.toLowerCase()
      if (m.rule === 'joint' || taken.has(k)) continue
      taken.add(k)
      out.push(m.canonical)
      if (out.length === LIBRARY_MAX) break
    }
    return out
  }, [standardList, mode, typed, answeredFor, matches, options, value])

  /** Specialties and subspecialties: the typed text is offered only when it names something on the standard. */
  const canCreate = useMemo(() => {
    return (q: string) => {
      // Until suggest has answered for these words nothing says they name a standard specialty, so no typed row
      // is offered and a fast Enter cannot pick one; a standard name from the list is still a row of its own.
      if (answeredFor !== q) return false
      const exact = exactMatch(matches)
      // A standard name that already has its own row in the standard list's group, typed in full
      // or as a short form ("PT"), is not offered a second time as a typed "New" row: one name, one row...
      if (exact && library.some((n) => sameName(n, exact.canonical))) return false
      // ...nor when it is already one of the clinic's own rows (pinned in view above).
      if (exact && standardList && options.some((o) => sameName(o.value, exact.canonical))) return false
      return !!exact && (sameName(exact.canonical, q) || sameName(exact.matched, q))
    }
  }, [matches, answeredFor, library, standardList, options])

  /** Enter (or a click) on typed text: joint, known spelling, or unknown. */
  const commit = async (raw: string, via?: { canonical: string; typed: string } | null, standard = false) => {
    const q = raw.trim()
    // The ≤10 cap is the specialties list's (BE `MAX_SPECIALTIES`); the
    // subspecialty cell takes as many as it holds.
    if (!q || (mode === 'specialties' && valueRef.current.length >= MAX_NAMES)) return
    // `SearchSelect` clears its query without an input event, so without
    // this the last typed text and its matches linger into the next open.
    setTyped('')
    setMatches([])
    let rows: VocabularyMatch[] = []
    // A failed suggest answers nothing: the pick is added as typed, with no
    // line claiming to know what it is.
    let answered = true
    try {
      rows = await api.suggestVocabulary(kind, q)
    } catch {
      rows = []
      answered = false
    }
    const base = valueRef.current
    const cap = (names: string[]) => (mode === 'specialties' ? names.slice(0, MAX_NAMES) : names)
    // A name from the standard list's group is on the list even if the re-check above failed.
    // So is a name the server named as ours ("Add Cardiology").
    const listed = standard || options.some((o) => sameName(o.value, q)) || library.some((n) => sameName(n, q))
    const exact = exactMatch(rows)
    if (exact && exact.rule === 'joint') {
      const names = jointNames(exact)
      const have = new Set(base.map((v) => v.toLowerCase()))
      const next = cap([...base, ...names.filter((n) => !have.has(n.toLowerCase()))])
      const wasEmpty = base.length === 0
      valueRef.current = next
      onChange(next)
      setJointLine(
        `“${q}” is two specialties, so it was added as two.${wasEmpty ? ' The first one named is the main one.' : ''}`,
      )
      setKnown(null)
      setUnknown(null)
      return
    }
    if (exact && !sameName(exact.canonical, q)) {
      const next = cap(base.some((v) => sameName(v, exact.canonical)) ? [...base] : [...base, exact.canonical])
      valueRef.current = next
      onChange(next)
      setKnown({ canonical: exact.canonical, typed: q, done: false })
      setJointLine(null)
      setUnknown(null)
    } else if (!listed && !(exact && sameName(exact.canonical, q))) {
      // Not on the standard list: never saved as typed. Offer the request (on a standard-list picker, into the request's list).
      if (many && requesting.requestNames) requesting.add(q)
      else asking.offer(q)
      setUnknown(null)
      setJointLine(null)
      setKnown(null)
      return
    } else {
      // An exact canonical typed in another case is added with its canonical
      // case; anything else is saved as typed (the subspecialty cell). The
      // reviewer line is only for text naming nothing on the list, once
      // suggest has answered.
      const canonical = exact && sameName(exact.canonical, q) ? exact.canonical : q
      if (!base.some((v) => sameName(v, canonical))) {
        const next = cap([...base, canonical])
        valueRef.current = next
        onChange(next)
      }
      if (!exact && answered && !listed) {
        setUnknown(q)
        setJointLine(null)
        setKnown(null)
      } else {
        setUnknown(null)
        // The row was picked while a known spelling was typed ("OBGYN" → Obstetrics and Gynecology):
        // the same "We use the name …" line, with "Add to the notes", as Enter on the typed words gives.
        if (via && sameName(via.canonical, canonical)) {
          setKnown({ canonical, typed: via.typed, done: false })
          setJointLine(null)
        }
      }
    }
    // A bare note with no look-alikes is a chosen-tag prompt.
    const note = promptFor(exact ?? undefined)
    if (note) {
      const canonical = exact!.canonical
      setPrompt((p) => (p?.value === canonical ? p : { value: canonical, note }))
    }
  }

  const handleSelect = (next: string[]) => {
    // The typed words a standard row was found by, when they are a known spelling of it (not the name itself).
    const q = typed.trim()
    const ex = standardList && LIBRARY_MODES.has(mode) && q && answeredFor === q ? exactMatch(matches) : undefined
    const via = ex && ex.rule !== 'joint' && !sameName(ex.canonical, q) && sameName(ex.matched, q)
      ? { canonical: ex.canonical, typed: q }
      : null
    setTyped('')
    setMatches([])
    if (next.length < value.length) {
      valueRef.current = next
      onChange(next)
      if (prompt && !next.includes(prompt.value)) setPrompt(null)
      return
    }
    const added = next.find((v) => !value.includes(v))
    if (!added) {
      onChange(next)
      return
    }
    void commit(added, via)
  }

  const makeMain = (name: string) => {
    const next = [name, ...value.filter((v) => v !== name)]
    valueRef.current = next
    onChange(next)
  }

  const remove = (name: string) => {
    const next = value.filter((v) => v !== name)
    valueRef.current = next
    onChange(next)
    if (prompt && !next.includes(prompt.value)) setPrompt(null)
  }

  // Bulk edit passes no notes at all: its Notes box replaces every picked
  // office's notes, so the known line reads with no button (only the panel
  // and the wizard offer it).
  const canAnnotate = onNotesChange !== undefined
  const addTypedToNotes = () => {
    if (!known || !onNotesChange) return
    const words = known.typed
    const current = notes ?? ''
    if (!current.toLowerCase().includes(words.toLowerCase())) {
      onNotesChange(current ? `${current} ${words}` : words)
    }
    setKnown({ ...known, done: true })
    // The added words are highlighted briefly in the Notes box.
    onNotesAdded?.(words)
  }

  const showMain = mode === 'specialties' && value.length >= 2

  return (
    <div
      ref={rootRef}
      // `SearchSelect` owns its query state; the picker's hints need it, so
      // the change is observed here as it bubbles, never intercepted.
      onChange={(e) => {
        const t = e.target
        if (t instanceof HTMLInputElement) setTyped(t.value)
      }}
    >
      <SearchSelect
        placeholder={placeholder}
        options={suggestOptions}
        value={value}
        onChange={handleSelect}
        showCounts={showCounts}
        ariaLabel={ariaLabel}
        ariaLabelledBy={ariaLabelledBy}
        allowCreate
        canCreate={canCreate}
        // Until suggest answers for the typed words, the list never says "No matches" nor offers the ask.
        pending={typed.trim() !== '' && answeredFor !== typed.trim()}
        more={library.length ? { title: LIBRARY_TITLE, options: library } : undefined}
        emptyAction={(query, done) =>
          (many ? requesting.emptyAction : asking.emptyAction)(query, () => { done(); setTyped(''); setMatches([]) })}
        renderChip={mode === 'specialties' ? (chip, index) => (
          <span key={chip} className="chip accent max-w-full pr-1.5">
            {showMain && index === 0 && (
              <>
                <span className="mainb">Main</span>
                <span className="sr-only">, main specialty</span>
              </>
            )}
            <span className="min-w-0 truncate">{chip}</span>
            {showMain && index > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); makeMain(chip) }}
                className="mkmain"
                aria-label={`Make ${chip} the main specialty`}
              >
                Make main
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); remove(chip) }}
              className="hit-24 inline-flex shrink-0 items-center justify-center rounded-[var(--ds-radius-pill)] p-0.5
                transition-colors hover:bg-[var(--ds-color-surface-2)] hover:text-[var(--ds-color-ink)]"
              aria-label={`Remove ${chip}`}
            >
              <Icon name="x" size="sm" />
            </button>
          </span>
        ) : undefined}
      />
      {jointLine && (
        <p className="quiet" role="status">
          <Icon name="info-circle" size="sm" />
          <span>{jointLine}</span>
        </p>
      )}
      {known && (
        <p className="quiet kn" role="status">
          <Icon name="info-circle" size="sm" />
          <span>We use the name <b>{known.canonical}</b>.</span>
          {canAnnotate && (!known.done ? (
            <button type="button" className="kn-act" onClick={addTypedToNotes}>
              <Icon name="plus" size="sm" />
              Add “{known.typed}” to the notes
            </button>
          ) : (
            <span className="kn-done">
              <Icon name="check" size="sm" />
              “{known.typed}” added to the notes.
            </span>
          ))}
        </p>
      )}
      {unknown && (
        <p className="quiet" role="status">
          <Icon name="info-circle" size="sm" />
          <span>“{unknown}” isn’t a name we use yet. It will be saved as you typed it, and a reviewer will look at it.</span>
        </p>
      )}
      {asking.line}
      {many && requesting.panel}
      {prompt && value.includes(prompt.value) && (
        <div className="prompt" role="note">
          <Icon name="note" size="sm" />
          <span>
            {prompt.note}{' '}
            {onGoToNotes && (
              <button type="button" className="go-notes" onClick={onGoToNotes}>
                Go to notes
              </button>
            )}
          </span>
        </div>
      )}
    </div>
  )
}
