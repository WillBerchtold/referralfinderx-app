import { memo, useRef } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import DirGlyph from '../../directory/DirGlyph'
import { SpecialtyLine } from '../../directory/RecordParts'
import { isCardOpenClick } from '../../../lib/cardClick'
import { peopleWorkHere } from '../../../lib/directory'
import type { CompactOffice } from '../../../lib/compactResults'
import { AgesChipView, CheckedCell, ClosingNoteLine, FaceControl, NpFact, NumberCell, PlanFacts, SealCell, SpanishWord, SpecialistNoteLine } from './faceParts'
import { faceSpecialties, specialtyTitle } from './rowFacts'
import { specialistNotes, useSpecialistNoteLookup } from '../specialistReferred'
import { useRevealOnOpen } from './reveal'
import { usePhoneFace } from './phoneFace'
import PhoneOfficeCard from './PhoneOfficeCard'

export interface OfficeFaceProps {
  office: CompactOffice
  /** data-open on the root, aria-expanded="true", the details wrapper shown. */
  open: boolean
  /** Called with office.id by the Details control, and by a plain click anywhere else on the face
   *  (isCardOpenClick), never by a click inside the open block (.cr-odet). Stable (the list's). */
  onToggle: (id: number) => void
  /** The list's copy handler; value = the shown number. Stable. It may
   *  answer whether the copy landed (false: the toast said why), so the
   *  face's "Copied" stamp presses only on a copy that did. */
  onCopy: (label: 'Phone' | 'Fax', value: string) => void | Promise<boolean>
  /** The open block's CONTENT (OfficeDetails), built by the list on first open and kept after; null before.
   *  The face renders it inside its own div.cr-odet wrapper. The face never imports OfficeDetails. */
  details: ReactNode | null
  /** Every office: this office's record is the one docked beside the list. */
  selected?: boolean
  /** The plans the search names: the row's Insurance column, or a card's facts, answer for them. */
  plans?: readonly string[]
}

/**
 * One office as a Cards face (design standard "Cards": index-card dense,
 * with leaders to fax and phone; the design's `.oc`): the name in full, then its specialty before its town on
 * one line (the town and street give way first), the bold fax first on its
 * dotted leader -- one press copies it -- then the phone, then the facts as
 * marks and words (new patients, the ages badge in its short form, Spanish);
 * no pill but the tags'. The foot says when it was last checked, who works
 * there and opens the details.
 */
export default memo(function OfficeCard(props: OfficeFaceProps) {
  /* A phone's results (Search's phone layout) draw the phone design's `.pc`
     row instead. */
  return usePhoneFace() ? <PhoneOfficeCard {...props} /> : <DeskOfficeCard {...props} />
})

