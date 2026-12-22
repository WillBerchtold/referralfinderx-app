import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CompactOffice } from '../../../lib/compactResults'
import OfficeCard from './OfficeCard'
import { PhoneFaceContext } from './phoneFace'

const base: CompactOffice = {
  id: 7,
  source: 'place',
  label: 'Heart Failure Clinic',
  fullName: 'Nantlemere Health Heart Failure Clinic',
  town: 'Waukesha',
  rowTown: 'Waukesha',
  cardWhere: 'Waukesha · Harbor Tower',
  phone: '262-555-0100',
  phoneHref: 'tel:+12625550100',
  fax: '262-555-0101',
  np: { tone: 'ok', word: 'Taking' },
  ages: { text: '18+', title: 'Age 18 and over', sr: 'Age 18 and over', warn: false, long: false },
  spanish: true,
  peopleCount: 5,
  faces: [
    { id: 1, initials: 'JL' },
    { id: 2, initials: 'MK' },
    { id: 3, initials: 'AB' },
    { id: 4, initials: 'CD' },
  ],
  groupName: 'Nantlemere Health',
  specialties: [],
  rowPlace: 'Waukesha',
  verifiedAt: null,
  verifiedBy: null,
  insurance: null,
  spanishAnswer: null,
  tagNames: [],
  node: null,
  place: null,
  row: null,
  facts: null,
}

function renderCard(office: CompactOffice = base, extra: Partial<ComponentProps<typeof OfficeCard>> = {}) {
  const onToggle = vi.fn()
  const onCopy = vi.fn()
  const view = render(
    <MemoryRouter>
      <OfficeCard office={office} open={false} onToggle={onToggle} onCopy={onCopy} details={null} {...extra} />
    </MemoryRouter>,
  )
  return { onToggle, onCopy, ...view }
}

afterEach(cleanup)

