import { Fragment, memo, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AuthContext } from '../../../auth/authContext'
import type { ColumnDef } from '../../../lib/columns'
import { answerWord } from '../../../lib/columns'
import type { CompactOffice } from '../../../lib/compactResults'
import { showsMain, specialtyList } from '../../../lib/specialtyNames'
import {
  agesFact, isHttpUrl, othersInBuilding, showsChip, websiteDomain, whyListed,
} from '../../../lib/directory'
import { serverDate } from '../../../lib/serverTime'
import { useAskOrReport } from '../../../lib/tickets'
import SuggestNodeChange from '../../SuggestNodeChange'
import Icon from '../../../ui/Icon'
import { Seal } from '../../../ui/VerificationStamp'
import { checkedWords, sealKindOf } from './rowFacts'
import { officeScope } from '../../bulkScope'
import DirGlyph from '../../directory/DirGlyph'
import PersonSheet from '../../directory/PersonSheet'
import { TreeContext, useTree } from '../../directory/treeContext'
import { OthersFoldContext, RecordCacheContext, useRecordCacheVersion, type RecordCache } from './listState'
import { SuggestOfficeContext } from './suggestOffice'
import { detailsModel, otherOfficeName, readsFor, type DetailsModel, type PeopleBlock } from './officeDetailsData'

export interface OfficeDetailsProps {
  office: CompactOffice
  /** Offices that are their own cards/rows on this page, never folded under "others":
   *  By group = matchedOffices(office.place.offices) ids; Every office = this page's row ids. */
  matchedIds: ReadonlySet<number>
  /** The searched specialty ('' for none): why-listed words. */
  searched: string
  /** The plans the search names (TreeContext.plans / activeInsurances): one line each. */
  plans: readonly string[]
  /** Every office: the account's picked columns not shown elsewhere -- visibleColumnDefs(selected, plans)
   *  filtered to keys NOT in {provider_name, location, phone, fax, website, new_patients, pedi, spanish,
   *  verified_at} and not `insurance:*` (currently specialty, subspecialty, booking_delay). [] in By group. */
  extraColumns: readonly ColumnDef[]
}

/** Outside a list's cache (never in the app: CompactGroups and CompactOffices
 *  provide one) the block reads nothing and says it is loading. */
const NO_CACHE: RecordCache = {
  place: () => undefined,
  office: () => undefined,
  person: () => undefined,
  ensure: () => {},
  retry: () => {},
  load: () => Promise.reject(new Error('Not in a list of results.')),
  subscribe: () => () => {},
  getVersion: () => 0,
}

/* An answer as the spec's dot and word (`.np.ok` / `.no` / `.unk`), never
   colour alone. */
const TONE = { accepted: 'cr-ok', declined: 'cr-no' } as const
const toneOf = (value: string | null | undefined): string =>
  value === 'accepted' || value === 'declined' ? TONE[value] : 'cr-unk'

function Answer({ value, words }: { value: string | null | undefined; words: readonly [string, string, string] }) {
  const word = value === 'accepted' ? words[0] : value === 'declined' ? words[1] : words[2]
  return <span className={`cr-np ${toneOf(value)}`}>{word}</span>
}

const PLAN_WORDS = ['Takes it', 'Doesn’t take it', 'Not sure'] as const
const SPANISH_WORDS = ['Spoken', 'Not spoken', 'Not sure'] as const

/** One dt/dd pair of the Office list. */
function Line({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </>
  )
}

/** The Specialties line: release1 only, after "Full
 *  name" — the names " · ", "Main" after the main one only from two. */
function SpecialtiesLine({ office, release1 }: { office: CompactOffice; release1: boolean }) {
  if (!release1) return null
  const ordered = [...specialtyList(office.node ?? office.row ?? {})]
    .sort((a, b) => Number(b.main) - Number(a.main))
  if (ordered.length === 0) return null
  const mark = showsMain(ordered)
  return (
    <Line term="Specialties">
      {ordered.map((s, i) => (
        <Fragment key={`${s.name}-${i}`}>
          {i > 0 && ' · '}
          {s.name}
          {mark && s.main && <span className="mainw">Main</span>}
        </Fragment>
      ))}
    </Line>
  )
}

/** "Office": the facts the closed face has no room for, in a fixed order,
 *  each only when it has a value. */
