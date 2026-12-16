/**
 * The sentence a sighted reader sees in `el`: its text with tooltips
 * (`[role=tooltip]`) and screen-reader-only text (`.sr-only`) removed, so a
 * stamp reads "Verified 12 Sep by Dana Whitmore".
 *
 * With `{ withSr: true }` the screen-reader text stays in: the sentence a
 * screen reader reads.
 */
export function sentenceOf(el: Element, { withSr = false }: { withSr?: boolean } = {}): string {
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll(withSr ? '[role="tooltip"]' : '[role="tooltip"], .sr-only').forEach((n) => n.remove())
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}
