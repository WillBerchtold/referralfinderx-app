import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import GroupRecord from './GroupRecord'
import type { GroupRecordData } from '../../lib/directory'

afterEach(cleanup)

const data: GroupRecordData = {
  id: 10,
  name: 'Bellmarsh University Health',
  kind: 'health_system',
  website: 'https://bellmarshhealth.example',
  verified_at: null,
  aliases: [{ alias: 'Larkmoor', kind: 'former_name', in_use_until: '2024-10-15' }],
  practices: [
    {
      id: 1,
      name: 'Cardiovascular Institute',
      specialty: 'Cardiology',
      website: '',
      office_count: 2,
      contact_lines: [{ label: 'Referral fax', phone: '', fax: '262-555-0178' }],
      tags: [],
    },
  ],
  places: [
    { id: 30, name: 'Brightmoor Building', kind: 'building', address_line: '20 Pemberlow Ave', town: 'Sheboygan', state: 'WI', postal_code: '53081', office_count: 1 },
    { id: 31, name: '', kind: 'building', address_line: '950 Wardlow Avenue', town: 'Menomonee Falls', state: 'WI', postal_code: '53051', office_count: 1 },
  ],
  places_total: 2,
  tags: [
    {
      tag: { id: 1, type: 'subspecialty', name: 'Sleep Medicine', abbreviation: '', display: 'Sleep Medicine' },
      origins: [{ level: 'group', people: 0, names: [], source_url: 'https://x' }],
    },
  ],
}

/* A record's body (AfterShell) mounts from the frame after its head, as a
   transition: render, then let that frame run before asking for it. */
const withRouter = async (ui: React.ReactElement) => {
  const result = render(<MemoryRouter>{ui}</MemoryRouter>)
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  return result
}

