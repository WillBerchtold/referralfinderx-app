import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeDetailPanel from './OfficeDetailPanel'
import type { Office } from '../lib/types'
import { BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, bannedHits, flat, readStrings } from '../test/autoverifyKit'

// The office update form's "Part of a group" block, and the layout flaws it
// guards against. Driven through "Suggest a
// change" -> "Review changes" -> "Submit for review" with the api client
// mocked, so the request body that really goes out is what is asserted.
//
// Contract assumed:
//   payload keys (only when filled, trimmed): group_name (string),
//   group_website (string; a host typed with or without http(s)://),
//   same_group_office_id (an INTEGER office id, never a name).
//   The picker reads `api.listOffices` (the clinic's own directory: the API is
//   tenant scoped, so the picker has no other source), shows one row per
//   office as its name with its town under it, and never offers this office.
//
// Not testable in jsdom (no layout): that a long value stops pushing the
// drawer sideways at 360 px / 125 % text, that "Not sure" stays on one
// line, the chip wrapping to a second line and the 3 px row nudge turned
// off (`#cl-same-listbox .opt > *`). Those are pinned at the class level
// here; a browser check covers the pixels.
// Every name here is fictional.

const OFFICE_ID = 7
const SELF = { id: OFFICE_ID, provider_name: 'Hartlemere Lane Cardiology', location: 'Trevor (Salem Lakes)' }
const SIBLING = { id: 9, provider_name: 'Hartlemere Lane Cardiology', location: 'Muskego' }
const PED_EAST = { id: 11, provider_name: 'Pediatric Rehabilitation and Sensory Integration Center East', location: 'Muskego' }
const PED_SPEECH = { id: 12, provider_name: 'Pediatric Speech and Feeding Clinic', location: 'Delafield' }
const HARBOR_VIEW = { id: 13, provider_name: 'Hartlemere View Pediatrics Associates', location: 'Caledonia' }
const DIRECTORY = [SELF, SIBLING, PED_EAST, PED_SPEECH, HARBOR_VIEW]

const office = {
  id: OFFICE_ID,
  provider_name: SELF.provider_name,
  specialty: 'Cardiology',
  subspecialty: '',
  location: SELF.location,
  region: 'Kenosha',
  phone: '(262) 555-0100',
  fax: '(262) 555-0199',
  website: 'https://hlcardio.example',
  booking_delay: '',
  notes: '',
  insurance: { 'Sample Plan A': 'accepted', 'Sample Plan B': 'unknown' },
  custom: {},
  new_patients: 'accepted',
  pedi: 'unknown',
  spanish: 'declined',
  is_closed: false,
  closure: null,
  verified_at: '2026-10-01T15:00:00Z',
  verified_by: 'Sample Checker',
  insurance_verified: null,
  created_at: '2025-01-10T09:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
} as unknown as Office

