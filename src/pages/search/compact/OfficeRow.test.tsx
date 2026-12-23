import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CompactOffice } from '../../../lib/compactResults'
import OfficeRow from './OfficeRow'
import { noteRecordChecked, resetRecordChecksForTests } from '../../../lib/recordChecks'
import type { Office } from '../../../lib/types'

const base: CompactOffice = {
  id: 7,
  source: 'place',
  label: 'Heart Failure Clinic',
  fullName: 'Nantlemere Health Heart Failure Clinic',
  town: 'Waukesha',
  rowTown: 'Waukesha',
  cardWhere: 'Waukesha, Nantlemere Health',
  phone: '262-555-0100',
  phoneHref: 'tel:+12625550100',
  fax: '262-555-0101',
  np: { tone: 'ok', word: 'Taking' },
  ages: { text: '18+', title: 'Age 18 and over', sr: 'Age 18 and over', warn: false, long: false },
  spanish: false,
  peopleCount: 5,
  faces: [],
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

function renderRow(office: CompactOffice = base, extra: Partial<ComponentProps<typeof OfficeRow>> = {}) {
  const onToggle = vi.fn()
  const onCopy = vi.fn()
  const view = render(
    <MemoryRouter>
      <OfficeRow office={office} open={false} onToggle={onToggle} onCopy={onCopy} details={null} {...extra} />
    </MemoryRouter>,
  )
  return { onToggle, onCopy, ...view }
}

afterEach(cleanup)

describe('OfficeRow closed face', () => {
  it('shows the short label as a link to /offices/{id} with sr ", {town}"', () => {
    renderRow()
    const link = screen.getByRole('link', { name: 'Heart Failure Clinic, Waukesha' })
    expect(link).toHaveAttribute('href', '/offices/7')
    expect(link.querySelector('.sr-only')).toHaveTextContent(', Waukesha')
  })

  it('shows the town line', () => {
    renderRow()
    expect(document.querySelector('.cr-c-town')).toHaveTextContent('Waukesha')
  })

  it('the name is whole: never cut by a class, its full words in its title', () => {
    renderRow()
    const heading = document.querySelector('.cr-c-name')
    expect(heading).toHaveAttribute('title', 'Heart Failure Clinic')
    expect(heading?.className).not.toMatch(/truncate|line-clamp|wrap-anywhere/)
  })

  it('the town is the part that shortens: its whole words are its title, and never wrap-anywhere', () => {
    renderRow()
    const town = document.querySelector('.cr-c-town')
    expect(town).toHaveAttribute('title', 'Waukesha')
    expect(town?.className).not.toContain('wrap-anywhere')
  })

  it('phone is a tel: link with its copy button; the bold fax is itself the copy control (one press)', () => {
    renderRow()
    const phone = screen.getByRole('link', { name: '262-555-0100' })
    expect(phone).toHaveAttribute('href', 'tel:+12625550100')
    const fax = document.querySelector('.cr-c-fx .cr-v')
    expect(fax?.tagName).toBe('BUTTON')
    expect(fax).toHaveTextContent('262-555-0101')
    expect(fax).toHaveAttribute('aria-label', 'Copy fax 262-555-0101')
    expect(document.querySelector('.cr-c-fx .cr-cp')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copy phone 262-555-0100' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy fax 262-555-0101' })).toBeTruthy()
  })

  it('pressing the fax copies it and does not open the office', () => {
    const { onToggle, onCopy } = renderRow()
    fireEvent.click(screen.getByRole('button', { name: 'Copy fax 262-555-0101' }))
    expect(onCopy).toHaveBeenCalledWith('Fax', '262-555-0101')
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('a copy button calls onCopy("Phone", value) and does not toggle', () => {
    const { onToggle, onCopy } = renderRow()
    fireEvent.click(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }))
    expect(onCopy).toHaveBeenCalledWith('Phone', '262-555-0100')
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('a missing number reads "Not recorded" with no copy button', () => {
    renderRow({ ...base, phone: '', phoneHref: '', fax: '' })
    expect([...document.querySelectorAll('.cr-num-cell')].map((c) => c.querySelector('.cr-v')?.textContent)).toEqual(['Not recorded', 'Not recorded'])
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
      const { unmount } = renderRow({ ...base, np: { ...np } })
      const dot = document.querySelector('.cr-c-np .cr-np')
      expect(dot?.className).toContain(`cr-${np.tone}`)
      expect(dot).toHaveTextContent(np.word)
      unmount()
    }
  })

  it('ages chip: text, title, sr text; "Ages?" reads "Not recorded" in a List cell; none when office.ages is null', () => {
    renderRow()
    const chip = document.querySelector('.cr-c-age .cr-age')
    expect(chip).toHaveTextContent('18+')
    expect(chip).toHaveAttribute('title', 'Age 18 and over')
    cleanup()
    // The design's cell -- no ages on file is
    // "Not recorded" in the muted ink, the call-to-check sentence its title.
    renderRow({
      ...base,
      ages: { text: 'Ages?', title: 'Ages not recorded, call to check', sr: 'Ages not recorded', warn: true, long: false },
    })
    const none = document.querySelector('.cr-c-age .cr-age-none')
    expect(none).toHaveClass('cr-none')
    expect(none).toHaveAttribute('title', 'Ages not recorded, call to check')
    expect(none?.querySelector('.cr-nr-d')).toHaveTextContent(/^Not recorded$/)
    expect(none?.querySelector('.sr-only')).toHaveTextContent('Ages not recorded')
    cleanup()
    // Joined facts, no chip (the age section's heading says it): nothing.
    renderRow({ ...base, ages: null, facts: {} as never })
    expect(document.querySelector('.cr-c-age')?.textContent).toBe('')
  })

  it('a long ages chip shows its clean short form whole: the sentence in its title and for a screen reader', () => {
    const long = 'Does not see children · ages not confirmed'
    renderRow({ ...base, ages: { text: long, title: long, sr: long, warn: false, long: true, short: 'No children', shortWarn: true } })
    const cell = document.querySelector('.cr-c-age')
    expect(cell?.className).toContain('min-w-0')
    expect(cell?.className).toContain('max-w-full')
    const chip = cell?.querySelector('.cr-age')
    expect(chip).toHaveAttribute('title', long)
    expect(chip?.className).toContain('cr-warn')
    const text = chip?.querySelector('[aria-hidden="true"]')
    expect(text).toHaveTextContent(/^No children$/)
    expect(text?.className ?? '').not.toContain('truncate')
    expect(chip?.querySelector('.sr-only')).toHaveTextContent(long)
  })

  it('a value with no answer on file says "Not recorded", never an empty cell', () => {
    // The facts join has answered and holds no row for this office.
    renderRow({ ...base, ages: null, insurance: null, spanishAnswer: null, facts: null })
    for (const sel of ['.cr-c-age', '.cr-c-in', '.cr-c-es']) {
      expect(document.querySelector(`${sel} .cr-nr-d`), sel).toHaveTextContent(/^Not recorded$/)
    }
  })

  it('no ages chip means no "Ages:" text', () => {
    renderRow({ ...base, ages: null, facts: {} as never })
    expect(screen.queryByText(/Ages:/)).toBeNull()
    cleanup()
    renderRow()
    expect(screen.queryByText(/Ages:/)).not.toBeNull()
  })

  it('no People column on a row: the people are in the open details', () => {
    renderRow()
    expect(document.querySelector('.cr-c-ppl')).toBeNull()
    expect(document.querySelector('.cr-oline')).not.toHaveTextContent(/people/i)
  })

  it('Details control: aria-expanded follows open; aria-controls = cr-o{id}-d; name "Details, {label}"', () => {
    const shut = renderRow()
    const control = screen.getByRole('button', { name: 'Details, Heart Failure Clinic' })
    expect(control).toHaveAttribute('aria-expanded', 'false')
    expect(control).toHaveAttribute('aria-controls', 'cr-o7-d')
    shut.unmount()
    renderRow(base, { open: true })
    expect(screen.getByRole('button', { name: 'Details, Heart Failure Clinic' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('a click on the Details control itself calls onToggle exactly once', () => {
    const { onToggle } = renderRow()
    fireEvent.click(screen.getByRole('button', { name: 'Details, Heart Failure Clinic' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(7)
  })

  it('a plain click on the face calls onToggle; a click on a link, a button, a text selection or inside .cr-odet does not', () => {
    const { onToggle } = renderRow(base, {
      open: true,
      details: <button type="button">Inside details</button>,
    })
    fireEvent.click(screen.getByText('Waukesha'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(7)
    onToggle.mockClear()
    fireEvent.click(screen.getByRole('link', { name: /Heart Failure Clinic/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy phone 262-555-0100' }))
    expect(onToggle).not.toHaveBeenCalled()
    const orig = window.getSelection
    window.getSelection = (() => ({ isCollapsed: false, toString: () => 'some text' })) as unknown as typeof window.getSelection
    try {
      fireEvent.click(screen.getByText('Waukesha'))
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
          <OfficeRow office={base} open={false} onToggle={onToggle} onCopy={vi.fn()} details={null} />
        </main>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText('Waukesha'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('Waukesha'), { ctrlKey: true })
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('details render inside div.cr-odet[role=region] labelled by the h3, hidden when shut; the empty shell is there, hidden, before the first open', () => {
    renderRow()
    const empty = document.querySelector('.cr-odet')
    expect(empty).toBe(document.getElementById(screen.getByRole('button', { name: 'Details, Heart Failure Clinic' }).getAttribute('aria-controls')!))
    expect(empty).toHaveAttribute('role', 'region')
    expect(empty).toHaveAttribute('aria-labelledby', 'cr-o7-h')
    expect(empty).toHaveAttribute('hidden')
    expect(empty?.childNodes).toHaveLength(0)
    cleanup()
    renderRow(base, { details: <p>Office facts</p> })
    const shut = document.querySelector('.cr-odet')
    expect(shut).toHaveAttribute('role', 'region')
    expect(shut).toHaveAttribute('aria-labelledby', 'cr-o7-h')
    expect(shut).toHaveAttribute('hidden')
    expect(shut).toHaveTextContent('Office facts')
    cleanup()
    renderRow(base, { open: true, details: <p>Office facts</p> })
    const shown = document.querySelector('.cr-odet')
    expect(shown).not.toHaveAttribute('hidden')
    expect(shown).toHaveTextContent('Office facts')
  })

  it('a people count of 0 draws no people at all on the row', () => {
    renderRow({ ...base, peopleCount: 0 })
    expect(document.querySelector('.cr-c-ppl')).toBeNull()
  })

  it('the town cell carries its whole text as a title', () => {
    renderRow({ ...base, rowPlace: 'Waukesha · Nantlemere Health' })
    expect(document.querySelector('.cr-c-town')).toHaveAttribute('title', 'Waukesha · Nantlemere Health')
  })

  it('data-open, data-office-card, data-tour office-card / office-open are set', () => {
    renderRow()
    const root = document.querySelector('.cr-orow')
    expect(root).toHaveAttribute('data-office-card', '7')
    expect(root).toHaveAttribute('data-tour', 'office-card')
    expect(root).not.toHaveAttribute('data-open')
    cleanup()
    renderRow(base, { open: true })
    expect(document.querySelector('.cr-orow')).toHaveAttribute('data-open')
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).toHaveAttribute('data-tour', 'office-open')
  })

  it('selected: aria-current on the name link and data-selected', () => {
    renderRow()
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).not.toHaveAttribute('aria-current')
    expect(document.querySelector('.cr-orow')).not.toHaveAttribute('data-selected')
    cleanup()
    renderRow(base, { selected: true })
    expect(screen.getByRole('link', { name: /Heart Failure Clinic/ })).toHaveAttribute('aria-current', 'true')
    expect(document.querySelector('.cr-orow')).toHaveAttribute('data-selected')
  })
})

describe('OfficeRow specialties line', () => {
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

  it('two names: the specialty follows the name, then the town, with both words and the title', () => {
    renderRow({ ...base, node: twoSpecNode })
    const box = document.querySelector('.cr-orow .cr-c-namebox')
    expect(box).not.toBeNull()
    expect(box?.querySelector('.cr-c-name')).toHaveTextContent('Heart Failure Clinic')
    const line = box?.querySelector('.cr-sp')
    expect(line).toHaveAttribute('title', 'Hematology (main), Oncology')
    expect(line?.querySelector('.cr-sp-full')).toHaveTextContent('Hematology · Oncology')
    // Specialty before the town, then the leader to the fax.
    const order = [...box!.querySelectorAll('.cr-c-name, .cr-sp, .cr-c-town, .cr-lead')].map((el) => el.className.split(' ')[0])
    expect(order).toEqual(['cr-c-name', 'cr-sp', 'cr-c-town', 'cr-lead'])
  })

  it('the short form is drawn beside the full one ("Hematology +1"); data-fit picks one, the full list is read out', () => {
    renderRow({ ...base, node: twoSpecNode })
    const line = document.querySelector('.cr-orow .cr-sp')!
    expect(line.querySelector('.cr-sp-full')).toHaveAttribute('aria-hidden', 'true')
    const short = line.querySelector('.cr-sp-short')!
    expect(short).toHaveAttribute('aria-hidden', 'true')
    expect(short).toHaveTextContent('Hematology +1')
    expect(short.querySelector('.cr-sp-n')).toHaveTextContent('+1')
    expect(line.querySelector('.sr-only')).toHaveTextContent(', Hematology, Oncology')
    // jsdom has no layout: the cell keeps its first answer, the full form.
    expect(document.querySelector('.cr-c-namebox')).not.toHaveAttribute('data-fit')
  })

  it('one name: the line shows it ("Cardiology"), no +N, whatever the filters', () => {
    renderRow({ ...base, node: { ...twoSpecNode, specialties: [{ name: 'Cardiology', main: true }], specialty: 'Cardiology' } })
    const line = document.querySelector('.cr-orow .cr-sp')!
    expect(line.querySelector('.cr-sp-full')).toHaveTextContent('Cardiology')
    expect(line.querySelector('.cr-sp-n')).toBeNull()
    expect(line).toHaveAttribute('title', 'Cardiology')
  })

  it('a held office (no specialties list, only its specialty text) still shows its specialty', () => {
    renderRow({ ...base, node: { ...twoSpecNode, specialties: undefined, specialty: 'Cardiology' } })
    expect(document.querySelector('.cr-orow .cr-sp-full')).toHaveTextContent('Cardiology')
    cleanup()
    renderRow({ ...base, specialties: [{ name: 'Urology', main: true }] })
    expect(document.querySelector('.cr-orow .cr-sp-full')).toHaveTextContent('Urology')
  })
})

describe('OfficeRow: the Referral desk facts', () => {
  it('Last checked: the seal its check earned first, and the day-first date in its own cell', () => {
    renderRow({ ...base, verifiedAt: '2026-10-02T10:00:00Z', verifiedBy: 'Dana Whitmore' })
    const seal = document.querySelector('.cr-c-seal svg')!
    expect(seal).toHaveAttribute('data-seal', 'team')
    expect(seal).toHaveAttribute('aria-label', 'Checked 2 Oct 2026 by your team: Dana Whitmore')
    expect(document.querySelector('.cr-c-ck')).toHaveTextContent('Last checked: 2 Oct 2026')
    cleanup()
    // An older record no person stamped: the date and the name, no seal.
    renderRow({ ...base, verifiedAt: '2026-10-14T10:00:00Z', verifiedBy: 'ReferralFinderX data hygiene engine' })
    expect(document.querySelector('.cr-c-seal svg')).toBeNull()
    expect(document.querySelector('.cr-c-ck')).toHaveAttribute('title', 'Verified 14 Oct 2026 by ReferralFinderX (automatic)')
    cleanup()
    renderRow()
    expect(document.querySelector('.cr-c-seal svg')).toHaveAttribute('data-seal', 'off')
    expect(document.querySelector('.cr-c-ck')).toHaveTextContent('Last checked: Not yet')
    expect(document.querySelector('.cr-c-ck')).toHaveAttribute('title', 'Not yet verified')
  })

  it('a Mark verified made in the record turns the row at once (seal and Last checked)', () => {
    try {
      renderRow()
      expect(document.querySelector('.cr-c-ck')).toHaveTextContent('Last checked: Not yet')
      act(() => noteRecordChecked({ id: 7, verified_at: '2026-10-14T10:00:00Z', verified_by: 'Lena Hartlowe' } as unknown as Office, null))
      expect(document.querySelector('.cr-c-seal svg')).toHaveAttribute('data-seal', 'team')
      expect(document.querySelector('.cr-c-ck')).toHaveTextContent('Last checked: 14 Oct 2026')
    } finally {
      resetRecordChecksForTests()
    }
  })

  it('a just-checked date is said in words with its seal, never by colour alone', () => {
    renderRow({ ...base, verifiedAt: new Date().toISOString(), verifiedBy: 'Lena Hartlowe' })
    const date = document.querySelector('.cr-ckd')!
    expect(date.className).not.toMatch(/fresh|ok|accent/)
    expect(document.querySelector('.cr-c-seal svg')).toHaveAttribute('role', 'img')
  })

  it('insurance answers for the searched plans; Spanish says Yes, No or Not sure; new patients carries its mark', () => {
    renderRow({ ...base, insurance: { 'Ashcombe Health': 'accepted', 'Tarnwell Health': 'declined' }, spanishAnswer: 'accepted' }, { plans: ['Tarnwell Health'] })
    expect(document.querySelector('.cr-c-in')).toHaveTextContent('Insurance: Does not accept')
    expect(document.querySelector('.cr-c-in .cr-ins')).toHaveAttribute('title', 'Tarnwell Health: Does not accept')
    expect(document.querySelector('.cr-c-es')).toHaveTextContent('Spanish spoken: Yes')
    expect(document.querySelector('.cr-c-np .cr-np svg.cr-fm')).not.toBeNull()
    expect(document.querySelector('.cr-c-np')).toHaveTextContent('New patients: Taking')
  })

  it('tags: the kinds’ shapes beside the name (names on hover and read out), and the 1920 chip cell', () => {
    renderRow({ ...base, tagNames: ['Electrophysiology', 'Echocardiogram'] })
    const mini = document.querySelector('.cr-c-namebox .cr-tg-mini')!
    // Outside Search's tag list the kind is the held clinic's subspecialty.
    expect(mini).toHaveAttribute('title', 'Tags: Electrophysiology (subspecialty), Echocardiogram (subspecialty)')
    expect(mini.querySelectorAll('.k-sub .shape')).toHaveLength(2)
    const cell = document.querySelector('.cr-c-tg')!
    expect(cell.querySelector('.tag .t')).toHaveTextContent('Electrophysiology')
    expect(cell.querySelector('.cr-tg-n')).toHaveTextContent('+1')
  })
})

describe('the "Copied" stamp', () => {
  it('presses onto the fax line when the copy lands, rests, then goes; never when it did not', async () => {
    vi.useFakeTimers()
    try {
      const onCopy = vi.fn(() => Promise.resolve(true))
      render(
        <MemoryRouter>
          <OfficeRow office={base} open={false} onToggle={vi.fn()} onCopy={onCopy} details={null} />
        </MemoryRouter>,
      )
      const fax = screen.getByRole('button', { name: 'Copy fax 262-555-0101' })
      await act(async () => { fireEvent.click(fax) })
      const stamp = document.querySelector('.cr-c-fx .cr-stamp')
      expect(stamp).toHaveTextContent('Copied')
      expect(stamp).toHaveAttribute('aria-hidden', 'true')
      act(() => { vi.advanceTimersByTime(1820) })
      expect(document.querySelector('.cr-stamp')).toBeNull()
      onCopy.mockImplementation(() => Promise.resolve(false))
      await act(async () => { fireEvent.click(fax) })
      expect(document.querySelector('.cr-stamp')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
