import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import VerificationStamp, { Seal, SealStamp } from './VerificationStamp'
import { ENGINE_VERIFIER, dayMonthYear } from '../lib/history'
import { LEGACY_ENGINE_NAME } from '../lib/systemActor'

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
    render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy={ENGINE_VERIFIER} />)
    // One sentence, the date part in bold (the seal line), so it is
    // matched on the words span as a whole.
    const sentence = `Verified ${dayMonthYear(iso)} by the ReferralFinderX data hygiene engine`
    expect(screen.getByText((_c, el) => el?.classList.contains('vstamp__words') === true && el.textContent === sentence)).toBeInTheDocument()
  })

  it('reads the engine\'s old name from an older API as the new one', () => {
    const { container } = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy={LEGACY_ENGINE_NAME} />)
    expect(container.textContent).toBe(`Verified ${dayMonthYear(iso)} by the ReferralFinderX data hygiene engine`)
    expect(container.textContent).not.toMatch(/harvest|pipeline/i)
  })

  it('writes the short form as a reading, and signs the engine with the fewest words that name it', () => {
    render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy={ENGINE_VERIFIER} />)
    // 16 Sep 2026, 13:07 · data hygiene engine -- day first, never month first.
    expect(screen.getByText(`${localMinute} · data hygiene engine`)).toBeInTheDocument()
    expect(localMinute).toBe('16 Sep 2026, 13:07')
  })

  it('signs the short form the same way for the engine\'s old name', () => {
    const { container } = render(<VerificationStamp variant="short" verifiedAt={iso} verifiedBy={LEGACY_ENGINE_NAME} />)
    expect(container.textContent).toBe(`${localMinute} · data hygiene engine`)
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

// Two seals for two
// different things and an empty outline for neither. They never share a
// shape: the rosette is the engine's, the team tick a person's.
describe('VerificationStamp seals', () => {
  const iso = '2026-09-16T13:07:00Z'
  const sealIn = (el: Element) => el.querySelector('svg[data-seal]')

  it('leads the engine\'s verification with the rosette, under either of its names', () => {
    for (const name of [ENGINE_VERIFIER, LEGACY_ENGINE_NAME]) {
      for (const variant of ['long', 'short'] as const) {
        const { container, unmount } = render(<VerificationStamp variant={variant} verifiedAt={iso} verifiedBy={name} />)
        const seal = sealIn(container)
        expect(seal?.getAttribute('data-seal')).toBe('engine')
        expect(seal?.getAttribute('class')).toMatch(/\bvseal--engine\b/)
        // The rosette is filled: twelve points and a tick.
        expect(seal?.querySelector('path[fill="currentColor"]')).not.toBeNull()
        expect(seal?.querySelector('circle')).toBeNull()
        unmount()
      }
    }
  })

  it('leads a person\'s verification (Mark verified) with the team tick, never the rosette', () => {
    for (const variant of ['long', 'short'] as const) {
      const { container, unmount } = render(<VerificationStamp variant={variant} verifiedAt={iso} verifiedBy="Dana Whitmore" />)
      const seal = sealIn(container)
      expect(seal?.getAttribute('data-seal')).toBe('team')
      expect(seal?.getAttribute('class')).toMatch(/\bvseal--team\b/)
      expect(seal?.getAttribute('class')).not.toMatch(/vseal--engine/)
      // An ink circle and a tick: never the filled rosette.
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
    const { container } = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy={ENGINE_VERIFIER} />)
    expect(sealIn(container)).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('title')).toBeNull()
    expect(container.textContent).toBe(`Verified ${dayMonthYear(iso)} by the ReferralFinderX data hygiene engine`)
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
    render(<Seal kind="engine" label="Verified 2 Oct 2026 by the ReferralFinderX data hygiene engine" />)
    expect(screen.getByRole('img', { name: 'Verified 2 Oct 2026 by the ReferralFinderX data hygiene engine' })).toBeInTheDocument()
  })

  it('carries the words around the stamp-size rosette, and none on the team tick', () => {
    const { container, unmount } = render(<SealStamp kind="engine" />)
    expect(container.querySelector('textPath')?.textContent).toBe('Verified by the data hygiene engine · ReferralFinderX ·')
    const ring = container.querySelector('defs path')?.getAttribute('id')
    expect(container.querySelector('textPath')?.getAttribute('href')).toBe(`#${ring}`)
    unmount()
    const team = render(<SealStamp kind="team" />)
    expect(team.container.querySelector('text')).toBeNull()
    expect(screen.getByRole('img', { name: 'Checked by your team' })).toBeInTheDocument()
  })
  it('draws the team tick stamp smaller than the rosette stamp (the standard: 72 against 112)', () => {
    const { container } = render(<><SealStamp kind="engine" /><SealStamp kind="team" /></>)
    expect(container.querySelector('svg[data-seal="engine"]')?.getAttribute('class')).not.toMatch(/vseal-stamp--team/)
    expect(container.querySelector('svg[data-seal="team"]')?.getAttribute('class')).toMatch(/\bvseal-stamp--team\b/)
  })

  it('lays the line out as the standard\'s seal line: the seal, then the words, the date in bold', () => {
    // "Verified" is the engine's word alone; a person on the team "Checked" it.
    for (const [by, lead, rest] of [
      [ENGINE_VERIFIER, 'Verified', ' by the ReferralFinderX data hygiene engine'],
      ['Dana Whitmore', 'Checked', ' by your team: Dana Whitmore'],
    ] as const) {
      const { container, unmount } = render(<VerificationStamp variant="long" verifiedAt={iso} verifiedBy={by} />)
      const line = container.firstElementChild as HTMLElement
      expect(line.className).toMatch(/\bvstamp\b/)
      expect(line.className).toMatch(/\bvstamp--line\b/)
      expect(line.className).not.toMatch(/fs-12/)
      expect(line.children[0].tagName.toLowerCase()).toBe('svg')
      const words = line.children[1] as HTMLElement
      expect(words.className).toMatch(/\bvstamp__words\b/)
      expect(words.querySelector('b')?.textContent).toBe(`${lead} ${dayMonthYear(iso)}`)
      expect(words.textContent).toBe(`${lead} ${dayMonthYear(iso)}${rest}`)
      unmount()
    }
    const { container } = render(<VerificationStamp variant="long" verifiedAt={null} verifiedBy={null} />)
    const line = container.firstElementChild as HTMLElement
    expect(line.className).toMatch(/\bvstamp--line\b/)
    expect(line.querySelector('.vstamp__words b')?.textContent).toBe('Not yet verified')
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

  it('sizes the stamps as the standard does: the rosette 112, the team tick 72', () => {
    expect(rules).toMatch(/\.vseal-stamp\s*\{[^}]*width:\s*var\(--ds-size-stamp\);[^}]*height:\s*var\(--ds-size-stamp\)/)
    expect(rules).toMatch(/\.vseal-stamp--team\s*\{[^}]*width:\s*72px;[^}]*height:\s*72px;/)
  })

  it('sets the verification line as the standard\'s seal line: 8 px gap, 14 px muted, the date in bold ink', () => {
    expect(rules).toMatch(/\.vstamp\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*var\(--ds-space-1\)/)
    expect(rules).toMatch(/\.vstamp--line\s*\{[^}]*font-size:\s*var\(--ds-type-size-14\);[^}]*color:\s*var\(--ds-color-muted\)/)
    expect(rules).toMatch(/\.vstamp--line b\s*\{[^}]*color:\s*var\(--ds-color-ink\);[^}]*font-weight:\s*var\(--ds-type-weight-semibold\)/)
  })

  it('keeps the rosette green and the team tick ink', () => {
    expect(rules).toMatch(/\.vseal\s*\{[^}]*color:\s*var\(--ds-color-seal\)/)
    expect(rules).toMatch(/\.vseal--team\s*\{\s*color:\s*var\(--ds-color-team\)/)
    expect(rules).toMatch(/\.vseal--off\s*\{\s*color:\s*var\(--ds-color-seal-off\)/)
  })
})
