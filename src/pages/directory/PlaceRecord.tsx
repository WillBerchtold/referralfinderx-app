import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  newPatientsFact, placeAddress, type PlaceOffice, type PlaceRecordData,
} from '../../lib/directory'
import { formatDay } from '../../lib/dates'
import { oldestCheck, oldestWords } from '../search/compact/rowFacts'
import DirGlyph from './DirGlyph'
import { ContactLines, Kicker, StatusFact } from './TreeParts'
import {
  AfterShell, CardName, CheckedLine, ContactRow, PeopleList, RECORD_CARD, RecordChipLink, RecordHead, RecordSection, SiteLink,
  SpecialtyChips, TagsByType,
} from './RecordParts'
import { specialtyList } from '../../lib/specialtyNames'
import { splitStreet } from './splitStreet'

/** A lone office takes the whole width (its people then sit beside it);
 *  several sit side by side from 26rem each. */
const OFFICE_GRID = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] items-start gap-3'

interface Props {
  data: PlaceRecordData
  className?: string
  /** Buttons at the right of the place's name ("Suggest a change for
   *  these offices"). Nothing renders there without it. */
  actions?: ReactNode
}

/** One office at the place: its name (a link to the office's record), the
 *  new-patients answer as dot and word, the phone and fax tiles, any extra
 *  lines, its website and the people listed there. */
function OfficeCard({ office }: { office: PlaceOffice }) {
  const name = office.practice?.name ?? office.name
  const specList = office.specialties !== undefined ? specialtyList(office) : null
  const hasSpec = specList ? specList.length > 0 : Boolean(office.specialty)
  return (
    <li className={RECORD_CARD} data-office={office.id}>
      {/* Wide enough, the office's details and its people sit side by side. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[44rem]:grid-cols-2 @min-[44rem]:gap-x-6">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Kicker glyph="office">Office</Kicker>
            {office.is_closed && <span className="status no">Closed</span>}
          </div>
          <CardName>
            <Link to={`/offices/${office.id}`} className="text-[var(--ds-color-ink)] hover:text-[var(--ds-color-accent-strong)] hover:no-underline">
              {name}
            </Link>
          </CardName>
          {(office.new_patients || hasSpec) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {office.new_patients && <StatusFact fact={newPatientsFact(office.new_patients)} />}
              {specList
                ? <SpecialtyChips list={specList} />
                : office.specialty && <span className="chip">{office.specialty}</span>}
            </div>
          )}
          <ContactLines phone={office.phone} fax={office.fax} />
          {office.contact_lines.length > 0 && (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {office.contact_lines.map((c, i) => (
                <ContactRow key={i} label={c.label} phone={c.phone} fax={c.fax} />
              ))}
            </ul>
          )}
          {office.website && <SiteLink url={office.website} />}
        </div>
        {office.people_count > 0 && (
          <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-2 border-t border-[var(--ds-color-line)] pt-3 @min-[44rem]:border-t-0 @min-[44rem]:border-l @min-[44rem]:pt-0 @min-[44rem]:pl-6">
            <p className="text-[length:var(--fs-14)] font-bold">
              People <span className="font-semibold text-[var(--ds-color-muted)] tabular-nums">{office.people_count}</span>
            </p>
            <PeopleList people={office.people} total={office.people_count} label={`People at ${name}`} />
          </div>
        )}
      </div>
    </li>
  )
}

/**
 * A place's record: its head (address, the group it belongs to,
 * website, when it was checked), the offices here (open, then a fold for
 * closed ones) and what is offered here. Takes `GET /directory/places/{id}`
 * data as a prop; the page or the panel reads it.
 */
export default function PlaceRecord({ data, className = '', actions }: Props) {
  const [showClosed, setShowClosed] = useState(false)
  const closedId = useId()
  const open = data.offices.filter((o) => !o.is_closed)
  const closed = data.offices.filter((o) => o.is_closed)
  // A place with no building name takes its street as its name and the
  // rest of its address as the line under it (as the group's places list).
  const named = data.name.trim()
  const unnamed = splitStreet(placeAddress(data))
  const title = named || unnamed.street
  const address = named ? placeAddress(data) : unnamed.rest
  // The place's Last checked: the stalest of its open offices, with the
  // empty outline -- never a seal, never "most recent" (in the
  // words the search's group band uses). A place with no open office says its own date, if it has one.
  const oldest = oldestCheck(open)

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${className}`} data-record="place">
      <RecordHead glyph="pin" kicker="Place" title={title} actions={actions}>
        {address && address !== title && (
          <p className="mb-2.5 text-[length:var(--fs-15)] text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">{address}</p>
        )}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <RecordChipLink to={`/directory/group/${data.group.id}`} glyph="group">
            {data.group.name}
          </RecordChipLink>
          {data.website && <SiteLink url={data.website} />}
        </div>
        {oldest ? (
          <CheckedLine>{oldestWords(oldest)}</CheckedLine>
        ) : data.verified_at ? (
          <CheckedLine>Last checked {formatDay(data.verified_at)}</CheckedLine>
        ) : null}
      </RecordHead>

      <AfterShell>
        <RecordSection title="Offices here" count={open.length}>
          {open.length > 0 ? (
            <ul className={OFFICE_GRID}>
              {open.map((o) => (
                <OfficeCard key={o.id} office={o} />
              ))}
            </ul>
          ) : (
            <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">No open offices are listed here.</p>
          )}
          {closed.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={showClosed}
                aria-controls={closedId}
                onClick={() => setShowClosed((v) => !v)}
              >
                Closed offices ({closed.length})
                <DirGlyph
                  name="chev"
                  className={`size-4 transition-transform duration-[var(--ds-motion-mid)] ease-[var(--ds-ease-out)] ${showClosed ? 'rotate-180' : ''}`}
                />
              </button>
              <div id={closedId} hidden={!showClosed}>
                {showClosed && (
                  <ul className={OFFICE_GRID}>
                    {closed.map((o) => (
                      <OfficeCard key={o.id} office={o} />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </RecordSection>

        {data.tags.length > 0 && (
          <RecordSection title="Offered here">
            <TagsByType tags={data.tags} />
          </RecordSection>
        )}
      </AfterShell>
    </div>
  )
}
