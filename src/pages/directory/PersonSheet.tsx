import { memo, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '../../ui/Toast'
import { isCardOpenClick } from '../../lib/cardClick'
import {
  initials, npiLine, placeRefName, splitDisplay, type PersonRecordData, type PersonRef,
} from '../../lib/directory'
import { specialtyList } from '../../lib/specialtyNames'
import DirGlyph from './DirGlyph'
import { SpecialtyLine } from './RecordParts'
import { MoreTags, TagPill } from './TreeParts'
import { useTree } from './treeContext'

/** Tags shown on a person before "+N" (the mock's person cards). */
const PERSON_TAGS_SHOWN = 3

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: PersonRecordData }

/** The NPI copy button at a people line's end (s8, like the phone's): a
 *  toast says it copied, or why it could not. */
function NpiCopy({ npi }: { npi: string }) {
  const { toast } = useToast()
  const copy = (e: ReactMouseEvent<HTMLButtonElement>) => {
    // The line toggles the sheet on click; copying must never open it.
    e.stopPropagation()
    const done = () => toast({ intent: 'positive', title: 'NPI copied' })
    const fail = () => toast({ intent: 'negative', title: 'Couldn’t copy', body: 'Copying needs a secure connection.' })
    try {
      void navigator.clipboard.writeText(npi).then(done, fail)
    } catch {
      fail()
    }
  }
  return (
    <button
      type="button"
      className="cr-cp focus-inset"
      title="Copy NPI"
      aria-label={`Copy NPI ${npi}`}
      onClick={copy}
    >
      <DirGlyph name="copy" />
    </button>
  )
}

/**
 * One person at a place: avatar, name, credentials. A tap
 * reads that person's record (`getDirectoryPerson`) -- the
 * NPI and when it was matched to the registry, their labels, and the other
 * places they work ("Also at"). Never read before the tap: a list of people
 * never costs a read per row.
 */