describe('OfficeCard closed face', () => {
  it('shows the short label as a link to /offices/{id} with sr ", {town}"', () => {
    renderCard()
    const link = screen.getByRole('link', { name: 'Heart Failure Clinic, Waukesha' })
    expect(link).toHaveAttribute('href', '/offices/7')
    expect(link.querySelector('.sr-only')).toHaveTextContent(', Waukesha')
  })

  it('says where the office stands on each searched plan, on the desk card and the phone row', () => {
    const office: CompactOffice = { ...base, insurance: { Medicaid: 'unknown', 'Tarnwell Health': 'accepted' } }
    const plans = ['Tarnwell Health', 'Medicaid', 'Ashcombe Health']
    renderCard(office, { plans })
    const facts = () => [...document.querySelectorAll('.cr-k-facts .cr-ins')].map((el) => el.textContent)
    const all = ['Tarnwell Health: Accepts', 'Medicaid: Not sure', 'Ashcombe Health: Not sure']
    expect(facts()).toEqual(all)
    cleanup()
    render(<PhoneFaceContext.Provider value={true}><MemoryRouter>
      <OfficeCard office={office} open={false} onToggle={() => {}} onCopy={() => {}} details={null} plans={plans} />
    </MemoryRouter></PhoneFaceContext.Provider>)
    expect(document.querySelector('.cr-pc')).not.toBeNull()
    expect(facts()).toEqual(all)
    cleanup()
    // No plan searched: nothing about plans.
    renderCard(office)
    expect(facts()).toEqual([])
  })

  it('shows the town line', () => {
    renderCard()
    expect(document.querySelector('.cr-k-where')).toHaveTextContent('Waukesha · Harbor Tower')
  })

  it('name heading keeps nowrap: [text-wrap-style:auto], not [text-wrap:wrap]', () => {
    renderCard()
    const heading = document.querySelector('.cr-k-name')
    expect(heading?.className).toContain('[text-wrap-style:auto]')
    expect(heading?.className).not.toContain('[text-wrap:wrap]')
  })

  it('name and town break only between words (wrap-break-word, never overflow-wrap:anywhere)', () => {
    renderCard()
    expect(document.querySelector('.cr-k-name')?.className).toContain('wrap-break-word')
    expect(document.querySelector('.cr-k-name')?.className).not.toContain('wrap-anywhere')
    // The town and street: one line at a desk that gives way first ("…",
    // its whole text in the line's title); on a phone it wraps between words.
    expect(document.querySelector('.cr-k-where')?.className).not.toContain('wrap-anywhere')
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    const phone = css.slice(css.indexOf('@container cr-res (max-width: 37.4375rem) {\n  .cr-cgrid'))
    expect(phone).toMatch(/\.cr-k-where \{[^}]*overflow-wrap: break-word;/)
  })

  it('the card shows the specialty, then the town, on one line', () => {
    renderCard({ ...base, specialties: [{ name: 'Cardiology', main: true }] })
    const line = document.querySelector('.cr-k-spt')!
    expect([...line.children].map((c) => c.className)).toEqual(['cr-k-spec', 'cr-k-where'])
    expect(line).toHaveTextContent(/^Cardiology.*Waukesha · Harbor Tower$/)
    expect(line).toHaveAttribute('title', 'Cardiology · Waukesha · Harbor Tower')
  })

  it('the facts are marks and words, the ages a badge in its short form: no pill', () => {
    renderCard()
    const facts = document.querySelector('.cr-k-facts')!
    expect(facts.querySelector('.cr-k-np .cr-np .cr-fm')).not.toBeNull()
    expect(facts.querySelector('.cr-k-np')).toHaveTextContent('Taking')
    const chip = facts.querySelector('.cr-k-age .cr-age[title]')
    expect(chip).toHaveTextContent('18+')
    expect(facts.querySelector('.cr-es .cr-fm')).not.toBeNull()
    expect(facts.querySelector('.cr-es')).toHaveTextContent('Spanish')
    // compact.css: the card's badge has the 4 corners, never the pill.
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8').replace(/\s+/g, ' ')
    expect(css).toMatch(/\.cr-k-facts \.cr-age \{[^}]*border-radius: var\(--ds-radius-s\);/)
    expect(css).toMatch(/\.cr-age \{[^}]*border-radius: var\(--ds-radius-s\);/)
  })

  it('a long ages chip shows its short form whole; the sentence is its title and its words for a screen reader', () => {
    const long = 'Does not see children · ages not confirmed'
    renderCard({ ...base, ages: { text: long, title: long, sr: long, warn: false, long: true, short: 'No children', shortWarn: true } })
    const chip = document.querySelector('.cr-k-age .cr-age[title]')
    expect(chip).toHaveAttribute('title', long)
    expect(chip?.className).toContain('cr-warn')
    expect(chip?.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^No children$/)
    expect(chip?.querySelector('.sr-only')).toHaveTextContent(long)
  })

  it('fax first, bold, on its dotted leader, and one press copies it; then the phone, a tel: link with its copy button', () => {
    renderCard()
    const lines = [...document.querySelectorAll('.cr-k-lines .cr-num-cell')]
    expect(lines.map((l) => l.querySelector('.cr-k')?.textContent)).toEqual(['Fax', 'Phone'])
    expect(lines.every((l) => l.querySelector('.cr-lead') !== null)).toBe(true)
    const fax = screen.getByRole('button', { name: 'Copy fax 262-555-0101' })
    expect(fax).toHaveClass('cr-v-copy')
    expect(fax).toHaveTextContent('262-555-0101')
    expect(lines[0]).toContainElement(fax)
    // A card's phone link is its phone "Call" target, and says so.
    const phone = screen.getByRole('link', { name: 'Call 262-555-0100' })
    expect(phone).toHaveAttribute('href', 'tel:+12625550100')
    expect(phone).toHaveTextContent('262-555-0100')
    expect(lines[1]).toContainElement(phone)
    expect(screen.getByRole('button', { name: 'Copy phone 262-555-0100' })).toBeTruthy()
  })

  it('on a phone the two numbers are the card\'s two targets: "Fax · tap to copy" and "Call"', () => {
    renderCard()
    const [fax, phone] = [...document.querySelectorAll('.cr-k-lines .cr-num-cell')]
    // The phone's keys sit beside the desk's ones (compact.css shows one or the other), hidden from screen readers.
    expect(fax.querySelector('.cr-kt')).toHaveTextContent('Fax · tap to copy')
    expect(phone.querySelector('.cr-kt')).toHaveTextContent(/^Call$/)
    expect(fax.querySelector('.cr-kt')).toHaveAttribute('aria-hidden', 'true')
    expect(fax.querySelector('.cr-kt svg')).not.toBeNull()
    // The box is wholly the control on a phone: one rule covers it with the control's own hit area.
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toMatch(/\.cr-ocard \.cr-k-lines \.cr-num-cell > :is\(a, button, \[role="button"\]\)\.cr-v::after \{[^}]*inset: 0;/)
    expect(css).toMatch(/\.cr-ocard \.cr-k-lines \.cr-num-cell \{[^}]*min-height: var\(--ds-size-phoneTap\);/)
  })

  it('a number not on file draws no phone target key', () => {
    renderCard({ ...base, phone: '', phoneHref: '', fax: '' })
    expect(document.querySelector('.cr-kt')).toBeNull()
  })

  it('a copy button calls onCopy("Phone", value) and does not toggle', () => {
    const { onToggle, onCopy } = renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }))
    expect(onCopy).toHaveBeenCalledWith('Phone', '262-555-0100')
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('a missing number reads "Not recorded" with no copy button', () => {
    renderCard({ ...base, phone: '', phoneHref: '', fax: '' })
    expect(screen.getAllByText('Not recorded')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Copy (phone|fax)/i })).toBeNull()
  })

  it('new patients: dot class and word Taking / Not taking / Not sure / Closed', () => {
    const cases = [
      { tone: 'ok', word: 'Taking' },
      { tone: 'no', word: 'Not taking' },
      { tone: 'unk', word: 'Not sure' },
      { tone: 'no', word: 'Closed' },
    ] as const
    for (const np of cases) {
      const { unmount } = renderCard({ ...base, np: { ...np } })
      const dot = document.querySelector('.cr-k-np .cr-np')
      expect(dot?.className).toContain(`cr-${np.tone}`)
      expect(dot).toHaveTextContent(np.word)
      unmount()
    }
  })

  it('ages chip: text, title, sr text; warn class for "Ages?"; none when office.ages is null', () => {
    const warn = renderCard({
      ...base,
      ages: { text: 'Ages?', title: 'Ages not recorded, call to check', sr: 'Ages not recorded', warn: true, long: false },
    })
    const chip = document.querySelector('.cr-k-age .cr-age[title]')
    expect(chip?.className).toContain('cr-warn')
    expect(chip).toHaveAttribute('title', 'Ages not recorded, call to check')
    expect(chip?.querySelector('.sr-only')).toHaveTextContent('Ages not recorded')
    warn.unmount()
    renderCard({ ...base, ages: null, spanish: false })
    expect(document.querySelector('.cr-k-age .cr-age')).toBeNull()
  })

  it('card only: "Spanish" when spoken; faces (at most 3) and "{n} people work here"', () => {
    renderCard()
    expect(screen.getByText('Spanish', { selector: '.cr-k-facts .cr-es' })).toBeTruthy()
    expect(document.querySelectorAll('.cr-faces .avatar')).toHaveLength(3)
    expect(document.querySelector('.cr-k-foot .cr-ppl-n')).toHaveTextContent('5 people work here')
    cleanup()
    renderCard({ ...base, spanish: false, peopleCount: null, faces: [] })
    expect(screen.queryByText('Spanish', { selector: '.cr-k-facts .cr-es' })).toBeNull()
    expect(document.querySelector('.cr-faces')).toBeNull()
    expect(document.querySelector('.cr-k-foot .cr-ppl-n')).toBeNull()
  })

  it('Details control: aria-expanded follows open; aria-controls = cr-o{id}-d; name "Details, {label}"', () => {
    // jsdom's accessible-name computation ignores display:none from a
    // stylesheet, so the injected .cr-lbl-* rules from compact.css change
    // nothing here: both the Details and Hide words read. In the browser the
    // port hides one, leaving the name "Details, {label}". Assert piecewise.
    const style = document.createElement('style')
    style.textContent =
      '.cr-ocard[data-open] .cr-k-foot .cr-more .cr-lbl-show,' +
      '.cr-ocard:not([data-open]) .cr-k-foot .cr-more .cr-lbl-hide{display:none}'
    document.head.appendChild(style)
    try {
      const shut = renderCard()
      const control = document.querySelector('.cr-more')
      expect(control).toHaveAttribute('aria-expanded', 'false')
      expect(control).toHaveAttribute('aria-controls', 'cr-o7-d')
      expect(control?.querySelector('.cr-lbl-show')).toHaveTextContent('Details')
      expect(control?.querySelector('.sr-only')).toHaveTextContent(', Heart Failure Clinic')
      shut.unmount()
      renderCard(base, { open: true })
      const shown = document.querySelector('.cr-more')
      expect(shown).toHaveAttribute('aria-expanded', 'true')
      expect(shown).toHaveAttribute('aria-controls', 'cr-o7-d')
      expect(shown?.querySelector('.cr-lbl-hide')).toHaveTextContent('Hide')
      expect(shown?.querySelector('.sr-only')).toHaveTextContent(', Heart Failure Clinic')
    } finally {
      style.remove()
    }
  })

  it('a click on the Details control itself calls onToggle exactly once', () => {
    const { onToggle } = renderCard()
    fireEvent.click(document.querySelector('.cr-more')!)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(7)
  })

  it('Details and Copy are real buttons', () => {
    renderCard()
    expect(document.querySelector('.cr-more')?.tagName).toBe('BUTTON')
    expect(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }).tagName).toBe('BUTTON')
  })

  it('a plain click on the face calls onToggle; a click on a link, a button, a text selection or inside .cr-odet does not', () => {
    const { onToggle } = renderCard(base, {
      open: true,
      details: <button type="button">Inside details</button>,
    })
    fireEvent.click(screen.getByText('Waukesha · Harbor Tower'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(7)
    onToggle.mockClear()
    fireEvent.click(screen.getByRole('link', { name: /Heart Failure Clinic/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }))
    expect(onToggle).not.toHaveBeenCalled()
    const orig = window.getSelection
    window.getSelection = (() => ({ isCollapsed: false, toString: () => 'some text' })) as unknown as typeof window.getSelection
    try {
      fireEvent.click(screen.getByText('Waukesha · Harbor Tower'))
    } finally {
      window.getSelection = orig
    }
    expect(onToggle).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Inside details' }))
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('a plain click opens it inside the app shell, whose main carries a tabindex; a modified click does not', () => {
    const onToggle = vi.fn()
    render(
      <MemoryRouter>
        <main tabIndex={-1}>
          <OfficeCard office={base} open={false} onToggle={onToggle} onCopy={vi.fn()} details={null} />
        </main>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText('Waukesha · Harbor Tower'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('Waukesha · Harbor Tower'), { ctrlKey: true })
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('details render inside div.cr-odet[role=region] labelled by the h3; the empty shell is there, hidden, before the first open', () => {
    renderCard()
    const empty = document.querySelector('.cr-odet')
    // aria-controls always points at an element.
    expect(empty).toBe(document.getElementById(document.querySelector('.cr-more')!.getAttribute('aria-controls')!))
    expect(empty).toHaveAttribute('id', 'cr-o7-d')
    expect(empty).toHaveAttribute('role', 'region')
    expect(empty).toHaveAttribute('aria-labelledby', 'cr-o7-h')
    expect(empty).toHaveAttribute('hidden')
    expect(empty?.childNodes).toHaveLength(0)
    cleanup()
    renderCard(base, { details: <p>Office facts</p> })
    const shut = document.querySelector('.cr-odet')
    expect(shut).toHaveAttribute('role', 'region')
    expect(shut).toHaveAttribute('aria-labelledby', 'cr-o7-h')
    expect(shut).toHaveAttribute('hidden')
    expect(shut).toHaveTextContent('Office facts')
    cleanup()
    renderCard(base, { open: true, details: <p>Office facts</p> })
    const shown = document.querySelector('.cr-odet')
    expect(shown).not.toHaveAttribute('hidden')
    expect(shown).toHaveTextContent('Office facts')
  })

  it('a people count of 0 shows nothing (no people line, no faces)', () => {
    renderCard({ ...base, peopleCount: 0, faces: [] })
    expect(document.querySelector('.cr-k-foot .cr-ppl-n')).toBeNull()
    expect(document.querySelector('.cr-faces')).toBeNull()
    expect(document.querySelector('.cr-ocard')).not.toHaveTextContent(/people work here|person works here/)
  })

  it('the town line carries its whole text as a title (a cut town + group name reads on hover)', () => {
    renderCard()
    expect(document.querySelector('.cr-k-spt')).toHaveAttribute('title', 'Waukesha · Harbor Tower')
  })

  it('opening a face whose top is under its group band scrolls it to just below the band; not when uncovered or on mount', () => {
    const scroll = vi.fn()
    const orig = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scroll
    let cardTop = 80
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    const origRect = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.tagName === 'MAIN') return rect(0, 800)
      if (this.classList.contains('cr-gband')) return rect(0, 92)
      if (this.classList.contains('cr-ocard')) return rect(cardTop, cardTop + 151)
      return origRect.call(this)
    }
    try {
      const tree = (open: boolean) => (
        <MemoryRouter>
          <main>
            <div className="cr-grp">
              <div className="cr-gband" />
              <OfficeCard office={base} open={open} onToggle={vi.fn()} onCopy={vi.fn()} details={null} />
            </div>
          </main>
        </MemoryRouter>
      )
      const { rerender, unmount } = render(tree(false))
      rerender(tree(true))
      expect(scroll).toHaveBeenCalledTimes(1)
      expect(scroll).toHaveBeenCalledWith({ block: 'start' })
      unmount()
      scroll.mockClear()
      cardTop = 120
      const second = render(tree(false))
      second.rerender(tree(true))
      expect(scroll).not.toHaveBeenCalled()
      second.unmount()
      cardTop = 80
      render(tree(true))
      expect(scroll).not.toHaveBeenCalled()
    } finally {
      Element.prototype.scrollIntoView = orig
      Element.prototype.getBoundingClientRect = origRect
    }
  })

  it('data-open, data-office-card, data-tour office-card / office-open are set', () => {
    renderCard()
    const root = document.querySelector('.cr-ocard')
    expect(root).toHaveAttribute('data-office-card', '7')
    expect(root).toHaveAttribute('data-tour', 'office-card')
    expect(root).not.toHaveAttribute('data-open')
    cleanup()
    renderCard(base, { open: true })
    expect(document.querySelector('.cr-ocard')).toHaveAttribute('data-open')
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).toHaveAttribute('data-tour', 'office-open')
  })

  it('selected: aria-current on the name link and data-selected', () => {
    renderCard()
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).not.toHaveAttribute('aria-current')
    expect(document.querySelector('.cr-ocard')).not.toHaveAttribute('data-selected')
    cleanup()
    renderCard(base, { selected: true })
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).toHaveAttribute('aria-current', 'true')
    expect(document.querySelector('.cr-ocard')).toHaveAttribute('data-selected')
  })
})

