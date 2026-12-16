import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import OfficeWizard from './OfficeWizard'
import { BANNED_CLINIC_WORDS, BANNED_EVERYWHERE, bannedHits, flat, readStrings } from '../test/autoverifyKit'
import { pickTown } from '../test/townPicks'

// The add wizard's Locations step has an optional Website field on every
// location. The wizard does NOT have the group block.
//
// Contract assumed:
//   one location  -> add_office payload gains `website` (trimmed) only when typed
//   several       -> add_offices payload.locations[i] gains `website` only when typed
//                    (a location with none keeps the plain shape)
//   no group_name / group_website / same_group_office_id from the wizard.
// Every name here is fictional.

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listSpecialties: vi.fn(() => Promise.resolve([{ value: 'Cardiology', count: 1 }])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listPlaces: vi.fn(async () => (await import('../test/townPicks')).placesAnswer()),
    listOffices: vi.fn(() => Promise.resolve({ rows: [] })),
    suggestVocabulary: vi.fn(() => Promise.resolve([])),
    similarOffices: vi.fn(() => Promise.resolve([])),
    submitChangeRequest: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number
    refusal?: { field: string; rules: string[] }
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { role: 'owner' } }),
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const HINT = 'Optional. This location’s own website, if it has one.'
const PLACEHOLDER = 'For example, harborlanecardiology.example'
const SITE_A = 'https://www.harborlanecardiology.example/locations/trevor-salem-lakes-medical-arts-building-c'