describe('GroupRecord', () => {
  it('lays the towns out as the card grids do: auto-fit, so no empty track at 1920', async () => {
    const { container } = await withRouter(<GroupRecord data={data} />)
    const grid = container.querySelector('[data-places-grid]')!
    expect(grid.className).toContain('repeat(auto-fit,minmax(min(100%,18.75rem),1fr))')
    expect(grid.className).not.toContain('auto-fill')
  })

  it('says the oldest office check in the search band\'s words, beside the empty outline, never a seal', async () => {
    const { container } = await withRouter(<GroupRecord data={{ ...data, oldest_office_verified_at: '2026-10-02T14:00:00Z' }} />)
    const line = container.querySelector('[data-record-checked]') as HTMLElement
    expect(line.textContent).toBe('Oldest site checked 2 Oct 2026')
    expect(line.querySelector('[data-seal]')).toHaveAttribute('data-seal', 'off')
    expect(line.textContent).not.toMatch(/most recent/i)
  })

  it('says an office was never verified when the route sends a null oldest date', async () => {
    const { container } = await withRouter(<GroupRecord data={{ ...data, oldest_office_verified_at: null }} />)
    expect(container.querySelector('[data-record-checked]')?.textContent).toBe('Oldest site not yet verified')
  })

  it("never prints the group's own date, which can be fresher than its stalest office", async () => {
    const { container } = await withRouter(<GroupRecord data={{ ...data, verified_at: '2026-10-02T14:00:00Z' }} />)
    expect(container.querySelector('[data-record-checked]')).toBeNull()
  })

  it('says nothing until the route sends the oldest office date', async () => {
    const { container } = await withRouter(<GroupRecord data={data} />)
    expect(container.querySelector('[data-record-checked]')).toBeNull()
  })

  it('stretches the practice cards of a row and pins their action to the foot', async () => {
    const { container } = await withRouter(<GroupRecord data={data} practiceActions={() => <button type="button">Suggest</button>} />)
    const card = container.querySelector('[data-practice]') as HTMLElement
    expect(card.parentElement?.className).toContain('items-stretch')
    expect(card.className).toContain('flex-col')
    expect(card.querySelector('button')?.parentElement?.className).toContain('mt-auto')
  })

  it('prints the name and its kind', async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByRole('heading', { name: 'Bellmarsh University Health' })).toBeInTheDocument()
    expect(screen.getByText('Health system')).toBeInTheDocument()
  })

  it('reads a former name with its retirement date, never the legal name', async () => {
    await withRouter(<GroupRecord data={data} />)
    // The chip's words sit in one balanced span; the date is a nowrap piece
    // inside it, so "(until Oct 2024)" never splits.
    const label = screen.getByText((_, el) =>
      el?.tagName === 'SPAN' && el.className.includes('[text-wrap:balance]') &&
      /^Formerly Larkmoor \(until /.test(el.textContent ?? ''))
    expect(label).toBeInTheDocument()
    expect(within(label).getByText(/^\(until .+\)$/)).toHaveClass('whitespace-nowrap')
  })

  // Every chip has the standard's 6 px corner, so nothing needs a radius
  // swap. A chip whose words run to two lines (360, 390 with 125 % text)
  // takes a little room above and below, and the date a line of its own. The
  // measure is the words' one-line width against the row's room, so the
  // two-line shape never feeds back into it.
  it('gives the former-name chip room, and the date its own line, once its words need two lines', async () => {
    const room = 300
    const oneLine = new Map<string, number>()
    const props = ['scrollWidth', 'clientWidth', 'offsetWidth'] as const
    const descs = props.map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)] as const)
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        // The read is made on one line: the nowrap class is on for it.
        return this.classList.contains('whitespace-nowrap') ? (oneLine.get(this.textContent ?? '') ?? 0) : 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => room })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 0 })
    try {
      const chip = () => document.querySelector('.chip.accent') as HTMLElement
      const label = () => chip().querySelector('span.min-w-0') as HTMLElement
      oneLine.set('Formerly Larkmoor (until Oct 2024)', 240)
      const one = await withRouter(<GroupRecord data={data} />)
      expect(chip()).not.toHaveAttribute('data-wraps')
      expect(chip().className).not.toContain('py-1.5')
      expect(label().className).toContain('[text-wrap:balance]')
      // The nowrap read leaves no trace on the words.
      expect(label().className).not.toContain('whitespace-nowrap')
      one.unmount()
      const words = 'Formerly Ambervane Health (until Oct 2024)'
      const wrapped: GroupRecordData = { ...data, aliases: [{ alias: 'Ambervane Health', kind: 'former_name', in_use_until: '2024-10-15' }] }
      oneLine.set(words, 330)
      await withRouter(<GroupRecord data={wrapped} />)
      expect(chip()).toHaveAttribute('data-wraps', 'true')
      expect(chip().className).toContain('py-1.5')
      expect(chip().className).not.toContain('rounded')
      // Two set lines: the name, then the date on a line of its own, whole;
      // no balanced wrap stretching the chip across the row.
      expect(label().className).toContain('[&>[data-date]]:block')
      expect(label().className).not.toContain('[text-wrap:balance]')
      expect(label().className).not.toContain('whitespace-nowrap')
      const date = within(label()).getByText('(until Oct 2024)')
      expect(date).toHaveAttribute('data-date')
      expect(date).toHaveClass('whitespace-nowrap')
      // Read aloud or copied, the words keep their space.
      expect(label().textContent).toBe(words)
    } finally {
      for (const [k, d] of descs) {
        if (d) Object.defineProperty(HTMLElement.prototype, k, d)
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k]
      }
    }
  })

  it('lists each practice with its specialty and office count', async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByText('Cardiovascular Institute')).toBeInTheDocument()
    const card = screen.getByText('Cardiovascular Institute').closest('[data-practice]') as HTMLElement
    expect(within(card).getByText('Cardiology')).toHaveClass('chip')
    expect(card).toHaveTextContent('2 offices')
  })

  it('groups places by town, falling back to the address for an unnamed place', async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByText('Sheboygan')).toBeInTheDocument()
    expect(screen.getByText('Menomonee Falls')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: '950 Wardlow Avenue' })
    expect(link).toHaveAttribute('href', '/directory/place/31')
  })

  // The office count is a small line
  // under the address, never a column beside the name, so a long name gets
  // the card's full width.
  it('puts a place card\'s office count under its address, not beside its name', async () => {
    await withRouter(<GroupRecord data={data} />)
    const link = screen.getByRole('link', { name: '950 Wardlow Avenue' })
    const card = link.closest('[data-place]') as HTMLElement
    expect(card.className).toContain('grid-cols-[auto_minmax(0,1fr)]')
    expect(card.className).not.toContain('grid-cols-[auto_minmax(0,1fr)_auto]')
    const count = card.querySelector('[data-place-count]') as HTMLElement
    expect(count).toHaveTextContent(/^\d+ offices?$/)
    // In the same column as the name and the address, after them.
    expect(count.parentElement).toBe(link.parentElement)
    expect(count.parentElement?.lastElementChild).toBe(count)
  })

  it('titles an unnamed place by its street, the rest of its address muted under it', async () => {
    const places = [
      { ...data.places[1], address_line: '212 Lindenmoor Avenue, Second Floor, Menomonee Falls, WI 53051' },
    ]
    await withRouter(<GroupRecord data={{ ...data, places, places_total: 1 }} />)
    expect(screen.getByRole('link', { name: '212 Lindenmoor Avenue' })).toHaveAttribute('href', '/directory/place/31')
    expect(screen.getByText('Second Floor, Menomonee Falls, WI 53051')).toBeInTheDocument()
  })

  it('names the group in an h2 under the top bar, its sections in h3 and cards in h4', async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Bellmarsh University Health' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /^Practices/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })

  it('prints the offered-across-the-organization section, grouped by type', async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByRole('heading', { name: 'Offered across this group' })).toBeInTheDocument()
    expect(screen.getByText('Subspecialty')).toBeInTheDocument()
    expect(screen.getByText('Sleep Medicine')).toBeInTheDocument()
  })

  it('omits every section that has nothing to show', async () => {
    await withRouter(
      <GroupRecord
        data={{ ...data, practices: [], places: [], places_total: 0, tags: [], aliases: [] }}
      />,
    )
    expect(screen.queryByText('Practices')).toBeNull()
    expect(screen.queryByText(/^Places/)).toBeNull()
    expect(screen.queryByText('Offered across this group')).toBeNull()
  })

  it('links the website only when it is http(s), in a new tab with no opener', async () => {
    await withRouter(<GroupRecord data={data} />)
    const site = screen.getByRole('link', { name: /bellmarshhealth\.example/ })
    expect(site).toHaveAttribute('href', 'https://bellmarshhealth.example')
    expect(site).toHaveAttribute('rel', 'noopener')
    expect(site).toHaveAttribute('target', '_blank')
    cleanup()
    await withRouter(<GroupRecord data={{ ...data, website: 'javascript:alert(1)' }} />)
    expect(screen.queryByRole('link', { name: /alert/ })).toBeNull()
  })

  it("prints a practice's extra contact lines", async () => {
    await withRouter(<GroupRecord data={data} />)
    expect(screen.getByText('Referral fax')).toBeInTheDocument()
    expect(screen.getByText('Fax 262-555-0178')).toBeInTheDocument()
  })

  it('says when only some of the places arrived', async () => {
    await withRouter(<GroupRecord data={{ ...data, places_total: 40 }} />)
    expect(screen.getByText('Showing 2 of 40')).toBeInTheDocument()
  })

  it('renders the actions slots it is given, and nothing without them', async () => {
    const { container } = await withRouter(<GroupRecord data={data} />)
    expect(container.querySelector('button')).toBeNull()
    cleanup()
    await withRouter(
      <GroupRecord
        data={data}
        actions={<button type="button">Group action</button>}
        practiceActions={(p) => <button type="button">Action for {p.name}</button>}
      />,
    )
    expect(screen.getByRole('button', { name: 'Group action' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Action for Cardiovascular Institute' })).toBeInTheDocument()
  })
})

describe('GroupRecord specialties', () => {
  it('a practice filed under two specialties shows one chip per name, main first', async () => {
    const two = {
      ...data,
      practices: [{
        ...data.practices[0],
        specialty: 'Hematology',
        specialties: [
          { name: 'Oncology', main: false },
          { name: 'Hematology', main: true },
        ],
      }],
    }
    const { container } = await withRouter(<GroupRecord data={two} />)
    const chips = [...container.querySelectorAll('[data-practice="1"] .chip')].map((c) => c.textContent)
    expect(chips).toEqual(['Hematology', 'Oncology'])
  })

  it('a practice with only its specialty text shows that chip; a blank one reads "No specialty recorded"', async () => {
    const { container } = await withRouter(<GroupRecord data={data} />)
    expect([...container.querySelectorAll('[data-practice="1"] .chip')].map((c) => c.textContent)).toEqual(['Cardiology'])
    cleanup()
    const blank = { ...data, practices: [{ ...data.practices[0], specialty: '' }] }
    const held = await withRouter(<GroupRecord data={blank} />)
    expect([...held.container.querySelectorAll('[data-practice="1"] .chip')].map((c) => c.textContent)).toEqual([
      'No specialty recorded',
    ])
  })

  // The counts line never starts a wrapped line with a
  // dot (MetaLine's clip: each item's lead hidden where it starts a line).
  it('gives every counts item the same lead inside a sideways clip, so a wrapped line starts with no dot', async () => {
    await withRouter(<GroupRecord data={data} />)
    const line = screen.getByText('Sheboygan, Menomonee Falls').closest('p') as HTMLElement
    expect(line.className).toContain('-ml-[2rem]')
    expect(line.className).toContain('flex-wrap')
    expect(line.parentElement!.className.split(/\s+/)).toEqual(expect.arrayContaining(['overflow-x-clip', 'min-w-0']))
    const items = Array.from(line.children) as HTMLElement[]
    expect(items).toHaveLength(3)
    for (const item of items) {
      expect(item.className).toContain('pl-3.5')
      expect(item.querySelector('[aria-hidden="true"]')).not.toBeNull()
    }
  })

  // A long website breaks before a dot, and its arrow
  // stays with the last letter so it ends the last line.
  it('breaks a long website before its dots and keeps the arrow on the last line', async () => {
    const long = 'https://www.pediatricdevelopmentaltherapynetwork.example/'
    await withRouter(<GroupRecord data={{ ...data, website: long }} />)
    const link = screen.getByRole('link', { name: /pediatricdevelopmentaltherapynetwork\.example/ })
    expect(link).toHaveAttribute('href', long)
    expect(link.textContent).toContain('pediatricdevelopmentaltherapynetwork.example')
    // a break before the dot, so a split falls at ".example"; the 36-letter
    // name before it gets even pieces (no letter left alone on a line)
    expect(link.innerHTML).toContain('<wbr>.exampl')
    expect(link.querySelectorAll('wbr')).toHaveLength(3)
    const tail = link.querySelector('span.whitespace-nowrap') as HTMLElement
    expect(tail.textContent).toBe('e')
    expect(tail.querySelector('svg')).not.toBeNull()
    expect(link.className).toContain('[overflow-wrap:anywhere]')
  })
})