function PersonSheet({ person, placeId, look = 'card' }: {
  person: PersonRef
  placeId: number
  /** 'card' (default): today's person card. 'line': one line of the compact
   *  results' people list -- the `li` itself, with the
   *  avatar, the name and credentials, and the specialty as its cells; a
   *  click on the line (or the name, for keyboard) opens the same sheet,
   *  which spans the line. */
  look?: 'card' | 'line'
}) {
  const { loaders } = useTree()
  const [open, setOpen] = useState(false)
  const [load, setLoad] = useState<Load>({ state: 'idle' })
  const sheetId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  const { name, credentials } = splitDisplay(person)
  // Release 1 (the `specialties` key is present): the list, else today's text.
  const specList = person.specialties !== undefined ? specialtyList(person) : null

  const fetchPerson = () => {
    setLoad({ state: 'loading' })
    loaders.loadPerson(person.id).then(
      (data) => setLoad({ state: 'ready', data }),
      () => setLoad({ state: 'error' }),
    )
  }

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && (load.state === 'idle' || load.state === 'error')) fetchPerson()
  }

  if (look === 'line') {
    // Click anywhere on the line (lib/cardClick), never inside the open
    // sheet: its links and words keep their own clicks.
    const onLineClick = (e: ReactMouseEvent<HTMLLIElement>) => {
      if (!isCardOpenClick(e)) return
      if (sheetRef.current?.contains(e.target as Node)) return
      toggle()
    }
    // The approved s8 line: the specialty list with its "+1" short form, and
    // the NPI at the line's end (under the name on a narrow people column)
    // only when non-empty. A held person keeps today's line exactly.
    const npi = (person.npi ?? '').trim()
    return (
      <li
        data-person={person.id}
        data-open={open || undefined}
        onClick={onLineClick}
        className={npi ? 'cr-has-npi' : specList ? 'cr-no-npi' : undefined}
      >
        <span className="avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <span className="cr-p-nm">
          <button
            type="button"
            className="focus-inset max-w-full truncate rounded-[var(--r-xs)] border-0 bg-transparent p-0 text-left align-top"
            aria-expanded={open}
            aria-controls={sheetId}
            aria-label={credentials ? `${name}, ${credentials}` : name}
            onClick={toggle}
          >
            <b>{name}</b>
            {credentials && <span className="cr-c">{credentials}</span>}
          </button>
        </span>
        {specList
          ? specList.length > 0 && <SpecialtyLine list={specList} className="cr-p-sp" />
          : <span className="cr-p-sp">{person.specialty}</span>}
        {npi && (
          <span className="cr-p-npi">
            <span className="cr-v">NPI {npi}</span>
            <NpiCopy npi={npi} />
          </span>
        )}
        <div id={sheetId} ref={sheetRef} hidden={!open} className="col-span-full grid cursor-auto gap-1 pb-1 pl-10">
          {open && <SheetBody load={load} placeId={placeId} personId={person.id} retry={fetchPerson} />}
        </div>
      </li>
    )
  }

  return (
    <div
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-[0.875rem] border border-[var(--ds-color-line)] bg-[var(--card)] p-3"
      data-person={person.id}
    >
      <span className="avatar row-span-3" aria-hidden="true">
        {initials(name)}
      </span>
      <button
        type="button"
        className="flex min-w-0 items-start justify-between gap-2 border-0 bg-transparent p-0 text-left"
        aria-expanded={open}
        aria-controls={sheetId}
        onClick={toggle}
      >
        <span className="min-w-0 text-[length:var(--fs-15)] leading-[1.3] font-bold">
          {name}
          {credentials && (
            <span className="ml-1 text-[length:var(--fs-13)] font-medium text-[var(--muted)]">{credentials}</span>
          )}
        </span>
        <DirGlyph
          name="chev"
          className={`mt-0.5 size-4 text-[var(--accent)] transition-transform duration-[var(--t-mid)] ease-[var(--ease)] ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {!open && (specList
        ? specList.length > 0 && (
          <p className="text-[length:var(--fs-12)] text-[var(--muted)]"><SpecialtyLine list={specList} /></p>
        )
        : person.specialty && (
          <p className="text-[length:var(--fs-12)] text-[var(--muted)]">{person.specialty}</p>
        ))}
      <div id={sheetId} hidden={!open} className="col-start-2 grid gap-1">
        {open && <SheetBody load={load} placeId={placeId} personId={person.id} retry={fetchPerson} />}
      </div>
    </div>
  )
}

function SheetBody({
  load, placeId, personId, retry,
}: {
  load: Load
  placeId: number
  personId: number
  retry: () => void
}) {
  if (load.state === 'loading' || load.state === 'idle') {
    return <p className="text-[length:var(--fs-12)] text-[var(--muted)]" role="status">Loading…</p>
  }
  if (load.state === 'error') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-[length:var(--fs-12)] text-[var(--no)]" role="alert">
        Couldn't load this person.
        <button type="button" className="border-0 bg-transparent p-0 font-bold text-[var(--accent)]" onClick={retry}>
          Try again
        </button>
      </p>
    )
  }
  const data = load.data
  const npi = npiLine(data.npi, data.npi_citation)
  const matched = Boolean(data.npi && data.npi_citation?.registry)
  // Other places, one each: the place card this sheet sits in is "here".
  const elsewhere = new Map<number, string>()
  for (const w of data.works_at) {
    if (w.place && w.place.id !== placeId && !elsewhere.has(w.place.id)) elsewhere.set(w.place.id, placeRefName(w.place))
  }
  const tags = data.tags.slice(0, PERSON_TAGS_SHOWN)
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[length:var(--fs-12)] text-[var(--muted)]">
        {npi.npi && <span className="tabular-nums">NPI {npi.npi}</span>}
        {npi.detail && (
          <span className={matched ? 'inline-flex items-center gap-1 text-[var(--muted)]' : ''}>
            {matched && <DirGlyph name="check" className="size-[0.8125rem] text-[var(--accent)] [stroke-width:2.4]" />}
            {npi.detail}
          </span>
        )}
      </p>
      {tags.length > 0 && (
        <div className="tags mt-1">
          {tags.map((t) => (
            <TagPill key={t.tag.id} tag={t.tag} />
          ))}
          <MoreTags n={data.tags.length - tags.length} suffix="" />
        </div>
      )}
      {elsewhere.size > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {[...elsewhere].map(([id, placeLabel]) => (
            <Link
              key={id}
              to={`/directory/place/${id}`}
              className="inline-flex min-h-6.5 items-center gap-1.5 rounded-[var(--r-pill)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[var(--accent-soft)] px-2.5 text-[length:var(--fs-12)] font-bold text-[var(--accent)] hover:no-underline"
            >
              <DirGlyph name="swap" className="size-[0.8125rem]" />
              Also at {placeLabel}
            </Link>
          ))}
        </div>
      )}
      <Link to={`/directory/person/${personId}`} className="mt-0.5 w-fit text-[length:var(--fs-12)] font-semibold">
        Full record
      </Link>
    </>
  )
}

export default memo(PersonSheet)