async function toLocations() {
  render(<OfficeWizard open onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Office name'), { target: { value: 'Hartlemere Lane Cardiology' } })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  const specialty = await screen.findByRole('combobox', { name: 'Specialty' })
  fireEvent.change(specialty, { target: { value: 'Cardiology' } })
  fireEvent.keyDown(specialty, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findAllByRole('combobox', { name: 'Town' })
}

function setTown(index: number, town: string) {
  pickTown(index, town)
}
const websites = () => screen.getAllByLabelText('Website') as HTMLInputElement[]

async function submitFromLocations() {
  const { api } = await import('../lib/api') as unknown as { api: { submitChangeRequest: ReturnType<typeof vi.fn> } }
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Locations -> Contact
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Contact -> Insurance
  fireEvent.click(screen.getByRole('button', { name: 'Next' })) // Insurance -> Review
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
  await waitFor(() => expect(api.submitChangeRequest).toHaveBeenCalled())
  return (api.submitChangeRequest.mock.calls[0] as unknown[])[0] as { change_type: string; payload: Record<string, unknown> }
}

async function reset() {
  const { api } = await import('../lib/api') as unknown as { api: { submitChangeRequest: ReturnType<typeof vi.fn> } }
  api.submitChangeRequest.mockReset()
  api.submitChangeRequest.mockResolvedValue({})
}

describe('the Website field on each location', () => {
  it('every location card has an optional Website box with its hint, placeholder, input mode and 300 limit', async () => {
    await reset()
    await toLocations()
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    const boxes = websites()
    expect(boxes).toHaveLength(2)
    expect(new Set(boxes.map((b) => b.id)).size).toBe(2)
    for (const box of boxes) {
      expect(box.value).toBe('')
      expect(box.getAttribute('placeholder')).toBe(PLACEHOLDER)
      expect(box.getAttribute('inputmode')).toBe('url')
      expect(box.maxLength).toBe(300)
      const said = (box.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => flat(document.getElementById(id)))
      expect(said).toContain(HINT)
    }
    const cards = Array.from(document.querySelectorAll('[data-wizard-site]'))
    expect(cards).toHaveLength(2)
    cards.forEach((card, i) => expect(card.contains(boxes[i])).toBe(true))
  })

  // No Region box (the county comes with the town); the order is Street, Town, Website.
  it('keyboard order: in each card the Website box comes after Street and Town, as the last box of the card', async () => {
    await reset()
    await toLocations()
    const card = document.querySelector('[data-wizard-site="0"]') as HTMLElement
    const tabbable = Array.from(card.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]), textarea, select'))
      .filter((el) => el.getAttribute('tabindex') !== '-1')
    const street = within(card).getByLabelText('Street')
    const town = within(card).getByRole('combobox', { name: 'Town' })
    const web = within(card).getByLabelText('Website')
    const at = (el: HTMLElement) => tabbable.indexOf(el)
    expect(at(street)).toBeGreaterThan(-1)
    expect(at(town)).toBeGreaterThan(at(street))
    expect(within(card).queryByRole('combobox', { name: 'Region' })).toBeNull()
    expect(at(web)).toBeGreaterThan(at(town))
    expect(card.querySelector('.site-span')?.contains(web) || web.closest('.site-span')).toBeTruthy()
  })

  it('one location with a website sends it on the add_office payload, trimmed', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.change(websites()[0], { target: { value: `  ${SITE_A}  ` } })
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_office')
    expect(sent.payload.website).toBe(SITE_A)
  })

  it('one location with no website sends no website key (the payload is unchanged)', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_office')
    expect('website' in sent.payload).toBe(false)
    expect(JSON.stringify(sent)).not.toMatch(/website|group_name|group_website|same_group_office_id/)
  })

  it('several locations send each one\'s own website inside locations[]; one left empty keeps the plain shape', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    setTown(1, 'Fort Atkinson')
    fireEvent.change(websites()[0], { target: { value: SITE_A } })
    const sent = await submitFromLocations()
    expect(sent.change_type).toBe('add_offices')
    const locations = sent.payload.locations as Array<Record<string, unknown>>
    expect(locations).toHaveLength(2)
    expect(locations[0].website).toBe(SITE_A)
    expect(locations[0].location).toBe('Trevor')
    expect('website' in locations[1]).toBe(false)
    expect(locations[1].location).toBe('Fort Atkinson')
    // The website belongs to its location, never shared across the practice.
    expect('website' in sent.payload).toBe(false)
  })

  it('two locations with different websites keep each with its own location', async () => {
    await reset()
    await toLocations()
    setTown(0, 'Trevor')
    fireEvent.click(screen.getByRole('button', { name: 'Add another location' }))
    setTown(1, 'Fort Atkinson')
    fireEvent.change(websites()[0], { target: { value: SITE_A } })
    fireEvent.change(websites()[1], { target: { value: 'https://wardlowheart.example' } })
    const sent = await submitFromLocations()
    const locations = sent.payload.locations as Array<Record<string, unknown>>
    expect(locations.map((l) => [l.location, l.website])).toEqual([['Trevor', SITE_A], ['Fort Atkinson', 'https://wardlowheart.example']])
  })

  it('the wizard has no group block and sends no group key', async () => {
    await reset()
    await toLocations()
    expect(screen.queryByText('Part of a group')).toBeNull()
    expect(screen.queryByLabelText('Group name')).toBeNull()
    expect(screen.queryByLabelText('Group website')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Another site of…' })).toBeNull()
  })
})

describe('the wizard\'s website strings carry no banned word', () => {
  it('the Website label, hint and placeholder carry no banned word ("website" is the field label)', async () => {
    await reset()
    await toLocations()
    const card = document.querySelector('[data-wizard-site="0"]') as HTMLElement
    const web = within(card).getByLabelText('Website')
    const field = web.closest('.field') as HTMLElement
    const strings = readStrings(field)
    expect(strings).toContain('Website')
    expect(strings).toContain(HINT)
    expect(strings).toContain(PLACEHOLDER)
    const noWebsiteWord = BANNED_CLINIC_WORDS.filter(([w]) => w !== 'website')
    expect(bannedHits(strings, [noWebsiteWord, BANNED_EVERYWHERE])).toEqual([])
  })
})
