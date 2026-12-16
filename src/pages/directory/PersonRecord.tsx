import { useState } from 'react'
import { Link } from 'react-router-dom'
import { historyDate } from '../../lib/history'
import { formatDay } from '../../lib/dates'
import {
  initials, kindText, npiLine, placeRefLine, splitDisplay, type PersonRecordData, type WorksAtEntry,
} from '../../lib/directory'
import DirGlyph from './DirGlyph'
import { Kicker, TagPill } from './TreeParts'
import {
  AfterShell, CARD_GRID, CardName, CheckedLine, RECORD_CARD, RecordChipLink, RecordHead, RecordSection, SpecialtyChips,
} from './RecordParts'
import { specialtyList } from '../../lib/specialtyNames'

interface Props {
  data: PersonRecordData
  className?: string
}

function CopyNpiButton({ npi }: { npi: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(npi)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard access can be refused (no secure context, no permission);
      // the NPI is on screen to read, so there is nothing else to fall back to.
    }
  }
  return (
    <button
      type="button"
      className="iconbtn sm absolute right-2 top-1/2 -translate-y-1/2"
      aria-label={`Copy NPI ${npi}`}
      onClick={copy}
    >
      <DirGlyph name={copied ? 'check' : 'copy'} />
      <span className="sr-only" aria-live="polite">{copied ? 'Copied' : ''}</span>
    </button>
  )
}

/** The NPI as a tile (the search's phone tile): the number big and tabular,
 *  a copy button at the right. Their own pages are not linked here. */
function NpiBlock({ data }: { data: PersonRecordData }) {
  const npi = npiLine(data.npi, data.npi_citation)
  const matched = Boolean(data.npi && data.npi_citation?.registry)
  if (!npi.npi) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{npi.detail}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="relative grid min-w-max gap-0.5 rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)] bg-[var(--ds-color-surface)] py-2.5 pr-13 pl-3.5">
        <span className="kicker">NPI</span>
        <b className="text-[length:var(--fs-19)] font-bold tracking-[.01em] whitespace-nowrap text-[var(--ds-color-ink)] tabular-nums">
          {npi.npi}
        </b>
        <CopyNpiButton npi={npi.npi} />
      </div>
      {npi.detail && (
        <p className="inline-flex min-w-0 items-center gap-1.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
          {matched && <DirGlyph name="check" className="size-[0.8125rem] flex-none text-[var(--ds-color-accent)] [stroke-width:2.4]" />}
          {npi.detail}
        </p>
      )}
    </div>
  )
}

/** The office's own name without its group's in front ("Briarcombe Health
 *  Cardiovascular Institute" under Briarcombe Health reads "Cardiovascular
 *  Institute"), the name the place and group records give it. The group
 *  sits beside it as a chip, so nothing is lost. */
function officeShortName(entry: WorksAtEntry): string {
  const full = entry.office_name.trim()
  const group = entry.group?.name.trim() ?? ''
  if (!group || !full.toLowerCase().startsWith(`${group.toLowerCase()} `)) return full
  const rest = full.slice(group.length).trim()
  return rest || full
}

function WorksAtCard({ entry }: { entry: WorksAtEntry }) {
  return (
    <li className={RECORD_CARD} data-works-at={entry.office_id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Kicker glyph="office">Office</Kicker>
        {entry.is_closed && <span className="status no">Closed</span>}
      </div>
      <CardName>
        <Link to={`/offices/${entry.office_id}`} className="text-[var(--ds-color-ink)] hover:text-[var(--ds-color-accent-strong)] hover:no-underline">
          {officeShortName(entry)}
        </Link>
      </CardName>
      {(entry.place || entry.group) && (
        <div className="flex flex-wrap items-center gap-2">
          {/* The route sends a place's building name and town only, never
              its street, so the place reads "Brightmoor Building, Sheboygan"
              or just the town. */}
          {entry.place && (
            <RecordChipLink to={`/directory/place/${entry.place.id}`} glyph="pin">
              {placeRefLine(entry.place)}
            </RecordChipLink>
          )}
          {entry.group && (
            <RecordChipLink to={`/directory/group/${entry.group.id}`} glyph="group">
              {entry.group.name}
            </RecordChipLink>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * A person's record: their face, name and specialty, the NPI, where
 * they work, what they offer, affiliations and licenses. Takes
 * `GET /directory/people/{id}` data as a prop; the page or the panel reads it.
 */
export default function PersonRecord({ data, className = '' }: Props) {
  const { name } = splitDisplay(data)

  return (
    <div className={`grid gap-6 ${className}`} data-record="person">
      <RecordHead
        glyph="person"
        kicker="Person"
        title={data.display}
        lead={
          <span className="avatar mt-0.5 size-14 text-[length:var(--fs-17)] max-[47.5rem]:size-11 max-[47.5rem]:text-[length:var(--fs-14)]" aria-hidden="true">
            {initials(name)}
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          {data.specialties !== undefined
            ? <SpecialtyChips list={specialtyList(data)} />
            : data.specialty && <span className="chip">{data.specialty}</span>}
        </div>
        {data.verified_at && <CheckedLine>Last checked {formatDay(data.verified_at)}</CheckedLine>}
        <div className="mt-3">
          <NpiBlock data={data} />
        </div>
      </RecordHead>

      <AfterShell>
        {data.works_at.length > 0 && (
          <RecordSection title="Works at" count={data.works_at.length}>
            <ul className={CARD_GRID}>
              {data.works_at.map((w) => (
                <WorksAtCard key={w.office_id} entry={w} />
              ))}
            </ul>
          </RecordSection>
        )}

        {data.tags.length > 0 && (
          <RecordSection title="Offers">
            <ul className="tags">
              {data.tags.map((t) => (
                <li key={t.tag.id} className="flex max-w-full min-w-0">
                  <TagPill tag={t.tag} />
                </li>
              ))}
            </ul>
          </RecordSection>
        )}

        {data.affiliations.length > 0 && (
          <RecordSection title="Affiliations">
            <ul className="grid divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)]">
              {data.affiliations.map((a, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-[length:var(--fs-14)]">
                  <span className="font-bold [overflow-wrap:anywhere]">{a.name}</span>
                  <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{kindText(a.kind)}</span>
                </li>
              ))}
            </ul>
          </RecordSection>
        )}

        {data.licenses.length > 0 && (
          <RecordSection title="Licenses">
            <ul className="grid divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)]">
              {data.licenses.map((l, i) => (
                <li key={i} className="px-3 py-2 text-[length:var(--fs-14)] tabular-nums">
                  {l.state} · {l.number} · {l.status} · checked {historyDate(l.checked_at)}
                </li>
              ))}
            </ul>
          </RecordSection>
        )}
      </AfterShell>
    </div>
  )
}
