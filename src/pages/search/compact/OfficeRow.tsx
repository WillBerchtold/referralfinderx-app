import { memo, useRef } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { Link } from 'react-router-dom'
import DirGlyph from '../../directory/DirGlyph'
import { isCardOpenClick } from '../../../lib/cardClick'
import type { OfficeFaceProps } from './OfficeCard'
import {
  AgesCell, CheckedCell, ClosingNoteLine, FaceControl, InsFact, NpFact, NumberCell, SealCell, SpanishFact, SpecPlace, TagShapes, TagsCell,
} from './faceParts'
import { useNameFit } from './nameFit'
import { faceSpecialties } from './rowFacts'
import { useRevealOnOpen } from './reveal'

const NO_PLANS: readonly string[] = []

/**
 * One office as a Referral desk row (design standard "Row"):
 * the seal of its last check, then the name in full, its specialty and its
 * town with the dotted leader running to the bold fax, then the phone, new
 * patients, ages, insurance, Spanish and Last checked, each where the width
 * allows (compact.css: the columns follow the results' own width; 1024 and
 * the phone take two and three lines). The specialty is on every row, before
 * the town; the town shortens first (nameFit.ts). The Details control
 * at the row's end opens the office in place; the name opens its record.
 */
export default memo(function OfficeRow(props: OfficeFaceProps) {
  const { office, open, onToggle, onCopy, details, selected, plans = NO_PLANS } = props
  const headingId = `cr-o${office.id}-h`
  const detailsId = `cr-o${office.id}-d`
  const root = useRef<HTMLDivElement>(null)
  const nameCell = useRef<HTMLSpanElement>(null)
  useRevealOnOpen(root, open)
  useNameFit(nameCell, `${office.label}|${office.rowPlace}|${office.specialties.length}|${office.tagNames.length}`)
  const onRootClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!isCardOpenClick(e)) return
    if ((e.target as Element).closest('.cr-odet')) return
    onToggle(office.id)
  }
  return (
    <div
      ref={root}
      className="cr-orow"
      role="listitem"
      data-office-card={office.id}
      data-tour="office-card"
      data-open={open ? '' : undefined}
      data-selected={selected ? '' : undefined}
      onClick={onRootClick}
    >
      <div className="cr-oline">
        <SealCell office={office} />
        {/* The specialist note (SpecialistNoteLine) is the cell's
            own last line: a cell that carries one may wrap, so the note
            takes the line under the name whatever the fit. */}
        <span ref={nameCell} className="cr-c-namebox has-[[data-specialist-note]]:flex-wrap has-[[data-closing-note]]:flex-wrap">
          <h3 id={headingId} className="cr-c-name tracking-normal" title={office.label}>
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
          {/* The specialty, the town and the tag shapes travel together:
              when the line runs out they move as one
              after the name's last line, so a long name takes two lines. */}
          <span className="cr-c-tail">
            <SpecPlace specialties={faceSpecialties(office)} place={office.rowPlace} />
            <TagShapes names={office.tagNames} />
          </span>
          <span className="cr-lead" aria-hidden="true" />
          {/* "Closing 15 Nov", its own last line in the
              cell, as the specialist note is: out of nameFit's count, never the name's room. */}
          <ClosingNoteLine day={office.closingOn} className="order-last basis-full" />
        </span>
        <TagsCell names={office.tagNames} />
        <NumberCell kind="Fax" value={office.fax} onCopy={onCopy} className="cr-c-fx" pressCopies />
        {/* The phone's copy button shows on the row's hover or focus at a
            desk, so the column keeps to the number. */}
        <NumberCell kind="Phone" value={office.phone} href={office.phoneHref} onCopy={onCopy} className="cr-c-ph" />
        <span className="cr-c-np"><span className="sr-only">New patients: </span><NpFact np={office.np} /></span>
        {/* Ages, Insurance and Last checked: their own columns at a desk,
            one muted second line at 1024 and on a phone (compact.css
            `.cr-c-more`); one copy of each, never two. */}
        <span className="cr-c-more">
          {/* The ages' short form, whole ("18+", "No children"), its sentence
              in the title; "Not recorded" where the office has none on
              file. */}
          <AgesCell office={office} />
          <InsFact office={office} plans={plans} />
          <SpanishFact answer={office.spanishAnswer} office={office} />
          <CheckedCell office={office} />
        </span>
        {/* No People column: the office's people are
            in its open details. */}
        <FaceControl
          className="cr-c-tw focus-inset"
          expanded={open}
          controls={detailsId}
          label={`Details, ${office.label}`}
          onActivate={() => onToggle(office.id)}
        >
          <DirGlyph name="chev" className="cr-tw cr-row" />
        </FaceControl>
      </div>
      {/* Always drawn, so the control's aria-controls points at an element;
          empty and hidden until the first open builds its content. */}
      <div className="cr-odet" id={detailsId} role="region" aria-labelledby={headingId} hidden={!open || details === null}>
        {details}
      </div>
    </div>
  )
})
