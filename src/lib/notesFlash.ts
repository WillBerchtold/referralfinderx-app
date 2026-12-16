/**
 * The words "Add to the notes" appended are marked
 * for about 3 s in the office's Notes box -- a green highlight behind the
 * added words and nothing else. It never moves focus, never scrolls the
 * page and never selects text, so the next key typed cannot erase the words.
 *
 * The mark is a see-through layer laid over the box: same font, padding and
 * wrapping, transparent text, and a tinted `<mark>` around the added range.
 * The box itself is untouched. The layer belongs to no label and no list, and
 * is hidden from screen readers (the confirmation line says it in words).
 */
export const NOTES_MARK_MS = 3000

const COPIED = [
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'letterSpacing', 'lineHeight',
  'textTransform', 'textIndent', 'wordSpacing', 'tabSize', 'textAlign',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
] as const

const layers = new WeakMap<HTMLTextAreaElement, () => void>()

/** Marks the last place `words` appear in the box. Call it after React has
 *  written the new notes (an effect), never in the click handler itself. */
export function flashNotesWords(boxId: string, words: string) {
  const box = document.getElementById(boxId)
  if (!(box instanceof HTMLTextAreaElement) || !words) return
  const at = box.value.toLowerCase().lastIndexOf(words.toLowerCase())
  if (at < 0) return
  layers.get(box)?.()

  // Not inside the label (its text would join the box's name).
  const host = box.closest('label')?.parentElement ?? box.parentElement
  if (!host) return
  const hostStyle = getComputedStyle(host)
  const hadPosition = hostStyle.position !== 'static'
  if (!hadPosition) host.style.position = 'relative'

  const layer = document.createElement('div')
  layer.className = 'notes-mark'
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('data-notes-mark', '')
  const cs = getComputedStyle(box)
  for (const key of COPIED) layer.style[key] = cs[key]
  const b = box.getBoundingClientRect()
  const h = host.getBoundingClientRect()
  // A scrollbar narrows the box's text column; the layer wraps the same way.
  const bar = Math.max(0, box.offsetWidth - box.clientWidth - parseFloat(cs.borderLeftWidth || '0') - parseFloat(cs.borderRightWidth || '0'))
  layer.style.left = `${b.left - h.left - host.clientLeft + host.scrollLeft}px`
  layer.style.top = `${b.top - h.top - host.clientTop + host.scrollTop}px`
  layer.style.width = `${b.width}px`
  layer.style.height = `${b.height}px`
  if (bar) layer.style.paddingRight = `${parseFloat(cs.paddingRight || '0') + bar}px`
  const mark = document.createElement('mark')
  mark.textContent = box.value.slice(at, at + words.length)
  layer.append(
    document.createTextNode(box.value.slice(0, at)),
    mark,
    document.createTextNode(box.value.slice(at + words.length)),
  )
  host.append(layer)
  layer.scrollTop = box.scrollTop

  const sync = () => { layer.scrollTop = box.scrollTop }
  let done = false
  const stop = () => {
    if (done) return
    done = true
    window.clearTimeout(timer)
    box.removeEventListener('input', stop)
    box.removeEventListener('scroll', sync)
    layer.remove()
    if (!hadPosition) host.style.position = ''
    if (layers.get(box) === stop) layers.delete(box)
  }
  // The words moved on (typed over, text changed): the mark would sit wrong.
  box.addEventListener('input', stop)
  box.addEventListener('scroll', sync)
  const timer = window.setTimeout(stop, NOTES_MARK_MS)
  layers.set(box, stop)
}
