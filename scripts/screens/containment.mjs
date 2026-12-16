/**
 * The containment check (dev-only, not shipped).
 *
 * Why it exists: every check we had measured only whether the PAGE scrolled
 * sideways. A button 13-60 px past its panel, or cut off by `main`'s
 * overflow-x hidden, passed all of them and was found by eye. This measures
 * every box instead.
 *
 * One page-side function, `containment`, used two ways:
 *   - layout-check.mjs passes it to puppeteer's page.evaluate (same page load
 *     as `measure`), over every routes.json route;
 *   - ui-check.mjs (CI) has no puppeteer: it sends `containmentExpression()`
 *     over the DevTools protocol (Runtime.evaluate).
 * So the function closes over nothing in this module: everything it needs is
 * declared inside it, and it survives `Function.prototype.toString`.
 *
 * Rules (each a FAIL unless marked):
 *   CR1 hidden-overflow  a box whose overflow-x is hidden or clip (`main`
 *       included) with scrollWidth > clientWidth + 0.5, and an element of
 *       its content lies past its right edge. Exempt: what lies past is only
 *       aria-hidden decoration, .sr-only, MetaLine's leading dot (the
 *       `-ml-[1.4375rem]` row inside `overflow-x-clip`), or the box carries
 *       `data-clip-ok`.
 *   CR2 past-box  a visible element lies outside (1 px tolerance) its
 *       nearest clipping ancestor's padding box, its nearest `.panel` or
 *       `[data-box]` border box, or its flex/grid parent's content box; or a
 *       box with visible overflow has its own text running past it. Measured
 *       sideways: in this app a box grows downward with its content, and
 *       `main` scrolls up and down by design. Skipped: overlays (dialog,
 *       listbox, menu, tooltip, aria-modal), position: fixed (and the walk up
 *       stops at a fixed ancestor), .sr-only, aria-hidden, .aurora, MetaLine,
 *       [data-fixture], and the content of a box marked data-clip-ok. Two
 *       things are not an escape: an element whose own negative side margin
 *       explains how far it sits past its flex/grid row (an icon button
 *       pulled into the padding; its clipping box and panel still bound it),
 *       and inline text cut by a one-line box with "..." (CR3 rules on that
 *       box). A box inside a "..." box (an inline-block chip, a button, an
 *       icon) is not text: it is checked like any other element, and CR1
 *       reports it when it lies past the "..." box's edge (otherwise a control
 *       hidden by the "..." would be invisible to both rules).
 *   CR3 cut-text  a box with overflow-x hidden|clip whose own text runs past
 *       its edge. With text-overflow: ellipsis and the full text on hover
 *       (a `title` on the box or an ancestor up to three levels) it is
 *       `cut-text-allowed`: listed, never failed (names and reasons may stay
 *       one line with "..." when the full text shows on hover, and in the
 *       record on a phone). An aria-label alone does not count: it shows
 *       nothing on hover.
 *       Without ellipsis, or with no title: FAIL.
 *
 * Also listed, never failed (not a rule, a pointer for the reviewer):
 *   broken-word  a button, chip or status pill whose label breaks inside a
 *       word ("Mainte|nance"): it stays in its box, but its row is too
 *       narrow for it -- usually a row that should be an ActionRow.
 *
 * Each violation: { kind, el, text, px, detail }. `el` is tag#id.classes plus
 * role/aria-label/data-tour, `text` the first 60 characters it shows, `px`
 * how far past (rounded up to a tenth). The caller adds route, size, theme.
 */

export const CONTAINMENT_FAIL = ['hidden-overflow', 'past-box', 'cut-text']
/**
 * More failing violations than the cap: the rest were not listed. Always a
 * FAIL (callers add it to their failing kinds): a full list of real fails
 * must not hide the ones after it.
 */
export const CONTAINMENT_TRUNCATED = 'containment-truncated'
export const CONTAINMENT_REPORT = ['cut-text-allowed', 'broken-word', 'containment-report-truncated']

/**
 * Runs in the page. `opts.limit` caps the failing violations returned
 * (default 150) and, separately, the listed-only ones; a last entry says how
 * many of each were not listed. Only the failing kinds count toward the
 * failing cap, so a screen full of allowed "..." can never push a real
 * failure off the list.
 */