function OfficeList({ office, address, searched, plans, extraColumns }: {
  office: CompactOffice
  address: string[]
  searched: string
  plans: readonly string[]
  extraColumns: readonly ColumnDef[]
}) {
  const { node, row, facts } = office
  const match = node ? node.match : row?.specialty_match ?? null
  const website = (node ? node.website : row?.website) ?? ''
  const closed = node ? node.is_closed : Boolean(row?.is_closed)
  const npValue = node ? node.new_patients || facts?.new_patients || '' : row?.new_patients ?? ''
  const verifiedAt = (node ? node.verified_at ?? facts?.verified_at : row?.verified_at) ?? null
  const verifiedBy = (node ? facts?.verified_by : row?.verified_by) ?? null
  const seal = sealKindOf(verifiedAt, verifiedBy)
  const domain = isHttpUrl(website) ? websiteDomain(website) || website : ''
  const ages = facts ? agesFact(facts.ages_text ?? '') : null
  // Release 1 says the specialties once, under "Specialties": the picked
  // `specialty` extra column is not repeated beside it.
  const auth = useContext(AuthContext)
  const release1 = auth?.profile?.release1 === true
  const shownColumns = release1 ? extraColumns.filter((c) => c.key !== 'specialty') : extraColumns
  return (
    <dl className="cr-kv">
      {office.fullName && office.fullName !== office.label && <Line term="Full name">{office.fullName}</Line>}
      <SpecialtiesLine office={office} release1={release1} />
      {node?.matched_alias && <Line term="Formerly">{node.matched_alias}</Line>}
      {showsChip(match) && <Line term="Why listed">{whyListed(match, searched)}</Line>}
      {address.length > 0 && (
        <Line term="Address">
          {address.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {l}
            </Fragment>
          ))}
        </Line>
      )}
      {domain && (
        <Line term="Website">
          <a className="cr-d-link focus-inset" href={website} target="_blank" rel="noopener">
            <span className="cr-t">{domain}</span>
            <DirGlyph name="ext" />
            {' '}
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Line>
      )}
      {facts && plans.map((plan) => (
        <Line key={`plan:${plan}`} term={plan}>
          <Answer value={facts.insurance?.[plan]} words={PLAN_WORDS} />
        </Line>
      ))}
      {ages && <Line term="Ages">{ages.text}</Line>}
      {facts && (
        <Line term="Spanish">
          <Answer value={facts.spanish} words={SPANISH_WORDS} />
        </Line>
      )}
      {/* The face says "Closed"; the answer it last gave stays one click away. */}
      {closed && <Line term="New patients">{answerWord('new_patients', npValue)}</Line>}
      {/* The row's check in a sentence, day first, led by its seal (the
          words carry the fact; the seal is decorative here). */}
      <Line term="Last checked">
        <span className="inline-flex items-center gap-1.5">
          {seal && <Seal kind={seal} />}
          {serverDate(verifiedAt)
            ? checkedWords(verifiedAt, verifiedBy)
            : <span className="text-[var(--muted)]">Not yet verified</span>}
        </span>
      </Line>
      {row && shownColumns.map((col) => (
        <Line key={col.key} term={col.label}>
          {col.render(row, { searched })}
        </Line>
      ))}
    </dl>
  )
}

/** "Couldn't load …" and Try again (as the building read's), never retried by itself. */
function LoadError({ words, retry }: { words: string; retry: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-[length:var(--fs-13)] text-[var(--no)]" role="alert">
      {words}
      <button
        type="button"
        className="focus-inset rounded-[var(--r-xs)] border-0 bg-transparent p-0 font-bold text-[var(--accent)]"
        onClick={retry}
      >
        Try again
      </button>
    </p>
  )
}

/** "N others in this building": the building's offices that are not matches
 *  of this search, each named as a link to its record (with its specialty
 *  when the name lacks it), their people as text. Whether it is open
 *  lives in the list's OpenState, so a Cards/List switch keeps it. */