function DeskOfficeCard(props: OfficeFaceProps) {
  const { office, open, onToggle, onCopy, details, selected, plans } = props
  const headingId = `cr-o${office.id}-h`
  const detailsId = `cr-o${office.id}-d`
  const root = useRef<HTMLDivElement>(null)
  useRevealOnOpen(root, open)
  const onRootClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!isCardOpenClick(e)) return
    if ((e.target as Element).closest('.cr-odet')) return
    onToggle(office.id)
  }
  // Every office shows its specialty, one name or
  // several, whatever the filters -- a held office (no list) with its own
  // specialty text too (CompactOffice.specialties) -- before its town.
  const specList = faceSpecialties(office)
  // A card's specialty line
  // keeps its one line, and "Usually referred by a specialist (...)" is its
  // own muted line under it (SpecialistNoteLine), as on the List row; also
  // in the hover words and read out after the names.
  const specNotes = specialistNotes(specList, useSpecialistNoteLookup()).map((n) => n.note)
  const sptTitle = [specList.length ? specialtyTitle(specList) : '', ...specNotes, office.cardWhere].filter(Boolean).join(' · ')
  return (
    <div
      ref={root}
      className="cr-ocard"
      role="listitem"
      data-office-card={office.id}
      data-tour="office-card"
      data-open={open ? '' : undefined}
      data-selected={selected ? '' : undefined}
      onClick={onRootClick}
    >
      <div className="cr-ctop">
        <h3 id={headingId} className="cr-k-name tracking-normal [text-wrap-style:auto] wrap-break-word" title={office.label}>
          <Link
            to={`/offices/${office.id}`}
            className={selected ? 'focus-inset text-inherit hover:underline underline' : 'focus-inset text-inherit hover:underline'}
            data-tour="office-open"
            aria-current={selected ? 'true' : undefined}
          >
            {office.label}
            {office.town ? <span className="sr-only">, {office.town}</span> : null}
          </Link>
        </h3>
        {(specList.length > 0 || office.cardWhere) && (
          <span className="cr-k-spt" title={sptTitle || undefined}>
            {specList.length > 0 && (
              <span className="cr-k-spec">
                <SpecialtyLine list={specList} />
                {specNotes.length > 0 && <span className="sr-only">, {specNotes.join(', ')}</span>}
              </span>
            )}
            {office.cardWhere && <span className="cr-k-where">{office.cardWhere}</span>}
          </span>
        )}
        {/* A grid row of its own in the card's top block: the card grows by
            the line, so nothing is clipped. */}
        <SpecialistNoteLine notes={specNotes} className="-mt-0.5" />
        {/* "Closing 15 Nov", a line of its own, as the specialist note is. */}
        <ClosingNoteLine day={office.closingOn} className="-mt-0.5" />
        <div className="cr-k-lines">
          {/* On a phone (compact.css, `cr-res` 599 and under) these two are
              the card's two big targets side by side (design standard
              "Phone first impression" step 5): Fax, tap
              to copy, and Call. "Copied" presses over the hint's words. */}
          <NumberCell kind="Fax" keyWord="Fax" value={office.fax} onCopy={onCopy} pressCopies leader className="cr-k-fx" tapKey={<><DirGlyph name="fax" /><span>Fax<span className="cr-kt-h"> · tap to copy</span></span></>} />
          <NumberCell kind="Phone" keyWord="Phone" value={office.phone} href={office.phoneHref} onCopy={onCopy} leader className="cr-k-ph" tapKey={<><DirGlyph name="phone" />Call</>} />
        </div>
        <p className="cr-k-facts">
          <span className="cr-k-np"><span className="sr-only">New patients: </span><NpFact np={office.np} /></span>
          {office.ages ? <span className="cr-k-age"><span className="sr-only">Ages: </span><AgesChipView chip={office.ages} layout="cards" /></span> : null}
          {office.spanish ? <SpanishWord /> : null}
          <PlanFacts office={office} plans={plans} />
        </p>
        <div className="cr-k-foot">
          {/* Last checked: the seal its last check earned and the day. */}
          <span className="cr-k-ck">
            <SealCell office={office} />
            <CheckedCell office={office} full />
          </span>
          {office.faces.length > 0 ? (
            <span className="cr-faces" aria-hidden="true">
              {office.faces.slice(0, 3).map((f) => <span key={f.id} className="avatar">{f.initials}</span>)}
            </span>
          ) : null}
          {/* No count before a read, and a count of 0 shows nothing. */}
          {office.peopleCount ? <span className="cr-ppl-n">{peopleWorkHere(office.peopleCount)}</span> : null}
          <FaceControl
            className="cr-more focus-inset"
            expanded={open}
            controls={detailsId}
            onActivate={() => onToggle(office.id)}
          >
            <span className="cr-lbl-show">Details</span>
            <span className="cr-lbl-hide">Hide</span>
            <span className="sr-only">, {office.label}</span>
            <DirGlyph name="chev" />
          </FaceControl>
        </div>
      </div>
      {/* Always drawn, so the control's aria-controls points at an element;
          empty and hidden until the first open builds its content. */}
      <div className="cr-odet" id={detailsId} role="region" aria-labelledby={headingId} hidden={!open || details === null}>
        {details}
      </div>
    </div>
  )
}