export function containment(opts) {
  const o = opts || {}
  const LIMIT = o.limit || 150
  const TOL = 1
  // declared here, not closed over: the function is sent as text over CDP
  const FAILS = new Set(['hidden-overflow', 'past-box', 'cut-text'])
  const out = []
  let fails = 0
  let reports = 0
  let dropped = 0
  let droppedReports = 0
  const push = (v) => {
    if (FAILS.has(v.kind)) {
      if (fails < LIMIT) { out.push(v); fails++ } else dropped++
    } else if (reports < LIMIT) { out.push(v); reports++ } else droppedReports++
  }

  const OVERLAY = '[role="dialog"],dialog[open],[aria-modal="true"],[role="listbox"],[role="menu"],[role="tooltip"],[data-fixture]'
  const QUIET = '.sr-only,[aria-hidden="true"],.aurora,[data-fixture]'
  const FORM_CONTROL = new Set(['TEXTAREA', 'INPUT', 'SELECT'])
  const csCache = new Map()
  const cs = (el) => { let s = csCache.get(el); if (!s) { s = getComputedStyle(el); csCache.set(el, s) } return s }
  const rectCache = new Map()
  const rect = (el) => { let r = rectCache.get(el); if (!r) { r = el.getBoundingClientRect(); rectCache.set(el, r) } return r }
  const classOf = (el) => (typeof el.className === 'string' ? el.className : (el.getAttribute && el.getAttribute('class')) || '')
  const label = (el) => {
    if (!el || el.nodeType !== 1) return String(el)
    let s = el.tagName.toLowerCase()
    if (el.id) s += '#' + el.id
    const cls = classOf(el).trim().split(/\s+/).filter(Boolean).slice(0, 4)
    if (cls.length) s += '.' + cls.join('.')
    for (const a of ['role', 'aria-label', 'data-tour', 'data-testid']) {
      const v = el.getAttribute(a)
      if (v) s += '[' + a + '="' + v.slice(0, 30) + '"]'
    }
    return s
  }
  const textStart = (el) => ((el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 60)
  const round = (n) => Math.ceil(n * 10) / 10

  const inClosedDetails = (el) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (n.tagName === 'DETAILS' && !n.open) {
        const summary = [...n.children].find((c) => c.tagName === 'SUMMARY')
        if (!summary || !summary.contains(el)) return true
      }
    }
    return false
  }
  // MetaLine (DirectoryHistory, ReviewQueue, TicketsPage): a row pulled left
  // by a negative margin inside an overflow-x: clip box, so each line's
  // leading dot is cut off on purpose.
  const isMetaInner = (el) => {
    const p = el.parentElement
    return !!p && cs(p).overflowX === 'clip' && /(^|\s)-ml-\[/.test(classOf(el))
  }
  const inMeta = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) if (isMetaInner(n)) return true
    return false
  }
  const quiet = (el) => !!el.closest(QUIET) || !!el.closest(OVERLAY) || inClosedDetails(el)
  const shown = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false
    const r = rect(el)
    return r.width > 0 && r.height > 0
  }
  const isFixed = (el) => cs(el).position === 'fixed'
  const clipsX = (el) => { const x = cs(el).overflowX; return x === 'hidden' || x === 'clip' }
  const px = (v) => parseFloat(v) || 0
  // the padding box: inside the border, scrollbar excluded
  const paddingBox = (el) => {
    const r = rect(el)
    const l = r.left + el.clientLeft
    return { l, r: l + el.clientWidth }
  }
  const contentBox = (el) => {
    const p = paddingBox(el)
    const s = cs(el)
    return { l: p.l + px(s.paddingLeft), r: p.r - px(s.paddingRight) }
  }
  const borderBox = (el) => { const r = rect(el); return { l: r.left, r: r.right } }
  // Only a `title` shows the full text on hover. An aria-label shows nothing
  // on hover (screen readers only), so it never makes a cut allowed.
  const hover = (el) => {
    let n = el
    for (let i = 0; i <= 3 && n && n !== document.body; i++, n = n.parentElement) {
      if ((n.getAttribute('title') || '').trim()) return 'title'
    }
    return null
  }
  const hasAriaLabel = (el) => {
    let n = el
    for (let i = 0; i <= 3 && n && n !== document.body; i++, n = n.parentElement) {
      if ((n.getAttribute('aria-label') || '').trim()) return true
    }
    return false
  }
  // text nodes directly in `el` or in its inline (non-box) descendants
  const ownTextRight = (el) => {
    let right = -Infinity
    let left = Infinity
    const range = document.createRange()
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) {
          if (!c.textContent.trim()) continue
          range.selectNodeContents(c)
          for (const r of range.getClientRects()) {
            if (r.width < 0.5) continue
            right = Math.max(right, r.right)
            left = Math.min(left, r.left)
          }
        } else if (c.nodeType === 1 && cs(c).display === 'inline' && !c.matches(QUIET)) {
          walk(c)
        }
      }
    }
    walk(el)
    return { left, right }
  }

  // a box between `d` and `box` that clips: that inner box decides what of `d` shows
  const clippedBetween = (d, box) => {
    for (let n = d.parentElement; n && n !== box; n = n.parentElement) if (cs(n).overflowX !== 'visible') return true
    return false
  }

  const all = [document.body, ...document.body.querySelectorAll('*')]

  // ── CR1 hidden overflow and CR3 cut text ───────────────────────────────
  for (const box of all) {
    if (FORM_CONTROL.has(box.tagName) || !clipsX(box)) continue
    if (box.closest('svg') || quiet(box) || box.hasAttribute('data-clip-ok') || !shown(box)) continue
    const over = box.scrollWidth - box.clientWidth
    if (over <= 0.5) continue
    const edge = paddingBox(box).r
    const s = cs(box)
    const own = ownTextRight(box)
    const textPast = own.right - edge
    const ellipsis = s.textOverflow === 'ellipsis' && textPast > 0.5
    if (ellipsis) {
      const how = hover(box)
      push({
        kind: how ? 'cut-text-allowed' : 'cut-text',
        el: label(box), text: textStart(box), px: round(textPast),
        detail: how
          ? 'one line with "..." and the full text on hover (' + how + ')'
          : 'cut with "..." without the full text on hover (no title within three levels'
            + (hasAriaLabel(box) ? '; an aria-label is read aloud but shows nothing on hover)' : ')'),
      })
    }
    // elements of the content past the right edge (scrollWidth only grows to the right);
    // in a "..." box only boxes count: its inline text is the cut just recorded
    const past = []
    let exemptOnly = false
    for (const d of box.querySelectorAll('*')) {
      if (d.closest('svg') && d.tagName.toLowerCase() !== 'svg') continue
      if (ellipsis && cs(d).display === 'inline' && d.tagName.toLowerCase() !== 'svg') continue
      const r = rect(d)
      if (r.width <= 0 || r.right - edge <= 0.5) continue
      if (!shown(d) || clippedBetween(d, box)) continue
      if (quiet(d) || isFixed(d)) { exemptOnly = true; continue }
      // only the topmost offender: a child carried past by its parent is the same escape
      if (past.some((p) => p.contains(d))) continue
      past.push(d)
    }
    if (past.length) {
      const worst = Math.max(...past.map((d) => rect(d).right)) - edge
      if (worst <= 0.5) continue
      push({
        kind: 'hidden-overflow', el: label(box), text: textStart(past[0]), px: round(worst),
        detail: (box.tagName === 'MAIN' ? 'cut off by main: ' : ellipsis ? 'hidden inside this one-line "..." box: ' : 'cut off by this box: ')
          + past.slice(0, 3).map(label).join(' | ') + (past.length > 3 ? ' (+' + (past.length - 3) + ' more)' : ''),
      })
    } else if (ellipsis) {
      continue
    } else if (textPast > 0.5) {
      push({
        kind: 'cut-text', el: label(box), text: textStart(box), px: round(textPast),
        detail: 'text cut off with no "..." (text-overflow ' + s.textOverflow + ')',
      })
    } else if (!exemptOnly && over > 1) {
      push({
        kind: 'hidden-overflow', el: label(box), text: textStart(box), px: over,
        detail: 'scrollWidth ' + box.scrollWidth + ' > clientWidth ' + box.clientWidth + ', no element found past the edge (a pseudo-element or a margin)',
      })
    }
  }

  // ── CR2 past its box ───────────────────────────────────────────────────
  const reported = []
  for (const el of all) {
    if (el === document.body || el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue
    if (quiet(el) || isFixed(el) || inMeta(el) || !shown(el)) continue
    const r = rect(el)
    const s = cs(el)
    const crossings = []
    const check = (name, b, from, bleedOk) => {
      const leftOver = b.l - r.left
      const rightOver = r.right - b.r
      const worst = Math.max(leftOver, rightOver)
      if (worst <= TOL) return
      // a deliberate bleed past its row: the element's own negative margin
      // explains the overhang (an icon button pulled into the padding for
      // optical alignment). Its clipping box and panel still bound it.
      if (bleedOk) {
        const ml = px(s.marginLeft)
        const mr = px(s.marginRight)
        const leftOk = leftOver <= TOL || (ml < 0 && leftOver <= -ml + TOL)
        const rightOk = rightOver <= TOL || (mr < 0 && rightOver <= -mr + TOL)
        if (leftOk && rightOk) return
      }
      crossings.push({ name, px: worst, from, side: rightOver >= leftOver ? 'right' : 'left' })
    }
    // walk up: the nearest clipping ancestor and the nearest panel, stopping at a fixed ancestor
    let clip = null
    let panel = null
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      if (!clip && cs(a).overflowX !== 'visible' && !FORM_CONTROL.has(a.tagName)) clip = a
      if (!panel && a.matches('.panel,[data-box]')) panel = a
      if ((clip && panel) || isFixed(a)) break
    }
    // the content of a box marked data-clip-ok is cut on purpose, and so is
    // the inline text of a one-line box with "..." (CR3 rules on that box);
    // a box inside the "..." box is still checked
    if (clip && clip.hasAttribute('data-clip-ok')) continue
    if (clip && cs(clip).textOverflow === 'ellipsis' && (s.display === 'inline' || s.display === 'contents')) continue
    if (clip) check('its clipping box', paddingBox(clip), clip, false)
    if (panel) check('its panel', borderBox(panel), panel, false)
    const parent = el.parentElement
    if (parent && s.position !== 'absolute') {
      const d = cs(parent).display
      if (d === 'flex' || d === 'grid' || d === 'inline-flex' || d === 'inline-grid') {
        check('its ' + (d.includes('grid') ? 'grid' : 'flex') + ' row', contentBox(parent), parent, true)
      }
    }
    // its own text running past it (visible overflow, a real box)
    if (!clipsX(el) && s.display !== 'inline' && s.display !== 'contents' && el.clientWidth > 0 && !FORM_CONTROL.has(el.tagName)) {
      const own = ownTextRight(el)
      const pb = paddingBox(el)
      const over = Math.max(own.right - pb.r, pb.l - own.left)
      if (over > TOL && Number.isFinite(over)) crossings.push({ name: 'its own box (text)', px: over, from: el, side: own.right - pb.r >= pb.l - own.left ? 'right' : 'left' })
    }
    if (!crossings.length) continue
    // carried by an ancestor already reported, and no further out than it: the same escape
    const carrier = reported.find((a) => a.el.contains(el))
    if (carrier && r.left >= carrier.r.left - TOL && r.right <= carrier.r.right + TOL) continue
    const worst = crossings.reduce((a, b) => (b.px > a.px ? b : a))
    reported.push({ el, r })
    // siblings pushed out together (one wide child widens a bare grid's
    // column, and every other child with it): one line for the lot
    const twin = reported.find((a) => a.v && a.el.parentElement === el.parentElement && a.from === worst.from
      && Math.abs(a.v.px - round(worst.px)) <= 0.5)
    if (twin) {
      twin.siblings = (twin.siblings || 0) + 1
      twin.v.detail = twin.base + ' -- and ' + twin.siblings + ' sibling(s) with it'
      continue
    }
    const v = {
      kind: 'past-box', el: label(el), text: textStart(el), px: round(worst.px),
      detail: crossings.map((c) => round(c.px) + ' px past ' + c.name + ' on the ' + c.side + (c.from !== el ? ' (' + label(c.from) + ')' : '')).join('; '),
    }
    const mine = reported[reported.length - 1]
    mine.v = v
    mine.from = worst.from
    mine.base = v.detail
    push(v)
  }
  // ── broken-word (listed, never failed) ─────────────────────────────────
  const wordRange = document.createRange()
  for (const b of document.body.querySelectorAll('.btn,.chip,.status,button')) {
    if (quiet(b) || !shown(b)) continue
    const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT)
    let broken = null
    for (let t = tw.nextNode(); t && !broken; t = tw.nextNode()) {
      if (!t.parentElement || t.parentElement.closest(QUIET)) continue
      for (const m of t.textContent.matchAll(/\S+/g)) {
        wordRange.setStart(t, m.index)
        wordRange.setEnd(t, m.index + m[0].length)
        const tops = new Set([...wordRange.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top)))
        if (tops.size > 1) { broken = m[0]; break }
      }
    }
    if (broken) push({ kind: 'broken-word', el: label(b), text: textStart(b), px: 0, detail: 'label breaks inside the word "' + broken + '"' })
  }
  if (dropped) out.push({ kind: 'containment-truncated', el: 'body', text: '', px: 0, detail: dropped + ' more failing violation(s) not listed (cap ' + LIMIT + '): fix the listed ones and run again' })
  if (droppedReports) out.push({ kind: 'containment-report-truncated', el: 'body', text: '', px: 0, detail: droppedReports + ' more listed-only line(s) ("..." allowed, broken-word) not listed' })
  return out
}

/** The check as one expression string, for Runtime.evaluate over CDP. */
export function containmentExpression(opts = {}) {
  return '(' + containment.toString() + ')(' + JSON.stringify(opts) + ')'
}
