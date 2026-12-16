import { Fragment, useSyncExternalStore } from 'react'
import type { Office } from '../lib/types'
import { namesLine, specialtyList } from '../lib/specialtyNames'
import StatusPill from '../ui/StatusPill'
import VerificationStamp from '../ui/VerificationStamp'
import { verificationPill } from '../lib/staleness'
import { regionUnlessTown } from '../lib/directory'
import { checkReplaces, pressFor, recordCheckOf, subscribeRecordChecks } from '../lib/recordChecks'

/**
 * What a provider record calls itself.
 *
 * One component, two hosts. Docked beside the results -- and on the standalone
 * /offices/:id page -- the record prints its own header. Inside the drawer the
 * drawer's chrome band prints it instead, because a second title under a
 * sticky one is the same name twice; there the pieces go in through the
 * drawer's `badge` and `subtitle` slots. Both read from here so the two can
 * never drift into describing one record two ways.
 */

/**
 * `Oncology · Breast Health · Caledonia, Racine` -- what this practice does and
 * where it is, in one line under the name. Empty parts drop out rather than
 * leaving a dangling separator, and the county follows the town behind a
 * comma because it qualifies it rather than standing beside it. A county
 * that only repeats the town ("Waukesha, Waukesha") is dropped.
 */
/** The two halves of the line under the name: what the office does, and
 *  where it is. RecordHeader sets the first in ink (`.sp`). */
function metaParts(office: Office): { doing: string; place: string } {
  const place = [office.location, regionUnlessTown(office.location, office.region)].filter(Boolean).join(', ')
  const list = specialtyList(office)
  // From two names the line names the list, as drawn ("Hematology ·
  // Oncology") — the subspecialty keeps its own row below. One name reads
  // beside its subspecialty; a held
  // office (no list) is unchanged by construction.
  const doing = list.length >= 2
    ? namesLine(list)
    : [office.specialty, office.subspecialty].filter(Boolean).join(' · ')
  return { doing, place }
}

// oxlint-disable-next-line react/only-export-components -- a plain function, not a component; the drawer needs the line as a string for its subtitle slot
export function recordMetaLine(office: Office): string {
  const { doing, place } = metaParts(office)
  return [doing, place].filter(Boolean).join(' · ')
}

/** The office as its head should say it: a head drawn from the copy a Mark
 *  verified has just replaced (Search's drawer keeps its own) says the new
 *  check at once (lib/recordChecks), with the seal pressed. */
function useCheckedOffice(office: Office): { office: Office; press: number } {
  const check = useSyncExternalStore(subscribeRecordChecks, () => recordCheckOf(office.id))
  const press = pressFor(check, office.verified_at)
  if (!checkReplaces(check, office.verified_at)) return { office, press }
  return {
    office: { ...office, verified_at: check.verified_at, verified_by: check.verified_by },
    press,
  }
}

/**
 * What stands with the name, as the record head draws it (`.pn-head`,
 * `.p-ver`):
 *
 * - The seal line, first, on its own line above the name: the seal the last
 *   check earned and its sentence, 14 muted with the date in bold ink --
 *   "Verified 16 Sep 2026 by the ReferralFinderX data hygiene engine" under
 *   the rosette, "Checked 14 Oct 2026 by your team: Lena Hartlowe" under the
 *   ink team tick (never green: "Verified" is the engine's word alone), or
 *   "Not yet verified" beside the empty outline. It is the first child of the
 *   name's own wrapping row (`order-first`, the whole line wide), so it sits
 *   above the name in both hosts: RecordHeader, and the drawer's head, where
 *   these marks go in through its `badge` slot. After Mark verified the team
 *   tick is pressed into it once.
 * - Beside the name, one word only when the check is old: Reconfirm or
 *   Unconfirmed (the word carries the tier). A record checked in the last 90
 *   days needs no word: the line above already says when, and by whom.
 * - Closed, when the office has closed.
 */