describe('OfficeCard specialties line', () => {
  const twoSpecNode = {
    id: 7,
    name: 'Nantlemere Health Heart Failure Clinic',
    practice: null,
    specialty: 'Hematology',
    specialties: [
      { name: 'Hematology', main: true },
      { name: 'Oncology', main: false },
    ],
    phone: '',
    fax: '',
    website: '',
    new_patients: 'accepted' as const,
    is_closed: false,
    verified_at: null,
    match: null,
    context: false,
    location: '',
    address_line: '',
    own_address: false,
    people: [],
    people_count: 0,
  }

  it('two names: the line reads both words with the title, main first', () => {
    renderCard({ ...base, node: twoSpecNode })
    const line = document.querySelector('.cr-ocard .spl')
    expect(line).not.toBeNull()
    expect(line).toHaveAttribute('title', 'Hematology (main), Oncology')
    expect(line?.querySelector('.full')).toHaveTextContent('Hematology · Oncology')
  })

  it('two names, main listed second: the full line still reads the main first', () => {
    renderCard({
      ...base,
      node: {
        ...twoSpecNode,
        specialties: [
          { name: 'Oncology', main: false },
          { name: 'Hematology', main: true },
        ],
      },
    })
    expect(document.querySelector('.cr-ocard .spl .full')).toHaveTextContent('Hematology · Oncology')
    expect(document.querySelector('.cr-ocard .spl')).toHaveAttribute('title', 'Hematology (main), Oncology')
  })

  it('narrow container: both spans exist and only the short one is hidden ("Hematology +1")', () => {
    renderCard({ ...base, node: twoSpecNode })
    const line = document.querySelector('.cr-ocard .spl')!
    // jsdom has no layout: assert the structure the container query flips between.
    expect(line.querySelector('.full')).not.toHaveAttribute('aria-hidden')
    const short = line.querySelector('.short')!
    expect(short).toHaveAttribute('aria-hidden', 'true')
    expect(short.textContent).toContain('Hematology')
    expect(short.querySelector('.plus1')).toHaveTextContent('+1')
  })

  it('one name: the line shows it ("Cardiology"), no +N, whatever the filters', () => {
    renderCard({ ...base, node: { ...twoSpecNode, specialties: [{ name: 'Cardiology', main: true }], specialty: 'Cardiology' } })
    const line = document.querySelector('.cr-ocard .spl')!
    expect(line.querySelector('.full')).toHaveTextContent('Cardiology')
    expect(line.querySelector('.plus1')).toBeNull()
    expect(line).toHaveAttribute('title', 'Cardiology')
  })

  it('a held card (no specialties list, only the specialty text) shows its specialty too', () => {
    renderCard({ ...base, node: { ...twoSpecNode, specialties: undefined, specialty: 'Cardiology' } })
    expect(document.querySelector('.cr-ocard .cr-k-spec .spl .full')).toHaveTextContent('Cardiology')
  })

  it('an office with no specialty at all draws no specialty cell, so the top keeps today\u2019s areas', () => {
    renderCard()
    expect(document.querySelector('.cr-ocard .spl')).toBeNull()
    expect(document.querySelector('.cr-ocard .cr-k-spec')).toBeNull()
  })
})