const { api, toast } = vi.hoisted(() => ({
  api: {
    getOffice: vi.fn(),
    getDirectoryOffice: vi.fn(() => Promise.reject(new Error('unlinked'))),
    listOffices: vi.fn(),
    getNotes: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
    verifyOffice: vi.fn(),
    officeHistory: vi.fn(() => Promise.resolve({ total: 0, events: [], verification: { verified_at: null, verified_by: null }, is_closed: false, closure: null })),
  },
  toast: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  directoryApiLoaders: {},
  api,
  ApiError: class ApiError extends Error {},
}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../components/HowDoI', () => ({ default: () => null }))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast }) }))
vi.mock('../auth/AuthProvider', () => ({
  // The group block shows only for a clinic whose profile says `leads_on`.
  useAuth: () => ({ profile: { role: 'staff', display_name: 'Sample Person', leads_on: true } }),
  hasRole: (_p: unknown, min: string) => min !== 'steward',
}))

/** The clinic's own directory, asked the way the app asks (`name` substring, or an exact name for the sibling count). */
function directoryAnswer(filters: { name?: string; name_exact?: boolean } = {}) {
  let rows = DIRECTORY
  if (filters.name_exact) rows = rows.filter((r) => r.provider_name === filters.name)
  else if (filters.name) {
    const q = filters.name.toLowerCase()
    rows = rows.filter((r) => `${r.provider_name} ${r.location}`.toLowerCase().includes(q))
  }
  return Promise.resolve({ rows, total: rows.length })
}

beforeEach(() => {
  api.getOffice.mockResolvedValue({ ...office })
  api.listOffices.mockImplementation(directoryAnswer)
  api.submitChangeRequest.mockReset()
  api.submitChangeRequest.mockResolvedValue({ id: 1 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const LONG_SITE = 'https://www.bracklewoodvalleychildrenstherapypartners.example/our-locations/oconomowoc-and-muskego'
const GROUP = 'Bracklewood Valley Children’s Therapy Partners'
const BAD_URL = 'This is not a web address. Type it like bracklewoodvalleytherapy.example, or leave it blank.'
const PED_EAST_CHIP = `${PED_EAST.provider_name} · ${PED_EAST.location}`

async function openForm() {
  render(<OfficeDetailPanel officeId={OFFICE_ID} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest a change' }))
  // Looked up when a test reads them, so a test that never touches the group
  // block (the empty payload, the layout checks) runs on the plain form.
  return {
    get name() { return screen.getByLabelText('Group name') as HTMLInputElement },
    get site() { return screen.getByLabelText('Group website') as HTMLInputElement },
    get same() { return screen.getByRole('combobox', { name: 'Another site of…' }) as HTMLInputElement },
  }
}
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const review = () => fireEvent.click(screen.getByRole('button', { name: /Review changes/ }))
const reviewRegion = () => screen.getByRole('region', { name: 'Check your changes' })

async function pick(same: HTMLInputElement, query: string, title: string) {
  fireEvent.focus(same)
  type(same, query)
  const options = await screen.findAllByRole('option')
  const hit = options.find((o) => o.getAttribute('title') === title)
  if (!hit) throw new Error(`no option titled "${title}": ${options.map((o) => o.getAttribute('title')).join(' | ')}`)
  fireEvent.click(hit)
}

async function submitted() {
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { payload: Record<string, unknown> }
}

const describedBy = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => flat(document.getElementById(id)))

describe('the "Part of a group" block', () => {
  it('a Section titled "Part of a group" with the aside "Optional" and the lead sentence, right after "How to reach them"', async () => {
    await openForm()
    const heading = screen.getByRole('heading', { name: 'Part of a group' })
    const section = heading.closest('section') as HTMLElement
    expect(within(section).getByText('Optional')).toBeInTheDocument()
    const lead = section.querySelector('p.hint.cl-group-lead') as HTMLElement
    expect(flat(lead)).toBe('If this office belongs to a practice or health system, say which.')
    const reach = screen.getByRole('heading', { name: 'How to reach them' }).closest('section') as HTMLElement
    expect(reach.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const told = screen.getByRole('heading', { name: 'What they told us' }).closest('section') as HTMLElement
    expect(section.compareDocumentPosition(told) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('three boxes start empty, with their hints read through aria-describedby and the right input modes', async () => {
    const { name, site, same } = await openForm()
    expect(name.value).toBe('')
    expect(site.value).toBe('')
    expect(same.value).toBe('')
    expect(describedBy(name)).toContain('The practice or health system, as the office names it.')
    expect(describedBy(site)).toContain('The group’s own website, ideally the page that lists its offices.')
    expect(describedBy(same)).toContain('One of your offices that belongs to the same group.')
    expect(site.getAttribute('inputmode')).toBe('url')
    expect(site.maxLength).toBe(300)
    expect(name.maxLength).toBe(120)              // the API's 2-120 binds
    expect(same.getAttribute('placeholder')).toBe('Search your offices…')
    expect(screen.getByText('Nothing changed yet.')).toBeInTheDocument()
  })

  it('keyboard order and names: Group name, Group website, then Another site of…, after Wait time and before "What they told us"', async () => {
    const { name, site, same } = await openForm()
    const tabbable = Array.from(document.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), button:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]',
    )).filter((el) => el.getAttribute('tabindex') !== '-1')
    const at = (el: HTMLElement) => tabbable.indexOf(el)
    const wait = screen.getByLabelText('Wait time')
    expect(at(wait)).toBeGreaterThan(-1)
    expect(wait).toHaveAccessibleDescription('How long a new patient waits for a visit, such as 2 to 3 weeks.')
    expect(at(name)).toBeGreaterThan(at(wait))
    expect(at(site)).toBe(at(name) + 1)
    expect(at(same)).toBe(at(site) + 1)
    const taking = within(screen.getByRole('radiogroup', { name: 'New patients' })).getAllByRole('radio').find((r) => r.getAttribute('tabindex') === '0') as HTMLElement
    expect(at(taking)).toBeGreaterThan(at(same))
    // Each box is named by its visible label (no placeholder-only names).
    expect(screen.getByLabelText('Group name')).toBe(name)
    expect(screen.getByLabelText('Group website')).toBe(site)
    expect(screen.getByRole('combobox', { name: 'Another site of…' })).toBe(same)
  })
})

describe('the payload carries the group keys only when filled', () => {
  it('with nothing in the group block the request is unchanged byte for byte (no group_*, no same_group_office_id)', async () => {
    await openForm()
    type(screen.getByLabelText('Phone'), '(262) 555-0199')
    review()
    const sent = await submitted()
    expect(sent.payload).toEqual({ phone: '(262) 555-0199' })
    expect(JSON.stringify(sent)).not.toMatch(/group_name|group_website|same_group_office_id/)
  })

  it('all three filled go as group_name, group_website and same_group_office_id (an integer)', async () => {
    const { name, site, same } = await openForm()
    type(name, `  ${GROUP}  `)
    type(site, LONG_SITE)
    await pick(same, 'Pediatric Rehab', PED_EAST_CHIP)
    review()
    const { payload } = await submitted()
    expect(payload.group_name).toBe(GROUP)
    expect(payload.group_website).toBe(LONG_SITE)
    expect(payload.same_group_office_id).toBe(PED_EAST.id)
    expect(typeof payload.same_group_office_id).toBe('number')
    expect(Object.keys(payload).sort()).toEqual(['group_name', 'group_website', 'same_group_office_id'])
  })

  it('a host typed without http(s):// is accepted and sent (the error message itself tells people to type it that way)', async () => {
    const { site } = await openForm()
    type(site, 'bracklewoodvalleytherapy.example')
    review()
    const { payload } = await submitted()
    expect(String(payload.group_website)).toContain('bracklewoodvalleytherapy.example')
  })

  it('only the filled ones go (a group name alone sends one key)', async () => {
    const { name } = await openForm()
    type(name, GROUP)
    review()
    const { payload } = await submitted()
    expect(Object.keys(payload)).toEqual(['group_name'])
  })

  it('spaces alone, or a value typed and cleared again, are no change and send nothing', async () => {
    const { name, site } = await openForm()
    type(name, '   ')
    type(site, 'bracklewoodvalleytherapy.example')
    type(site, '')
    expect(screen.getByText('Nothing changed yet.')).toBeInTheDocument()
    type(screen.getByLabelText('Phone'), '(262) 555-0123')
    review()
    const { payload } = await submitted()
    expect(Object.keys(payload)).toEqual(['phone'])
  })

  it('a picked office taken back (the chip\'s Remove) is not sent', async () => {
    const { same } = await openForm()
    await pick(same, 'Pediatric Speech', `${PED_SPEECH.provider_name} · ${PED_SPEECH.location}`)
    fireEvent.click(screen.getByRole('button', { name: `Remove ${PED_SPEECH.provider_name}` }))
    type(screen.getByLabelText('Phone'), '(262) 555-0124')
    review()
    const { payload } = await submitted()
    expect(Object.keys(payload)).toEqual(['phone'])
  })
})

describe('"Another site of…" searches only the clinic\'s own offices', () => {
  it('lists the clinic\'s other offices, a name and its town under it, and never this office itself', async () => {
    const { same } = await openForm()
    fireEvent.focus(same)
    type(same, 'Hartlemere')
    const options = await screen.findAllByRole('option')
    const titles = options.map((o) => o.getAttribute('title'))
    expect(titles).toContain(`${HARBOR_VIEW.provider_name} · ${HARBOR_VIEW.location}`)
    // A sibling site of the same name is a legitimate pick; this office (id 7) is not.
    expect(titles).toContain(`${SIBLING.provider_name} · ${SIBLING.location}`)
    expect(titles).not.toContain(`${SELF.provider_name} · ${SELF.location}`)
    expect(options.some((o) => flat(o).includes('Trevor'))).toBe(false)
    expect(titles).toHaveLength(2)
  })

  it('every row carries its town under the name in .cl-opt-town, and the rows are a listbox the input controls', async () => {
    const { same } = await openForm()
    fireEvent.focus(same)
    type(same, 'Pediatric')
    const options = await screen.findAllByRole('option')
    const towns = options.map((o) => flat(o.querySelector('.cl-opt-town')))
    expect(towns.sort()).toEqual(['Caledonia', 'Delafield', 'Muskego'])
    const list = document.getElementById(same.getAttribute('aria-controls') as string) as HTMLElement
    expect(list.getAttribute('role')).toBe('listbox')
    expect(same.getAttribute('aria-autocomplete')).toBe('list')
    for (const o of options) expect(list.contains(o)).toBe(true)
  })

  it('the choices are what the clinic\'s own directory call returned and nothing else (never another organization, never a "Use …" new value)', async () => {
    const { same } = await openForm()
    fireEvent.focus(same)
    type(same, 'Pediatric')
    await screen.findAllByRole('option')
    expect(api.listOffices).toHaveBeenCalled()
    const shown = screen.getAllByRole('option').map((o) => o.getAttribute('title'))
    const known = DIRECTORY.map((r) => `${r.provider_name} · ${r.location}`)
    for (const t of shown) expect(known).toContain(t)
    type(same, 'Zzzz Not An Office')
    await waitFor(() => expect(screen.queryAllByRole('option')).toHaveLength(0))
    expect(screen.queryByText(/^Use /)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })

  it('typing then Enter picks the first match and the box holds it', async () => {
    const { same } = await openForm()
    fireEvent.focus(same)
    type(same, 'Pediatric Speech')
    await screen.findAllByRole('option')
    fireEvent.keyDown(same, { key: 'Enter' })
    const chip = document.querySelector('.chip.cl-pick') as HTMLElement
    expect(flat(chip)).toBe(`${PED_SPEECH.provider_name} · ${PED_SPEECH.location}`)
    review()
    const { payload } = await submitted()
    expect(payload.same_group_office_id).toBe(PED_SPEECH.id)
  })
})

describe('the picked office is shown whole', () => {
  it('the chip carries the whole name and town in the wrapping .cl-pick variant, its Remove is named, and it can be read in full', async () => {
    const { same } = await openForm()
    await pick(same, 'Pediatric Rehab', PED_EAST_CHIP)
    const chip = document.querySelector('.chip.cl-pick') as HTMLElement
    expect(chip).not.toBeNull()
    expect(flat(chip)).toBe(PED_EAST_CHIP)
    expect(within(chip).getByRole('button', { name: `Remove ${PED_EAST.provider_name}` })).toBeInTheDocument()
    // Not cut with an ellipsis and no way to read it: the wrap class, or hover text with the whole name.
    const inner = chip.querySelector('.truncate') as HTMLElement | null
    const wraps = chip.classList.contains('cl-pick')
    const readable = (inner ?? chip).getAttribute('title') === PED_EAST_CHIP || chip.getAttribute('title') === PED_EAST_CHIP
    expect(wraps || readable).toBe(true)
    expect(wraps).toBe(true)
  })

  it('each filled group box wears the live "Added" mark and no "Was" line; the foot counts 3 changes', async () => {
    const { name, site, same } = await openForm()
    type(name, GROUP)
    type(site, LONG_SITE)
    await pick(same, 'Pediatric Rehab', PED_EAST_CHIP)
    for (const id of ['ed-group_name', 'ed-group_website', 'ed-same_group_office_id']) {
      const cell = (document.getElementById(id) as HTMLElement).closest('.field-cell') as HTMLElement
      expect(cell.classList.contains('edited'), id).toBe(true)
      expect(flat(cell.querySelector('.chg')), id).toBe('Added')
      expect(cell.querySelector('.was'), id).toBeNull()
    }
    expect(flat(document.querySelector('[data-change-count]'))).toBe('3 changes')
  })
})

describe('a group website that is not a web address', () => {
  async function badUrl() {
    const els = await openForm()
    type(els.name, GROUP)
    type(els.site, 'bracklewood valley therapy')
    review()
    return els
  }

  it('bad-URL message: Review changes stays on the form, says the plain sentence under the box, and nothing is sent', async () => {
    await badUrl()
    expect(screen.queryByRole('region', { name: 'Check your changes' })).toBeNull()
    const alert = screen.getAllByRole('alert').find((a) => flat(a) === BAD_URL)
    expect(alert, 'the bad-URL sentence in an element with role alert').toBeDefined()
    expect(alert!.classList.contains('error-line')).toBe(true)
    expect(api.submitChangeRequest).not.toHaveBeenCalled()
  })

  it('FormField error state: is-error on the cell, cl-err on the label, aria-invalid, and the box described by hint AND error', async () => {
    const { site } = await badUrl()
    const cell = site.closest('.field-cell') as HTMLElement
    expect(cell.classList.contains('is-error')).toBe(true)
    expect(document.getElementById('ed-group_website')!.classList.contains('cl-err')).toBe(true)
    expect(site.getAttribute('aria-invalid')).toBe('true')
    const said = describedBy(site)
    expect(said).toContain('The group’s own website, ideally the page that lists its offices.')
    expect(said).toContain(BAD_URL)
  })

  it('bad-URL message: pressing Review changes lands on the field; the other two stay as typed', async () => {
    const { name, site } = await badUrl()
    await waitFor(() => expect(document.activeElement).toBe(site))
    expect(name.value).toBe(GROUP)
    expect(site.value).toBe('bracklewood valley therapy')
  })

  it('no error is drawn before Review is pressed, and none once the box is a web address or blank again', async () => {
    const { name, site } = await openForm()
    type(name, GROUP)
    type(site, 'bracklewood valley therapy')
    expect(screen.queryByText(BAD_URL)).toBeNull()
    expect(site.getAttribute('aria-invalid')).not.toBe('true')
    review()
    expect(screen.getByText(BAD_URL)).toBeInTheDocument()
    type(site, 'https://bracklewoodvalleytherapy.example/offices')
    review()
    expect(screen.queryByText(BAD_URL)).toBeNull()
    expect(site.getAttribute('aria-invalid')).not.toBe('true')
    expect(reviewRegion()).toBeInTheDocument()
  })

  it('bad-URL message: javascript: and a bare word are refused like any non-address (never sent)', async () => {
    for (const bad of ['javascript:alert(1)', 'notaaddress', 'http://']) {
      const { site } = await openForm()
      type(site, bad)
      review()
      expect(screen.getByText(BAD_URL), bad).toBeInTheDocument()
      expect(api.submitChangeRequest, bad).not.toHaveBeenCalled()
      cleanup()
    }
  })
})

describe('Check your changes shows the group lines and the closing note, and long values wrap', () => {
  it('the three group lines read "—" then the value, in the form\'s order, then one closing note', async () => {
    const { name, site, same } = await openForm()
    type(name, GROUP)
    type(site, LONG_SITE)
    await pick(same, 'Pediatric Rehab', PED_EAST_CHIP)
    review()
    const region = reviewRegion()
    const lines = Array.from(region.querySelectorAll('ul > li')) as HTMLElement[]
    const byLabel = (label: string) => lines.find((li) => flat(li.firstElementChild) === label) as HTMLElement
    expect(lines.map((li) => flat(li.firstElementChild))).toEqual(['Group name', 'Group website', 'Another site of…'])
    expect(flat(byLabel('Group name').querySelector('.struck'))).toBe('—')
    expect(flat(byLabel('Group name'))).toBe(`Group name—${GROUP}`)
    expect(flat(byLabel('Group website'))).toBe(`Group website—${LONG_SITE}`)
    expect(flat(byLabel('Another site of…'))).toBe(`Another site of…—${PED_EAST_CHIP}`)
    const note = region.querySelector('p.hint.cl-group-note') as HTMLElement
    expect(flat(note)).toBe('The group details are not shown on the office.')
    expect(Array.from(region.querySelectorAll('p.hint.cl-group-note'))).toHaveLength(1)
  })

  it('no closing note and no group line when no group box is filled', async () => {
    await openForm()
    type(screen.getByLabelText('Phone'), '(262) 555-0125')
    review()
    const region = reviewRegion()
    expect(region.querySelector('.cl-group-note')).toBeNull()
    expect(within(region).queryByText(/Group name|Group website|Another site of/)).toBeNull()
    expect(within(region).queryByText(/not shown on the office/)).toBeNull()
  })

  it('a long value on the review list wraps inside the drawer: min-w-0 and [overflow-wrap:anywhere] on both value spans (class level; the 125 % phone pixels are a browser check)', async () => {
    await openForm()
    type(screen.getByLabelText('Website'), LONG_SITE + '/a-very-long-path-that-would-push-the-drawer-sideways-on-a-phone')
    review()
    const li = Array.from(reviewRegion().querySelectorAll('ul > li')).find((x) => flat(x.firstElementChild) === 'Website') as HTMLElement
    expect(li).toBeDefined()
    const valueRow = li.children[1] as HTMLElement
    const spans = Array.from(valueRow.querySelectorAll(':scope > span')) as HTMLElement[]
    expect(spans.length).toBeGreaterThanOrEqual(2)
    for (const s of spans) {
      expect(s.classList.contains('min-w-0'), flat(s)).toBe(true)
      expect(s.className, flat(s)).toContain('[overflow-wrap:anywhere]')
    }
  })

  it('the group lines\' own values wrap beside the arrow (cl-gv: flex, min-w-0, wrap anywhere)', async () => {
    const { site } = await openForm()
    type(site, LONG_SITE)
    review()
    const li = Array.from(reviewRegion().querySelectorAll('ul > li')).find((x) => flat(x.firstElementChild) === 'Group website') as HTMLElement
    const value = li.querySelector('.cl-gv') as HTMLElement
    expect(value).not.toBeNull()
    expect(flat(value)).toBe(LONG_SITE)
  })
})

describe('the insurance answers at 360 px (class level)', () => {
  it('each plan\'s three answers share the row in three even columns (grid-cols-3 with min-w-0), so "Not sure" never wraps', async () => {
    await openForm()
    const group = screen.getByRole('radiogroup', { name: 'Sample Plan A answer' })
    expect(within(group).getAllByRole('radio')).toHaveLength(3)
    const grid = group.closest('.grid-cols-3') as HTMLElement | null
    expect(grid, 'an element with grid-cols-3 around (or on) the answers').not.toBeNull()
    const buttons = within(group).getAllByRole('radio')
    expect(grid!.classList.contains('min-w-0') || buttons.every((b) => b.classList.contains('min-w-0'))).toBe(true)
    expect(grid!.contains(group)).toBe(true)
    const other = screen.getByRole('radiogroup', { name: 'Sample Plan B answer' })
    expect(other.closest('.grid-cols-3')).not.toBeNull()
  })
})

describe('the group block\'s clinic-facing strings carry no banned word', () => {
  /** Exact strings that carry a word the generic list bans: "website" is a field label (allowed everywhere), and these two are the clinic's words about its own sites, allowlisted exactly as written. */
  const APPROVED = new Set([
    'Another site of…',
    'The group’s own website, ideally the page that lists its offices.',
  ])
  it('the group block, its error and the review lines carry no master, harvest, engine-method, insurer-line, data-sale word or RFX', async () => {
    const { name, site, same } = await openForm()
    const section = screen.getByRole('heading', { name: 'Part of a group' }).closest('section') as HTMLElement
    const strings = readStrings(section)
    type(name, GROUP)
    type(site, 'bracklewood valley therapy')
    review()
    strings.push(...readStrings(section))
    type(site, LONG_SITE)
    await pick(same, 'Pediatric Rehab', PED_EAST_CHIP)
    review()
    strings.push(...readStrings(reviewRegion()))
    // Not vacuous: the approved words really rendered.
    for (const s of ['Part of a group', 'Optional', 'Group name', 'Group website', 'Another site of…', 'Search your offices…', BAD_URL, 'The group details are not shown on the office.']) {
      expect(strings, s).toContain(s)
    }
    const noWebsiteWord = BANNED_CLINIC_WORDS.filter(([w]) => w !== 'website')
    const hits = bannedHits(strings, [noWebsiteWord, BANNED_EVERYWHERE]).filter(([, s]) => !APPROVED.has(s))
    expect(hits).toEqual([])
    expect(strings.join(' ')).not.toMatch(/group_name|group_website|same_group_office_id/)
  })

  it('the bad-URL sentence and the closing note say none of the banned words', () => {
    const strings = [BAD_URL, 'The group details are not shown on the office.']
    const noWebsiteWord = BANNED_CLINIC_WORDS.filter(([w]) => w !== 'website')
    expect(bannedHits(strings, [noWebsiteWord, BANNED_EVERYWHERE])).toEqual([])
  })
})