function Others({ officeId, people }: { officeId: number; people: Extract<PeopleBlock, { state: 'ready' }> }) {
  const fold = useContext(OthersFoldContext)
  const [ownOpen, setOwnOpen] = useState(false)
  const open = fold ? fold.othersOpen.has(officeId) : ownOpen
  const flip = () => (fold ? fold.toggleOthers(officeId) : setOwnOpen((v) => !v))
  const listId = useId()
  return (
    <div className="cr-others" data-open={open || undefined}>
      <button
        type="button"
        className="cr-o-sum focus-inset w-full text-left"
        aria-expanded={open}
        aria-controls={listId}
        onClick={flip}
      >
        <DirGlyph name="chev" className="cr-tw cr-row" />
        {othersInBuilding(people.othersCount)}
        {/* The comma is for the button's name only: the two
            phrases are read as two, not run together; the eye sees the
            spacing the flex gap gives. */}
        <span className="sr-only">,</span>
        {' '}
        <span className="cr-o-why">other specialties, not in this search</span>
      </button>
      <ul id={listId} hidden={!open}>
        {people.others.map((o) => (
          <li key={o.id}>
            <b>
              <Link to={`/offices/${o.id}`} className="focus-inset text-inherit">
                {otherOfficeName(o)}
              </Link>
            </b>
            <span className="cr-o-n">{o.people.length}</span>
            <span className="cr-o-ps">{o.people.map((p) => p.display).join('; ')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "People at this office": read on first open (never before), then kept by
 *  the page's cache. */
function People({ office, model }: { office: CompactOffice; model: DetailsModel }) {
  const { people, placeId } = model
  const count = people.state === 'ready' ? people.count : office.peopleCount
  return (
    <div className="cr-d-people">
      <h4 className="cr-d-h">
        People at this office{count !== null && <>{' '}<span>{count}</span></>}
      </h4>
      {people.state === 'loading' && (
        <p className="text-[length:var(--fs-13)] text-[var(--muted)]" role="status">
          Loading the people here…
        </p>
      )}
      {people.state === 'error' && <LoadError words="Couldn't load the people here." retry={people.retry} />}
      {people.state === 'ready' && (
        <>
          {people.here.length > 0 ? (
            <ul className={people.here.some((p) => (p.npi ?? '') !== '') ? 'cr-ptab cr-npi' : 'cr-ptab'}>
              {people.here.map((p) => (
                <PersonSheet key={p.id} person={p} placeId={placeId} look="line" />
              ))}
            </ul>
          ) : (
            <p className="text-[length:var(--fs-14)] text-[var(--muted)]">No people are linked to this office yet.</p>
          )}
          {people.othersCount > 0 && <Others officeId={office.id} people={people} />}
          {model.retryPlace && <LoadError words="Couldn't load the rest of this building." retry={model.retryPlace} />}
        </>
      )}
    </div>
  )
}

/** Full details (the record), Suggest a change for this
 *  office (always the one office), and Report a problem
 *  about this office. */
function Foot({ office, searched }: { office: CompactOffice; searched: string }) {
  const ask = useAskOrReport()
  const { facts } = useTree()
  // The opened office's foot always offers its own one-office action:
  // "Suggest a change for this office", even where the building holds several
  // matched offices. The building-level action stays on the place band and the
  // record. It opens the office's own Suggest a change; with no
  // page to dock the record (a card on its own), one-office bulk edit.
  const suggestOne = useContext(SuggestOfficeContext)
  const single = suggestOne ? null : officeScope(office, searched, facts)
  const reportLabel = office.town ? `${office.label} (${office.town})` : office.label
  return (
    <div className="cr-d-foot">
      <Link to={`/offices/${office.id}`} className="btn btn-secondary focus-inset">
        <DirGlyph name="panel" />
        {/* Which office, for a screen reader's list of links; the space sits outside the hidden span, as the name is
            built from each part trimmed. */}
        Full details{' '}<span className="sr-only">for {reportLabel}</span>
      </Link>
      {suggestOne ? (
        <button
          type="button"
          className="btn btn-secondary focus-inset min-h-9.5 text-[length:var(--fs-13)] max-[47.5rem]:flex-1"
          onClick={() => suggestOne(office.id)}
          data-suggest-node
        >
          <Icon name="pencil" size="sm" className="flex-none" />
          <span className="numeric">Suggest a change for this office</span>
        </button>
      ) : single ? (
        <SuggestNodeChange
          look="button"
          className="focus-inset"
          count={1}
          build={() => single}
        />
      ) : null}
      {ask && (
        <button
          type="button"
          className="btn btn-ghost focus-inset"
          onClick={() => ask.open({ category: 'data_problem', about: { kind: 'office', id: String(office.id), label: reportLabel } })}
        >
          <DirGlyph name="flag" />
          Report a problem
        </button>
      )}
    </div>
  )
}

/**
 * The open block of one office: the Office list,
 * the people at this office, and the foot. A fragment of exactly three
 * children, which the face wraps in its own `div.cr-odet` region. Mounted on
 * the first open (the list builds it then and keeps it), which is when it
 * starts the reads its adapter needs -- none before, and none again for a
 * record the page already holds or failed to read.
 */
function OfficeDetails({ office, matchedIds, searched, plans, extraColumns }: OfficeDetailsProps) {
  const listCache = useContext(RecordCacheContext)
  const cache = listCache ?? NO_CACHE
  const version = useRecordCacheVersion()
  const tree = useTree()
  // A person's sheet reads through the page's cache: a block built again
  // (a Cards/List switch) finds the person it already read, with no request.
  const peopleTree = useMemo(
    () => (listCache
      ? { ...tree, loaders: { ...tree.loaders, loadPerson: (id: number) => listCache.load('person', id) } }
      : tree),
    [tree, listCache],
  )
  // Every office's place step follows its office read, so this runs again
  // when the cache moves; `readsFor` names only records never asked for.
  useEffect(() => {
    for (const r of readsFor(office, cache)) cache.ensure(r.kind, r.id)
  }, [office, cache, version])
  const model = detailsModel(office, matchedIds, cache)
  return (
    <>
      <div className="cr-d-office">
        <h4 className="cr-d-h">Office</h4>
        <OfficeList office={office} address={model.address} searched={searched} plans={plans} extraColumns={extraColumns} />
      </div>
      <TreeContext.Provider value={peopleTree}>
        <People office={office} model={model} />
      </TreeContext.Provider>
      <Foot office={office} searched={searched} />
    </>
  )
}

export default memo(OfficeDetails)
