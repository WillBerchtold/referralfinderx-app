import { memo, useContext, useEffect, useRef, type MouseEvent as ReactMouseEvent, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { AuthContext } from '../../../auth/authContext'
import { isCardOpenClick } from '../../../lib/cardClick'
import type { BandCounts } from '../../../lib/compactResults'
import { directOffices, isHttpUrl, kindText, matchedOffices, websiteDomain, type DirectoryEntry } from '../../../lib/directory'
import { Seal } from '../../../ui/VerificationStamp'
import SuggestNodeChange from '../../SuggestNodeChange'
import { groupScope } from '../../bulkScope'
import DirGlyph from '../../directory/DirGlyph'
import { useTree } from '../../directory/treeContext'
import { oldestCheck, oldestWords } from './rowFacts'

export interface GroupBandProps {
  /** A group entry; null for an "On their own" run. */
  entry: DirectoryEntry | null
  counts: BandCounts
  /** Run only: the page is one of several -- "{n} on this page". */
  paged?: boolean
  folded: boolean
  onFold: () => void
  /** The h2's id; the body's id (aria-controls). */
  headingId: string
  bodyId: string
}

/**
 * The sticky band at the top of one group's box (the design's `.gband`), or of a run of offices with no group ("On their own"). The
 * group's name is the fold button, inside the h2. A click on the band's own
 * surface folds too (lib/cardClick's rule: its links and buttons keep their
 * own behavior). Everything here comes with the search: the band never
 * reads the group's record -- "Formerly" is the search's matched alias
 * only; the full list stays on Group details.
 */
/**
 * Writes the band's own height (border box, px) to `--cr-band-h` on its group
 * box, so its offices' scroll-margin-top clears it however many lines it
 * wraps to. Only on a change.
 */
function useBandHeight(band: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = band.current
    const box = el?.parentElement
    if (!el || !box || typeof ResizeObserver === 'undefined') return
    let last = ''
    // The observer's first call comes after the first layout, in the same
    // frame: no layout forced here while the page is being drawn.
    // The entry's own border-box size, not a fresh measure: after one band
    // writes, another band's measure would force a layout per band.
    const ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (!entry) return
      const h = `${Math.round(entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height)}px`
      if (h === last || h === '0px') return
      last = h
      box.style.setProperty('--cr-band-h', h)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [band])
}

export default memo(function GroupBand({ entry, counts, paged = false, folded, onFold, headingId, bodyId }: GroupBandProps) {
  const { searched, facts } = useTree()
  const band = useRef<HTMLDivElement>(null)
  useBandHeight(band)
  const group = entry?.group ?? null
  const domain = group ? websiteDomain(group.website) : ''
  const onBandClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (isCardOpenClick(e)) onFold()
  }
  const n = counts.offices
  // The preview organization's offices all have new patients unknown (clinics
  // fill it later, the harvest never does), so "· 0 taking new patients"
  // would read as "nobody takes new patients". A preview session (`/me`'s
  // org purpose `demo`: preview invites) drops a zero
  // count; any other organization keeps the line unchanged. Read
  // from the context directly: a band drawn with no provider is a clinic's.
  const preview = useContext(AuthContext)?.profile?.org?.purpose === 'demo'
  const showTaking = counts.taking > 0 || !preview
  // A run that is one page of several counts only what this page draws.
  // ("25 offices on this page": the noun is never left out.)
  const noun = `${n === 1 ? 'office' : 'offices'}${!group && paged ? ' on this page' : ''}`
  // The group's Last checked: the stalest of the sites this search matched,
  // with the neutral mark -- never a seal, never "most recent".
  const sites = entry && group ? [...entry.places.flatMap((p) => matchedOffices(p.offices)), ...directOffices(entry)] : []
  const check = group ? oldestCheck(sites) : null
  const kindWords = group?.kind ? kindText(group.kind) : ''
  const meta = group
    ? [
      [kindWords, group.matched_alias ? `formerly ${group.matched_alias}` : ''].filter(Boolean).join(', '),
      domain,
    ].filter(Boolean).join(' · ')
    : ''
  return (
    /* The folder tab (design standard "Folder tab"): the group's name once,
       on a tab filed over its offices, the fold chevron and the count on the
       tab; its kind, former name and site beside it in the muted ink; the
       counts, the oldest check, Group details and the pencil at the end. */
    <div ref={band} className="cr-gband" data-group-summary onClick={onBandClick}>
      {/* The tab: the fold chevron and the name are the h2's button; the
          count beside them is the tab's too, never part of the heading's
          name (the counts at the end say it in words). */}
      <span className="cr-ftab">
        <h2 className="cr-g-nm" id={headingId}>
          <button
            type="button"
            className="focus-inset max-w-full truncate text-left"
            aria-expanded={!folded}
            aria-controls={bodyId}
            data-tour={group ? 'group-toggle' : undefined}
            onClick={onFold}
          >
            <DirGlyph name="chev" className="cr-tw" />
            <span className="cr-ftab-t" title={group ? group.name : undefined}>{group ? group.name : 'On their own'}</span>
          </button>
        </h2>
        {n > 0 && <span className="cr-ftab-n" aria-hidden="true">{n}</span>}
      </span>
      {group && (
        /* The group's kind, its former name and its site, one muted line in
           the design's words -- "Independent practice, formerly Brindlecove
           Heart Group · brindlecovecardiology.example".
           Where the band is short of room the former name gives way first,
           so the site still shows; the whole line is its title. */
        <p className="cr-g-meta" title={meta}>
          {kindWords && <span className="cr-g-kind">{kindWords}</span>}
          {group?.matched_alias && (
            <span className="cr-fm-t">
              {kindWords ? <>, formerly {group.matched_alias}</> : <>Formerly {group.matched_alias}</>}
            </span>
          )}
          {domain && isHttpUrl(group.website) && (
            <a className="cr-g-site focus-inset" href={group.website} target="_blank" rel="noopener">
              {domain}
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </p>
      )}
      <span className="cr-g-right">
        {/* A group matched with no office of its own here (a place label,
            context offices only) says no counts; its muted line explains it. */}
        {n > 0 && (
          <span data-band-counts>
            <b>{n}</b> {noun}
            {showTaking && <>, <b>{counts.taking}</b> taking new patients</>}
          </span>
        )}
        {check && (
          <span className="cr-g-ck" data-group-checked>
            <Seal kind="off" />
            {oldestWords(check)}
          </span>
        )}
        {group && entry && (
          /* Group details and its pencil keep together: a
             box of no layout of its own at a desk (compact.css
             `display: contents`), one unbroken pair on a phone, so the pencil
             never wraps to a line alone. */
          <span className="cr-g-acts">
            {/* The space sits outside the hidden span: an accessible name is
                built from its parts trimmed. The arrow trails the words, as
                the v3 mock-up's "Group details →" does (compact.css
                `.cr-g-link::after`, so a screen reader never reads it). */}
            <Link className="cr-g-link cr-g-arrow focus-inset" to={`/directory/group/${group.id}`}>
              Group details{' '}<span className="sr-only">for {group.name}</span>
            </Link>
            {/* The pencil alone, so the band stays one
                line; its name (and title) still count the offices. */}
            <SuggestNodeChange
              className="focus-inset"
              look="band"
              iconOnly
              count={n}
              build={() => groupScope(entry, searched, facts)}
            />
          </span>
        )}
      </span>
    </div>
  )
})
