/**
 * A name too long for its box is cut at the last WHOLE word that fits, with an
 * ellipsis after it ("Physical Medicine…", "Eating…"), never mid-word
 * ("Rehabili…"): a clean short form reads better. The full text stays in the
 * element's title / screen-reader text.
 *
 * The name is drawn as one `[data-w]` span per word (`ui/WholeWords`). This
 * hides words from the end (`data-gone`) and marks the last one shown
 * (`data-last`, which draws the ellipsis) until the line fits. A single word
 * that is itself too long keeps the plain CSS ellipsis. React does not manage
 * these two attributes, so its renders leave them alone.
 */
/** A cut never ends on a joining word ("Physical Medicine and…"). */
const JOINING = new Set(['and', 'of', 'the', 'for', 'in', 'to', 'with', '&', '·', '-', '–'])

export function fitWholeWords(el: HTMLElement) {
  const words = [...el.querySelectorAll<HTMLElement>(':scope > [data-w]')]
  for (const w of words) {
    w.removeAttribute('data-gone')
    w.removeAttribute('data-last')
  }
  const over = () => el.scrollWidth > el.clientWidth + 0.5
  if (words.length < 2 || !over()) return
  for (let keep = words.length - 1; keep >= 1; keep--) {
    if (keep > 1 && JOINING.has((words[keep - 1].textContent ?? '').toLowerCase())) continue
    words.forEach((w, i) => {
      w.toggleAttribute('data-gone', i >= keep)
      w.toggleAttribute('data-last', i === keep - 1)
    })
    if (!over()) return
  }
}
