import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import VerificationStamp, { Seal, SealStamp } from './VerificationStamp'
import { dayMonthYear } from '../lib/history'

// The app itself, under every name an API has sent.
const AUTOMATIC = ['ReferralFinderX (automatic)', 'ReferralFinderX data hygiene engine', 'Harvest pipeline']

// Two forms of one fact, and a third state that is not a form of it at all.
//
// `long` is a sentence for a record's foot; `short` is an instrument reading
// for a card's. A record nobody has checked prints neither: it says so, in the
// muted ink, with nothing of the verified look about it -- a plausible record
// that was never confirmed is the directory's failure mode, and it must not
// borrow the appearance of one that was.

afterEach(cleanup)

describe('VerificationStamp', () => {
  // Built from local components rather than from a fixed UTC instant, so the
  // expectation is the same sentence the component renders wherever the
  // runner's clock is set.
  const at = new Date(2026, 8, 16, 13, 7)
  const iso = at.toISOString()
  // Day first, as every date in the app reads, with the
  // 24-hour clock this reading always carried.
  const pad = (n: number) => String(n).padStart(2, '0')
  const localMinute = `${at.getDate()} Sep ${at.getFullYear()}, ${pad(at.getHours())}:${pad(at.getMinutes())}`

  it('writes the long form as a sentence, naming who checked', () => {
    render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    // One sentence, the date part in bold (the seal line), so it is
    // matched on the words span as a whole.
    const sentence = `Checked ${dayMonthYear(iso)} by your team: Dana Whitmore`
    expect(screen.getByText((_c, el) => el?.classList.contains('vstamp__words') === true && el.textContent === sentence)).toBeInTheDocument()
  })

  it.each(AUTOMATIC)('reads an older record stamped by "%s" under the one name, with no seal', (name) => {
    const long = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy={name} />)
    expect(long.container.textContent).toBe(`Verified ${dayMonthYear(iso)} by ReferralFinderX (automatic)`)
    expect(long.container.querySelector('svg')).toBeNull()
    long.unmount()
    // 16 Sep 2026, 13:07 -- day first, never month first.
    const short = render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy={name} />)
    expect(short.container.textContent).toBe('16 Sep 2026, 13:07 · ReferralFinderX (automatic)')
    expect(short.container.textContent).toContain(localMinute)
    expect(short.container.querySelector('svg')).toBeNull()
  })

  it('keeps a person’s own name in the short form', () => {
    render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    expect(screen.getByText(`${localMinute} · Dana Whitmore`)).toBeInTheDocument()
  })

  it('says so plainly when nobody has ever checked, in no status ink', () => {
    render(<VerificationStamp variant="long" verifiedAt={null} verifiedBy={null} />)
    const stamp = screen.getByText('Not yet verified')
    expect(stamp).toBeInTheDocument()
    // Nothing green, nothing amber, nothing red: the muted ink and no more.
    expect(stamp.className).not.toMatch(/status-/)
  })
  it('prints the day alone in the short form when the value carries no clock', () => {
    render(<VerificationStamp variant="short" verifiedAt="Sep 1, 2026" verifiedBy={null} />)
    expect(screen.getByText('1 Sep 2026')).toBeInTheDocument()
  })
})

