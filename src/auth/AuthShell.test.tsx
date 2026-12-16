import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import AuthShell, { AuthGlyph, AuthHelp, PRIVACY_LINE } from './AuthShell'

afterEach(cleanup)

describe('AuthShell (the sign-in frame)', () => {
  it('is one main, with no story beside it and a card named by its heading', () => {
    render(
      <AuthShell title="Sign in" lead="Use the email or username your clinic gave you.">
        <p>body</p>
      </AuthShell>,
    )
    expect(screen.getAllByRole('main')).toHaveLength(1)
    // No story column at any width.
    expect(screen.queryByRole('region', { name: 'About ReferralFinderX' })).toBeNull()
    expect(screen.getAllByRole('region')).toHaveLength(1)
    const card = screen.getByRole('region', { name: 'Sign in' })
    expect(card).toHaveClass('panel')
    expect(card).toHaveTextContent('Use the email or username your clinic gave you.')
    expect(card).toHaveTextContent('body')
  })

  /** The privacy lines as people read them, one per paragraph (the phone foot's splits its words to keep the lock with the first). */
  const privacyLines = () => [...document.querySelectorAll('p')].filter((p) => p.textContent === PRIVACY_LINE)

  it('the privacy line sits under the card only when asked, and at every width', () => {
    const { rerender } = render(<AuthShell title="x">body</AuthShell>)
    expect(PRIVACY_LINE).toBe('No patient information is stored in ReferralFinderX.')
    expect(privacyLines()).toHaveLength(0)
    rerender(
      <AuthShell title="x" footNote>
        body
      </AuthShell>,
    )
    expect(privacyLines()).toHaveLength(1)
    const line = privacyLines()[0]
    expect(screen.getByRole('region', { name: 'x' })).toContainElement(line)
    expect(line.className).not.toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('the privacy line\'s lock is green on .icon--accent (a Tailwind text colour loses to .icon), the foot at 14', () => {
    render(<AuthShell title="x" footNote>body</AuthShell>)
    const [line] = privacyLines()
    const lock = line.querySelector('svg use[href="#i-lock"]')!.parentElement!
    expect(lock).toHaveClass('icon--accent')
    expect(lock.getAttribute('class')).not.toContain('text-[var(--ds-color-accent)]')
    expect(line.className).toContain('text-[length:var(--fs-14)]')
    // The foot's lock stays on the line with the
    // first word, and the two lines wrap balanced.
    const keep = line.querySelector('span.whitespace-nowrap')!
    expect(keep.querySelector('svg use[href="#i-lock"]')).not.toBeNull()
    expect(keep.textContent).toBe('No')
    expect(line.className).toContain('[text-wrap:balance]')
  })

  it('draws the badge tile and the wide card for the two-step screens', () => {
    render(
      <AuthShell title="Set up two-step sign-in" badge={<AuthGlyph name="app" />} wide>
        <AuthHelp>Lost your phone? A Master at your clinic can reset two-step sign-in for you.</AuthHelp>
      </AuthShell>,
    )
    const card = screen.getByRole('region', { name: 'Set up two-step sign-in' })
    expect(card.className).toContain('w-[min(30rem,100%)]')
    expect(card.querySelector('[aria-hidden="true"] svg.ico')).not.toBeNull()
    expect(card).toHaveTextContent('Lost your phone?')
  })

  it('the sign-in mark: both theme faces, decorative in the phone top bar and in the wordmark over the card (name beside each)', () => {
    const { container } = render(<AuthShell title="Sign in">body</AuthShell>)
    const marks = [...container.querySelectorAll('img.rfx-mark')]
    const pair = ['/rfx-mark.svg', '/rfx-mark-on-light.svg']
    // The phone's top bar (`.p-top`), and the wordmark over the card above 480.
    expect(marks.map((img) => img.getAttribute('src'))).toEqual([...pair, ...pair])
    expect(marks.map((img) => img.getAttribute('alt'))).toEqual(['', '', '', ''])
    // The wordmark over the card shows above 480 at every width (no desk-only hide).
    const over = marks[2].closest('div.mb-6')!
    expect(over).toHaveTextContent('ReferralFinderX')
    expect(over.className).toContain('flex')
    expect(over.className).not.toMatch(/(^|\s)hidden(\s|$)/)
    expect(over.className).toContain('max-[30rem]:hidden')
    // The phone top bar's mark is 28.
    expect(marks[0]).toHaveAttribute('width', '28')
    expect(container.querySelector('img[src="/logo.png"]')).toBeNull()
  })

  it('every screen is flat on a phone (no card), and no story or figure stands beside the card', () => {
    render(<AuthShell title="Sign in">body</AuthShell>)
    const card = screen.getByRole('region', { name: 'Sign in' })
    expect(card.className).toContain('max-[30rem]:bg-transparent')
    expect(card.className).toContain('max-[30rem]:border-0')
    expect(card.className).toContain('max-[30rem]:rounded-none')
    // No story column, rail ground or engine figure; the page has no wash,
    // glass or gradient.
    const main = screen.getByRole('main')
    expect(screen.queryByRole('region', { name: 'About ReferralFinderX' })).toBeNull()
    expect(main.querySelector('[data-engine]')).toBeNull()
    expect(main.querySelector('svg.eng-svg')).toBeNull()
    expect(main.querySelector('h2')).toBeNull()
    expect(main.innerHTML).not.toContain('bg-[var(--ds-color-rail)]')
    expect(main.innerHTML).not.toMatch(/gradient|--glass|backdrop/)
    // One grid track: no empty column left where the story stood.
    expect(main.innerHTML).not.toContain('calc(100vw*105/205)')
  })

  it('the sign-in window shows the card only: the mark and name stay, and no pitch or figure words', () => {
    render(<AuthShell title="Sign in">body</AuthShell>)
    const main = screen.getByRole('main')
    expect(main).toHaveTextContent('ReferralFinderX')
    expect(main.querySelectorAll('img.rfx-mark').length).toBeGreaterThan(0)
    expect(main.textContent).not.toContain('Built from the referral desk up.')
    expect(main.textContent).not.toMatch(/keep it fresh|checks what clinics report/i)
  })

  it('keeps working with children only (no heading)', () => {
    render(<AuthShell>just children</AuthShell>)
    expect(screen.getByText('just children')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })
})