// On a phone the card is the phone design's `.pc` row -- unboxed, the seal before the name, the tags, the
// two 48 targets -- and the whole face is the link to its record.
function renderPhoneCard(office: CompactOffice = base, extra: Partial<ComponentProps<typeof OfficeCard>> = {}) {
  const onToggle = vi.fn()
  const onCopy = vi.fn(() => Promise.resolve(true))
  const view = render(
    <MemoryRouter>
      <PhoneFaceContext.Provider value>
        <OfficeCard office={office} open={false} onToggle={onToggle} onCopy={onCopy} details={null} {...extra} />
      </PhoneFaceContext.Provider>
    </MemoryRouter>,
  )
  return { onToggle, onCopy, ...view }
}

describe('OfficeCard on a phone', () => {
  it('is an unboxed row whose face is one link to the record: seal, name, specialty and town, facts', () => {
    renderPhoneCard({ ...base, verifiedAt: '2026-10-02', verifiedBy: 'ReferralFinderX data hygiene engine' })
    expect(document.querySelector('.cr-ocard')).toBeNull()
    const row = document.querySelector('.cr-pc')!
    expect(row).toHaveAttribute('role', 'listitem')
    expect(row).toHaveAttribute('data-tour', 'office-card')
    const link = screen.getByRole('link', { name: 'Heart Failure Clinic, Waukesha' })
    expect(link).toHaveAttribute('href', '/offices/7')
    expect(link).toHaveAttribute('data-tour', 'office-open')
    expect(link).toHaveClass('cr-pc-a')
    // The seal comes first, before the name; the facts are inside the same link.
    expect(link.firstElementChild).toHaveClass('cr-c-seal')
    expect(link.querySelector('svg[data-seal]')).not.toBeNull()
    expect(link.querySelector('h3')).toHaveTextContent('Heart Failure Clinic')
    expect(link.querySelector('.cr-pc-where')).toHaveTextContent('Waukesha · Harbor Tower')
    expect(link.querySelector('.cr-pc-f')).toHaveTextContent(/Taking/)
    // No foot: no Details, no date, no people.
    expect(screen.queryByRole('button', { name: /Details/ })).toBeNull()
    expect(document.querySelector('.cr-k-foot')).toBeNull()
  })

  it('draws the office\'s tags as chips under the face', () => {
    renderPhoneCard({ ...base, tagNames: ['Interventional Cardiology', 'Echo'] })
    const tags = document.querySelector('.cr-pc-tags')!
    expect(tags.querySelectorAll('.tag')).toHaveLength(2)
    expect(tags).toHaveTextContent('Interventional Cardiology')
  })

  it('Fax is one button that copies (and stamps "Copied"); Call is one tel: link; both are their whole box', async () => {
    const { onCopy } = renderPhoneCard()
    const fax = screen.getByRole('button', { name: 'Copy fax 262-555-0101' })
    expect(fax).toHaveClass('cr-tap', 'cr-tap-fx')
    expect(fax).toHaveTextContent('Fax · tap to copy262-555-0101')
    fireEvent.click(fax)
    expect(onCopy).toHaveBeenCalledWith('Fax', '262-555-0101')
    expect(await screen.findByText('Copied')).toBeInTheDocument()
    const call = screen.getByRole('link', { name: 'Call 262-555-0100' })
    expect(call).toHaveAttribute('href', 'tel:+12625550100')
    expect(call).toHaveClass('cr-tap', 'cr-tap-call')
    expect(fax.closest('.cr-pc-t')).toBe(call.closest('.cr-pc-t'))
  })

  it('a number not on file keeps its plain key over "Not recorded", with no target', () => {
    renderPhoneCard({ ...base, fax: '', phone: '', phoneHref: '' })
    expect(screen.queryByRole('button', { name: /^Copy fax/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /^Call/ })).toBeNull()
    expect(document.querySelectorAll('.cr-pc-t .cr-v-none')).toHaveLength(2)
  })

  it('marks the open record\'s row', () => {
    renderPhoneCard(base, { selected: true })
    expect(document.querySelector('.cr-pc')).toHaveAttribute('data-selected')
    expect(screen.getByRole('link', { name: 'Heart Failure Clinic, Waukesha' })).toHaveAttribute('aria-current', 'true')
  })

  it('compact.css draws .pc value for value: the hairline row, the 26 indent, the 48 taps', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')
    expect(css).toMatch(/\.cr-pc \{[^}]*border-bottom: var\(--ds-line-hair\) solid var\(--ds-color-line\);/)
    expect(css).toMatch(/\.cr-pc-t \{[^}]*margin: var\(--ds-space-1h\) 0 0 1\.625rem;/)
    expect(css).toMatch(/\.cr-tap \{[^}]*min-height: var\(--ds-size-phoneTap\);/)
  })
})

