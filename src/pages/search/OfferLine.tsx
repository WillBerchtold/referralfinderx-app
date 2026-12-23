import type { PhraseFilters } from '../../lib/phrase'
import type { NameOffer } from './nameOffer'

/** The words of an offer, each choice a button. A press leaves the name box focused, so the line under it is still there for the click. */
export default function OfferLine({ offer, onPick }: { offer: NameOffer; onPick: (filters: PhraseFilters) => void }) {
  return offer.line.map((part) => typeof part === 'string' ? part
    : <button key={part.label} type="button" className="cr-addlink" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(part.filters)}>{part.label}</button>)
}