export function RecordPills({ office: given }: { office: Office }) {
  const { office, press } = useCheckedOffice(given)
  const pill = verificationPill(office.verified_at, office.verified_by)
  const oldCheck = pill && pill.intent !== 'accepted' ? pill : null
  return (
    <>
      {/* The tour's freshness callout lands on the seal line. */}
      <span
        className="order-first min-w-0 basis-full text-[length:var(--fs-14)] text-[var(--ds-color-muted)]"
        data-callout="freshness"
        data-record-seal
      >
        <VerificationStamp
          key={press}
          variant="long"
          verifiedAt={office.verified_at}
          verifiedBy={office.verified_by}
          pressed={press > 0}
        />
      </span>
      {oldCheck && <StatusPill intent={oldCheck.intent} size="record">{oldCheck.word}</StatusPill>}
      {office.is_closed && <StatusPill intent="declined" size="record">Closed</StatusPill>}
    </>
  )
}

export default function RecordHeader({ office, level = 2, notes = [] }: {
  office: Office
  /**
   * Quiet lines under the specialty line, inside the head (above its green
   * rule), in the line's own muted secondary style, such as "Usually
   * referred by a specialist (...)". The host
   * reads them; none by default.
   */
  notes?: readonly string[]
  /**
   * The name's heading level (the page-title contract, pageTitle.ts): 1 on
   * the record's own page (`/offices/:id`), where the shell draws no title,
   * so the name is the page's one h1; 2 wherever a page title stands above
   * it. The host passes it; the record renders its name at the level given.
   */
  level?: 1 | 2
}) {
  const meta = recordMetaLine(office)
  // How many of the line's parts say what the office does: those read in
  // ink, the place after them in the muted ink (`.p-sub`).
  const doingParts = metaParts(office).doing.split(' · ').filter(Boolean).length
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    /* The standard's record head (`.pn-head`): the seal line first, then
       the name large with its marks beside it, what it does and where under
       it, and the 2 px green rule under the whole head. No kicker over the
       name: the record is the page pulled from its tab, and the name says
       what it is. The card pull lands here (`data-record-head`). */
    <div className="min-w-0 border-b-[length:var(--ds-line-rule)] border-[var(--ds-color-accent)] pb-4" data-record-head>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* The name wraps rather than being cut short with an ellipsis. */}
        <Heading className="min-w-0 text-[length:var(--fs-26)] font-bold leading-[var(--ds-type-lh-snug)] tracking-[var(--ds-type-track-title)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere] max-[47.5rem]:text-[length:var(--fs-22)]">
          {office.provider_name}
        </Heading>
        <RecordPills office={office} />
      </div>
      {/* Pretty: a line that wraps never leaves one word (the county) alone
          on its last line. Each part is one unbroken piece
          (inline-block), so the line breaks only between parts: never
          "Orthopedic / Rehab". The dot goes with the fact after it, as its
          lead, so no line ends on a dot; every part
          carries the same lead and the line is pulled that far left inside a
          box that clips sideways, so the lead of whichever part starts a
          line is cut away and no line starts on a dot either (the tickets'
          MetaItem does the same). A part wider than the whole line still
          wraps inside its own width (max-w-full) rather than running past
          the box. */}
      {meta && (
        <p className="mt-1 overflow-x-clip text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          <span className="-ml-[0.55em] block [text-wrap:pretty]" data-record-meta="">
            {meta.split(' · ').map((part, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <span className={`inline-block max-w-full ${i < doingParts ? 'font-medium text-[var(--ds-color-ink)]' : ''}`}>
                  <span className="inline-block w-[0.55em] font-normal text-[var(--ds-color-muted)]" aria-hidden="true" data-sep="">·</span>
                  {part}
                </span>
              </Fragment>
            ))}
          </span>
        </p>
      )}
      {notes.length > 0 && (
        <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)] gap-0.5 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]" data-specialist-notes="">
          {notes.map((line) => <p key={line} data-specialist-note="">{line}</p>)}
        </div>
      )}
    </div>
  )
}