// Layout rules of the search faces. Only a real browser measures the real
// thing; these hold the rules the CSS carries.
describe('the subtitle: the specialty whole, the town whole or on its own line', () => {
  const css = readFileSync(join(process.cwd(), 'src/styles/compact.css'), 'utf8')

  it('a phone card: the subtitle wraps instead of cutting; the specialty never shrinks below its words; the town is never ellipsised', () => {
    expect(css).toMatch(/\.cr-pc-spt \{[^}]*display: flex;[^}]*flex-wrap: wrap;/)
    const where = /\.cr-pc-where \{([^}]*)\}/.exec(css)![1]
    expect(where).toMatch(/white-space: normal;/)
    expect(where).not.toMatch(/text-overflow/)
    // The dot hangs before the town, so on a line of its own it falls outside the clipped box.
    expect(css).toMatch(/\.cr-pc-sp \+ \.cr-pc-where::before \{[^}]*position: absolute;[^}]*right: 100%;/)
    expect(/\.cr-pc-spt \{([^}]*)\}/.exec(css)![1]).toMatch(/overflow: clip;/)
  })

  it('a List row: a town that does not fit goes to a second line, whole', () => {
    const wrap = /\.cr-c-namebox\[data-fit="wrap"\] \.cr-c-town \{([^}]*)\}/.exec(css)![1]
    expect(wrap).toMatch(/flex: 1 0 100%;/)
    expect(wrap).toMatch(/white-space: normal;/)
    expect(wrap).toMatch(/text-overflow: clip;/)
    expect(css).toMatch(/\.cr-c-namebox\[data-fit="wrap"\] \.cr-sp \+ \.cr-c-town::before \{\s*content: none;/)
  })
})
