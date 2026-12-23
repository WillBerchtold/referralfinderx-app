import { memo, useId, type JSX } from 'react'
import { Link } from 'react-router-dom'
import DirGlyph from '../../directory/DirGlyph'
import { SpecialtyLine } from '../../directory/RecordParts'
import { reducedMotion } from '../../../ui/motion'
import { AgesChipView, ClosingNoteLine, closingWords, FaceControl, NpFact, PlanFacts, SealCell, SpanishWord, SpecialistNoteLine } from './faceParts'
import { useStamp } from './useStamp'
import type { OfficeFaceProps } from './OfficeCard'
import { faceSpecialties, specialtyTitle } from './rowFacts'
import { specialistNotes, useSpecialistNoteLookup } from '../specialistReferred'
import { KIND_CLASS, kindOf, useTagKinds } from './tagKinds'

/**
 * One office on a phone (design standard "Phone first impression"; the
 * phone design's `.pc`, value for value in compact.css `.cr-pc`): an unboxed row on a hairline,
 * not a boxed card. Its face is one link to the record -- the seal before
 * the name, the specialty before the town, then the facts (new patients,
 * the ages, Spanish, the searched plans) -- so the whole face is the target, 44 and more. Then
 * the office's tags as chips, and its two big targets side by side,
 * indented under the name: "Fax · tap to copy" (the number, one press
 * copies it, "Copied" presses onto the box) and "Call". A number not on
 * file keeps its plain key over "Not recorded", with no target. No foot:
 * the seal says when it was checked, and the record holds the rest.
 */
export default memo(function PhoneOfficeCard(props: OfficeFaceProps): JSX.Element {
  const { office, onCopy, selected, plans } = props
  const headingId = useId()
  const specList = faceSpecialties(office)
  // The specialty line keeps
  // its words, and "Usually referred by a specialist (...)" is its own muted
  // line under it (SpecialistNoteLine), as on the desk; also in the hover
  // words and read out after the names.
  const specNotes = specialistNotes(specList, useSpecialistNoteLookup()).map((n) => n.note)
  const sptTitle = [specList.length ? specialtyTitle(specList) : '', ...specNotes, office.cardWhere].filter(Boolean).join(' · ')
  return (
    <div
      className="cr-pc"
      role="listitem"
      data-office-card={office.id}
      data-tour="office-card"
      data-selected={selected ? '' : undefined}
    >
      <Link
        to={`/offices/${office.id}`}
        className="cr-pc-a focus-inset"
        data-tour="office-open"
        aria-labelledby={headingId}
        aria-current={selected ? 'true' : undefined}
      >
        <SealCell office={office} />
        <h3 id={headingId} className="cr-pc-nm" title={office.label}>
          {office.label}
          {office.town ? <span className="sr-only">, {office.town}</span> : null}
          {office.closingOn ? <span className="sr-only">, {closingWords(office.closingOn)}</span> : null}
        </h3>
        {(specList.length > 0 || office.cardWhere) && (
          <span className="cr-pc-spt" title={sptTitle || undefined}>
            {specList.length > 0 && (
              <span className="cr-pc-sp">
                <SpecialtyLine list={specList} />
                {specNotes.length > 0 && <span className="sr-only">, {specNotes.join(', ')}</span>}
              </span>
            )}
            {office.cardWhere && <span className="cr-pc-where">{office.cardWhere}</span>}
          </span>
        )}
        {/* Under the subtitle, in the name's column (the face's grid). */}
        <SpecialistNoteLine notes={specNotes} className="col-start-2" />
        {/* "Closing 15 Nov", its own line under the subtitle;
            read out with the name above, since the link is named by it. */}
        <ClosingNoteLine day={office.closingOn} className="col-start-2" readOut={false} />
        <span className="cr-k-facts cr-pc-f">
          <span className="cr-k-np"><span className="sr-only">New patients: </span><NpFact np={office.np} /></span>
          {office.ages ? <span className="cr-k-age"><span className="sr-only">Ages: </span><AgesChipView chip={office.ages} layout="cards" /></span> : null}
          {office.spanish ? <SpanishWord /> : null}
          <PlanFacts office={office} plans={plans} />
        </span>
      </Link>
      <PhoneTags names={office.tagNames} />
      <div className="cr-pc-t">
        <FaxTap value={office.fax} onCopy={onCopy} />
        <CallTap value={office.phone} href={office.phoneHref} />
      </div>
    </div>
  )
})

/** The office's tags as small chips in their kinds' shapes. */
function PhoneTags({ names }: { names: readonly string[] }): JSX.Element | null {
  const kinds = useTagKinds()
  if (names.length === 0) return null
  return (
    <p className="cr-pc-tags">
      <span className="sr-only">Tags: </span>
      {names.map((n, i) => {
        const k = kindOf(kinds, n)
        return (
          <span key={n} className={`tag sm ${k ? KIND_CLASS[k] : 'k-none'}`}>
            <span className="shape" aria-hidden="true" />
            <span className="t">{n}</span>
            {i < names.length - 1 ? <span className="sr-only">, </span> : null}
          </span>
        )
      })}
    </p>
  )
}

/** The fax box: wholly its copy control; "Copied" presses onto its top edge. */
function FaxTap({ value, onCopy }: { value: string; onCopy: OfficeFaceProps['onCopy'] }): JSX.Element {
  const [stamp, pressStamp] = useStamp()
  if (!value) return <NoNumber word="Fax" />
  const copy = () => {
    // The stamp presses only on a copy that landed (the list's handler
    // answers false when it did not; its toast says why).
    void Promise.resolve(onCopy('Fax', value)).then((ok) => { if (ok !== false) pressStamp() })
  }
  return (
    <FaceControl
      className="cr-tap cr-tap-fx focus-inset"
      title="Copy fax"
      label={`Copy fax ${value}`}
      onActivate={copy}
    >
      <span className="cr-tap-k" aria-hidden="true">
        <DirGlyph name="fax" />
        <span>Fax<span className="cr-kt-h"> · tap to copy</span></span>
      </span>
      <span className="cr-tap-v" aria-hidden="true">{value}</span>
      {stamp > 0 && (
        <span key={stamp} className={reducedMotion() ? 'cr-stamp cr-still' : 'cr-stamp'} aria-hidden="true">Copied</span>
      )}
    </FaceControl>
  )
}

/** The phone box: wholly its call link ("Call 262-555-0120"). */
function CallTap({ value, href }: { value: string; href?: string }): JSX.Element {
  if (!value || !href) return value ? <PlainNumber word="Phone" value={value} /> : <NoNumber word="Phone" />
  return (
    <a className="cr-tap cr-tap-call focus-inset" href={href} aria-label={`Call ${value}`}>
      <span className="cr-tap-k" aria-hidden="true">
        <DirGlyph name="phone" />
        Call
      </span>
      <span className="cr-tap-v" aria-hidden="true">{value}</span>
    </a>
  )
}

/** A number with no way to dial it: its key over the number, no target. */
function PlainNumber({ word, value }: { word: string; value: string }): JSX.Element {
  return (
    <span className="cr-tap cr-tap-off">
      <span className="cr-tap-k">{word}</span>
      <span className="cr-tap-v">{value}</span>
    </span>
  )
}

/** No number on file: the plain key over "Not recorded", no target. */
function NoNumber({ word }: { word: string }): JSX.Element {
  return (
    <span className="cr-tap cr-tap-off">
      <span className="cr-tap-k">{word}</span>
      <span className="cr-tap-v cr-v-none">Not recorded</span>
    </span>
  )
}