// The team tick for a person's check, the empty outline for no check, and no
// seal at all for a date with no person behind it.
describe('VerificationStamp seals', () => {
  const iso = '2026-09-16T13:07:00Z'
  const sealIn = (el: Element) => el.querySelector('svg[data-seal]')

  it('leads a person\'s verification (Mark verified) with the team tick', () => {
    for (const variant of ['long', 'short'] as const) {
      const { container, unmount } = render(<VerificationStamp variant={variant} verifiedAt={iso} verifiedBy="Dana Whitmore" />)
      const seal = sealIn(container)
      expect(seal?.getAttribute('data-seal')).toBe('team')
      expect(seal?.getAttribute('class')).toMatch(/\bvseal--team\b/)
      // An ink circle and a tick.
      expect(seal?.querySelector('circle')).not.toBeNull()
      expect(seal?.querySelector('path[fill="currentColor"]')).toBeNull()
      // Always beside the person's name and the date.
      expect(container.textContent).toContain('Dana Whitmore')
      unmount()
    }
  })

  it('shows the empty outline, not green, when nobody has checked', () => {
    for (const variant of ['long', 'short'] as const) {
      const { container, unmount } = render(<VerificationStamp variant={variant} verifiedAt={null} verifiedBy={null} />)
      const seal = sealIn(container)
      expect(seal?.getAttribute('data-seal')).toBe('off')
      expect(seal?.getAttribute('class')).toMatch(/\bvseal--off\b/)
      expect(seal?.querySelector('path')?.getAttribute('fill')).toBe('none')
      unmount()
    }
  })

  it('claims no seal for a date with no verifier named', () => {
    const { container } = render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy={null} />)
    expect(sealIn(container)).toBeNull()
    // The reading still prints; only the seal is left out.
    expect(container.textContent).toMatch(/^\d{1,2} Sep 2026, \d\d:\d\d$/)
  })

  it('keeps the seal decorative inside the sentence, so the words are unchanged', () => {
    const { container } = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    expect(sealIn(container)).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('title')).toBeNull()
    expect(container.textContent).toBe(`Checked ${dayMonthYear(iso)} by your team: Dana Whitmore`)
  })

  it('presses the stamp moment only when asked, and never on the empty outline', () => {
    const quiet = render(<VerificationStamp verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    expect(quiet.container.querySelector('.vseal--press')).toBeNull()
    quiet.unmount()
    const pressed = render(<VerificationStamp verifiedAt={iso} verifiedBy="Dana Whitmore" pressed />)
    expect(pressed.container.querySelector('svg[data-seal="team"].vseal--press')).not.toBeNull()
    pressed.unmount()
    const never = render(<VerificationStamp verifiedAt={null} verifiedBy={null} pressed />)
    expect(never.container.querySelector('.vseal--press')).toBeNull()
  })

  it('reads a standing seal out by its label', () => {
    render(<Seal kind="team" label="Checked 2 Oct 2026 by your team: Dana Whitmore" />)
    expect(screen.getByRole('img', { name: 'Checked 2 Oct 2026 by your team: Dana Whitmore' })).toBeInTheDocument()
  })

  it('names the stamp size for a reader', () => {
    render(<SealStamp />)
    expect(screen.getByRole('img', { name: 'Checked by your team' })).toHaveClass('vseal-stamp')
  })

  it('lays the line out as the standard\'s seal line: the seal, then the words, the date in bold', () => {
    const checked = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    const line = checked.container.firstElementChild as HTMLElement
    expect(line.className).toMatch(/\bvstamp\b/)
    expect(line.className).toMatch(/\bvstamp--line\b/)
    expect(line.className).not.toMatch(/fs-12/)
    expect(line.children[0].tagName.toLowerCase()).toBe('svg')
    const words = line.children[1] as HTMLElement
    expect(words.className).toMatch(/\bvstamp__words\b/)
    expect(words.querySelector('b')?.textContent).toBe(`Checked ${dayMonthYear(iso)}`)
    expect(words.textContent).toBe(`Checked ${dayMonthYear(iso)} by your team: Dana Whitmore`)
    checked.unmount()
    const { container } = render(<VerificationStamp variant="long" verifiedAt={null} verifiedBy={null} />)
    const none = container.firstElementChild as HTMLElement
    expect(none.className).toMatch(/\bvstamp--line\b/)
    expect(none.querySelector('.vstamp__words b')?.textContent).toBe('Not yet verified')
  })

  it('keeps the short reading in its meta size, the words in one span beside the seal', () => {
    const { container } = render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy="Dana Whitmore" />)
    const line = container.firstElementChild as HTMLElement
    expect(line.className).toMatch(/\bmeta\b/)
    expect(line.className).not.toMatch(/vstamp--line/)
    expect(line.querySelector('b')).toBeNull()
    expect((line.children[1] as HTMLElement).textContent).toMatch(/^\d{1,2} Sep 2026, \d\d:\d\d · Dana Whitmore$/)
  })
})

// The seals are still: no infinite loop, no drop-shadow glow,
// and the one stamp moment moves only transform and
// opacity, with nothing at all under reduced motion.
describe('seals.css', () => {
  const css = readFileSync(join(process.cwd(), 'src/styles/seals.css'), 'utf8')
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')

  it('has no infinite loop, no glow, no blur', () => {
    expect(rules).not.toMatch(/infinite/)
    expect(rules).not.toMatch(/drop-shadow|box-shadow|filter\s*:|blur/)
  })

  it('animates only transform and opacity, once', () => {
    const frames = [...rules.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)]
    expect(frames.map((f) => f[1])).toEqual(['vseal-press'])
    const props = [...frames[0][2].matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])
    expect(new Set(props)).toEqual(new Set(['transform', 'opacity']))
    expect(rules).toMatch(/animation:\s*vseal-press var\(--ds-motion-slow\) var\(--ds-ease-out\) 1 both/)
  })

  it('turns the moment off under reduced motion', () => {
    expect(rules).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.vseal--press\s*\{\s*animation:\s*none;/)
  })

  it('takes every colour from the standard\'s tokens, never a typed colour or an old name', () => {
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
    expect(rules).not.toMatch(/var\(--(muted|ink|bg)\b/)
  })

  it('sizes the stamp at 72', () => {
    expect(rules).toMatch(/\.vseal-stamp\s*\{[^}]*width:\s*72px;[^}]*height:\s*72px;/)
  })

  it('sets the verification line as the standard\'s seal line: 8 px gap, 14 px muted, the date in bold ink', () => {
    expect(rules).toMatch(/\.vstamp\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*var\(--ds-space-1\)/)
    expect(rules).toMatch(/\.vstamp--line\s*\{[^}]*font-size:\s*var\(--ds-type-size-14\);[^}]*color:\s*var\(--ds-color-muted\)/)
    expect(rules).toMatch(/\.vstamp--line b\s*\{[^}]*color:\s*var\(--ds-color-ink\);[^}]*font-weight:\s*var\(--ds-type-weight-semibold\)/)
  })

  it('keeps the team tick ink and the empty outline gray', () => {
    expect(rules).toMatch(/\.vseal\s*\{[^}]*color:\s*var\(--ds-color-team\)/)
    expect(rules).toMatch(/\.vseal--off\s*\{\s*color:\s*var\(--ds-color-seal-off\)/)
  })
})
