export interface XY { x: number; y: number }

/**
 * Where a shared building's list opens: above or below its marker, on the
 * side with more room, kept off the map's foot (the scale and the credit)
 * and no taller than 60 percent of the map; past that it scrolls.
 */
export function popPlace(at: XY, width: number, height: number, foot = 30, inset = 0) {
  const gap = 22, half = Math.min(160, (width - 20) / 2)
  const above = at.y - gap - 8, below = height - foot - at.y - gap
  const down = below >= above
  const right = width - half - (width > 600 ? 70 : 10)
  // `inset`: the width the results panel covers on the map's left. The card
  // keeps clear of it where the map has room beside it.
  const leftmost = inset && inset + half + 10 <= right ? inset + half + 10 : half + 10
  return {
    left: Math.round(Math.max(leftmost, Math.min(at.x, right))),
    top: Math.round(down ? at.y + gap : at.y - gap),
    below: down,
    maxHeight: Math.floor(Math.max(0, Math.min(height * .6, down ? below : above))),
  }
}

/**
 * Where the hover card goes: above or below its marker as popPlace says,
 * on the other side if only that one holds the card, and beside the marker
 * when neither does (a short map, as in a small frame), so the card always
 * stays inside the map. `need` is the card's height, `wide` its width.
 */
export function peekPlace(at: XY, width: number, height: number, foot = 30, inset = 0, need = 112, wide = 300) {
  const place = popPlace(at, width, height, foot, inset)
  const gap = 22
  const above = at.y - gap - 8, below = height - foot - at.y - gap
  if ((place.below ? below : above) >= need) return { left: place.left, top: place.top, side: place.below ? 'below' : 'above' } as const
  if ((place.below ? above : below) >= need) return { left: place.left, top: Math.round(place.below ? at.y - gap : at.y + gap), side: place.below ? 'above' : 'below' } as const
  const top = Math.round(Math.max(8, Math.min(at.y - need / 2, height - foot - need)))
  const toRight = at.x + gap + wide <= width - 10 || at.x - gap - wide < Math.max(10, inset + 10)
  return { left: Math.round(toRight ? at.x + gap : at.x - gap), top, side: toRight ? 'right' : 'left' } as const
}
